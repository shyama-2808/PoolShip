"""
Demo data for the website: 6 users, 5 trucks, 20 shipments, 3 pools, a dispute and 2 ratings
(data/demo_data.json, the same set the website used offline).

Loaded on startup when the database has no users yet (SEED_DEMO_DATA=true), or on demand with
    python scripts/reset_demo.py

Pool numbers (trip cost, every shipper's share, fill %, CO2) are NOT copied from the file:
they are worked out by the engine (pack, pay-for-the-space-you-use pricing, carbon), so the website shows the
engine's numbers. Dates are moved so the trucks leave in the next few days.
"""
import json
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_password_hash
from app.models.pool import Pool, PoolStatus
from app.models.shipment import Shipment, ShipmentStatus
from app.models.truck import Truck
from app.models.trust import Dispute, Notification, Rating
from app.models.user import User, UserRole
from app.services import ui_views

log = logging.getLogger("poolship.seed")
DATA_FILE = Path(__file__).resolve().parents[2] / "data" / "demo_data.json"


def _dt(value: str, shift: timedelta) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")) + shift


async def seed_if_empty(db: AsyncSession) -> bool:
    if (await db.scalar(select(func.count(User.id)))) or 0:
        return False
    await seed(db)
    return True


async def seed(db: AsyncSession) -> None:
    from app.api.v1.endpoints.pools import _apply_plan, _plan  # late import: avoids a cycle

    data: Dict[str, Any] = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    # Move every date so the earliest truck leaves yesterday: in-transit trips look current
    earliest = min(_dt(t["available_date"], timedelta()) for t in data["trucks"])
    shift = (datetime.now(timezone.utc) - timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0) \
        - earliest.replace(hour=0, minute=0, second=0, microsecond=0)

    pw = get_password_hash(settings.DEMO_PASSWORD)
    users: Dict[int, User] = {}
    for u in data["users"]:
        row = User(email=u["email"].lower(), hashed_password=pw, full_name=u["full_name"], role=UserRole(u["role"]),
                   company_name=u.get("company_name"), phone=u.get("phone"), gst_number=u.get("gst_number"),
                   is_verified=bool(u.get("is_verified")), rating=float(u.get("rating", 5.0)),
                   kyc_status="APPROVED" if u.get("is_verified") else "NOT_SUBMITTED")
        db.add(row)
        users[u["id"]] = row
    await db.flush()

    trucks: Dict[int, Truck] = {}
    for t in data["trucks"]:
        row = Truck(transporter_id=users[t["transporter_id"]].id, truck_type=t["truck_type"],
                    registration_number=t["registration_number"], max_weight_kg=t["max_weight_kg"],
                    max_volume_cbm=t["max_volume_cbm"], length_cm=t["length_cm"], width_cm=t["width_cm"],
                    height_cm=t["height_cm"], origin_city=t["origin_city"], origin_lat=t["origin_lat"],
                    origin_lng=t["origin_lng"], destination_city=t["destination_city"], dest_lat=t["dest_lat"],
                    dest_lng=t["dest_lng"], available_date=_dt(t["available_date"], shift),
                    rate_per_km=t["rate_per_km"], driver_name=t.get("driver_name"),
                    driver_phone=t.get("driver_phone"), is_return_trip=bool(t.get("is_return_trip")),
                    is_active=bool(t.get("is_active", True)))
        db.add(row)
        trucks[t["id"]] = row
    await db.flush()

    ships: Dict[int, Shipment] = {}
    for s in data["shipments"]:
        created = _dt(s["created_at"], shift)
        row = Shipment(shipper_id=users[s["shipper_id"]].id, title=s["title"], goods_type=s["goods_type"],
                       weight_kg=s["weight_kg"], volume_cbm=s["volume_cbm"], length_cm=s["length_cm"],
                       width_cm=s["width_cm"], height_cm=s["height_cm"], is_perishable=bool(s["is_perishable"]),
                       is_hazardous=bool(s["is_hazardous"]), is_fragile=bool(s["is_fragile"]),
                       origin_address=s["origin_address"], origin_lat=s["origin_lat"], origin_lng=s["origin_lng"],
                       destination_address=s["destination_address"], dest_lat=s["dest_lat"], dest_lng=s["dest_lng"],
                       status=ShipmentStatus(s["status"]), has_insurance=bool(s.get("has_insurance")),
                       declared_value=float(s.get("declared_value") or 0), delivery_otp=s["delivery_otp"],
                       created_at=created,
                       delivery_window_start=created + timedelta(days=2),
                       delivery_window_end=created + timedelta(days=6))
        db.add(row)
        ships[s["id"]] = row
    await db.flush()

    pools: Dict[int, Pool] = {}
    for p in data["pools"]:
        truck = trucks[p["truck_id"]]
        members = [ships[i] for i in p["shipment_ids"]]
        pool = Pool(truck_id=truck.id, split_method="space", pool_code=p["pool_code"],
                    corridor_name=p["corridor_name"])
        db.add(pool)
        await db.flush()
        plan = _plan(truck, members, "space")
        if plan["load"]["unpacked_items"]:
            log.warning("Demo pool %s does not fit its truck; keeping the file's numbers", p["pool_code"])
            for m in members:
                m.pool_id = pool.id
        else:
            _apply_plan(pool, members, plan)
        pool.status = PoolStatus(p["status"])
        for m in members:
            m.status = next(ShipmentStatus(s["status"]) for s in data["shipments"] if ships[s["id"]] is m)
        # The file's stops (with highway checkpoints); link pickups and drops to their shipment
        wps = []
        for w in p["waypoints"]:
            w = dict(w)
            for m in members:
                if w["type"] == "PICKUP" and abs(w["lat"] - m.origin_lat) < 1e-3 and abs(w["lng"] - m.origin_lng) < 1e-3:
                    w["shipment_id"] = m.id
                if w["type"] == "DROP" and abs(w["lat"] - m.dest_lat) < 1e-3 and abs(w["lng"] - m.dest_lng) < 1e-3:
                    w["shipment_id"] = m.id
            wps.append(w)
        ui_views.set_waypoints(pool, wps)
        pools[p["id"]] = pool
    await db.flush()

    first_ship_of_pool = {pid: min((ships[i] for i in p["shipment_ids"]), key=lambda s: s.id)
                          for pid, p in ((p["id"], p) for p in data["pools"])}
    for r in data.get("ratings", []):
        pool = pools[r["pool_id"]]
        frm, to = users[r["from_user_id"]], users[r["to_user_id"]]
        ship = next((s for s in ships.values() if s.pool_id == pool.id and s.shipper_id in (frm.id, to.id)),
                    first_ship_of_pool[r["pool_id"]])
        db.add(Rating(pool_id=pool.id, shipment_id=ship.id, from_user_id=frm.id, to_user_id=to.id,
                      rating=r["rating"], comment=r["comment"], created_at=_dt(r["created_at"], shift)))
    for d in data.get("disputes", []):
        ship = ships[d["shipment_id"]]
        db.add(Dispute(pool_id=ship.pool_id, shipment_id=ship.id, raised_by_id=ship.shipper_id,
                       claim_type=d["claim_type"], claimed_amount=d["claimed_amount"], description=d["description"],
                       status=d["status"], admin_notes=d.get("admin_notes"), created_at=_dt(d["created_at"], shift)))
    # Shipments still looking for a truck: MATCHED if some truck can take them now, else POSTED
    from app.api.v1.endpoints.portal import _options  # late import: avoids a cycle
    for row in ships.values():
        if row.pool_id is None and row.status in (ShipmentStatus.POSTED, ShipmentStatus.MATCHED):
            row.status = ShipmentStatus.MATCHED if await _options(db, row) else ShipmentStatus.POSTED
    for u in users.values():
        db.add(Notification(user_id=u.id, title="System Ready",
                            message="Welcome to PoolShip! Demo corridors and accounts are loaded.",
                            type="INFO", channel="WHATSAPP"))
    await db.commit()
    log.info("Demo data loaded: %d users, %d trucks, %d shipments, %d pools",
             len(users), len(trucks), len(ships), len(pools))

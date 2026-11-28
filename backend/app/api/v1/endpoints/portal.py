"""
The endpoints the website pages use (shipper, transporter, tracking, admin, profile).

Everything here needs a login token. One call, GET /portal/state, returns everything the
logged-in user may see, already in the shapes the pages use; every action below changes
the database through the same engine code as /pools (packing, cost split, CO2), so the
numbers on screen are the engine's numbers.
"""
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_user, require_roles
from app.api.v1.endpoints.pools import _apply_plan, _plan, _shipment_km, _as_route
from app.db.session import get_db
from app.models.pool import Pool, PoolStatus
from app.models.shipment import Shipment, ShipmentStatus
from app.models.tracking import TrackingEvent
from app.models.truck import Truck
from app.models.trust import Dispute, Notification, Rating
from app.models.user import User, UserRole
from app.services import compatibility_rules, dynamic_pricing
from app.services.cost_splitter import CostSplitter
from app.services.notifier import notify
from app.services.route_matching import RouteMatchingService
from app.services.ui_views import (
    ACTIVE_POOL, JOINABLE_POOL, build_waypoints, corridor_name, dispute_view, get_waypoints,
    invoice_numbers, notification_view, pool_code, pool_view, rating_view, set_waypoints,
    shipment_view, truck_view, user_view,
)

router = APIRouter()

Shipper = require_roles(UserRole.SHIPPER, UserRole.ADMIN)
Transporter = require_roles(UserRole.TRANSPORTER, UserRole.ADMIN)
Admin = require_roles(UserRole.ADMIN)


# ------------------------------------------------------------------ loading helpers

def _pool_query():
    return select(Pool).options(selectinload(Pool.shipments), selectinload(Pool.truck))


async def _pool(db: AsyncSession, pool_id: int) -> Pool:
    p = (await db.execute(_pool_query().where(Pool.id == pool_id)
                          .execution_options(populate_existing=True))).scalars().first()
    if not p:
        raise HTTPException(404, "Pool not found")
    return p


async def _shipment(db: AsyncSession, shipment_id: int) -> Shipment:
    s = (await db.execute(select(Shipment).where(Shipment.id == shipment_id))).scalars().first()
    if not s:
        raise HTTPException(404, "Shipment not found")
    return s


async def _active_pool_of(db: AsyncSession, truck_id: int) -> Optional[Pool]:
    return (await db.execute(
        _pool_query().where(Pool.truck_id == truck_id, Pool.status.in_(ACTIVE_POOL)).order_by(Pool.id.desc())
    )).scalars().first()


def _own_truck(user: User, truck: Truck) -> None:
    if user.role != UserRole.ADMIN and truck.transporter_id != user.id:
        raise HTTPException(403, "This truck belongs to another transporter")


def _own_shipment(user: User, s: Shipment) -> None:
    if user.role != UserRole.ADMIN and s.shipper_id != user.id:
        raise HTTPException(403, "This shipment belongs to another shipper")


def _new_otp() -> str:
    return f"{secrets.randbelow(9000) + 1000}"


def _eway_bill(s: Shipment) -> str:
    # Demo e-way bill number: 12 digits like the real ones. A real one comes from the
    # government GST e-way bill portal (needs a GSP account and API keys).
    return f"28{(s.id * 7919 + 104729) % 10**10:010d}"


# ------------------------------------------------------------------ state for the pages

@router.get("/state")
async def get_state(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Everything the logged-in user may see, in the shapes the website pages use."""
    trucks: List[Truck] = list((await db.execute(select(Truck).order_by(Truck.id))).scalars().all())
    pools: List[Pool] = list((await db.execute(_pool_query().order_by(Pool.id))).scalars().all())
    users: Dict[int, User] = {u.id: u for u in (await db.execute(select(User))).scalars().all()}

    if user.role == UserRole.TRANSPORTER:
        trucks = [t for t in trucks if t.transporter_id == user.id]
        mine = {t.id for t in trucks}
        pools = [p for p in pools if p.truck_id in mine]
        shipments = [s for p in pools for s in p.shipments]
    elif user.role == UserRole.SHIPPER:
        shipments = list((await db.execute(select(Shipment).where(Shipment.shipper_id == user.id)
                                           .order_by(Shipment.id.desc()))).scalars().all())
        my_pools = {s.pool_id for s in shipments if s.pool_id}
        pools = [p for p in pools if p.status in ACTIVE_POOL or p.id in my_pools]
        trucks = [t for t in trucks if t.is_active or any(p.truck_id == t.id for p in pools)]
    else:
        shipments = list((await db.execute(select(Shipment).order_by(Shipment.id.desc()))).scalars().all())

    active_by_truck: Dict[int, Pool] = {}
    for p in pools:
        if p.status in ACTIVE_POOL:
            active_by_truck[p.truck_id] = p
    truck_by_id = {t.id: t for t in trucks}
    for p in pools:
        truck_by_id.setdefault(p.truck_id, p.truck)

    # Who this user may see: themself, and the people on the other side of their trips
    if user.role == UserRole.ADMIN:
        visible = list(users.values())
    else:
        ids = {user.id} | {t.transporter_id for t in truck_by_id.values()} | {s.shipper_id for s in shipments}
        visible = [users[i] for i in sorted(ids) if i in users]

    q = select(Rating).order_by(Rating.id.desc())
    if user.role != UserRole.ADMIN:
        q = q.where(or_(Rating.from_user_id == user.id, Rating.to_user_id == user.id))
    ratings = (await db.execute(q)).scalars().all()

    pool_ids = {p.id for p in pools}
    q = select(Dispute).order_by(Dispute.id.desc())
    disputes = [d for d in (await db.execute(q)).scalars().all()
                if user.role == UserRole.ADMIN or d.raised_by_id == user.id
                or (user.role == UserRole.TRANSPORTER and d.pool_id in pool_ids)]
    all_pools = {p.id: p for p in (await db.execute(_pool_query())).scalars().all()}

    def transporter_of(pool_id: Optional[int]) -> str:
        p = all_pools.get(pool_id) if pool_id else None
        t = users.get(p.truck.transporter_id) if p else None
        return (t.company_name or t.full_name) if t else "Not assigned"

    notes = (await db.execute(select(Notification).where(Notification.user_id == user.id)
                              .order_by(Notification.id.desc()).limit(25))).scalars().all()

    return {
        "user": user_view(user, user),
        "users": [user_view(u, user) for u in visible],
        "trucks": [truck_view(t, active_by_truck.get(t.id)) for t in sorted(truck_by_id.values(), key=lambda t: t.id)],
        "shipments": [shipment_view(s, user) for s in sorted(shipments, key=lambda s: -s.id)],
        "pools": [pool_view(p, p.truck) for p in pools],
        "disputes": [dispute_view(d, users, transporter_of(d.pool_id)) for d in disputes],
        "ratings": [rating_view(r) for r in ratings],
        "notifications": [notification_view(n) for n in notes],
    }


# ------------------------------------------------------------------ shipments

class PortalShipmentIn(BaseModel):
    title: str
    goods_type: str
    weight_kg: float = Field(gt=0)
    volume_cbm: Optional[float] = Field(default=None, gt=0)
    length_cm: float = Field(default=100.0, gt=0)
    width_cm: float = Field(default=100.0, gt=0)
    height_cm: float = Field(default=100.0, gt=0)
    is_perishable: bool = False
    is_hazardous: bool = False
    is_fragile: bool = False
    temperature_class: Optional[str] = "ambient"
    origin_address: str
    origin_lat: float
    origin_lng: float
    destination_address: str
    dest_lat: float
    dest_lng: float
    delivery_window_start: Optional[datetime] = None
    delivery_window_end: Optional[datetime] = None
    has_insurance: bool = False
    declared_value: float = Field(default=0.0, ge=0)


@router.post("/shipments")
async def post_shipment(body: PortalShipmentIn, user: User = Depends(Shipper), db: AsyncSession = Depends(get_db)):
    """Post a shipment. It is matched straight away against the trucks on the platform."""
    data = body.model_dump()
    if not data["volume_cbm"]:
        data["volume_cbm"] = data["length_cm"] * data["width_cm"] * data["height_cm"] / 1_000_000.0
    if data["delivery_window_start"] and data["delivery_window_end"] \
            and data["delivery_window_end"] <= data["delivery_window_start"]:
        raise HTTPException(422, "The delivery window must end after it starts")
    s = Shipment(shipper_id=user.id, status=ShipmentStatus.POSTED, delivery_otp=_new_otp(), **data)
    db.add(s)
    await db.flush()
    options = await _options(db, s)
    if options:
        s.status = ShipmentStatus.MATCHED
    await notify(db, user.id, "Shipment Posted",
                 f'"{s.title}" posted. {len(options)} truck(s) on this route can take it.'
                 if options else f'"{s.title}" posted. No truck on this route yet; we will keep looking.',
                 "SUCCESS", "SMS")
    await db.commit()
    return {"shipment_id": s.id, "status": s.status.value, "options": len(options)}


async def _options(db: AsyncSession, s: Shipment) -> List[Dict[str, Any]]:
    """Every truck this shipment could go on now, with its fair share of the trip cost."""
    trucks = (await db.execute(select(Truck).where(Truck.is_active == True).order_by(Truck.id))).scalars().all()  # noqa: E712
    open_count = len((await db.execute(select(Shipment.id).where(
        Shipment.status.in_((ShipmentStatus.POSTED, ShipmentStatus.MATCHED))))).all())
    out: List[Dict[str, Any]] = []
    for t in trucks:
        if not RouteMatchingService.find_matching_shipments(_as_route(t), [_as_route(s)])["matched"]:
            continue
        pool = await _active_pool_of(db, t.id)
        if pool is not None and pool.status not in JOINABLE_POOL:
            continue  # locked or already on the road
        members = (sorted(pool.shipments, key=lambda m: m.id) if pool else [])
        members = [m for m in members if m.id != s.id] + [s]
        window = (None, None)
        for m in members:
            window = RouteMatchingService._overlap(window, (m.delivery_window_start, m.delivery_window_end))
            if window is None:
                break
        if window is None:
            continue
        compat = compatibility_rules.check_pool(members)
        if not compat["compatible"]:
            continue
        plan = _plan(t, members, (pool.split_method if pool else None) or "ton_km")
        if any(u["item"].id == s.id for u in plan["load"]["unpacked_items"]) or plan["load"]["unpacked_items"]:
            continue
        share = plan["cost_by_id"][s.id]
        solo = CostSplitter.trip_cost(_shipment_km(s), t.rate_per_km)
        fill_now = pool.utilization_percentage if pool else 0.0
        market = dynamic_pricing.quote(
            shipment_km=_shipment_km(s), weight_kg=s.weight_kg, volume_cbm=s.volume_cbm or 0.0,
            truck_max_weight_kg=t.max_weight_kg, truck_max_volume_cbm=t.max_volume_cbm,
            rate_per_km=t.rate_per_km, truck_fill_pct=fill_now,
            open_shipments_on_route=open_count, trucks_available_on_route=max(1, len(trucks)),
        )
        out.append({
            "truck_id": t.id, "pool_id": pool.id if pool else None,
            "pool_code": (pool.pool_code or pool_code(pool.id, t)) if pool else "New pool",
            "corridor_name": corridor_name(t), "truck_type": t.truck_type,
            "registration_number": t.registration_number, "driver_name": t.driver_name or "",
            "is_return_trip": bool(t.is_return_trip),
            "departure": t.available_date.isoformat() if t.available_date else None,
            "your_share": share, "solo_cost": solo, "saving": round(max(0.0, solo - share), 2),
            "trip_cost": plan["total_cost"], "trip_km": round(plan["trip_km"], 1),
            "shippers_after": len({m.shipper_id for m in members}),
            "fill_now_pct": round(fill_now, 1), "fill_after_pct": plan["load"]["overall_utilization_pct"],
            "co2_saved_kg": plan["carbon"]["co2_saved_kg"],
            "market_price": market["price"], "market_multiplier": market["multiplier"],
            "market_factors": {k: v["why"] for k, v in market["factors"].items()},
        })
    out.sort(key=lambda o: o["your_share"])
    return out


@router.get("/shipments/{shipment_id}/options")
async def shipment_options(shipment_id: int, user: User = Depends(Shipper), db: AsyncSession = Depends(get_db)):
    """Trucks and pools this shipment can join, cheapest share first (nothing is saved)."""
    s = await _shipment(db, shipment_id)
    _own_shipment(user, s)
    if s.pool_id is not None or s.status not in (ShipmentStatus.POSTED, ShipmentStatus.MATCHED):
        return []
    return await _options(db, s)


class BookIn(BaseModel):
    truck_id: int


@router.post("/shipments/{shipment_id}/book")
async def book_share(shipment_id: int, body: BookIn, user: User = Depends(Shipper),
                     db: AsyncSession = Depends(get_db)):
    """Book space on a truck: join its open pool (or start one). Every member's share is re-split."""
    s = await _shipment(db, shipment_id)
    _own_shipment(user, s)
    owner = user if user.id == s.shipper_id else await db.get(User, s.shipper_id)
    if not owner.is_verified:
        raise HTTPException(403, "Your business (GST/KYC) is not verified yet, so you can't book. "
                                 "Upload your GST certificate on your profile and wait for admin approval.")
    if s.pool_id is not None or s.status not in (ShipmentStatus.POSTED, ShipmentStatus.MATCHED):
        raise HTTPException(409, "This shipment is already booked")
    choice = next((o for o in await _options(db, s) if o["truck_id"] == body.truck_id), None)
    if choice is None:
        raise HTTPException(409, "This truck can't take the shipment any more (full, locked, wrong route or "
                                 "goods that can't travel together). Pick another one.")
    truck = await db.get(Truck, body.truck_id)
    pool = await _active_pool_of(db, truck.id)
    if pool is None:
        pool = Pool(truck_id=truck.id, split_method="ton_km", corridor_name=corridor_name(truck))
        db.add(pool)
        await db.flush()
        pool.pool_code = pool_code(pool.id, truck)
        pool = await _pool(db, pool.id)
    before = {m.id: m.allocated_cost for m in pool.shipments}
    members = sorted([m for m in pool.shipments if m.id != s.id], key=lambda m: m.id) + [s]
    plan = _plan(truck, members, pool.split_method or "ton_km")
    _apply_plan(pool, members, plan)
    set_waypoints(pool, build_waypoints(truck, members, get_waypoints(pool)))
    s.eway_bill_number = _eway_bill(s)

    await notify(db, s.shipper_id, "Pool Booked",
                 f"Shipment #{s.id} booked into {pool.pool_code}. Your share: ₹{s.allocated_cost:,.2f}", "SUCCESS", "SMS")
    await notify(db, truck.transporter_id, "New Load Booked",
                 f"Shipment #{s.id} ({s.weight_kg:.0f} kg) joined {pool.pool_code} on {truck.registration_number}.",
                 "SUCCESS", "WHATSAPP")
    for m in members:
        if m.id != s.id and before.get(m.id) and before[m.id] != m.allocated_cost:
            await notify(db, m.shipper_id, "Your Share Went Down",
                         f"Another shipper joined {pool.pool_code}. Shipment #{m.id} now costs "
                         f"₹{m.allocated_cost:,.2f} (was ₹{before[m.id]:,.2f}).", "INFO", "SMS")
    await db.commit()
    return {"pool_id": pool.id, "allocated_cost": s.allocated_cost}


class DeliverIn(BaseModel):
    otp: str
    signature: Optional[str] = None  # data URL of the drawn signature
    photo: Optional[str] = None      # data URL of the unloading photo


@router.post("/shipments/{shipment_id}/deliver")
async def deliver(shipment_id: int, body: DeliverIn, user: User = Depends(Transporter),
                  db: AsyncSession = Depends(get_db)):
    """
    Proof of delivery, done by the driver/transporter at the drop: the receiver's OTP must
    match, and a signature or photo is required. When the last shipment of a pool is
    delivered, the pool is completed.
    """
    s = await _shipment(db, shipment_id)
    if s.pool_id is None:
        raise HTTPException(409, "This shipment isn't on a truck yet")
    pool = await _pool(db, s.pool_id)
    _own_truck(user, pool.truck)
    if s.status == ShipmentStatus.DELIVERED:
        raise HTTPException(409, "Already delivered")
    if pool.status != PoolStatus.IN_TRANSIT:
        raise HTTPException(409, "Start the trip (In Transit) before marking deliveries")
    if not s.delivery_otp or not secrets.compare_digest(body.otp.strip(), s.delivery_otp):
        raise HTTPException(400, "Wrong delivery OTP. Ask the receiver for the 4-digit code sent to the shipper.")
    if not (body.signature or body.photo):
        raise HTTPException(422, "Add the receiver's signature or an unloading photo as proof")

    s.status = ShipmentStatus.DELIVERED
    s.delivered_at = datetime.now(timezone.utc)
    s.proof_signature = body.signature
    s.proof_photo = body.photo
    if not s.eway_bill_number:
        s.eway_bill_number = _eway_bill(s)
    wps = get_waypoints(pool)
    for w in wps:
        if w.get("type") == "DROP" and w.get("shipment_id") == s.id:
            w["completed"] = True
    set_waypoints(pool, wps)
    db.add(TrackingEvent(pool_id=pool.id, status="DELIVERED", location_name=s.destination_address,
                         latitude=s.dest_lat, longitude=s.dest_lng, note=f"Shipment {s.id} delivered",
                         proof_photo_url=body.photo, digital_signature=body.signature, delivery_otp="verified"))
    await notify(db, s.shipper_id, "Consignment Delivered",
                 f"Shipment #{s.id} delivered with OTP check. Invoice and proof of delivery are ready.", "SUCCESS", "SMS")
    completed = all(m.status == ShipmentStatus.DELIVERED for m in pool.shipments)
    if completed:
        pool.status = PoolStatus.COMPLETED
        await notify(db, pool.truck.transporter_id, "Pool Completed",
                     f"All loads of {pool.pool_code} delivered. Trip complete.", "SUCCESS", "WHATSAPP")
    await db.commit()
    return {"delivered": True, "pool_completed": completed}


@router.get("/shipments/{shipment_id}/invoice")
async def invoice(shipment_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """GST invoice data for one shipment (the website prints it as a PDF)."""
    s = await _shipment(db, shipment_id)
    pool = await _pool(db, s.pool_id) if s.pool_id else None
    if user.role != UserRole.ADMIN and user.id != s.shipper_id and not (
            pool and pool.truck.transporter_id == user.id):
        raise HTTPException(403, "Not your shipment")
    shipper = await db.get(User, s.shipper_id)
    transporter = await db.get(User, pool.truck.transporter_id) if pool else None
    return {
        "invoice_number": f"PS-INV-{s.id:05d}",
        "eway_bill_number": s.eway_bill_number or _eway_bill(s),
        "date": (s.delivered_at or datetime.now(timezone.utc)).isoformat(),
        "shipment": shipment_view(s, user),
        "shipper": user_view(shipper),
        "transporter": user_view(transporter) if transporter else None,
        "truck": truck_view(pool.truck, None) if pool else None,
        "pool": {"pool_code": pool.pool_code, "corridor_name": pool.corridor_name,
                 "split_method": pool.split_method, "trip_cost": pool.total_cost,
                 "shippers": len(pool.shipments)} if pool else None,
        "amounts": invoice_numbers(s),
    }


# ------------------------------------------------------------------ trucks and pools

class PortalTruckIn(BaseModel):
    truck_type: str
    registration_number: str
    max_weight_kg: float = Field(gt=0)
    max_volume_cbm: float = Field(gt=0)
    length_cm: float = Field(default=420.0, gt=0)
    width_cm: float = Field(default=200.0, gt=0)
    height_cm: float = Field(default=200.0, gt=0)
    origin_city: str
    origin_lat: float
    origin_lng: float
    destination_city: str
    dest_lat: float
    dest_lng: float
    available_date: datetime
    rate_per_km: float = Field(default=35.0, gt=0)
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    is_return_trip: bool = False


@router.post("/trucks")
async def add_truck(body: PortalTruckIn, user: User = Depends(Transporter), db: AsyncSession = Depends(get_db)):
    """List a truck and its route. Shippers on that route see it straight away."""
    data = body.model_dump()
    data["registration_number"] = data["registration_number"].strip().upper()
    same = (await db.execute(select(Truck).where(Truck.registration_number == data["registration_number"],
                                                 Truck.is_active == True))).scalars().all()  # noqa: E712
    if any(t.transporter_id != user.id for t in same):
        raise HTTPException(400, f"{data['registration_number']} is registered to another transporter")
    if any(t.origin_city.lower() == data["origin_city"].lower()
           and t.destination_city.lower() == data["destination_city"].lower() for t in same):
        raise HTTPException(400, f"{data['registration_number']} is already listed on this route")
    t = Truck(transporter_id=user.id, is_active=True, **data)
    db.add(t)
    await db.flush()
    await notify(db, user.id, "Truck Registered",
                 f"{t.registration_number} listed for {t.origin_city} → {t.destination_city}.", "SUCCESS", "WHATSAPP")
    await db.commit()
    return {"truck_id": t.id}


class StatusIn(BaseModel):
    status: PoolStatus


@router.post("/pools/{pool_id}/status")
async def set_pool_status(pool_id: int, body: StatusIn, user: User = Depends(Transporter),
                          db: AsyncSession = Depends(get_db)):
    """
    Move a pool along: OPEN/OPTIMIZED -> LOCKED (no more bookings) -> IN_TRANSIT (truck left)
    -> COMPLETED (only once every shipment has proof of delivery).
    """
    pool = await _pool(db, pool_id)
    _own_truck(user, pool.truck)
    new, cur = body.status, pool.status
    allowed = {
        PoolStatus.LOCKED: (PoolStatus.OPEN, PoolStatus.OPTIMIZED),
        PoolStatus.IN_TRANSIT: (PoolStatus.LOCKED,),
        PoolStatus.COMPLETED: (PoolStatus.IN_TRANSIT,),
        PoolStatus.CANCELLED: (PoolStatus.OPEN, PoolStatus.OPTIMIZED, PoolStatus.LOCKED),
    }
    if cur not in allowed.get(new, ()):
        raise HTTPException(409, f"A pool can't go from {cur.value} to {new.value}")
    if new == PoolStatus.LOCKED and not pool.shipments:
        raise HTTPException(409, "Nothing booked on this truck yet")
    if new == PoolStatus.COMPLETED:
        left = [m.id for m in pool.shipments if m.status != ShipmentStatus.DELIVERED]
        if left:
            raise HTTPException(409, f"Shipments {left} still need proof of delivery (OTP + signature/photo)")
    pool.status = new
    t = pool.truck
    if new == PoolStatus.IN_TRANSIT:
        for m in pool.shipments:
            m.status = ShipmentStatus.IN_TRANSIT
        wps = get_waypoints(pool)
        for w in wps:
            if w.get("type") == "PICKUP":
                w["completed"] = True
        set_waypoints(pool, wps)
        db.add(TrackingEvent(pool_id=pool.id, status="IN_TRANSIT", location_name=t.origin_city,
                             latitude=t.origin_lat, longitude=t.origin_lng, note="Truck left with all pickups"))
    if new == PoolStatus.CANCELLED:
        for m in pool.shipments:
            m.status, m.pool_id, m.allocated_cost = ShipmentStatus.POSTED, None, None
    for m in pool.shipments:
        await notify(db, m.shipper_id, "Pool Status Updated",
                     f"{pool.pool_code or 'Your pool'} is now {new.value.replace('_', ' ').lower()}.", "INFO", "WHATSAPP")
    await db.commit()
    return {"pool_id": pool.id, "status": new.value}


class WaypointIn(BaseModel):
    completed: bool


@router.post("/pools/{pool_id}/waypoints/{index}")
async def tick_waypoint(pool_id: int, index: int, body: WaypointIn, user: User = Depends(Transporter),
                        db: AsyncSession = Depends(get_db)):
    """Driver checks in at a stop; shippers get an alert and the tracking timeline moves on."""
    pool = await _pool(db, pool_id)
    _own_truck(user, pool.truck)
    wps = get_waypoints(pool)
    if not 0 <= index < len(wps):
        raise HTTPException(404, "No such stop")
    if wps[index].get("type") == "DROP" and body.completed:
        raise HTTPException(409, "Drops are ticked by proof of delivery (OTP), not by hand")
    wps[index]["completed"] = body.completed
    set_waypoints(pool, wps)
    if body.completed:
        w = wps[index]
        db.add(TrackingEvent(pool_id=pool.id, status="AT_CHECKPOINT", location_name=w["name"],
                             latitude=w["lat"], longitude=w["lng"]))
        for m in pool.shipments:
            await notify(db, m.shipper_id, "Milestone Reached", f"Truck checked in at {w['name']}.", "INFO", "SMS")
    await db.commit()
    return {"waypoints": wps}


# ------------------------------------------------------------------ ratings and disputes

class RatingIn(BaseModel):
    shipment_id: int
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = None


@router.post("/ratings")
async def rate(body: RatingIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """
    Shipper rates the transporter (after delivery), or the transporter rates the shipper.
    One rating per shipment per person.
    """
    s = await _shipment(db, body.shipment_id)
    if s.pool_id is None:
        raise HTTPException(409, "This shipment never went on a truck")
    pool = await _pool(db, s.pool_id)
    if user.id == s.shipper_id:
        if s.status != ShipmentStatus.DELIVERED:
            raise HTTPException(409, "You can rate the transporter once the shipment is delivered")
        to_id = pool.truck.transporter_id
    elif user.id == pool.truck.transporter_id:
        to_id = s.shipper_id
    else:
        raise HTTPException(403, "Only the shipper and the transporter of this trip can rate it")
    r = Rating(pool_id=pool.id, shipment_id=s.id, from_user_id=user.id, to_user_id=to_id,
               rating=body.rating, comment=(body.comment or "").strip() or None)
    db.add(r)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "You have already rated this shipment")
    stars = [x for (x,) in (await db.execute(select(Rating.rating).where(Rating.to_user_id == to_id))).all()]
    target = await db.get(User, to_id)
    target.rating = round(sum(stars) / len(stars), 2)
    await notify(db, to_id, "New Review", f"You got a {body.rating}-star review for shipment #{s.id}.",
                 "SUCCESS", "WHATSAPP")
    await db.commit()
    return rating_view(r)


class DisputeIn(BaseModel):
    shipment_id: int
    claim_type: str
    claimed_amount: float = Field(ge=0)
    description: str = Field(min_length=3)
    photo_url: Optional[str] = None  # data URL of the evidence photo


@router.post("/disputes")
async def raise_dispute(body: DisputeIn, user: User = Depends(Shipper), db: AsyncSession = Depends(get_db)):
    s = await _shipment(db, body.shipment_id)
    _own_shipment(user, s)
    d = Dispute(pool_id=s.pool_id, shipment_id=s.id, raised_by_id=s.shipper_id, claim_type=body.claim_type,
                claimed_amount=body.claimed_amount, description=body.description, photo_url=body.photo_url,
                status="UNDER_INVESTIGATION", admin_notes="Claim received. Under review by the operations desk.")
    db.add(d)
    await db.flush()
    await notify(db, s.shipper_id, "Dispute Raised", f"Claim #{d.id} for ₹{d.claimed_amount:,.0f} sent to admin.",
                 "WARNING", "EMAIL")
    for a in (await db.execute(select(User.id).where(User.role == UserRole.ADMIN))).scalars().all():
        await notify(db, a, "New Dispute", f"Claim #{d.id} on shipment #{s.id}: {d.claim_type}.", "WARNING", "EMAIL")
    await db.commit()
    return {"dispute_id": d.id}


class DisputeDecision(BaseModel):
    status: str = Field(pattern="^(OPEN|UNDER_INVESTIGATION|APPROVED|REJECTED)$")
    admin_notes: Optional[str] = None


@router.patch("/disputes/{dispute_id}")
async def decide_dispute(dispute_id: int, body: DisputeDecision, user: User = Depends(Admin),
                         db: AsyncSession = Depends(get_db)):
    d = await db.get(Dispute, dispute_id)
    if not d:
        raise HTTPException(404, "Dispute not found")
    d.status = body.status
    if body.admin_notes:
        d.admin_notes = body.admin_notes
    await notify(db, d.raised_by_id, "Dispute Updated", f"Claim #{d.id} is now {d.status}.", "INFO", "EMAIL")
    await db.commit()
    return {"dispute_id": d.id, "status": d.status}


# ------------------------------------------------------------------ KYC / GST verification

class KycIn(BaseModel):
    document_name: str
    document: str = Field(description="The file as a data URL")
    gst_number: Optional[str] = None


GSTIN_LEN = 15


@router.post("/kyc")
async def upload_kyc(body: KycIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Upload your GST certificate (or other business ID). An admin then approves or rejects it."""
    if not body.document.startswith("data:"):
        raise HTTPException(422, "Send the file as a data URL")
    if len(body.document) > 3_000_000:
        raise HTTPException(413, "File too large (max about 2 MB)")
    gst = (body.gst_number or user.gst_number or "").strip().upper()
    if len(gst) != GSTIN_LEN or not gst.isalnum():
        raise HTTPException(422, "A GSTIN is 15 letters and digits, e.g. 29ABCDE1234F1Z5")
    user.gst_number = gst
    user.kyc_document, user.kyc_document_name = body.document, body.document_name
    user.kyc_status, user.kyc_note = "PENDING", None
    for a in (await db.execute(select(User.id).where(User.role == UserRole.ADMIN))).scalars().all():
        await notify(db, a, "KYC To Review", f"{user.company_name or user.full_name} uploaded {body.document_name}.",
                     "INFO", "EMAIL")
    await db.commit()
    return user_view(user, user)


class KycDecisionIn(BaseModel):
    approve: bool
    note: Optional[str] = None


@router.post("/users/{user_id}/kyc")
async def decide_kyc(user_id: int, body: KycDecisionIn, admin: User = Depends(Admin),
                     db: AsyncSession = Depends(get_db)):
    u = await db.get(User, user_id)
    if not u:
        raise HTTPException(404, "User not found")
    u.is_verified = body.approve
    u.kyc_status = "APPROVED" if body.approve else "REJECTED"
    u.kyc_note = body.note
    await notify(db, u.id, "KYC Approved" if body.approve else "KYC Rejected",
                 "Your business is verified. You can now book trucks." if body.approve
                 else f"Verification rejected{': ' + body.note if body.note else ''}. Upload a clearer document.",
                 "SUCCESS" if body.approve else "WARNING", "EMAIL")
    await db.commit()
    return user_view(u, admin)


# ------------------------------------------------------------------ demo reset

@router.post("/admin/reset-demo")
async def reset_demo(admin: User = Depends(Admin), db: AsyncSession = Depends(get_db)):
    """Admins only: wipe everything and load the demo data again (handy before a demo)."""
    from app.db.base import Base
    from app.services.demo_seed import seed

    await db.close()
    bind = db.bind
    async with bind.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    from sqlalchemy.ext.asyncio import AsyncSession as _S
    async with _S(bind, expire_on_commit=False) as fresh:
        await seed(fresh)
    return {"reset": True}

"""
Turn database rows into the shapes the website pages use (frontend/src/lib/mockStore.ts types),
and the small helpers that pools need for the website: a pool code, a corridor name and
the list of stops (waypoints) the truck makes.

Privacy rules applied here:
  * the delivery OTP is shown only to the shipper who owns the shipment (and admins),
    never to the transporter, since the receiver must give it to the driver;
  * KYC documents are only included for admins and the user themself.
"""
import json
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional

from app.models.pool import Pool, PoolStatus
from app.models.shipment import Shipment
from app.models.truck import Truck
from app.models.trust import Dispute, Notification, Rating
from app.models.user import User, UserRole
from app.services.route_matching import RouteMatchingService

INSURANCE_RATE = 0.0075  # 0.75 % of declared value
GST_RATE = 0.12          # 6 % CGST + 6 % SGST on freight

ACTIVE_POOL = (PoolStatus.OPEN, PoolStatus.OPTIMIZED, PoolStatus.LOCKED, PoolStatus.IN_TRANSIT)
JOINABLE_POOL = (PoolStatus.OPEN, PoolStatus.OPTIMIZED)


def _iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)  # SQLite drops the time zone
    return dt.isoformat()


def _city(address: str) -> str:
    parts = [p.strip() for p in (address or "").split(",") if p.strip()]
    return parts[-1] if parts else address


# ---------------------------------------------------------------- pool helpers

def pool_code(pool_id: int, truck: Truck) -> str:
    return f"POOL-{truck.origin_city[:3].upper()}-{truck.destination_city[:3].upper()}-{pool_id:02d}"


def corridor_name(truck: Truck) -> str:
    return f"{truck.origin_city} → {truck.destination_city}"


def build_waypoints(truck: Truck, shipments: Iterable[Shipment], old: Optional[List[Dict[str, Any]]] = None
                    ) -> List[Dict[str, Any]]:
    """
    Stops in driving order: every pickup, a highway checkpoint halfway, then every drop.
    Pickups and drops are ordered by how far along the truck's route they are.
    Stops already ticked off in `old` stay ticked.
    """
    done = {w["name"] for w in (old or []) if w.get("completed")}

    def along(lat: float, lng: float) -> float:
        return RouteMatchingService.haversine_distance(truck.origin_lat, truck.origin_lng, lat, lng)

    ships = list(shipments)
    pickups = sorted(ships, key=lambda s: along(s.origin_lat, s.origin_lng))
    drops = sorted(ships, key=lambda s: along(s.dest_lat, s.dest_lng))
    stops: List[Dict[str, Any]] = []
    for i, s in enumerate(pickups, 1):
        stops.append({"name": f"{s.origin_address} (Pickup {i})", "lat": s.origin_lat,
                      "lng": s.origin_lng, "type": "PICKUP", "shipment_id": s.id})
    stops.append({"name": f"{truck.origin_city}–{truck.destination_city} highway checkpoint",
                  "lat": round((truck.origin_lat + truck.dest_lat) / 2, 4),
                  "lng": round((truck.origin_lng + truck.dest_lng) / 2, 4), "type": "CHECKPOINT"})
    for i, s in enumerate(drops, 1):
        stops.append({"name": f"{s.destination_address} (Drop {i})", "lat": s.dest_lat,
                      "lng": s.dest_lng, "type": "DROP", "shipment_id": s.id})
    for w in stops:
        w["completed"] = w["name"] in done
    return stops


def get_waypoints(pool: Pool) -> List[Dict[str, Any]]:
    try:
        return json.loads(pool.waypoints_json) if pool.waypoints_json else []
    except (TypeError, ValueError):
        return []


def set_waypoints(pool: Pool, waypoints: List[Dict[str, Any]]) -> None:
    pool.waypoints_json = json.dumps(waypoints)


# ---------------------------------------------------------------- serializers

def user_view(u: User, viewer: Optional[User] = None) -> Dict[str, Any]:
    out = {
        "id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role.value,
        "company_name": u.company_name, "phone": u.phone, "gst_number": u.gst_number,
        "is_verified": bool(u.is_verified), "rating": round(float(u.rating or 5.0), 1),
        "kyc_status": u.kyc_status or "NOT_SUBMITTED", "kyc_document_name": u.kyc_document_name,
        "kyc_note": u.kyc_note,
    }
    if viewer is not None and (viewer.role == UserRole.ADMIN or viewer.id == u.id):
        out["kyc_document"] = u.kyc_document
    return out


def truck_view(t: Truck, active_pool: Optional[Pool]) -> Dict[str, Any]:
    return {
        "id": t.id, "transporter_id": t.transporter_id, "truck_type": t.truck_type,
        "registration_number": t.registration_number, "max_weight_kg": t.max_weight_kg,
        "max_volume_cbm": t.max_volume_cbm, "length_cm": t.length_cm, "width_cm": t.width_cm,
        "height_cm": t.height_cm, "origin_city": t.origin_city, "origin_lat": t.origin_lat,
        "origin_lng": t.origin_lng, "destination_city": t.destination_city, "dest_lat": t.dest_lat,
        "dest_lng": t.dest_lng, "available_date": _iso(t.available_date), "rate_per_km": t.rate_per_km,
        "driver_name": t.driver_name or "", "driver_phone": t.driver_phone or "",
        "booked_weight_kg": round(active_pool.current_weight_kg or 0.0, 1) if active_pool else 0.0,
        "booked_volume_cbm": round(active_pool.current_volume_cbm or 0.0, 2) if active_pool else 0.0,
        "is_active": bool(t.is_active), "is_return_trip": bool(t.is_return_trip),
    }


def shipment_view(s: Shipment, viewer: User) -> Dict[str, Any]:
    show_otp = viewer.role == UserRole.ADMIN or viewer.id == s.shipper_id
    return {
        "id": s.id, "shipper_id": s.shipper_id, "pool_id": s.pool_id, "title": s.title,
        "goods_type": s.goods_type, "weight_kg": s.weight_kg, "volume_cbm": round(s.volume_cbm or 0.0, 3),
        "length_cm": s.length_cm, "width_cm": s.width_cm, "height_cm": s.height_cm,
        "origin_address": s.origin_address, "origin_lat": s.origin_lat, "origin_lng": s.origin_lng,
        "destination_address": s.destination_address, "dest_lat": s.dest_lat, "dest_lng": s.dest_lng,
        "status": s.status.value, "allocated_cost": s.allocated_cost,
        "is_perishable": bool(s.is_perishable), "is_hazardous": bool(s.is_hazardous),
        "is_fragile": bool(s.is_fragile), "temperature_class": s.temperature_class or "ambient",
        "has_insurance": bool(s.has_insurance), "declared_value": s.declared_value or 0.0,
        "insurance_premium": round((s.declared_value or 0.0) * INSURANCE_RATE, 2) if s.has_insurance else 0.0,
        "created_at": _iso(s.created_at),
        "delivery_window_start": _iso(s.delivery_window_start),
        "delivery_window_end": _iso(s.delivery_window_end),
        # Hidden from transporters: the receiver hands it to the driver at the drop
        "delivery_otp": (s.delivery_otp or "") if show_otp else "",
        "delivered_at": _iso(s.delivered_at),
        "proof_signature": s.proof_signature, "proof_photo": s.proof_photo,
        "eway_bill_number": s.eway_bill_number,
    }


def pool_view(p: Pool, truck: Truck) -> Dict[str, Any]:
    w_pct = round(100.0 * (p.current_weight_kg or 0.0) / truck.max_weight_kg, 1) if truck.max_weight_kg else 0.0
    v_pct = round(100.0 * (p.current_volume_cbm or 0.0) / truck.max_volume_cbm, 1) if truck.max_volume_cbm else 0.0
    ids = sorted(s.id for s in p.shipments)
    return {
        "id": p.id, "truck_id": p.truck_id,
        "pool_code": p.pool_code or pool_code(p.id, truck),
        "status": p.status.value,
        "corridor_name": p.corridor_name or corridor_name(truck),
        "split_method": p.split_method or "ton_km",
        "total_distance_km": round(p.total_distance_km or 0.0, 1),
        "total_trip_cost": round(p.total_cost or 0.0, 2),
        # What the shippers pay the transporter (pay-for-space pricing: below the trip cost until full)
        "revenue": round(sum(s.allocated_cost or 0.0 for s in p.shipments), 2),
        "current_weight_kg": round(p.current_weight_kg or 0.0, 1),
        "current_volume_cbm": round(p.current_volume_cbm or 0.0, 2),
        "weight_utilization_pct": w_pct, "volume_utilization_pct": v_pct,
        "overall_utilization_pct": round(p.utilization_percentage or max(w_pct, v_pct), 1),
        "co2_saved_kg": round(p.co2_saved_kg or 0.0, 1),
        "diesel_saved_litres": round(p.diesel_saved_litres or 0.0, 1),
        "shippers_count": len({s.shipper_id for s in p.shipments}),
        "shipment_ids": ids,
        "waypoints": get_waypoints(p),
        "created_at": _iso(p.created_at),
    }


def dispute_view(d: Dispute, users: Dict[int, User], transporter_name: str) -> Dict[str, Any]:
    by = users.get(d.raised_by_id)
    return {
        "id": d.id, "pool_id": d.pool_id, "shipment_id": d.shipment_id, "raised_by_id": d.raised_by_id,
        "shipper_name": (by.company_name or by.full_name) if by else f"User {d.raised_by_id}",
        "transporter_name": transporter_name, "claim_type": d.claim_type,
        "claimed_amount": d.claimed_amount, "status": d.status, "description": d.description,
        "photo_url": d.photo_url, "created_at": _iso(d.created_at), "admin_notes": d.admin_notes,
    }


def rating_view(r: Rating) -> Dict[str, Any]:
    return {"id": r.id, "pool_id": r.pool_id, "shipment_id": r.shipment_id, "from_user_id": r.from_user_id,
            "to_user_id": r.to_user_id, "rating": r.rating, "comment": r.comment or "",
            "created_at": _iso(r.created_at)}


def notification_view(n: Notification) -> Dict[str, Any]:
    return {"id": f"n-{n.id}", "timestamp": _iso(n.created_at), "title": n.title, "message": n.message,
            "type": n.type, "channel": n.channel, "delivery_status": n.delivery_status}


def invoice_numbers(s: Shipment) -> Dict[str, float]:
    """Freight share, insurance, GST and total for one shipment's invoice."""
    freight = round(s.allocated_cost or 0.0, 2)
    insurance = round((s.declared_value or 0.0) * INSURANCE_RATE, 2) if s.has_insurance else 0.0
    cgst = round(freight * GST_RATE / 2, 2)
    sgst = round(freight * GST_RATE / 2, 2)
    return {"freight": freight, "insurance": insurance, "cgst": cgst, "sgst": sgst,
            "total": round(freight + insurance + cgst + sgst, 2)}

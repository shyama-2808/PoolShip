from collections import defaultdict
from datetime import timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.session import get_db
from app.models.pool import Pool, PoolStatus
from app.models.shipment import Shipment
from app.models.truck import Truck
from app.models.user import User, UserRole
from app.services.carbon_calculator import CarbonCalculator
from app.services.cost_splitter import CostSplitter
from app.services.route_matching import RouteMatchingService

router = APIRouter()


def _road_km(lat1, lng1, lat2, lng2) -> float:
    return RouteMatchingService.haversine_distance(lat1, lng1, lat2, lng2) * RouteMatchingService.ROAD_FACTOR


@router.get("/summary")
async def get_analytics_summary(db: AsyncSession = Depends(get_db)):
    """
    Summary metrics for the Admin and Carbon Savings dashboards (totals only, no personal data).

    money_saved_inr: for every pooled shipment, what its own truck would have cost
    (its trip km x the pool truck's rate) minus the share it actually paid.
    top_routes: corridors with the most pooled shipments. monthly: CO2 and money saved per month.
    """
    total_pools = await db.scalar(select(func.count(Pool.id))) or 0
    total_shipments = await db.scalar(select(func.count(Shipment.id)).where(Shipment.pool_id.is_not(None))) or 0
    total_trucks = await db.scalar(select(func.count(Truck.id))) or 0
    users = {r: c for r, c in (await db.execute(select(User.role, func.count(User.id)).group_by(User.role))).all()}

    co2_saved = await db.scalar(select(func.sum(Pool.co2_saved_kg))) or 0.0
    diesel_saved = await db.scalar(select(func.sum(Pool.diesel_saved_litres))) or 0.0
    avg_utilization = await db.scalar(
        select(func.avg(Pool.utilization_percentage)).where(Pool.status != PoolStatus.CANCELLED)) or 0.0

    pools = (await db.execute(select(Pool).options(selectinload(Pool.shipments), selectinload(Pool.truck))
                              .where(Pool.status != PoolStatus.CANCELLED))).scalars().all()
    routes = defaultdict(lambda: {"shipments": 0, "pools": 0, "co2_saved_kg": 0.0})
    monthly = defaultdict(lambda: {"co2_saved_kg": 0.0, "money_saved_inr": 0.0, "pools": 0})
    status_counts = defaultdict(int)
    money_saved = 0.0
    freight_value = 0.0
    for p in pools:
        status_counts[p.status.value] += 1
        key = f"{p.truck.origin_city} → {p.truck.destination_city}"
        routes[key]["pools"] += 1
        routes[key]["shipments"] += len(p.shipments)
        routes[key]["co2_saved_kg"] += p.co2_saved_kg or 0.0
        saved = 0.0
        for s in p.shipments:
            solo = CostSplitter.trip_cost(_road_km(s.origin_lat, s.origin_lng, s.dest_lat, s.dest_lng),
                                          p.truck.rate_per_km)
            saved += max(0.0, solo - (s.allocated_cost or 0.0))
            freight_value += s.allocated_cost or 0.0
        money_saved += saved
        created = p.created_at.replace(tzinfo=p.created_at.tzinfo or timezone.utc) if p.created_at else None
        month = created.strftime("%Y-%m") if created else "unknown"
        monthly[month]["co2_saved_kg"] += p.co2_saved_kg or 0.0
        monthly[month]["money_saved_inr"] += saved
        monthly[month]["pools"] += 1

    top_routes = sorted(({"route": k, **{m: round(v, 1) if isinstance(v, float) else v for m, v in d.items()}}
                         for k, d in routes.items()), key=lambda r: (-r["shipments"], r["route"]))[:5]

    return {
        "platform_metrics": {
            "total_pools": total_pools,
            "total_shipments_pooled": total_shipments,
            "active_trucks": total_trucks,
            "average_truck_utilization_pct": round(avg_utilization, 1),
            "shippers": users.get(UserRole.SHIPPER, 0),
            "transporters": users.get(UserRole.TRANSPORTER, 0),
            "pools_by_status": dict(status_counts),
            "freight_booked_inr": round(freight_value, 2),
            "money_saved_inr": round(money_saved, 2),
        },
        "top_routes": top_routes,
        "monthly": [{"month": k, **{m: round(v, 1) if isinstance(v, float) else v for m, v in d.items()}}
                    for k, d in sorted(monthly.items())],
        "environmental_impact": {
            "total_co2_saved_kg": round(co2_saved, 2),
            "total_diesel_saved_litres": round(diesel_saved, 2),
            "equivalent_trees_planted": round(co2_saved / 21.77, 1),  # ~21.77 kg CO2 absorbed per tree/year
            "emission_factors": CarbonCalculator.emission_factors(),
        }
    }

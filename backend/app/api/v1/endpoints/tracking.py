from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.db.session import get_db
from app.models.pool import Pool, PoolStatus
from app.models.tracking import TrackingEvent
from app.schemas.tracking import TrackingEventCreate, TrackingEventResponse
from app.api.deps import get_current_user, require_roles
from app.models.user import User, UserRole
from app.models.truck import Truck
from app.models.shipment import Shipment, ShipmentStatus

router = APIRouter()


@router.post("/", response_model=TrackingEventResponse, status_code=status.HTTP_201_CREATED)
async def create_tracking_event(
    event_in: TrackingEventCreate,
    user: User = Depends(require_roles(UserRole.TRANSPORTER, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db)
):
    """
    Add a tracking ping or milestone for a pool (the pool's transporter or an admin).
    IN_TRANSIT moves the pool and its shipments to in transit. DELIVERED completes the
    pool only if every shipment already has proof of delivery (see /portal/shipments/{id}/deliver).
    """
    # Verify pool exists
    res = await db.execute(select(Pool).where(Pool.id == event_in.pool_id))
    pool = res.scalars().first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool not found")
    truck = await db.get(Truck, pool.truck_id)
    if user.role != UserRole.ADMIN and truck.transporter_id != user.id:
        raise HTTPException(status_code=403, detail="This pool runs on another transporter's truck")
    ships = (await db.execute(select(Shipment).where(Shipment.pool_id == pool.id))).scalars().all()
    if event_in.status == "DELIVERED":
        left = [s.id for s in ships if s.status != ShipmentStatus.DELIVERED]
        if left:
            raise HTTPException(status_code=409,
                                detail=f"Shipments {left} still need proof of delivery (OTP + signature/photo)")

    event = TrackingEvent(
        pool_id=event_in.pool_id,
        status=event_in.status,
        location_name=event_in.location_name,
        latitude=event_in.latitude,
        longitude=event_in.longitude,
        note=event_in.note,
        proof_photo_url=event_in.proof_photo_url,
        digital_signature=event_in.digital_signature,
        delivery_otp=event_in.delivery_otp,
    )
    db.add(event)

    # Update pool status if event indicates status advancement
    if event_in.status == "IN_TRANSIT":
        pool.status = PoolStatus.IN_TRANSIT
        for s in ships:
            if s.status in (ShipmentStatus.POOLED, ShipmentStatus.MATCHED):
                s.status = ShipmentStatus.IN_TRANSIT
    elif event_in.status == "DELIVERED":
        pool.status = PoolStatus.COMPLETED

    await db.commit()
    await db.refresh(event)
    return event


@router.get("/pool/{pool_id}", response_model=List[TrackingEventResponse])
async def get_pool_tracking_timeline(pool_id: int, user: User = Depends(get_current_user),
                                     db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(TrackingEvent)
        .where(TrackingEvent.pool_id == pool_id)
        .order_by(TrackingEvent.timestamp.desc())
    )
    return result.scalars().all()


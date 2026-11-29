from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.db.session import get_db
from app.models.shipment import Shipment, ShipmentStatus
from app.schemas.shipment import ShipmentCreate, ShipmentResponse
from app.api.deps import get_current_user, require_roles, owner_id_for
from app.models.user import User, UserRole
from app.models.pool import Pool
from app.models.truck import Truck
import secrets

router = APIRouter()


@router.post("/", response_model=ShipmentResponse)
async def create_shipment(
    shipment_in: ShipmentCreate,
    shipper_id: Optional[int] = Query(default=None, description="Admins only: post for this shipper"),
    user: User = Depends(require_roles(UserRole.SHIPPER, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db)
):
    """Post a shipment as the logged-in shipper (admins may pass shipper_id)."""
    shipment = Shipment(
        shipper_id=owner_id_for(user, shipper_id, "shipments"),
        has_insurance=shipment_in.has_insurance,
        declared_value=shipment_in.declared_value,
        delivery_otp=f"{secrets.randbelow(9000) + 1000}",
        title=shipment_in.title,
        goods_type=shipment_in.goods_type,
        weight_kg=shipment_in.weight_kg,
        volume_cbm=shipment_in.volume_cbm or (
            (shipment_in.length_cm * shipment_in.width_cm * shipment_in.height_cm) / 1_000_000.0
        ),
        length_cm=shipment_in.length_cm,
        width_cm=shipment_in.width_cm,
        height_cm=shipment_in.height_cm,
        is_perishable=shipment_in.is_perishable,
        is_hazardous=shipment_in.is_hazardous,
        is_fragile=shipment_in.is_fragile,
        temperature_class=shipment_in.temperature_class or "ambient",
        origin_address=shipment_in.origin_address,
        origin_lat=shipment_in.origin_lat,
        origin_lng=shipment_in.origin_lng,
        destination_address=shipment_in.destination_address,
        dest_lat=shipment_in.dest_lat,
        dest_lng=shipment_in.dest_lng,
        delivery_window_start=shipment_in.delivery_window_start,
        delivery_window_end=shipment_in.delivery_window_end,
        status=ShipmentStatus.POSTED,
    )
    db.add(shipment)
    await db.commit()
    await db.refresh(shipment)
    return shipment


@router.get("/", response_model=List[ShipmentResponse])
async def list_shipments(
    status: Optional[ShipmentStatus] = None,
    shipper_id: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Shippers see their own shipments, transporters the ones on their trucks, admins all."""
    query = select(Shipment)
    if user.role == UserRole.SHIPPER:
        query = query.where(Shipment.shipper_id == user.id)
    elif user.role == UserRole.TRANSPORTER:
        query = (query.join(Pool, Shipment.pool_id == Pool.id).join(Truck, Pool.truck_id == Truck.id)
                 .where(Truck.transporter_id == user.id))
    if status:
        query = query.where(Shipment.status == status)
    if shipper_id:
        query = query.where(Shipment.shipper_id == shipper_id)
    
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{shipment_id}", response_model=ShipmentResponse)
async def get_shipment(shipment_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Shipment).where(Shipment.id == shipment_id))
    shipment = result.scalars().first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    if user.role == UserRole.SHIPPER and shipment.shipper_id != user.id:
        raise HTTPException(status_code=403, detail="This shipment belongs to another shipper")
    return shipment


from fastapi import APIRouter
from app.api.v1.endpoints import auth, shipments, trucks, pools, tracking, analytics, engine, recurring, portal

api_router = APIRouter()

api_router.include_router(auth.router, prefix="/auth", tags=["Authentication"])
api_router.include_router(shipments.router, prefix="/shipments", tags=["Shipments"])
api_router.include_router(trucks.router, prefix="/trucks", tags=["Trucks"])
api_router.include_router(pools.router, prefix="/pools", tags=["Pools & Consolidation"])
api_router.include_router(tracking.router, prefix="/tracking", tags=["Live Tracking"])
api_router.include_router(analytics.router, prefix="/analytics", tags=["Analytics & Carbon"])
api_router.include_router(engine.router, prefix="/engine", tags=["Logistics Engine"])
api_router.include_router(recurring.router, prefix="/recurring", tags=["Recurring Shipments"])
api_router.include_router(portal.router, prefix="/portal", tags=["Website (logged-in users)"])

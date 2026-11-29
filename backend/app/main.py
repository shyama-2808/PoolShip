from contextlib import asynccontextmanager
from fastapi import FastAPI
from sqlalchemy import text
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.api.v1.api import api_router
from app.db.base import Base
from app.db.session import engine, AsyncSessionLocal
from app.services.demo_seed import seed_if_empty
import logging

# Columns added after the first release (PostgreSQL databases made earlier need them)
_NEW_COLUMNS = [
    ("users", "kyc_document", "TEXT"), ("users", "kyc_document_name", "VARCHAR"),
    ("users", "kyc_status", "VARCHAR DEFAULT 'NOT_SUBMITTED'"), ("users", "kyc_note", "VARCHAR"),
    ("trucks", "driver_name", "VARCHAR"), ("trucks", "driver_phone", "VARCHAR"),
    ("trucks", "is_return_trip", "BOOLEAN DEFAULT FALSE"),
    ("shipments", "has_insurance", "BOOLEAN DEFAULT FALSE"), ("shipments", "declared_value", "DOUBLE PRECISION DEFAULT 0"),
    ("shipments", "delivery_otp", "VARCHAR"), ("shipments", "delivered_at", "TIMESTAMP WITH TIME ZONE"),
    ("shipments", "proof_signature", "TEXT"), ("shipments", "proof_photo", "TEXT"),
    ("shipments", "eway_bill_number", "VARCHAR"),
    ("pools", "pool_code", "VARCHAR"), ("pools", "corridor_name", "VARCHAR"), ("pools", "waypoints_json", "TEXT"),
]
import app.models  # noqa: F401  (registers all tables on Base.metadata)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Create any missing tables on startup (there are no migrations yet).
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # create_all doesn't add new columns to tables that already exist
        if conn.dialect.name == "postgresql":
            await conn.execute(text("ALTER TABLE pools ADD COLUMN IF NOT EXISTS split_method VARCHAR"))
            await conn.execute(text(
                "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS temperature_class VARCHAR DEFAULT 'ambient'"
            ))
            await conn.execute(text(
                "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS recurring_id INTEGER REFERENCES recurring_shipments(id)"
            ))
            for table, column, kind in _NEW_COLUMNS:
                await conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {kind}"))
            await conn.execute(text("ALTER TABLE users ALTER COLUMN rating TYPE DOUBLE PRECISION"))
    if settings.SEED_DEMO_DATA:
        async with AsyncSessionLocal() as db:
            if await seed_if_empty(db):
                logging.getLogger("poolship").info("Empty database: demo data loaded")
    yield


app = FastAPI(
    lifespan=lifespan,
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Peer-to-peer freight pooling platform API for small businesses and transporters.",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
)

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
    }


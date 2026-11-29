"""
Wipe the database and load the demo data again (users, trucks, shipments, pools).
Handy right before a demo. Stop the backend first if you use SQLite.

    cd backend
    python scripts/reset_demo.py

Every demo account's password is DEMO_PASSWORD from the settings (default: poolship123).
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app.models  # noqa: E402,F401  (registers the tables)
from app.core.config import settings  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import AsyncSessionLocal, engine  # noqa: E402
from app.services.demo_seed import seed  # noqa: E402


async def main() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        await seed(db)
    await engine.dispose()
    print(f"Demo data loaded into {settings.DATABASE_URL.split('@')[-1]}. Password for every account: {settings.DEMO_PASSWORD}")


if __name__ == "__main__":
    asyncio.run(main())

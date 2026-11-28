"""
Test helper: the pool, shipment and recurring endpoints need a logged-in user.
The engine tests call them as an admin (who may act for any shipper or truck);
tests/test_portal_and_auth.py checks the real login and every role rule.
"""
from app.api.deps import get_current_user
from app.main import app
from app.models.user import User, UserRole

TEST_ADMIN = User(id=10_000, email="test-admin@example.com", full_name="Test Admin", role=UserRole.ADMIN,
                  hashed_password="x", is_verified=True, rating=5.0)


def act_as_admin() -> None:
    app.dependency_overrides[get_current_user] = lambda: TEST_ADMIN

"""
Who is calling? Shared checks for the API endpoints.

Every request that reads or changes saved data sends the token from login in a header:

    Authorization: Bearer <access_token>

* get_current_user  -> the logged-in User, or 401 if the token is missing, wrong or expired
* require_roles(...) -> same, but also 403 if the user's role isn't one of those listed

The /engine/* endpoints don't use these: they only work on the data in the request
(or the built-in sample data) and save nothing, so they stay open for Postman testing.
"""
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import ALGORITHM
from app.db.session import get_db
from app.models.user import User, UserRole

# tokenUrl is the form-based login used by the "Authorize" button on /api/v1/docs
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/token", auto_error=False)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not token:
        raise _unauthorized("Not logged in. Send the header 'Authorization: Bearer <token>' (get a token from /auth/login).")
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub"))
    except (JWTError, TypeError, ValueError):
        raise _unauthorized("Token is invalid or has expired. Log in again.")

    user = (await db.execute(select(User).where(User.id == user_id))).scalars().first()
    if user is None:
        raise _unauthorized("The account for this token no longer exists.")
    return user


def require_roles(*roles: UserRole):
    """Dependency: the logged-in user, but only if their role is one of `roles`."""
    names = [r.value.lower() + "s" for r in roles]
    allowed = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]

    async def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Only {allowed} can do this. You are logged in as a {user.role.value.lower()}.",
            )
        return user

    return checker


def is_admin(user: User) -> bool:
    return user.role == UserRole.ADMIN


def owner_id_for(user: User, requested_id: Optional[int], what: str) -> int:
    """
    Which user a new record belongs to: always the caller, except an admin may
    create it for someone else by passing that user's id.
    """
    if requested_id is None or requested_id == user.id:
        return user.id
    if is_admin(user):
        return requested_id
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"You can only create {what} for yourself. Leave out the user id; it comes from your login.",
    )

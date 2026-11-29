"""
Sign up, log in and "who am I".

Roles: SHIPPER (posts shipments), TRANSPORTER (lists trucks, runs pools), ADMIN
(sees everything, verifies users). Anyone can sign up as a shipper or transporter;
signing up as an admin needs the ADMIN_SIGNUP_CODE from the backend settings.

Log in with POST /auth/login (JSON) to get a token, then send it on every other
request as the header  Authorization: Bearer <access_token>
"""
import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.security import create_access_token, get_password_hash, verify_password
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.user import Token, UserCreate, UserLogin, UserResponse, UserUpdate
from app.services.notifier import notify

router = APIRouter()


async def _find_by_email(db: AsyncSession, email: str) -> User | None:
    result = await db.execute(select(User).where(func.lower(User.email) == email.lower()))
    return result.scalars().first()


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(user_in: UserCreate, db: AsyncSession = Depends(get_db)):
    """Create an account. Then log in with POST /auth/login to get a token."""
    if user_in.role == UserRole.ADMIN:
        code = settings.ADMIN_SIGNUP_CODE
        if not code or not user_in.admin_code or not secrets.compare_digest(user_in.admin_code, code):
            raise HTTPException(status_code=403, detail="Signing up as an admin needs the correct admin_code")

    if await _find_by_email(db, user_in.email):
        raise HTTPException(status_code=400, detail="User with this email already exists")

    user = User(
        email=user_in.email.lower(),
        hashed_password=get_password_hash(user_in.password),
        full_name=user_in.full_name.strip(),
        role=user_in.role,
        company_name=user_in.company_name,
        phone=user_in.phone,
        gst_number=(user_in.gst_number or "").strip().upper() or None,
        # Admins are trusted; shippers and transporters wait for KYC/GST approval
        is_verified=user_in.role == UserRole.ADMIN,
        kyc_status="APPROVED" if user_in.role == UserRole.ADMIN else "NOT_SUBMITTED",
        rating=5.0,
    )
    db.add(user)
    await db.flush()
    await notify(db, user.id, "Account Created",
                 f"Welcome, {user.full_name}! Upload your GST certificate on your profile to get verified.",
                 "SUCCESS", "EMAIL")
    await db.commit()
    await db.refresh(user)
    return user


async def _issue_token(db: AsyncSession, email: str, password: str) -> dict:
    user = await _find_by_email(db, email)
    if not user or not verify_password(password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return {
        "access_token": create_access_token(subject=user.id, role=user.role.value),
        "token_type": "bearer",
        "role": user.role.value,
        "user_id": user.id,
        "full_name": user.full_name,
        "expires_in_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
    }


@router.post("/login", response_model=Token)
async def login(credentials: UserLogin, db: AsyncSession = Depends(get_db)):
    """Log in with email and password (JSON). Returns the token, the role and the user id."""
    return await _issue_token(db, credentials.email, credentials.password)


@router.post("/token", response_model=Token, summary="Log in (form) - used by the Authorize button on /docs")
async def login_form(form: OAuth2PasswordRequestForm = Depends(), db: AsyncSession = Depends(get_db)):
    """Same as /auth/login but takes a form, so Swagger's Authorize button works. Put the email in 'username'."""
    return await _issue_token(db, form.username, form.password)


@router.get("/me", response_model=UserResponse)
async def read_me(user: User = Depends(get_current_user)):
    """The logged-in user's profile."""
    return user


@router.patch("/me", response_model=UserResponse)
async def update_me(changes: UserUpdate, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Change your own name, company, phone or GST number. A new GST number needs verifying again."""
    data = changes.model_dump(exclude_unset=True)
    for field, value in data.items():
        if field == "full_name":
            value = (value or "").strip() or user.full_name
        if field == "gst_number":
            value = (value or "").strip().upper() or None
            if value != user.gst_number and user.role != UserRole.ADMIN:
                user.is_verified = False
                user.kyc_status = "PENDING" if user.kyc_document else "NOT_SUBMITTED"
        setattr(user, field, value)
    await db.commit()
    await db.refresh(user)
    return user

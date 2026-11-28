from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field

from app.models.user import UserRole


class UserBase(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1)
    role: UserRole = UserRole.SHIPPER
    company_name: Optional[str] = None
    phone: Optional[str] = None
    gst_number: Optional[str] = None


class UserCreate(UserBase):
    password: str = Field(min_length=6)
    # Only needed to sign up as an ADMIN (must match ADMIN_SIGNUP_CODE)
    admin_code: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    company_name: Optional[str] = None
    phone: Optional[str] = None
    gst_number: Optional[str] = None


class UserResponse(UserBase):
    id: int
    is_verified: bool
    rating: float
    kyc_status: Optional[str] = "NOT_SUBMITTED"
    kyc_document_name: Optional[str] = None
    kyc_note: Optional[str] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class KycUpload(BaseModel):
    document_name: str
    document: str = Field(description="The file as a data URL (data:application/pdf;base64,...)")


class KycDecision(BaseModel):
    approve: bool
    note: Optional[str] = None


class Token(BaseModel):
    access_token: str
    token_type: str
    role: str
    user_id: int
    full_name: Optional[str] = None
    expires_in_minutes: Optional[int] = None

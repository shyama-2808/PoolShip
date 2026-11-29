from enum import Enum
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, Text, Enum as SQLEnum
from app.db.base import Base


class UserRole(str, Enum):
    SHIPPER = "SHIPPER"
    TRANSPORTER = "TRANSPORTER"
    ADMIN = "ADMIN"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=False)
    role = Column(SQLEnum(UserRole), nullable=False, default=UserRole.SHIPPER)
    
    # Business / Trust features
    company_name = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    gst_number = Column(String, nullable=True)
    is_verified = Column(Boolean, default=False)
    # KYC: the GST certificate (or other ID) the user uploaded, as a data URL, and its review
    kyc_document = Column(Text, nullable=True)
    kyc_document_name = Column(String, nullable=True)
    kyc_status = Column(String, default="NOT_SUBMITTED")  # NOT_SUBMITTED, PENDING, APPROVED, REJECTED
    kyc_note = Column(String, nullable=True)
    # Average of the stars other users gave this user (5.0 until the first rating)
    rating = Column(Float, default=5.0)
    
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

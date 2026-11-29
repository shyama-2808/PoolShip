from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from app.db.base import Base


def _now():
    return datetime.now(timezone.utc)


class Rating(Base):
    """Stars one user gives another after a trip they shared (shipper <-> transporter)."""
    __tablename__ = "ratings"
    __table_args__ = (UniqueConstraint("shipment_id", "from_user_id", name="uq_rating_once_per_shipment"),)

    id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.id"), nullable=False)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=False)
    from_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    to_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    rating = Column(Integer, nullable=False)
    comment = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_now)


class Dispute(Base):
    """A shipper's claim (damage, delay, missing goods) that an admin resolves."""
    __tablename__ = "disputes"

    id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.id"), nullable=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=False)
    raised_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    claim_type = Column(String, nullable=False)
    claimed_amount = Column(Float, default=0.0)
    description = Column(String, nullable=False)
    photo_url = Column(Text, nullable=True)  # data URL of the evidence photo
    status = Column(String, default="UNDER_INVESTIGATION")  # OPEN, UNDER_INVESTIGATION, APPROVED, REJECTED
    admin_notes = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_now)

    shipment = relationship("Shipment")
    raised_by = relationship("User")


class Notification(Base):
    """A message for one user. Shown in the app; also handed to the SMS/WhatsApp/email sender."""
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String, nullable=False)
    message = Column(String, nullable=False)
    type = Column(String, default="INFO")       # INFO, SUCCESS, WARNING
    channel = Column(String, default="WHATSAPP")  # SMS, WHATSAPP, EMAIL
    delivery_status = Column(String, default="LOGGED")  # LOGGED (no provider set up) or SENT / FAILED
    created_at = Column(DateTime(timezone=True), default=_now)

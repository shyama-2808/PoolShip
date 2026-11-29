"""
Notifications (Feature: SMS / WhatsApp / email alerts).

Every alert is saved for the user and shown in the app's bell menu. Sending it out
for real needs a paid provider account (e.g. Twilio for SMS/WhatsApp, an SMTP
server for email). None is set up, so messages are only logged here
(delivery_status = "LOGGED"). To go live, fill in `_send_external` with the
provider's API call and set its keys in .env.
"""
import logging
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.trust import Notification

log = logging.getLogger("poolship.notify")


def _send_external(channel: str, user_id: int, title: str, message: str) -> str:
    """Hand the message to SMS / WhatsApp / email. No provider is configured, so just log it."""
    log.info("[%s -> user %s] %s: %s", channel, user_id, title, message)
    return "LOGGED"


async def notify(db: AsyncSession, user_id: Optional[int], title: str, message: str,
                 type: str = "INFO", channel: str = "WHATSAPP") -> None:
    """Save an alert for one user (the caller commits)."""
    if user_id is None:
        return
    status = _send_external(channel, user_id, title, message)
    db.add(Notification(user_id=user_id, title=title, message=message, type=type,
                        channel=channel, delivery_status=status))

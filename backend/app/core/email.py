import logging
import smtplib
from email.mime.text import MIMEText

from app.config import settings

logger = logging.getLogger(__name__)


def send_email(to: str, subject: str, html: str) -> bool:
    """Send one HTML email; False when SMTP is not configured or the server refuses it."""
    if not settings.EMAIL_CONFIGURED:
        return False
    msg = MIMEText(html, "html")
    msg["Subject"] = subject
    msg["From"] = f"{settings.EMAIL_FROM_NAME} <{settings.EMAIL_FROM}>"
    msg["To"] = to
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as smtp:
            smtp.starttls()
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            smtp.sendmail(settings.EMAIL_FROM, to, msg.as_string())
        return True
    except (OSError, smtplib.SMTPException) as exc:
        logger.error("Email %r failed: %s", subject, exc)
        return False

"""
Email notification service.

Provides ``send_notification_email()`` which should **always** be
dispatched via FastAPI ``BackgroundTasks`` — never called synchronously
from an endpoint handler.

Uses standard ``smtplib`` (with optional TLS) so no third-party email
SDK is required.  Switch to Resend / SendGrid by swapping the transport
inside ``_dispatch()``.
"""

from __future__ import annotations

import html
import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from ..core.config import settings

logger = logging.getLogger(__name__)

# ── HTML templates ─────────────────────────────────────────────────

_TEMPLATES: dict[str, str] = {
    "offer_received": """
    <html>
    <body style="font-family: 'Segoe UI', sans-serif; color: #333; max-width: 600px; margin: auto;">
        <div style="background: linear-gradient(135deg, #1a1a2e, #16213e); padding: 30px; border-radius: 8px 8px 0 0;">
            <h1 style="color: #fff; margin: 0; font-size: 24px;">🎉 Congratulations!</h1>
        </div>
        <div style="padding: 25px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
            <p>Dear <strong>{candidate_name}</strong>,</p>
            <p>We are thrilled to inform you that Recruito has extended an official offer for the
               position of <strong>{designation}</strong> in the <strong>{department}</strong> department.</p>
            <p>Please log in to your <a href="{portal_url}" style="color: #5c6bc0;">Pre-Boarding Portal</a>
               to review and accept the offer.</p>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                This is an automated message from Recruito. Do not reply directly.
            </p>
        </div>
    </body>
    </html>
    """,
    "document_rejected": """
    <html>
    <body style="font-family: 'Segoe UI', sans-serif; color: #333; max-width: 600px; margin: auto;">
        <div style="background: linear-gradient(135deg, #c0392b, #e74c3c); padding: 30px; border-radius: 8px 8px 0 0;">
            <h1 style="color: #fff; margin: 0; font-size: 24px;">⚠️ Document Review Update</h1>
        </div>
        <div style="padding: 25px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
            <p>Dear <strong>{candidate_name}</strong>,</p>
            <p>Your uploaded document (<strong>{document_type}</strong>) has been reviewed and
               unfortunately could not be verified.</p>
            <p><strong>Remarks:</strong> {hr_remarks}</p>
            <p>Please re-upload the correct document through your
               <a href="{portal_url}" style="color: #5c6bc0;">Pre-Boarding Portal</a>.</p>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                This is an automated message from Recruito. Do not reply directly.
            </p>
        </div>
    </body>
    </html>
    """,
    "probation_review_reminder": """
    <html>
    <body style="font-family: 'Segoe UI', sans-serif; color: #333; max-width: 600px; margin: auto;">
        <div style="background: linear-gradient(135deg, #2980b9, #3498db); padding: 30px; border-radius: 8px 8px 0 0;">
            <h1 style="color: #fff; margin: 0; font-size: 24px;">📋 Probation Review Reminder</h1>
        </div>
        <div style="padding: 25px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
            <p>Dear <strong>{manager_name}</strong>,</p>
            <p>This is a reminder that the probation period for
               <strong>{employee_name}</strong> (Employee ID: {employee_id}) ends on
               <strong>{end_date}</strong> — 7 days from today.</p>
            <p>Please submit your probation review through the
               <a href="{review_url}" style="color: #5c6bc0;">Recruito Dashboard</a>
               at your earliest convenience.</p>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                This is an automated message from Recruito. Do not reply directly.
            </p>
        </div>
    </body>
    </html>
    """,
}


_TEMPLATES["preboarding_welcome"] = """
    <html>
    <body style="font-family: 'Inter', 'Segoe UI', sans-serif; color: #191c1e; max-width: 600px; margin: auto;">
        <div style="background: linear-gradient(135deg, #041627, #1a2b3c); padding: 30px; border-radius: 8px 8px 0 0;">
            <h1 style="color: #fff; margin: 0; font-size: 22px;">Welcome aboard!</h1>
        </div>
        <div style="padding: 25px; background: #f7f9fb; border-radius: 0 0 8px 8px;">
            <p>Dear <strong>{candidate_name}</strong>,</p>
            <p>Thank you for accepting our offer for the <strong>{designation}</strong> role.
               Please upload your CNIC, degree and other documents in the
               <a href="{portal_url}" style="color: #006492;">Pre-Boarding Portal</a> so we can prepare your onboarding.</p>
            <p style="color: #74777d; font-size: 12px; margin-top: 30px;">
                This is an automated message from Recruito. Do not reply directly.
            </p>
        </div>
    </body>
    </html>
    """

_TEMPLATES["ats_update"] = """
    <html>
    <body style="font-family: 'Inter', 'Segoe UI', sans-serif; color: #191c1e; max-width: 600px; margin: auto;">
        <div style="background: linear-gradient(135deg, #041627, #1a2b3c); padding: 30px; border-radius: 8px 8px 0 0;">
            <h1 style="color: #fff; margin: 0; font-size: 22px;">{headline}</h1>
        </div>
        <div style="padding: 25px; background: #f7f9fb; border-radius: 0 0 8px 8px;">
            <p>Dear <strong>{candidate_name}</strong>,</p>
            {body_html}
            <p><a href="{cta_url}" style="display: inline-block; background: #006492; color: #fff; padding: 10px 18px;
                  border-radius: 999px; text-decoration: none;">{cta_label}</a></p>
            <p style="color: #74777d; font-size: 12px; margin-top: 30px;">
                This is an automated message from Recruito. Do not reply directly.
            </p>
        </div>
    </body>
    </html>
    """


_TEMPLATES["generic"] = """
    <html>
    <body style="font-family: 'Inter', 'Segoe UI', sans-serif; color: #1e293b; max-width: 600px; margin: auto;">
        <div style="background: linear-gradient(135deg, #4f46e5, #7c3aed); padding: 28px; border-radius: 10px 10px 0 0;">
            <h1 style="color: #fff; margin: 0; font-size: 20px;">{subject}</h1>
        </div>
        <div style="padding: 24px; background: #f8fafc; border-radius: 0 0 10px 10px; line-height: 1.6;">
            {body_html}
        </div>
    </body>
    </html>
    """


# ── Transport ──────────────────────────────────────────────────────

def _dispatch(to_email: str, subject: str, html_body: str) -> None:
    """Send an email via SMTP.

    Falls back gracefully if SMTP settings are not configured —
    the email is logged but not sent, preventing hard failures
    in development environments.
    """
    smtp_host = settings.smtp_host
    smtp_port = settings.smtp_port
    smtp_user = settings.smtp_user
    smtp_password = settings.smtp_password
    smtp_from = settings.smtp_from_email

    if not smtp_host or not smtp_user:
        logger.warning(
            "SMTP not configured — email to %s ('%s') was NOT sent.",
            to_email,
            subject,
        )
        return

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = smtp_from
    msg["To"] = to_email
    msg.attach(MIMEText(html_body, "html"))

    try:
        with smtplib.SMTP(smtp_host, smtp_port) as server:
            server.ehlo()
            if smtp_port != 25:
                server.starttls()
                server.ehlo()
            server.login(smtp_user, smtp_password)
            server.sendmail(smtp_from, to_email, msg.as_string())
        logger.info("Email sent to %s — subject: %s", to_email, subject)
    except Exception:
        logger.exception("Failed to send email to %s", to_email)
        raise


# ── Public API ─────────────────────────────────────────────────────

def send_notification_email(
    to_email: str,
    subject: str,
    template_name: str,
    context: dict[str, str],
) -> None:
    """Render an HTML template and send the email.

    **Must be called via ``BackgroundTasks``** — never inline in an
    endpoint handler.

    Parameters
    ----------
    to_email : str
        Recipient email address.
    subject : str
        Email subject line.
    template_name : str
        Key in ``_TEMPLATES`` (e.g. ``"offer_received"``).
    context : dict
        Placeholder values to inject into the template.
    """
    template = _TEMPLATES.get(template_name)
    if template is None:
        logger.error("Unknown email template: %s", template_name)
        return

    html_body = template.format(**context)
    _dispatch(to_email, subject, html_body)


def send_text_email(to_email: str, subject: str, body: str) -> bool:
    """Send a plain-text message in the branded wrapper.

    Returns True when handed to SMTP, False when SMTP is not configured.
    Raises if the SMTP server rejects it.
    """
    body_html = "".join(f"<p>{html.escape(p).replace(chr(10), '<br/>')}</p>" for p in body.split("\n\n") if p.strip())
    _dispatch(to_email, subject, _TEMPLATES["generic"].format(subject=html.escape(subject), body_html=body_html))
    return settings.smtp_configured

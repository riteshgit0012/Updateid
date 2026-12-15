import os
import smtplib
from email.message import EmailMessage


def _send_email(to_email: str, subject: str, body: str, link: str):
    host = os.getenv("SMTP_HOST")
    user = os.getenv("SMTP_USER")
    password = (os.getenv("SMTP_PASSWORD") or "").replace(" ", "")
    port = int(os.getenv("SMTP_PORT", "587"))

    if not host or not user:
        print(f"\n[DEV] SMTP not configured. {subject} link:\n", link, "\n")
        return

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = os.getenv("SMTP_FROM", user)
    msg["To"] = to_email
    msg.set_content(body)

    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=20) as s:
                s.login(user, password)
                s.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=20) as s:
                s.starttls()
                s.login(user, password)
                s.send_message(msg)
        print(f"[MAIL] {subject} sent to {to_email}")
    except Exception as e:
        print(f"\n[MAIL ERROR] {type(e).__name__}: {e}")
        print(f"[DEV] {subject} link (use this instead):\n", link, "\n")


def send_verification_email(to_email: str, name: str, link: str):
    _send_email(
        to_email,
        "Verify your email for Vidur Portal",
        f"Hi {name},\n\n"
        f"Click the link below to verify your email and activate your account:\n{link}\n\n"
        "This link is valid for 24 hours. If you didn't create this account, ignore this mail.",
        link,
    )


def send_reset_email(to_email: str, name: str, link: str):
    _send_email(
        to_email,
        "Reset your password for Vidur Portal",
        f"Hi {name},\n\n"
        f"Click the link below to set a new password for your account:\n{link}\n\n"
        "This link is valid for 1 hour. If you didn't request a password reset, ignore this mail.",
        link,
    )
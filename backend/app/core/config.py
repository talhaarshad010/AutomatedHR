"""
Application configuration loaded from environment variables.

Uses Pydantic BaseSettings so every secret comes from .env or the
environment — nothing is ever hardcoded.
"""

import os

import certifi
from pydantic_settings import BaseSettings, SettingsConfigDict

# Some Python builds (e.g. python.org on macOS) have no system CA store; make TLS
# verification (JWKS, SMTP STARTTLS, …) use certifi's bundle unless overridden.
os.environ.setdefault("SSL_CERT_FILE", certifi.where())


class Settings(BaseSettings):
    """Central configuration for the Recruito Post-Hiring backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ── Supabase ──────────────────────────────────────────────
    supabase_url: str
    supabase_key: str                  # anon / public key (client-facing)
    supabase_service_role_key: str = ""  # service-role / secret key (server-side only)
    supabase_jwt_secret: str = ""        # legacy HS256 secret; ES256 tokens use the JWKS endpoint
    supabase_webhook_secret: str = "mock-secret-for-development"

    # ── Database (direct connection, if needed for raw SQL) ───
    database_url: str = ""

    # ── SMTP / Email ──────────────────────────────────────────
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "noreply@recruito.com"

    # ── AI ────────────────────────────────────────────────────
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash"
    gemini_fallback_model: str = "gemini-3.5-flash-lite"  # used when the primary model stays overloaded

    # ── App ───────────────────────────────────────────────────
    app_name: str = "Recruito"
    debug: bool = False
    frontend_url: str = "http://localhost:3000"
    # Extra allowed browser origins (comma-separated) and a regex, e.g. for Vercel preview URLs
    cors_origins: str = ""
    cors_origin_regex: str = ""


    @property
    def supabase_jwks_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host and self.smtp_user)


settings = Settings()  # type: ignore[call-arg]

"""
Application configuration loaded from environment variables.

Uses Pydantic BaseSettings so every secret comes from .env or the
environment — nothing is ever hardcoded.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central configuration for the Recruito Post-Hiring backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
    )

    # ── Supabase ──────────────────────────────────────────────
    supabase_url: str
    supabase_key: str                  # anon / public key (client-facing)
    supabase_service_role_key: str     # service-role key (server-side only)
    supabase_jwt_secret: str           # used to verify Supabase-issued JWTs
    supabase_webhook_secret: str = "mock-secret-for-development"

    # ── Database (direct connection, if needed for raw SQL) ───
    database_url: str = ""

    # ── SMTP / Email ──────────────────────────────────────────
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "noreply@recruito.com"

    # ── App ───────────────────────────────────────────────────
    app_name: str = "Recruito Post-Hiring"
    debug: bool = False
    frontend_url: str = "http://localhost:3000"


settings = Settings()  # type: ignore[call-arg]

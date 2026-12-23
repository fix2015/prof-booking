from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Application
    APP_ENV: str = "development"
    APP_SECRET_KEY: str
    APP_DEBUG: bool = False
    APP_ALLOWED_ORIGINS: str = "http://localhost:5173"

    # Public web address, used for links in emails (invites, password reset)
    PUBLIC_APP_URL: str = "https://probooking.app"

    @property
    def EMAIL_CONFIGURED(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_USER)

    # Capacitor web views of the iOS / Android apps
    NATIVE_APP_ORIGINS: List[str] = ["capacitor://localhost", "https://localhost"]

    @property
    def ALLOWED_ORIGINS(self) -> List[str]:
        return [o.strip() for o in self.APP_ALLOWED_ORIGINS.split(",")] + self.NATIVE_APP_ORIGINS

    # Database
    DATABASE_URL: str

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # JWT
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # Stripe
    STRIPE_SECRET_KEY: str = ""
    STRIPE_PUBLISHABLE_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""

    # Twilio
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_NUMBER: str = ""

    # Email
    SMTP_HOST: str = "localhost"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM: str = "noreply@probooking.com"
    EMAIL_FROM_NAME: str = "NailSalon Platform"

    # Telegram Bot
    TELEGRAM_BOT_TOKEN: str = ""
    TELEGRAM_BOT_USERNAME: str = ""

    # Owner alerts on Telegram (sign-ups, payments, server errors). Separate bot from any
    # user-facing one; alerts are a no-op unless both are set.
    ALERT_TELEGRAM_BOT_TOKEN: str = ""
    ALERT_TELEGRAM_CHAT_ID: str = ""

    # Google Calendar OAuth
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "https://probooking.app/api/v1/calendar/google/callback"

    # Sign in with Apple / Google (all optional: social login reports "not configured" when unset).
    # GOOGLE_CLIENT_IDS: comma-separated web,ios,android client ids (separate from the Calendar GOOGLE_CLIENT_ID).
    # APPLE_AUDIENCES: bundle id first, then the Services ID. APPLE_SIWA_PRIVATE_KEY: .p8 PEM, newlines as \n.
    GOOGLE_CLIENT_IDS: str = ""
    APPLE_AUDIENCES: str = ""
    APPLE_TEAM_ID: str = ""
    APPLE_SIWA_KEY_ID: str = ""
    APPLE_SIWA_PRIVATE_KEY: str = ""
    APPLE_REDIRECT_URI: str = "https://probooking.app/api/v1/auth/apple/callback"
    APPLE_ANDROID_APP_SCHEME: str = "app.probooking.mobile"
    SOCIAL_TOKEN_ENCRYPTION_KEY: str = ""

    # Web Push (VAPID)
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_CLAIMS_EMAIL: str = "mailto:noreply@probooking.app"

    # AWS S3
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_S3_BUCKET: str = "gport"
    AWS_S3_REGION: str = "eu-central-1"

    @property
    def S3_BASE_URL(self) -> str:
        return f"https://{self.AWS_S3_BUCKET}.s3.{self.AWS_S3_REGION}.amazonaws.com"

    # Seed
    FIRST_ADMIN_EMAIL: str = "admin@nailsalonplatform.com"
    FIRST_ADMIN_PASSWORD: str = "admin"


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

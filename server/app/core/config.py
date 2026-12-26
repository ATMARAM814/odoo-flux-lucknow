from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[3] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "sqlite:///./firstgear.db"
    jwt_secret: str = "dev-firstgear-secret-key-2026-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expires_minutes: int = 720
    app_env: str = "development"
    timezone: str = "Asia/Kolkata"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    # Peer module integration (true = use local mock adapters, false = call real HTTP peer APIs)
    mock_peers: bool = True
    office_api_url: str = "http://localhost:8000/api/v1/office"
    operations_api_url: str = "http://localhost:8000/api/v1/operations"
    support_api_url: str = "http://localhost:8000/api/v1/support"
    upload_dir: str = "./uploads"
    theory_readiness_threshold_percent: int = 80

<<<<<<< HEAD
    # Operations scheduling & pricing rules
=======
    # Operations / Scheduling defaults (reused by app.features.operations)
>>>>>>> fa16251 (Add complete Student Portal, JWT bridge, auto trial account provisioning, and Office/Operations fixes)
    operating_start_hour: int = 6
    operating_end_hour: int = 20
    late_cancel_threshold_minutes: int = 180
    extra_lesson_price_paise: int = 45000
    refresher_lesson_price_paise: int = 70000
    practical_readiness_min_avg_rating: float = 3.5

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def office_api_base_url(self) -> str:
        return self.office_api_url.rstrip("/")

    @property
    def fleet_api_base_url(self) -> str:
        return self.support_api_url.rstrip("/")

    @property
    def notifications_api_base_url(self) -> str:
        return self.support_api_url.rstrip("/")


settings = Settings()


def get_settings() -> Settings:
    return settings

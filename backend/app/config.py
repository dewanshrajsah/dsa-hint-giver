from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

ProviderName = Literal["gemini", "anthropic", "openai"]

MAX_LEVEL = 7
PROMPT_VERSION = "v2-7level"

DEFAULT_MODELS: dict[ProviderName, tuple[str, str]] = {
    "gemini": ("gemini-3.5-flash-lite", "gemini-3.5-flash-lite"),
    "anthropic": ("claude-sonnet-4-20250514", "claude-3-5-haiku-latest"),
    "openai": ("gpt-4o", "gpt-4o-mini"),
}


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    llm_provider: ProviderName = "gemini"
    model_hint: str = ""
    model_judge: str = ""

    gemini_api_key: str = ""
    gemini_thinking: str = "off"
    anthropic_api_key: str = ""
    openai_api_key: str = ""

    cors_origins: str = ""
    sqlite_db_path: str = "./data/hints.db"

    rate_limit_hourly: str = "60/hour"
    rate_limit_daily: str = "400/day"

    def resolved_hint_model(self) -> str:
        """Return the configured hint model or the provider's default."""
        return self.model_hint.strip() or DEFAULT_MODELS[self.llm_provider][0]

    def resolved_judge_model(self) -> str:
        """Return the configured judge model or the provider's cheaper default."""
        return self.model_judge.strip() or DEFAULT_MODELS[self.llm_provider][1]

    def parsed_cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins from env."""
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Gemini thinking levels (google-genai `types.ThinkingLevel`), plus "off" to send no
# thinking configuration for a model that does not accept one.
THINKING_LEVELS = ("off", "minimal", "low", "medium", "high")


class Settings(BaseSettings):
    GEMINI_API_KEY: str
    SCENE_SERVICE_API_KEY: str
    # The owner chose Flash Lite at "high" for both paths after the live round (ADR 0026).
    GEMINI_MODEL: str = "gemini-3.1-flash-lite-image"
    # Customer edits (POST /customer-edit). "minimal" is faster (about 5 to 6 s instead of 14 to 18 s).
    GEMINI_THINKING_LEVEL: str = "high"
    # Marketing scenes (POST /marketing), published after approval.
    GEMINI_MARKETING_THINKING_LEVEL: str = "high"
    SCENE_PORT: int = 18003
    MAX_IMAGE_BYTES: int = 10 * 1024 * 1024
    MAX_PROMPT_CHARS: int = 1000
    # A customer edit becomes the custom-order photo, which Laravel caps at 2 MB (2048 KB).
    CUSTOMER_EDIT_MAX_OUTPUT_BYTES: int = 2_000_000
    LOG_LEVEL: str = "INFO"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("GEMINI_THINKING_LEVEL", "GEMINI_MARKETING_THINKING_LEVEL")
    @classmethod
    def _known_thinking_level(cls, value: str) -> str:
        level = (value or "off").strip().lower()
        if level not in THINKING_LEVELS:
            raise ValueError(f"must be one of {', '.join(THINKING_LEVELS)}")
        return level


settings = Settings()

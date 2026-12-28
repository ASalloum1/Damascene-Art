from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Gemini thinking levels (google-genai `types.ThinkingLevel`), plus "off" to send no
# thinking configuration for a model that does not accept one.
THINKING_LEVELS = ("off", "minimal", "low", "medium", "high")

# Levels each known model accepts (Gemini docs, thinking page); any other level is a
# 400 INVALID_ARGUMENT on every call. "off" sends no thinking configuration, so it is
# always allowed. Models not listed here are not checked.
MODEL_THINKING_LEVELS = {
    "gemini-3.1-flash-lite-image": ("minimal", "high"),
    "gemini-3.1-flash-image": ("minimal", "high"),
    "gemini-nano-banana-2.1": ("minimal", "medium", "high"),
    "gemini-nano-banana-3": ("minimal", "medium", "high"),
}

# Each level, and the setting that names the model it is sent to.
LEVELS_OF_MODELS = {
    "GEMINI_THINKING_LEVEL": "GEMINI_MODEL",
    "GEMINI_MARKETING_THINKING_LEVEL": "GEMINI_MODEL",
    "GEMINI_PLACE_THINKING_LEVEL": "GEMINI_PLACE_MODEL",
}


class Settings(BaseSettings):
    GEMINI_API_KEY: str
    SCENE_SERVICE_API_KEY: str
    # Customer edits without a place, and marketing scenes. The owner chose Flash Lite after the live
    # round (ADR 0026), and on 2026-12-09 moved both paths from "high" to "minimal": about 5 to 6 s per image instead of 14 to 18 s (36 s and
    # more on slow days), while each generation still holds the request open.
    GEMINI_MODEL: str = "gemini-3.1-flash-lite-image"
    # Customer edits (POST /customer-edit).
    GEMINI_THINKING_LEVEL: str = "minimal"
    # Marketing scenes (POST /marketing), published after approval.
    GEMINI_MARKETING_THINKING_LEVEL: str = "minimal"
    # A product in a photo of the customer's place (POST /customer-edit with `place`), and a product as a
    # customer wishes it (POST /product-wish): 13 to 43 s and about 0.06 USD for a picture. Flash Lite got its size, its spot or the room wrong (ADR 0026).
    GEMINI_PLACE_MODEL: str = "gemini-nano-banana-3"
    GEMINI_PLACE_THINKING_LEVEL: str = "medium"
    SCENE_PORT: int = 18003
    MAX_IMAGE_BYTES: int = 10 * 1024 * 1024
    MAX_PROMPT_CHARS: int = 1000
    # Output cap for a customer edit (ADR 0026); Laravel refuses anything above 2048 KB.
    # The custom-order form it hands off to accepts 10 MB since #203.
    CUSTOMER_EDIT_MAX_OUTPUT_BYTES: int = 2_000_000
    # How long one Gemini call may run. Keep it below Laravel's SCENE_SERVICE_TIMEOUT (180 s),
    # so a slow call ends here and is logged, not cut off by Laravel mid-generation.
    GEMINI_TIMEOUT_SECONDS: int = 170
    LOG_LEVEL: str = "INFO"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    @field_validator("GEMINI_API_KEY", "SCENE_SERVICE_API_KEY")
    @classmethod
    def _required_key(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be blank")
        return value

    @field_validator(*LEVELS_OF_MODELS)
    @classmethod
    def _known_thinking_level(cls, value: str) -> str:
        level = (value or "off").strip().lower()
        if level not in THINKING_LEVELS:
            raise ValueError(f"must be one of {', '.join(THINKING_LEVELS)}")
        return level

    @model_validator(mode="after")
    def _levels_the_model_accepts(self):
        for field, setting in LEVELS_OF_MODELS.items():
            level, model = getattr(self, field), getattr(self, setting)
            supported = MODEL_THINKING_LEVELS.get(model)
            if supported is not None and level != "off" and level not in supported:
                raise ValueError(
                    f"{field}={level} is not supported by {setting}={model}; "
                    f"use off or one of {', '.join(supported)}"
                )
        return self


settings = Settings()

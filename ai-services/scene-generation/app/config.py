from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    GEMINI_API_KEY: str
    SCENE_SERVICE_API_KEY: str
    GEMINI_MODEL: str = "gemini-3.1-flash-lite-image"
    SCENE_PORT: int = 18003
    MAX_IMAGE_BYTES: int = 10 * 1024 * 1024
    MAX_PROMPT_CHARS: int = 1000
    LOG_LEVEL: str = "INFO"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()

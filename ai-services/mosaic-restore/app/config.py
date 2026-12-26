from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    # The key shared with Laravel. The service does not start without it.
    MOSAIC_SERVICE_API_KEY: str
    # One picture may take this long; then its worker is killed and the answer is `error`.
    MOSAIC_TIME_LIMIT_SECONDS: float = Field(600, gt=0)
    # The largest picture it takes. Laravel shrinks the customer's photo before it sends it. The
    # engine's time, memory and results are measured up to this side and no further (ADR 0059).
    MOSAIC_MAX_IMAGE_BYTES: int = Field(15 * 1024 * 1024, gt=0)
    MOSAIC_MAX_IMAGE_SIDE: int = Field(1600, gt=0)
    # Finished results stay in memory for this long, and this many of them.
    MOSAIC_RESULT_SECONDS: float = Field(1800, gt=0)
    MOSAIC_MAX_RESULTS: int = Field(8, gt=0)
    # Holds one folder per job while it runs. On disk, not in /tmp, which can be a small tmpfs.
    MOSAIC_WORK_DIR: Path = BASE_DIR / ".work"
    # Pictures of stars from other boxes, for a lid whose middle is gone. They are not in the
    # repository. Without them the engine does what it can.
    MOSAIC_ORNAMENTS_DIR: Path | None = None
    LOG_LEVEL: str = "INFO"

    # hide_input_in_errors: a rejected setting is named at startup without its value.
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", extra="ignore", hide_input_in_errors=True)

    @field_validator("MOSAIC_ORNAMENTS_DIR", mode="before")
    @classmethod
    def _blank_means_none(cls, value):
        return value or None

    @field_validator("MOSAIC_SERVICE_API_KEY")
    @classmethod
    def _key_is_set(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be empty (npm run secrets:sync copies it here)")
        return value

import os
from dotenv import load_dotenv

load_dotenv()


class Settings:
    # LLM Provider (OpenAI-compatible: Gemini by default, or OpenRouter, vLLM, etc.)
    LLM_BASE_URL: str = os.getenv(
        "LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai/"
    )
    LLM_API_KEY: str = os.getenv("LLM_API_KEY", "")
    LLM_MODEL: str = os.getenv("LLM_MODEL", "gemini-3.5-flash")
    # Seconds for a translation, which Laravel's queue waits for. What a customer waits for is shorter (app/llm.py).
    LLM_TIMEOUT: float = float(os.getenv("LLM_TIMEOUT", "40"))
    # Low temperature keeps answers close to the store's facts.
    LLM_TEMPERATURE: float = float(os.getenv("LLM_TEMPERATURE", "0.3"))
    # Thinking effort sent as `reasoning_effort` (Gemini: minimal, low, medium, high).
    # `low` keeps answers within NFR-P06; empty or "default" leaves the model's own default.
    LLM_REASONING_EFFORT: str = os.getenv("LLM_REASONING_EFFORT", "low").strip().lower()

    # Embedding
    EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "intfloat/multilingual-e5-large")

    # Storage
    CHROMA_DB_PATH: str = os.getenv("CHROMA_DB_PATH", "./chroma_db")
    KB_FILE_PATH: str = os.getenv("KB_FILE_PATH", "./damascene_knowledge_base.json")

    # Server
    HOST: str = os.getenv("HOST", "127.0.0.1")
    PORT: int = int(os.getenv("PORT", "18001"))
    TOP_K: int = int(os.getenv("TOP_K", "5"))
    COLLECTION_NAME: str = "damascene_kb"

    # Shared secret with Laravel (CHATBOT_API_KEY): callers send it as X-API-Key on
    # /chat, /ingest and /search. The service refuses to start without it.
    API_KEY: str = os.getenv("API_KEY", "")
    # Comma-separated allowed CORS origins. Use "*" to allow any origin.
    CORS_ORIGINS: list[str] = [
        o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()
    ]


# Settings the service cannot work without: it refuses to start when one is empty.
REQUIRED_SETTINGS = ("LLM_API_KEY", "API_KEY")


class SettingsError(RuntimeError):
    """A required setting is missing. Names the settings, never their values."""


def require_settings(current: "Settings") -> None:
    missing = [name for name in REQUIRED_SETTINGS if not str(getattr(current, name, "")).strip()]
    if missing:
        raise SettingsError(
            f"chatbot: required settings are empty: {', '.join(missing)}. "
            "Set them in ai-services/damascene-chatbot/.env (npm run secrets:sync copies API_KEY "
            "from the shared secrets file; LLM_API_KEY is the Gemini key)."
        )


settings = Settings()

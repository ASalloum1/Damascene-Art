"""The service refuses to start without the settings it cannot work without."""

import pytest
from fastapi.testclient import TestClient

from app.config import SettingsError, settings
from app.main import create_app

SENTINEL = "sentinel-llm-key-must-not-be-printed"


def start(app):
    """Runs the app's startup and shutdown, as uvicorn does."""
    with TestClient(app):
        pass


def test_the_service_refuses_to_start_without_its_required_settings(monkeypatch):
    monkeypatch.setattr(settings, "LLM_API_KEY", "")
    monkeypatch.setattr(settings, "API_KEY", "   ")

    with pytest.raises(SettingsError) as error:
        start(create_app(warmup=False))

    message = str(error.value)
    assert "LLM_API_KEY" in message
    assert "API_KEY" in message.replace("LLM_API_KEY", "")


def test_the_error_names_the_missing_setting_and_never_a_value(monkeypatch):
    monkeypatch.setattr(settings, "LLM_API_KEY", SENTINEL)
    monkeypatch.setattr(settings, "API_KEY", "")

    with pytest.raises(SettingsError) as error:
        start(create_app(warmup=False))

    message = str(error.value)
    assert "are empty: API_KEY." in message
    assert SENTINEL not in message


def test_the_service_starts_with_its_required_settings(monkeypatch):
    monkeypatch.setattr(settings, "LLM_API_KEY", SENTINEL)
    monkeypatch.setattr(settings, "API_KEY", "a-shared-key")

    start(create_app(warmup=False))

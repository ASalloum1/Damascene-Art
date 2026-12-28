"""Shared fixtures. The settings are read at import time, so every setting the tests
rely on is set here before `app` is imported. Environment variables take precedence
over a developer's `.env`, so a local `.env` with a real key or another model cannot
change what the tests see."""
import io
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

TEST_API_KEY = "test-scene-key"
FAKE_GEMINI_KEY = "AIza-fake-gemini-key-for-tests"

os.environ["GEMINI_API_KEY"] = FAKE_GEMINI_KEY
os.environ["SCENE_SERVICE_API_KEY"] = TEST_API_KEY
os.environ["GEMINI_MODEL"] = "gemini-3.1-flash-lite-image"
os.environ["GEMINI_THINKING_LEVEL"] = "minimal"
os.environ["GEMINI_MARKETING_THINKING_LEVEL"] = "minimal"
os.environ["GEMINI_PLACE_MODEL"] = "gemini-nano-banana-3"
os.environ["GEMINI_PLACE_THINKING_LEVEL"] = "medium"
os.environ["CUSTOMER_EDIT_MAX_OUTPUT_BYTES"] = "2000000"
os.environ["MAX_IMAGE_BYTES"] = str(10 * 1024 * 1024)

from PIL import Image  # noqa: E402


def image_bytes(fmt: str = "PNG", size=(64, 48), color=(180, 140, 90)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format=fmt)
    return buffer.getvalue()


def noisy_png(size=(1400, 1400)) -> bytes:
    """A photo-like PNG far above 2 MB (random pixels do not compress)."""
    buffer = io.BytesIO()
    Image.frombytes("RGB", size, os.urandom(size[0] * size[1] * 3)).save(buffer, format="PNG")
    return buffer.getvalue()


def part(data: bytes | None = None, mime: str = "image/png", thought: bool | None = None, text: str | None = None):
    inline = SimpleNamespace(data=data, mime_type=mime) if data is not None else None
    return SimpleNamespace(inline_data=inline, thought=thought, text=text)


def response(*parts, prompt_tokens=11, output_tokens=1290):
    return SimpleNamespace(
        candidates=[SimpleNamespace(content=SimpleNamespace(parts=list(parts)))],
        usage_metadata=SimpleNamespace(prompt_token_count=prompt_tokens, candidates_token_count=output_tokens),
    )


class FakeModels:
    def __init__(self, outcome):
        self.outcome = outcome
        self.calls = []

    def generate_content(self, *, model, contents, config=None):
        self.calls.append({"model": model, "contents": contents, "config": config})
        if isinstance(self.outcome, BaseException):
            raise self.outcome
        return self.outcome


class FakeClient:
    """Stands in for `google.genai.Client` at the SDK boundary: only `models.generate_content`."""

    def __init__(self, outcome):
        self.models = FakeModels(outcome)

    @property
    def calls(self):
        return self.models.calls


@pytest.fixture
def fake_client_factory():
    return FakeClient


@pytest.fixture
def api(monkeypatch):
    """A TestClient whose Gemini client is a fake chosen by the test via `api.use(outcome)`."""
    from fastapi.testclient import TestClient

    from app import main
    from app.gemini_client import get_gemini_client

    holder = SimpleNamespace(client=FakeClient(response(part(image_bytes("JPEG"), mime="image/png"))))
    main.app.dependency_overrides[get_gemini_client] = lambda: holder.client
    test_client = TestClient(main.app, raise_server_exceptions=False)

    def use(outcome):
        holder.client = FakeClient(outcome)
        return holder.client

    test_client.use = use
    test_client.headers.update({"X-API-Key": TEST_API_KEY})
    test_client.fake = lambda: holder.client
    yield test_client
    main.app.dependency_overrides.clear()

"""A slow Gemini call: it ends at the service's deadline, and the service keeps answering."""
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from tests.conftest import TEST_API_KEY, image_bytes, part, response


class _NeverInTime(BaseHTTPRequestHandler):
    """A Gemini endpoint that takes longer than any deadline the test sets."""

    def do_POST(self):
        time.sleep(5)
        self.send_response(500)
        self.end_headers()

    def log_message(self, *args):
        pass


@pytest.fixture
def slow_gemini(monkeypatch):
    server = ThreadingHTTPServer(("127.0.0.1", 0), _NeverInTime)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", f"http://127.0.0.1:{server.server_address[1]}")
    yield
    server.shutdown()


def test_a_model_call_past_the_deadline_fails_instead_of_hanging(slow_gemini, monkeypatch):
    from app.config import settings
    from app.gemini_client import SceneGenerationError, generate_image, get_gemini_client

    monkeypatch.setattr(settings, "GEMINI_TIMEOUT_SECONDS", 1)
    get_gemini_client.cache_clear()
    try:
        started = time.monotonic()
        with pytest.raises(SceneGenerationError):
            generate_image(
                "edit", image_bytes("PNG"), "image/png",
                model=settings.GEMINI_MODEL, thinking_level="high", client=get_gemini_client(),
            )
        waited = time.monotonic() - started
    finally:
        get_gemini_client.cache_clear()

    assert waited < 3, f"the model call ran {waited:.1f} s past a 1 s deadline"


class _SlowModels:
    def __init__(self):
        self.started = threading.Event()

    def generate_content(self, *, model, contents, config=None):
        self.started.set()
        time.sleep(2)
        return response(part(image_bytes("JPEG"), mime="image/jpeg"))


def test_health_answers_while_a_generation_waits_on_the_model():
    from fastapi.testclient import TestClient

    from app import main
    from app.gemini_client import get_gemini_client

    models = _SlowModels()
    main.app.dependency_overrides[get_gemini_client] = lambda: type("SlowClient", (), {"models": models})()
    edits = []
    try:
        # One event loop serves every request, as under uvicorn.
        with TestClient(main.app) as client:
            client.headers.update({"X-API-Key": TEST_API_KEY})
            edit = threading.Thread(target=lambda: edits.append(client.post(
                "/customer-edit",
                files={"image": ("source.png", image_bytes("PNG"), "image/png")},
                data={"prompt": "edit"},
            )))
            edit.start()
            assert models.started.wait(5), "the edit never reached the model"
            started = time.monotonic()
            health = client.get("/health")
            waited = time.monotonic() - started
            edit.join()
    finally:
        main.app.dependency_overrides.clear()

    assert health.status_code == 200
    assert waited < 1, f"/health waited {waited:.1f} s behind the generation"
    assert edits[0].status_code == 200

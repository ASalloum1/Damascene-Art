"""HTTP contract of the scene service with a fake Gemini client (no network, no key)."""
import base64
import io
import time

import pytest

from google.genai import types
from PIL import Image

from tests.conftest import FAKE_GEMINI_KEY, image_bytes, noisy_png, part, response


def upload(fmt="PNG", content_type="image/png"):
    return {"image": (f"source.{fmt.lower()}", image_bytes(fmt), content_type)}


def decoded(body):
    return base64.b64decode(body["image_base64"])


# ── Model and thinking configuration ───────────────────────────────

@pytest.mark.parametrize("key", ["GEMINI_API_KEY", "SCENE_SERVICE_API_KEY"])
@pytest.mark.parametrize("empty", ["", "  "])
def test_blank_keys_stop_startup(key, empty):
    from app.config import Settings

    with pytest.raises(ValueError, match=key):
        Settings(**{key: empty}, _env_file=None)


def test_a_startup_error_does_not_print_the_keys():
    from app.config import Settings

    with pytest.raises(ValueError) as error:
        Settings(GEMINI_API_KEY="demo", SCENE_SERVICE_API_KEY="test-service-key", GEMINI_THINKING_LEVEL="medium", _env_file=None)

    assert "demo" not in str(error.value)
    assert "input_value" not in str(error.value)


def test_defaults_are_flash_lite_with_minimal_thinking_and_a_larger_model_for_a_place(monkeypatch):
    from app.config import Settings

    for name in ("GEMINI_MODEL", "GEMINI_THINKING_LEVEL", "GEMINI_MARKETING_THINKING_LEVEL", "GEMINI_PLACE_MODEL", "GEMINI_PLACE_THINKING_LEVEL"):
        monkeypatch.delenv(name, raising=False)
    defaults = Settings(GEMINI_API_KEY="k", SCENE_SERVICE_API_KEY="s", _env_file=None)

    assert defaults.GEMINI_MODEL == "gemini-3.1-flash-lite-image"
    assert defaults.GEMINI_THINKING_LEVEL == "minimal"
    assert defaults.GEMINI_MARKETING_THINKING_LEVEL == "minimal"
    assert defaults.GEMINI_PLACE_MODEL == "gemini-nano-banana-3"
    assert defaults.GEMINI_PLACE_THINKING_LEVEL == "medium"


def test_health_reports_the_active_models(api):
    assert api.get("/health").json() == {"status": "ok", "model": "gemini-3.1-flash-lite-image", "place_model": "gemini-nano-banana-3"}


def test_customer_edit_uses_minimal_thinking_and_the_configured_model(api):
    fake = api.fake()
    result = api.post("/customer-edit", files=upload(), data={"prompt": "ضع القطعة على طاولة خشبية"})

    assert result.status_code == 200
    call = fake.calls[0]
    assert call["model"] == "gemini-3.1-flash-lite-image"
    assert isinstance(call["config"], types.GenerateContentConfig)
    assert call["config"].thinking_config.thinking_level == types.ThinkingLevel.MINIMAL
    assert result.json()["model"] == "gemini-3.1-flash-lite-image"


def test_marketing_uses_minimal_thinking(api):
    fake = api.fake()
    result = api.post("/marketing", files=upload(), data={"theme_id": "old_damascus_wall"})

    assert result.status_code == 200
    assert fake.calls[0]["model"] == "gemini-3.1-flash-lite-image"
    assert fake.calls[0]["config"].thinking_config.thinking_level == types.ThinkingLevel.MINIMAL


def test_thinking_levels_and_model_come_from_the_environment(api, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "GEMINI_MODEL", "gemini-nano-banana-2.1")
    monkeypatch.setattr(settings, "GEMINI_THINKING_LEVEL", "medium")
    monkeypatch.setattr(settings, "GEMINI_MARKETING_THINKING_LEVEL", "off")
    fake = api.fake()

    api.post("/customer-edit", files=upload(), data={"prompt": "edit"})
    api.post("/marketing", files=upload(), data={"theme_id": "polished_marble"})

    assert fake.calls[0]["model"] == "gemini-nano-banana-2.1"
    assert fake.calls[0]["config"].thinking_config.thinking_level == types.ThinkingLevel.MEDIUM
    # "off" sends no thinking configuration at all, for models that reject it.
    assert fake.calls[1]["config"] is None or fake.calls[1]["config"].thinking_config is None


def test_an_unknown_thinking_level_is_rejected_at_startup():
    import pytest
    from pydantic import ValidationError

    from app.config import Settings

    with pytest.raises(ValidationError):
        Settings(GEMINI_API_KEY="k", SCENE_SERVICE_API_KEY="s", GEMINI_THINKING_LEVEL="extreme", _env_file=None)


@pytest.mark.parametrize(("setting", "model", "field", "level"), [
    ("GEMINI_MODEL", "gemini-3.1-flash-lite-image", "GEMINI_THINKING_LEVEL", "medium"),
    ("GEMINI_MODEL", "gemini-3.1-flash-lite-image", "GEMINI_MARKETING_THINKING_LEVEL", "medium"),
    ("GEMINI_MODEL", "gemini-3.1-flash-image", "GEMINI_MARKETING_THINKING_LEVEL", "low"),
    ("GEMINI_MODEL", "gemini-nano-banana-2.1", "GEMINI_THINKING_LEVEL", "low"),
    ("GEMINI_PLACE_MODEL", "gemini-nano-banana-3", "GEMINI_PLACE_THINKING_LEVEL", "low"),
    # The level of the place is there without being named: medium.
    ("GEMINI_PLACE_MODEL", "gemini-3.1-flash-lite-image", "GEMINI_PLACE_THINKING_LEVEL", None),
])
def test_a_level_the_known_model_rejects_stops_startup_with_a_clear_message(monkeypatch, setting, model, field, level):
    from pydantic import ValidationError

    from app.config import Settings

    monkeypatch.delenv(field, raising=False)
    with pytest.raises(ValidationError) as error:
        Settings(GEMINI_API_KEY="k", SCENE_SERVICE_API_KEY="s", **{setting: model}, **({field: level} if level else {}), _env_file=None)

    message = str(error.value)
    assert f"{field}={level or 'medium'}" in message and f"{setting}={model}" in message


@pytest.mark.parametrize(("model", "level"), [
    ("gemini-3.1-flash-lite-image", "minimal"),
    ("gemini-3.1-flash-lite-image", "off"),
    ("gemini-nano-banana-2.1", "medium"),
    ("gemini-future-image", "low"),
])
def test_supported_levels_and_unknown_models_start(model, level):
    from app.config import Settings

    configured = Settings(
        GEMINI_API_KEY="k", SCENE_SERVICE_API_KEY="s", GEMINI_MODEL=model,
        GEMINI_THINKING_LEVEL=level, GEMINI_MARKETING_THINKING_LEVEL=level,
        GEMINI_PLACE_MODEL=model, GEMINI_PLACE_THINKING_LEVEL=level, _env_file=None,
    )
    assert configured.GEMINI_THINKING_LEVEL == configured.GEMINI_PLACE_THINKING_LEVEL == level


# ── Output image type ───────────────────────────────────────────────

def test_image_mime_reports_the_real_jpeg_type_even_when_the_model_labels_it_png(api):
    api.use(response(part(image_bytes("JPEG"), mime="image/png")))

    body = api.post("/marketing", files=upload(), data={"theme_id": "gallery_spotlight"}).json()

    assert body["image_mime"] == "image/jpeg"
    assert Image.open(io.BytesIO(decoded(body))).format == "JPEG"


def test_image_mime_reports_png_for_png_output(api):
    api.use(response(part(image_bytes("PNG"), mime="image/png")))

    body = api.post("/marketing", files=upload(), data={"theme_id": "gallery_spotlight"}).json()

    assert body["image_mime"] == "image/png"


def test_interim_thought_images_are_skipped(api):
    final = image_bytes("JPEG", color=(10, 200, 10))
    api.use(response(
        part(image_bytes("PNG", color=(200, 0, 0)), thought=True),
        part(text="Here is your scene."),
        part(final, mime="image/jpeg"),
    ))

    body = api.post("/marketing", files=upload(), data={"theme_id": "polished_marble"}).json()

    assert decoded(body) == final


# ── Customer-edit output fits the 2 MB output cap (ADR 0026) ───────

def test_customer_edit_output_is_reencoded_below_the_output_cap(api):
    large = noisy_png()
    assert len(large) > 2 * 1024 * 1024
    api.use(response(part(large, mime="image/png")))

    body = api.post("/customer-edit", files=upload(), data={"prompt": "edit"}).json()

    out = decoded(body)
    assert len(out) <= 2_000_000
    assert body["image_mime"] == "image/jpeg"
    assert Image.open(io.BytesIO(out)).format == "JPEG"


def test_small_customer_edit_output_is_returned_unchanged(api):
    small = image_bytes("PNG")
    api.use(response(part(small, mime="image/png")))

    body = api.post("/customer-edit", files=upload(), data={"prompt": "edit"}).json()

    assert decoded(body) == small
    assert body["image_mime"] == "image/png"


# ── Validation (422) ────────────────────────────────────────────────

def test_unsupported_type_is_422(api):
    result = api.post("/marketing", files={"image": ("a.gif", b"GIF89a", "image/gif")}, data={"theme_id": "polished_marble"})
    assert result.status_code == 422


def test_oversized_image_is_422(api, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "MAX_IMAGE_BYTES", 100)
    result = api.post("/customer-edit", files=upload(), data={"prompt": "edit"})
    assert result.status_code == 422


def test_unknown_theme_is_422(api):
    assert api.post("/marketing", files=upload(), data={"theme_id": "nope"}).status_code == 422


def test_empty_prompt_is_422(api):
    assert api.post("/customer-edit", files=upload(), data={"prompt": "   "}).status_code == 422


def test_missing_api_key_is_401(api):
    result = api.post("/marketing", files=upload(), data={"theme_id": "polished_marble"}, headers={"X-API-Key": ""})
    assert result.status_code == 401


# ── Upstream failures never leak the key or the provider's text ────

@pytest.mark.parametrize("code, error", [
    (401, {}), (402, {}), (403, {}), (429, {"status": "RESOURCE_EXHAUSTED"}),
    (400, {"details": [{"reason": "API_KEY_INVALID"}]}),
    (400, {"message": "API key not valid. Please pass a valid API key."}),
    (400, {"message": "The provided API key is invalid."}),
    (400, {"message": "Your API key has expired."}),
    (400, {"status": "FAILED_PRECONDITION", "message": "Please enable billing."}),
])
@pytest.mark.parametrize("route", ["/customer-edit", "/product-wish", "/marketing"])
def test_an_outage_has_a_fixed_detail_and_no_retry(api, route, code, error):
    from google.genai import errors

    client = api.use(errors.ClientError(code, {"error": {"code": code, **error}}))
    result = api.post(route, files=upload(), data={"prompt": "edit", "theme_id": "polished_marble"})
    assert (result.status_code, result.json()) == (502, {"detail": "generation unavailable"})
    assert len(client.calls) == 1


@pytest.mark.parametrize("code", [400, 404, 500, 503])
def test_other_http_errors_still_have_their_own_detail(api, code):
    from google.genai import errors

    api.use(errors.APIError(code, {"error": {"code": code, "message": "bad model"}}))
    result = api.post("/customer-edit", files=upload(), data={"prompt": "edit"})
    assert result.json() == {"detail": "upstream model refused the request"}


def test_a_blocked_prompt_is_unbilled_but_a_safety_stop_can_cost_input_tokens(api):
    from types import SimpleNamespace

    api.use(SimpleNamespace(candidates=[], prompt_feedback=SimpleNamespace(block_reason="SAFETY")))
    result = api.post("/customer-edit", files=upload(), data={"prompt": "edit"})
    assert result.json() == {"detail": "upstream model refused the request"}
    stopped = response(part(text="blocked"))
    stopped.candidates[0].finish_reason = "SAFETY"
    api.use(stopped)
    result = api.post("/customer-edit", files=upload(), data={"prompt": "edit"})
    assert result.json() == {"detail": "upstream model error"}


def test_a_truncated_jpeg_is_not_a_picture(api):
    api.use(response(part(image_bytes("JPEG")[:-20], mime="image/jpeg")))
    result = api.post("/customer-edit", files=upload(), data={"prompt": "edit"})
    assert result.status_code == 502


@pytest.mark.parametrize("route", ["/customer-edit", "/product-wish"])
def test_time_spent_before_generation_comes_out_of_the_callers_budget(api, route):
    def ask(seconds):
        return api.post(route, files=upload(), data={"prompt": "edit"},
                        headers={"X-Scene-Deadline": str(int(time.time()) + seconds)})

    assert ask(-1).status_code == 502
    assert not api.fake().calls
    assert ask(20).status_code == 200
    assert 0 < api.fake().calls[0]["config"].http_options.timeout < 20_000


def test_provider_quota_error_is_502_without_raw_details(api):
    from google.genai import errors

    quota = errors.ClientError(429, {"error": {
        "code": 429,
        "message": f"Quota exceeded for quota metric generate_content_free_tier_requests key={FAKE_GEMINI_KEY}",
        "status": "RESOURCE_EXHAUSTED",
    }})
    api.use(quota)

    result = api.post("/customer-edit", files=upload(), data={"prompt": "edit"})

    assert result.status_code == 502
    text = result.text
    assert FAKE_GEMINI_KEY not in text
    assert "Quota" not in text and "RESOURCE_EXHAUSTED" not in text and "quota" not in text


def test_a_response_without_an_image_is_502(api):
    api.use(response(part(text="I cannot help with that.")))

    result = api.post("/marketing", files=upload(), data={"theme_id": "polished_marble"})

    assert result.status_code == 502
    assert "cannot help" not in result.text


def test_invalid_image_bytes_from_the_model_are_502(api):
    api.use(response(part(b"not an image", mime="image/png")))

    assert api.post("/marketing", files=upload(), data={"theme_id": "polished_marble"}).status_code == 502


def test_a_provider_error_is_logged_by_function_class_and_status_only(api, caplog):
    from google.genai import errors

    api.use(errors.ClientError(429, {"error": {
        "code": 429,
        "message": f"Quota exceeded for quota metric generate_content_free_tier_requests key={FAKE_GEMINI_KEY}",
        "status": "RESOURCE_EXHAUSTED",
    }}))

    with caplog.at_level("ERROR", logger="app.main"):
        api.post("/customer-edit", files=upload(), data={"prompt": "edit"})

    logged = " ".join(record.getMessage() for record in caplog.records)
    assert logged == "customer_edit: generate_image failed (ClientError, status=429)"
    assert all(record.exc_info is None for record in caplog.records)


def test_a_response_without_an_image_is_logged_without_the_model_text(api, caplog):
    api.use(response(part(text="I cannot help with that.")))

    with caplog.at_level("ERROR", logger="app.main"):
        api.post("/marketing", files=upload(), data={"theme_id": "polished_marble"})

    logged = " ".join(record.getMessage() for record in caplog.records)
    assert logged == "marketing: generate_image failed (SceneGenerationError, status=None)"


def test_importing_the_service_does_not_build_a_gemini_client():
    import os
    import subprocess
    import sys
    from pathlib import Path

    probe = (
        "from google import genai\n"
        "def refuse(**kwargs):\n"
        "    raise SystemExit(3)\n"
        "genai.Client = refuse\n"
        "import app.main\n"
    )
    service_dir = Path(__file__).resolve().parents[1]
    result = subprocess.run([sys.executable, "-c", probe], cwd=service_dir, env=dict(os.environ), capture_output=True)
    assert result.returncode == 0, result.stderr.decode()

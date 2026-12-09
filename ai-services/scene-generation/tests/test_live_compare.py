"""The live comparison helper, run against a fake client: it must refuse to overspend
before the first call and record what the lead needs for the evidence report."""
import json
import subprocess

import pytest

from scripts import live_compare
from tests.conftest import FakeClient, image_bytes, part, response


@pytest.fixture
def photos(tmp_path):
    paths = []
    for name, fmt in (("clutch.jpg", "JPEG"), ("box.png", "PNG")):
        path = tmp_path / "inputs" / name
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(image_bytes(fmt, color=(5, 5, 5)))
        paths.append(path)
    return paths


def run(argv, client):
    return live_compare.main([str(a) for a in argv], client=client)


def test_two_photos_on_both_models_make_four_generations(tmp_path, photos):
    client = FakeClient(response(part(image_bytes("JPEG"), mime="image/png")))
    out = tmp_path / "round-1"

    assert run(["--photo", photos[0], "--photo", photos[1], "--theme", "old_damascus_wall", "--output", out], client) == 0

    assert sorted(call["model"] for call in client.calls) == [
        "gemini-3.1-flash-lite-image", "gemini-3.1-flash-lite-image",
        "gemini-nano-banana-2.1", "gemini-nano-banana-2.1",
    ]
    records = json.loads((out / "results.json").read_text())
    assert len(records) == 4
    for record in records:
        assert record["theme"] == "old_damascus_wall"
        assert record["thinking_level"] == "minimal"
        assert record["latency_seconds"] >= 0
        assert record["image_mime"] == "image/jpeg"
        assert (out / record["before"]).is_file()
        assert (out / record["after"]).suffix == ".jpg"
        assert (out / record["after"]).is_file()


def test_it_refuses_more_generations_than_the_cap_before_calling_the_model(tmp_path, photos):
    client = FakeClient(response(part(image_bytes("JPEG"))))

    status = run([
        "--photo", photos[0], "--photo", photos[1], "--theme", "polished_marble",
        "--output", tmp_path / "out", "--max-generations", "3",
    ], client)

    assert status != 0
    assert client.calls == []
    assert not (tmp_path / "out").exists()


def test_a_model_can_run_without_thinking(tmp_path, photos):
    client = FakeClient(response(part(image_bytes("PNG"))))

    run([
        "--photo", photos[0], "--theme", "polished_marble", "--output", tmp_path / "out",
        "--model", "gemini-3.1-flash-lite-image:off", "--model", "gemini-nano-banana-2.1:high",
    ], client)

    configs = {call["model"]: call["config"] for call in client.calls}
    assert configs["gemini-3.1-flash-lite-image"] is None
    assert configs["gemini-nano-banana-2.1"].thinking_config.thinking_level.value == "HIGH"


def test_it_refuses_an_output_folder_inside_a_git_checkout(tmp_path, photos):
    repo = tmp_path / "repo"
    repo.mkdir()
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    client = FakeClient(response(part(image_bytes("PNG"))))

    status = run(["--photo", photos[0], "--theme", "polished_marble", "--output", repo / "evidence"], client)

    assert status != 0
    assert client.calls == []


def test_a_failed_generation_is_recorded_without_provider_text(tmp_path, photos):
    from google.genai import errors

    client = FakeClient(errors.ClientError(429, {"error": {"code": 429, "message": "Quota exceeded", "status": "RESOURCE_EXHAUSTED"}}))
    out = tmp_path / "out"

    run(["--photo", photos[0], "--theme", "polished_marble", "--output", out, "--model", "gemini-nano-banana-2.1"], client)

    record = json.loads((out / "results.json").read_text())[0]
    assert record["error"] and "Quota" not in record["error"]
    assert record["after"] is None


def test_an_unknown_theme_is_refused(tmp_path, photos):
    client = FakeClient(response(part(image_bytes("PNG"))))
    assert run(["--photo", photos[0], "--theme", "nope", "--output", tmp_path / "out"], client) != 0
    assert client.calls == []

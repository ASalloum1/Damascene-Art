"""Runs the service in this process with the stand-in worker of fake_worker.py. Nothing is
written into the checkout: every job folder is under pytest's temporary folder."""
import io
import json
import os
import sys
import time
from contextlib import contextmanager
from pathlib import Path

import pytest

SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

KEY = "test-mosaic-key"
# app.main builds the real service when it is imported; the environment wins over a developer's
# .env, so a real key on this machine never reaches the tests.
os.environ["MOSAIC_SERVICE_API_KEY"] = KEY

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

FAKE_WORKER = Path(__file__).with_name("fake_worker.py")


def picture(size=(64, 48), fmt="PNG", color=(180, 140, 90), mode="RGB", **save) -> bytes:
    buffer = io.BytesIO()
    Image.new(mode, size, color).save(buffer, format=fmt, **save)
    return buffer.getvalue()


def mask(size=(64, 48), damaged=(10, 10, 20, 20)) -> bytes:
    """A black PNG with one white rectangle: the damage."""
    image = Image.new("L", size, 0)
    if damaged:
        image.paste(255, damaged)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


class Service:
    def __init__(self, client, scenario_file, work_dir):
        self.client = client
        self.scenario_file = scenario_file
        self.work_dir = work_dir

    def scenario(self, **scenario):
        self.scenario_file.write_text(json.dumps(scenario))

    def submit(self, photo=None, damage=None, corners=None, **request):
        files = {"image": ("photo", photo if photo is not None else picture(), "application/octet-stream"),
                 "mask": ("mask.png", damage if damage is not None else mask(), "image/png")}
        data = {} if corners is None else {"corners": corners if isinstance(corners, str) else json.dumps(corners)}
        return self.client.post("/restorations", files=files, data=data, **request)

    def started(self, **request) -> str:
        answer = self.submit(**request)
        assert answer.status_code == 202, answer.text
        return answer.json()["id"]

    def finished(self, restoration: str) -> dict:
        return until(lambda: (body := self.client.get(f"/restorations/{restoration}").json())["status"] == "done" and body)

    def seen(self) -> dict:
        """What the stand-in worker was given, once it runs."""
        file = self.scenario_file.with_suffix(".seen.json")
        return until(lambda: file.exists() and json.loads(file.read_text()))

    def job_folders(self) -> list:
        return [entry.name for entry in self.work_dir.iterdir() if entry.is_dir()]


def until(condition, seconds=8):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        value = condition()
        if value:
            return value
        time.sleep(0.02)
    raise AssertionError("the condition did not hold in time")


def running(pid: int) -> bool:
    try:
        return Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return False


def as_local_caller(app, address="127.0.0.1"):
    """Starlette's TestClient calls itself "testclient"; the service looks at the address."""
    async def called(scope, receive, send):
        if scope["type"] == "http":
            scope = {**scope, "client": (address, 50000)}
        await app(scope, receive, send)
    return called


@pytest.fixture
def start(tmp_path):
    """start(**settings) runs the service; `scenario` is what its worker does from the start."""
    @contextmanager
    def run(scenario=None, headers=None, caller="127.0.0.1", **settings):
        scenario_file = tmp_path / "scenario.json"
        scenario_file.write_text(json.dumps(scenario or {}))
        settings = Settings(_env_file=None, **{"MOSAIC_WORK_DIR": tmp_path / "work", **settings})
        app = create_app(settings, worker=[sys.executable, "-I", "-B", str(FAKE_WORKER), str(scenario_file)])
        headers = {"X-API-Key": KEY} if headers is None else headers
        with TestClient(as_local_caller(app, caller), base_url="http://127.0.0.1:18004", headers=headers) as client:
            yield Service(client, scenario_file, settings.MOSAIC_WORK_DIR)
    return run


@pytest.fixture
def service(start):
    with start() as running_service:
        yield running_service

"""The service as `npm run dev` runs it: a uvicorn process that gets signals."""
import json
import os
import signal
import socket
import subprocess
import sys
from contextlib import contextmanager

import httpx
import pytest

from tests.conftest import KEY, SERVICE_DIR, Service, running, until


@contextmanager
def served(tmp_path, **scenario):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    scenario_file = tmp_path / "scenario.json"
    scenario_file.write_text(json.dumps(scenario))
    process = subprocess.Popen(
        [sys.executable, "-B", "-m", "uvicorn", "tests.served:app", "--host", "127.0.0.1", "--port", str(port)],
        cwd=SERVICE_DIR, start_new_session=True,
        env={**os.environ, "MOSAIC_WORK_DIR": str(tmp_path / "work"), "FAKE_WORKER_SCENARIO": str(scenario_file)})
    client = httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"X-API-Key": KEY}, timeout=10)

    def answers():
        try:
            return client.get("/health").status_code == 200
        except httpx.TransportError:
            assert process.poll() is None, "the service stopped"

    try:
        until(answers, seconds=20)
        yield process, Service(client, scenario_file, tmp_path / "work")
    finally:
        client.close()
        process.kill()
        process.wait()


# npm run stop and Ctrl+C reach the service's process group; the worker is not in it.
@pytest.mark.parametrize("stop", [signal.SIGTERM, signal.SIGINT])
def test_stopping_the_process_stops_the_worker_and_deletes_the_picture(tmp_path, stop):
    with served(tmp_path, sleep=60, stage=True) as (process, service):
        service.started()
        seen = service.seen()
        os.killpg(process.pid, stop)
        process.wait(timeout=8)
        assert not running(seen["pid"]) and not running(seen["stage_pid"])
        assert service.job_folders() == []


def test_after_a_kill_the_next_start_ends_the_orphans_and_deletes_the_picture(tmp_path):
    with served(tmp_path, sleep=60, stage=True) as (process, service):
        service.started()
        seen = service.seen()
        os.killpg(process.pid, signal.SIGKILL)
        process.wait(timeout=8)
        assert running(seen["pid"]) and running(seen["stage_pid"])
        assert len(service.job_folders()) == 1
    with served(tmp_path) as (_, service):
        assert not running(seen["pid"]) and not running(seen["stage_pid"])
        assert service.job_folders() == []
        assert service.finished(service.started())["code"] == "ready"


def test_a_refused_caller_with_a_large_upload_still_reads_its_refusal(tmp_path):
    with served(tmp_path) as (_, service):
        files = {"image": ("photo", b"x" * 12_000_000), "mask": ("mask.png", b"x")}
        assert service.client.post("/restorations", files=files, headers={"X-API-Key": "wrong"}).status_code == 401
        files["image"] = ("photo", b"x" * 40_000_000)
        assert service.client.post("/restorations", files=files).json() == {"code": "image_unsuitable", "detail": "too_large"}

"""How ai-services/serve_all.py treats this service: it starts it, tolerates its absence, and
offers no way to it from the gateway, which people may open to the internet."""
import importlib.util
import os
import shutil
import signal
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

from tests.conftest import SERVICE_DIR, running, until

SERVE_ALL = SERVICE_DIR.parent / "serve_all.py"
OTHERS = ("damascene-chatbot", "visual-search", "scene-generation")


def test_the_gateway_has_no_route_to_the_customers_pictures():
    spec = importlib.util.spec_from_file_location("serve_all", SERVE_ALL)
    serve_all = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(serve_all)
    client = TestClient(serve_all.app)
    for prefix in ("mosaic", "mosaic-restore"):
        assert client.get(f"/{prefix}/health").status_code == 404
        assert client.post(f"/{prefix}/restorations").status_code == 404
    assert "18004" not in client.get("/").text


def fake_service(folder, script):
    """A service folder whose interpreter writes down its process and its arguments, then runs `script`."""
    python = folder / ".venv" / "bin" / "python"
    python.parent.mkdir(parents=True)
    python.write_text(f'#!/bin/sh\necho "$$ $*" > "{folder}/started"\n{script}\n')
    python.chmod(0o755)


def started(folder):
    file = folder / "started"
    return file.exists() and file.read_text().split(maxsplit=1)


@pytest.mark.parametrize("mosaic, said", [
    (None, "mosaic-restore has no .venv"),
    ("exit 3", "mosaic-restore exited with code 3; the rest keeps running"),
    ("exec sleep 30", "starting mosaic-restore"),
])
def test_the_other_services_run_whatever_becomes_of_this_one(tmp_path, mosaic, said):
    shutil.copy(SERVE_ALL, tmp_path)
    for name in OTHERS:
        fake_service(tmp_path / name, "exec sleep 30")
    if mosaic:
        fake_service(tmp_path / "mosaic-restore", mosaic)
    output = tmp_path / "output"
    with output.open("w") as log:
        run = subprocess.Popen([sys.executable, "-B", str(tmp_path / "serve_all.py"), "--services-only"],
                               stdout=log, stderr=log, start_new_session=True)
    try:
        until(lambda: said in output.read_text())
        pids = [int(until(lambda name=name: started(tmp_path / name))[0]) for name in OTHERS]
        if mosaic:
            assert "--host 127.0.0.1 --port 18004" in until(lambda: started(tmp_path / "mosaic-restore"))[1]
        with pytest.raises(subprocess.TimeoutExpired):
            run.wait(timeout=1.5)
        assert all(running(pid) for pid in pids)
        run.send_signal(signal.SIGINT)
        run.wait(timeout=8)
        assert not any(running(pid) for pid in pids)
    finally:
        if run.poll() is None:
            os.killpg(run.pid, signal.SIGKILL)


def test_another_service_that_ends_still_stops_the_rest(tmp_path):
    shutil.copy(SERVE_ALL, tmp_path)
    for name in OTHERS:
        fake_service(tmp_path / name, "sleep 1; exit 1" if name == "visual-search" else "exec sleep 30")
    fake_service(tmp_path / "mosaic-restore", "exec sleep 30")
    run = subprocess.run([sys.executable, "-B", str(tmp_path / "serve_all.py"), "--services-only"],
                         capture_output=True, text=True, timeout=15)
    assert "stopping the rest" in run.stdout
    assert not running(int(started(tmp_path / "mosaic-restore")[0]))

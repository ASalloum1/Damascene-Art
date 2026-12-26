"""Who may talk to the service, and when it refuses to start."""
import os
import socket
import subprocess
import sys

import pytest
from pydantic import ValidationError

from app.config import Settings
from tests.conftest import KEY, SERVICE_DIR

ROUTES = [("POST", "/restorations"), ("GET", "/restorations/abc"), ("GET", "/restorations/abc/image"),
          ("DELETE", "/restorations/abc")]


def test_health_answers_without_a_key(start):
    with start(headers={}) as service:
        answer = service.client.get("/health")
    assert answer.status_code == 200
    body = answer.json()
    assert body.keys() == {"status", "version", "build", "busy"}
    assert (body["status"], body["busy"]) == ("ok", False)
    assert body["version"] and len(body["build"]) == 64


@pytest.mark.parametrize("method, path", ROUTES)
@pytest.mark.parametrize("headers", [{}, {"X-API-Key": ""}, {"X-API-Key": "wrong"}, {"X-API-Key": KEY + "x"},
                                     {"X-API-Key": "مفتاح".encode()}])
def test_every_other_route_refuses_a_missing_or_wrong_key(start, method, path, headers):
    with start(headers={}) as service:
        answer = service.client.request(method, path, headers=headers)
    assert answer.status_code == 401
    assert KEY not in answer.text


@pytest.mark.parametrize("host", ["shop.example", "192.168.1.20:18004", "127.0.0.1.shop.example", "evil@127.0.0.1", "[", ""])
def test_a_request_for_another_host_is_refused(service, host):
    for path in ("/health", "/restorations/abc"):
        assert service.client.get(path, headers={"Host": host}).status_code == 403


@pytest.mark.parametrize("host", ["localhost:18004", "127.0.0.1", "[::1]:18004", "LOCALHOST"])
def test_the_local_names_are_accepted(service, host):
    assert service.client.get("/health", headers={"Host": host}).status_code == 200


def test_a_caller_on_another_machine_is_refused_whatever_host_it_names(start):
    with start(caller="192.168.1.20") as service:
        assert service.client.get("/health").status_code == 403


@pytest.mark.parametrize("path", ["/", "/docs", "/redoc", "/openapi.json", "/static/index.html", "/example/photo.jpg"])
def test_it_serves_no_pages_and_no_files(service, path):
    assert service.client.get(path).status_code == 404


def test_no_other_site_may_read_its_answers(service):
    answer = service.client.get("/health", headers={"Origin": "http://localhost:5173"})
    assert "access-control-allow-origin" not in answer.headers
    assert answer.headers["cache-control"] == "no-store"
    assert answer.headers["x-content-type-options"] == "nosniff"


@pytest.mark.parametrize("key", [None, "", "   "])
def test_the_settings_need_a_key(monkeypatch, key):
    monkeypatch.delenv("MOSAIC_SERVICE_API_KEY")
    with pytest.raises(ValidationError, match="MOSAIC_SERVICE_API_KEY"):
        Settings(_env_file=None, **({} if key is None else {"MOSAIC_SERVICE_API_KEY": key}))


def test_the_process_exits_without_a_key_and_names_it():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    run = subprocess.run([sys.executable, "-B", "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)],
                         cwd=SERVICE_DIR, env={**os.environ, "MOSAIC_SERVICE_API_KEY": ""},
                         capture_output=True, text=True, timeout=60)
    assert run.returncode != 0
    assert "MOSAIC_SERVICE_API_KEY" in run.stderr


@pytest.mark.parametrize("scenario", [{"probe_exit": 1}, {"identity": {"build": "0" * 64}}])
def test_it_does_not_start_when_the_engine_fails_its_own_check(start, scenario):
    with pytest.raises(RuntimeError, match="engine"):
        with start(scenario):
            pass

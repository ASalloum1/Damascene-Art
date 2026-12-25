"""One restoration from its start to its answer, however the worker behaves."""
import io
import json
import os
import shutil
import signal
import subprocess
import sys
import time

import pytest
from PIL import Image

from app import restorer
from tests.conftest import picture, running, until

CORNERS = [[5, 5], [60, 4], [61, 44], [4, 45]]


def test_a_finished_restoration_gives_its_facts_and_its_picture(service):
    restoration = service.started()
    body = service.finished(restoration)
    seconds = body.pop("seconds")
    assert body == {"id": restoration, "status": "done", "code": "ready", "detail": None, "coverage": 0.93,
                    "damage_share": 0.11, "width": 64, "height": 48}
    assert 0 <= seconds < 8
    answer = service.client.get(f"/restorations/{restoration}/image")
    assert answer.status_code == 200
    assert answer.headers["content-type"] == "image/png"
    with Image.open(io.BytesIO(answer.content)) as restored:
        assert (restored.format, restored.size) == ("PNG", (64, 48))
    assert service.client.get("/health").json()["busy"] is False


@pytest.mark.parametrize("code, detail", [("corners_not_found", "geometry"), ("damage_too_large", "area_limit"),
                                          ("image_unsuitable", "quality"), ("error", "processing")])
def test_the_reason_the_worker_gives_is_passed_on_and_there_is_no_picture(service, code, detail):
    service.scenario(report={"code": code, "detail": detail, "coverage": None, "damage_share": None})
    restoration = service.started()
    body = service.finished(restoration)
    assert (body["code"], body["detail"], body["coverage"]) == (code, detail, None)
    answer = service.client.get(f"/restorations/{restoration}/image")
    assert (answer.status_code, answer.json()["code"]) == (409, code)


@pytest.mark.parametrize("report", [
    pytest.param({"code": "ready", "detail": "complete", "coverage": 1.0, "damage_share": 0.031, "width": 64, "height": 48}, id="restored"),
    pytest.param({"code": "ready", "detail": "partial", "coverage": 0.9, "damage_share": None, "width": 64, "height": 48}, id="partly"),
    pytest.param({"code": "image_unsuitable", "detail": "invalid_image", "coverage": None, "damage_share": None, "width": None, "height": None}, id="no-photo"),
    pytest.param({"code": "error", "detail": "processing", "coverage": None, "damage_share": None, "width": 64, "height": 48}, id="crashed"),
    # Damage over the whole lid: the engine divides two warped areas, which rounds to either side of 1.
    pytest.param({"code": "damage_too_large", "detail": "area_limit", "coverage": None, "damage_share": 1.0000001, "width": 64, "height": 48}, id="whole-lid"),
])
def test_every_kind_of_answer_the_worker_writes_arrives_whole(service, report):
    service.scenario(report=report)
    body = service.finished(service.started())
    assert {name: body[name] for name in report} == report


def test_nobody_is_asked_for_corners_twice(service):
    service.scenario(report={"code": "corners_not_found", "detail": "geometry"})
    body = service.finished(service.started(corners=CORNERS))
    assert (body["code"], body["detail"]) == ("image_unsuitable", "geometry")


@pytest.mark.parametrize("scenario, detail", [
    ({"exit": 3}, "worker_failed"),
    ({"no_report": True}, "invalid_report"),
    ({"raw_report": "{"}, "invalid_report"),
    ({"raw_report": "[]"}, "invalid_report"),
    ({"report": {"code": "sold_out"}}, "invalid_report"),
    ({"report": {"code": "busy"}}, "invalid_report"),
    ({"report": {"coverage": float("nan")}}, "invalid_report"),
    ({"report": {"coverage": 1.2}}, "invalid_report"),
    ({"no_picture": True}, "invalid_picture"),
    ({"restored_size": [63, 48]}, "invalid_picture"),
    ({"identity": {"build": "0" * 64}}, "engine_mismatch"),
])
def test_a_worker_that_breaks_its_interface_is_an_error(service, scenario, detail):
    service.scenario(**scenario)
    restoration = service.started()
    body = service.finished(restoration)
    assert (body["code"], body["detail"]) == ("error", detail)
    assert service.client.get(f"/restorations/{restoration}/image").status_code == 409
    assert service.job_folders() == []
    service.scenario()
    assert service.finished(service.started())["code"] == "ready"


def test_one_picture_at_a_time(service):
    service.scenario(sleep=30)
    first = service.started()
    answer = service.submit()
    assert (answer.status_code, answer.json()) == (409, {"code": "busy"})
    assert service.client.get("/health").json()["busy"] is True
    assert service.client.get(f"/restorations/{first}").json() == {"id": first, "status": "running"}
    image = service.client.get(f"/restorations/{first}/image")
    assert (image.status_code, image.json()["status"]) == (409, "running")


def test_an_unknown_restoration(service):
    for path in ("/restorations/abc", "/restorations/abc/image"):
        answer = service.client.get(path)
        assert (answer.status_code, answer.json()) == (404, {"code": "unknown"})
    assert service.client.delete("/restorations/abc").status_code == 204


def test_the_worker_works_in_its_own_private_folder_and_sees_no_secret(service, monkeypatch):
    monkeypatch.setenv("SOME_API_KEY", "a-secret")
    monkeypatch.setenv("PYTHONPATH", "/somewhere")
    service.scenario(sleep=30)
    service.started()
    seen = service.seen()
    assert seen["files"] == ["mask.png", "photo", "tmp"]
    assert seen["tempdir"] == f"{seen['job']}/tmp"
    assert (seen["mode"], oct(service.work_dir.stat().st_mode & 0o777)) == ("0o700", "0o700")
    assert seen["env"]["OMP_NUM_THREADS"] == "2"
    assert not {"MOSAIC_SERVICE_API_KEY", "SOME_API_KEY", "PYTHONPATH"} & seen["env"].keys()


def test_the_time_limit_stops_the_worker_and_everything_it_started(start):
    with start({"sleep": 60, "stage": True}, MOSAIC_TIME_LIMIT_SECONDS=1.5) as service:
        restoration = service.started()
        seen = service.seen()
        assert running(seen["pid"]) and running(seen["stage_pid"])
        body = service.finished(restoration)
        assert (body["code"], body["detail"]) == ("error", "timeout")
        assert not running(seen["pid"]) and not running(seen["stage_pid"])
        assert service.job_folders() == []
        service.scenario()
        assert service.finished(service.started())["code"] == "ready"


@pytest.mark.parametrize("scenario", [{"stage": True}, {"stage": True, "exit": 1}])
def test_nothing_the_worker_started_outlives_it(service, scenario):
    service.scenario(**scenario)
    service.finished(service.started())
    assert not running(service.seen()["stage_pid"])
    assert service.job_folders() == []


def test_delete_stops_the_worker_and_the_next_picture_can_start_at_once(service):
    service.scenario(sleep=60, stage=True)
    first = service.started()
    seen = service.seen()
    began = time.monotonic()
    assert service.client.delete(f"/restorations/{first}").status_code == 204
    service.scenario()
    second = service.started()
    assert time.monotonic() - began < 5
    assert not running(seen["pid"]) and not running(seen["stage_pid"])
    assert service.finished(second)["code"] == "ready"
    assert service.client.get(f"/restorations/{first}").status_code == 404
    assert service.job_folders() == []
    assert service.client.delete(f"/restorations/{first}").status_code == 204


def test_delete_before_the_worker_runs_is_a_delete_too(service):
    service.scenario(sleep=60)
    for _ in range(5):
        assert service.client.delete(f"/restorations/{service.started()}").status_code == 204
    assert service.job_folders() == []
    assert service.client.get("/health").json()["busy"] is False


def test_delete_drops_a_finished_result(service):
    restoration = service.started()
    service.finished(restoration)
    assert service.client.delete(f"/restorations/{restoration}").status_code == 204
    assert service.client.get(f"/restorations/{restoration}/image").status_code == 404


def test_only_the_latest_results_are_kept(start):
    with start(MOSAIC_MAX_RESULTS=2) as service:
        done = []
        for _ in range(3):
            done.append(service.started())
            service.finished(done[-1])
        assert [service.client.get(f"/restorations/{one}").status_code for one in done] == [404, 200, 200]


def test_a_result_is_forgotten_after_its_time(start):
    with start(MOSAIC_RESULT_SECONDS=0.5) as service:
        restoration = service.started()
        service.finished(restoration)
        until(lambda: service.client.get(f"/restorations/{restoration}").status_code == 404, seconds=5)


def test_stopping_the_service_stops_the_worker_and_leaves_no_picture(start):
    with start({"sleep": 60, "stage": True}) as service:
        service.started()
        seen = service.seen()
    assert not running(seen["pid"]) and not running(seen["stage_pid"])
    assert service.job_folders() == []


def test_a_start_removes_what_a_killed_service_left_behind_and_nothing_else(start, tmp_path):
    left = tmp_path / "work" / ("a" * 32)
    (left / "tmp").mkdir(parents=True)
    (left / "photo").write_bytes(picture())
    other = tmp_path / "work" / "somebody-elses-folder"
    other.mkdir()
    # Its worker runs on without a parent, and a stage of it in a process of its own.
    orphan = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"],
                              env={**os.environ, "TMPDIR": str(left / "tmp")}, start_new_session=True)
    bystander = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    try:
        with start() as service:
            assert orphan.wait(timeout=5) == -signal.SIGKILL
            assert service.job_folders() == ["somebody-elses-folder"]
            assert bystander.poll() is None
    finally:
        for process in (orphan, bystander):
            process.kill()
            process.wait()


def test_a_second_service_does_not_touch_the_first_ones_picture(start, tmp_path):
    with start({"sleep": 60}) as first:
        first.started()
        seen = first.seen()
        with pytest.raises(RuntimeError, match="already"):
            with start({"sleep": 60}):
                pass
        assert running(seen["pid"])
        assert len(first.job_folders()) == 1


def test_an_engine_file_that_changed_stops_new_work(start, tmp_path, monkeypatch):
    engine = tmp_path / "engine"
    shutil.copytree(restorer.ENGINE_DIR, engine, ignore=shutil.ignore_patterns("__pycache__"))
    monkeypatch.setattr(restorer, "ENGINE_DIR", engine)
    with start() as service:
        changed = engine / "engine2210" / "pipeline.py"
        changed.write_bytes(changed.read_bytes() + b"\n")
        answer = service.client.get("/health")
        assert (answer.status_code, answer.json()) == (503, {"status": "engine_mismatch"})
        answer = service.submit()
        assert (answer.status_code, answer.json()) == (422, {"code": "error", "detail": "engine_mismatch"})


def test_a_folder_that_could_not_be_deleted_does_not_block_the_engine_and_goes_with_the_next_job(service, monkeypatch):
    delete = shutil.rmtree
    monkeypatch.setattr(restorer.shutil, "rmtree", lambda *args, **kwargs: None)
    first = service.started()
    assert service.finished(first)["code"] == "ready"
    assert service.job_folders() == [first]
    monkeypatch.setattr(restorer.shutil, "rmtree", delete)
    assert service.finished(service.started())["code"] == "ready"
    assert service.job_folders() == []


def test_a_relative_work_folder_is_inside_the_service_folder(start, tmp_path, monkeypatch):
    monkeypatch.setattr(restorer, "BASE_DIR", tmp_path)
    with start(MOSAIC_WORK_DIR="jobs") as service:
        service.work_dir = tmp_path / "jobs"
        assert service.finished(service.started())["code"] == "ready"
        assert service.seen()["job"].startswith(f"{tmp_path}/jobs/")
        assert service.job_folders() == []

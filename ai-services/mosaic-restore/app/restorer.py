"""Runs the restoration engine: one picture at a time, each in a worker process of its own.

The worker is `python -I -B app/worker.py <jobdir>`. The job folder holds `photo`, `mask.png` and
maybe `corners.json`; the worker adds `response.json` and, for `ready`, `restored.png`. The folder
is deleted when the job ends, however it ends, and only the result stays, in memory.
"""
import fcntl
import hashlib
import importlib.util
import io
import json
import logging
import os
import re
import secrets
import shutil
import signal
import subprocess
import tempfile
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from PIL import Image
from pydantic import BaseModel, ConfigDict, Field

from app.config import BASE_DIR, Settings

logger = logging.getLogger(__name__)

ENGINE_DIR = BASE_DIR / "engine"
SELF_CHECK_SECONDS = 90
# How long to wait for killed processes to be gone. They cannot refuse, so this is never reached
# unless one hangs in the kernel.
KILL_SECONDS = 5
JOB_FOLDER = re.compile(r"[0-9a-f]{32}")
# What the engine reads of each star in the folder's index, and the picture of plain wood beside it.
STAR_FIELDS = {"file", "sha", "outline", "fold", "points"}
WOOD = "wood.png"


class Busy(Exception):
    """Another picture is being restored."""


class EngineUnavailable(RuntimeError):
    """The engine cannot run here, so the service must not start."""


class Report(BaseModel):
    """What the worker's response.json says; anything else in it is ignored."""

    model_config = ConfigDict(allow_inf_nan=False)

    code: Literal["ready", "corners_not_found", "damage_too_large", "image_unsuitable", "error"]
    detail: str | None = None
    coverage: float | None = Field(None, ge=0, le=1)
    damage_share: float | None = Field(None, ge=0)
    width: int | None = None
    height: int | None = None


def _error(detail: str) -> Report:
    return Report(code="error", detail=detail)


@dataclass
class _Job:
    id: str
    cancelled: threading.Event = field(default_factory=threading.Event)
    ended: threading.Event = field(default_factory=threading.Event)
    seconds: float = 0
    report: Report | None = None
    picture: bytes | None = None
    expiry: threading.Timer | None = None


class Restorer:
    def __init__(self, settings: Settings, worker: list[str]):
        self._settings = settings
        self._worker = worker
        self._work = BASE_DIR / settings.MOSAIC_WORK_DIR
        self._release = _load_release()
        self._lock = threading.Lock()
        self._jobs: dict[str, _Job] = {}
        self._running: _Job | None = None
        self._claim = None
        self._ornaments: Path | None = None
        self._system_tempdir = tempfile.tempdir

    # ------------------------------------------------------------------ the service's life

    def open(self) -> None:
        """Claims the work folder, clears what a killed service left in it, and checks the engine."""
        self._work.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._work.chmod(0o700)
        # uvicorn runs this before it takes the port, so without the claim a second start would
        # clear the first one's running job and only then fail.
        self._claim = open(self._work / "lock", "w")
        try:
            fcntl.flock(self._claim, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self._claim.close()
            raise EngineUnavailable(f"another mosaic-restore service already works in {self._work}") from None
        # An upload above 1 MB is spooled to a file, which belongs beside the job folders too.
        self._system_tempdir, tempfile.tempdir = tempfile.tempdir, str(self._work)
        self._clear_leftovers()
        self._check_engine()
        self._ornaments = _usable_ornaments(self._settings.MOSAIC_ORNAMENTS_DIR)

    def close(self) -> None:
        for restoration in list(self._jobs):
            self.forget(restoration)
        tempfile.tempdir = self._system_tempdir
        if self._claim:
            self._claim.close()

    def _check_engine(self) -> None:
        if not self.healthy():
            raise EngineUnavailable("the engine's files do not match engine/ACTIVE.sha256")
        try:
            printed = subprocess.run(
                [*self._worker, "--probe"], cwd=self._work, env=_worker_environment(self._work),
                stdout=subprocess.PIPE, timeout=SELF_CHECK_SECONDS, check=True,
            ).stdout
            matches = self._release.matches(json.loads(printed))
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            raise EngineUnavailable(f"the engine failed its self-check ({type(error).__name__})") from error
        if not matches:
            raise EngineUnavailable("the engine's worker reports another release than engine/active.py")

    def _clear_leftovers(self) -> None:
        for folder in self._work.iterdir():
            if folder.is_dir() and JOB_FOLDER.fullmatch(folder.name):
                logger.warning("_clear_leftovers: removing job %s, which was left behind", folder.name)
                _kill_processes_of(folder)
                _remove(folder)

    # ------------------------------------------------------------------ what the routes ask

    @property
    def busy(self) -> bool:
        return self._running is not None

    def identity(self) -> dict:
        return self._release.identity()

    def healthy(self) -> bool:
        """Whether every engine file still matches the manifest."""
        try:
            self._release.verify_release()
        except self._release.ReleaseError as error:
            logger.error("healthy: %s", error)
            return False
        return True

    def start(self, photo: bytes, mask: bytes, corners: list | None) -> str:
        job = _Job(secrets.token_hex(16))
        with self._lock:
            if self._running is not None:
                raise Busy
            self._running = self._jobs[job.id] = job
            finished = [one for one in self._jobs.values() if one.report]
            too_many = finished[:max(0, len(finished) - self._settings.MOSAIC_MAX_RESULTS + 1)]
        for one in too_many:
            self.forget(one.id)
        try:
            threading.Thread(target=self._run, args=(job, photo, mask, corners), name=f"restoration-{job.id}").start()
        except RuntimeError:  # The system has no thread left to give.
            self._end(job, _error("no_thread"), None)
        return job.id

    def status(self, restoration: str) -> dict | None:
        """The answer of GET /restorations/{id}, or None for one the service does not know."""
        with self._lock:
            job = self._jobs.get(restoration)
            if job is None:
                return None
            if job.report is None:
                return {"id": job.id, "status": "running"}
            return {"id": job.id, "status": "done", **job.report.model_dump(), "seconds": job.seconds}

    def picture(self, restoration: str) -> bytes | None:
        with self._lock:
            job = self._jobs.get(restoration)
            return job.picture if job else None

    def forget(self, restoration: str) -> None:
        """Drops a restoration. When it still runs, this returns once the engine is free."""
        with self._lock:
            job = self._jobs.pop(restoration, None)
        if job is None:
            return
        job.cancelled.set()
        if job.expiry:
            job.expiry.cancel()
        if not job.ended.wait(2 * KILL_SECONDS):
            logger.error("forget: job %s has not ended", job.id)

    # ------------------------------------------------------------------ one job

    def _run(self, job: _Job, photo: bytes, mask: bytes, corners: list | None) -> None:
        folder = self._work / job.id
        began = time.monotonic()
        report, picture = _error("service_failed"), None
        try:
            self._clear_leftovers()
            _fill(folder, photo, mask, corners)
            report, picture = self._restore(job, folder, corners is not None)
        except Exception:
            logger.exception("_run: job %s failed", job.id)
        finally:
            _remove(folder)
            job.seconds = round(time.monotonic() - began, 1)
            logger.info("_run: job %s ended with %s (%s) after %s s%s", job.id, report.code, report.detail, job.seconds,
                        ", deleted by the caller" if job.cancelled.is_set() else "")
            self._end(job, report, picture)

    def _end(self, job: _Job, report: Report, picture: bytes | None) -> None:
        with self._lock:
            job.report, job.picture = report, picture
            self._running = None
            # A deleted job is no longer listed, so nothing of it is kept.
            if job.id in self._jobs:
                job.expiry = threading.Timer(self._settings.MOSAIC_RESULT_SECONDS, self.forget, [job.id])
                job.expiry.daemon = True
                job.expiry.start()
        job.ended.set()

    def _restore(self, job: _Job, folder: Path, had_corners: bool) -> tuple[Report, bytes | None]:
        # Checked again for every picture, like the engine's files.
        ornaments = self._ornaments and _usable_ornaments(self._ornaments)
        # A session of its own, so its process group holds the worker and every stage it starts.
        # It leaves the launcher's group with that, so close() and _clear_leftovers() stop it.
        worker = subprocess.Popen(
            [*self._worker, str(folder)], cwd=folder, env=_worker_environment(folder / "tmp", ornaments),
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, start_new_session=True,
        )
        deadline = time.monotonic() + self._settings.MOSAIC_TIME_LIMIT_SECONDS
        try:
            while worker.poll() is None:
                if job.cancelled.wait(0.05):
                    return _error("cancelled"), None
                if time.monotonic() > deadline:
                    return _error("timeout"), None
        finally:
            _kill_group(worker)
        if worker.returncode:
            logger.error("_restore: the worker of job %s exited with code %s", job.id, worker.returncode)
            return _error("worker_failed"), None
        return self._read_answer(folder, had_corners)

    def _read_answer(self, folder: Path, had_corners: bool) -> tuple[Report, bytes | None]:
        try:
            answer = json.loads((folder / "response.json").read_text())
            report = Report.model_validate(answer)
        except (OSError, ValueError) as error:
            logger.error("_read_answer: unusable response.json (%s)", type(error).__name__)
            return _error("invalid_report"), None
        if not (self._release.matches(answer) and self.healthy()):
            return _error("engine_mismatch"), None
        # The customer gave the corners already, so they are never asked for again.
        if report.code == "corners_not_found" and had_corners:
            report.code = "image_unsuitable"
        if report.code != "ready":
            return report, None
        picture = _read_picture(folder)
        return (report, picture) if picture else (_error("invalid_picture"), None)


def _load_release():
    """engine/active.py names the engine's release and checks its files. It is loaded by path,
    so the engine's many top-level modules stay off this process's import path."""
    spec = importlib.util.spec_from_file_location("mosaic_engine_release", ENGINE_DIR / "active.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _usable_ornaments(folder: Path | None) -> Path | None:
    """The folder of stars, when its index and every picture in it are there and unchanged. Else
    None, with one line in the log: the service works without them."""
    problem = "is not set"
    if folder:
        folder = BASE_DIR / folder
        try:
            units = json.loads((folder / "index.json").read_text())
            whole = [STAR_FIELDS <= unit.keys()
                     and hashlib.sha256((folder / unit["file"]).read_bytes()).hexdigest() == unit["sha"]
                     for unit in units]
            if not (folder / WOOD).is_file():
                problem = f"has no {WOOD}"
            elif whole and all(whole):
                return folder
            else:
                problem = f"has {whole.count(True)} usable stars of {len(whole)}"
        except (OSError, ValueError, AttributeError, TypeError) as error:
            problem = f"cannot be read ({type(error).__name__})"
    logger.warning("_usable_ornaments: MOSAIC_ORNAMENTS_DIR %s, so a lost middle gets no star", problem)
    return None


def _worker_environment(temporary: Path, ornaments: Path | None = None) -> dict[str, str]:
    """What the worker sees: enough to run Python, and of the service's settings only the folder
    of stars, when there is one."""
    kept = {name: os.environ[name] for name in ("PATH", "HOME", "LANG", "LC_ALL") if name in os.environ}
    # Two threads, so a restoration leaves the machine's other cores to the rest of the store.
    limits = {"OMP_NUM_THREADS": "2", "OPENBLAS_NUM_THREADS": "1", "VECLIB_MAXIMUM_THREADS": "1"}
    python = {"PYTHONNOUSERSITE": "1", "PYTHONDONTWRITEBYTECODE": "1"}
    stars = {"MOSAIC_ORNAMENTS_DIR": str(ornaments)} if ornaments else {}
    return {**kept, **limits, **python, **stars, "TMPDIR": str(temporary)}


def _fill(folder: Path, photo: bytes, mask: bytes, corners: list | None) -> None:
    folder.mkdir(mode=0o700)
    (folder / "tmp").mkdir()
    (folder / "photo").write_bytes(photo)
    (folder / "mask.png").write_bytes(mask)
    if corners is not None:
        (folder / "corners.json").write_text(json.dumps(corners))


def _read_picture(folder: Path) -> bytes | None:
    """The restored PNG, when it is a whole picture of the photo's size."""
    try:
        picture = (folder / "restored.png").read_bytes()
        with Image.open(io.BytesIO(picture), formats=("PNG",)) as restored, Image.open(folder / "photo") as photo:
            restored.load()
            same_size = restored.size == photo.size
    except Exception as error:  # Pillow's decoders raise almost anything on a broken file.
        logger.error("_read_picture: unusable restored.png (%s)", type(error).__name__)
        return None
    return picture if same_size else None


def _kill_group(worker: subprocess.Popen) -> None:
    """Ends the worker and every process it started, also those that outlive it, and returns when
    they are gone, so nothing writes into the folder that is deleted next."""
    deadline = time.monotonic() + KILL_SECONDS
    while time.monotonic() < deadline:
        try:
            os.killpg(worker.pid, signal.SIGKILL)
        except ProcessLookupError:
            break
        worker.poll()
        time.sleep(0.01)
    else:
        logger.error("_kill_group: processes of worker %s are still there", worker.pid)
    worker.wait(KILL_SECONDS)


def _kill_processes_of(folder: Path) -> None:
    """Ends the processes a killed service left working in a job folder, which they carry as their
    TMPDIR. Linux only: elsewhere such a worker runs until it finishes."""
    marker = f"TMPDIR={folder / 'tmp'}".encode()
    for process in Path("/proc").glob("[0-9]*"):
        try:
            if marker in (process / "environ").read_bytes().split(b"\0"):
                os.kill(int(process.name), signal.SIGKILL)
        except OSError:
            continue  # It has ended, or it is another user's.


def _remove(folder: Path) -> None:
    """Never raises, so a folder that stays cannot keep the engine busy. The next job and the next
    start try again."""
    for _ in range(3):
        shutil.rmtree(folder, ignore_errors=True)
        if not folder.exists():
            return
        time.sleep(0.1)
    logger.error("_remove: job folder %s could not be deleted", folder.name)

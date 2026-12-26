"""`uvicorn tests.served:app`: the service as its own process, with the stand-in worker."""
import os
import sys
from pathlib import Path

from app.config import Settings
from app.main import create_app

FAKE_WORKER = Path(__file__).with_name("fake_worker.py")
app = create_app(Settings(_env_file=None), worker=[sys.executable, "-I", "-B", str(FAKE_WORKER), os.environ["FAKE_WORKER_SCENARIO"]])

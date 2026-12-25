"""Conservative junction fusion with an inward-only boundary correction."""

import json
from pathlib import Path

CONFIG = json.loads(Path(__file__).with_name("config.json").read_text())

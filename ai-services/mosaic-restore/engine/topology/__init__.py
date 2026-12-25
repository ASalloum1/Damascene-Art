"""Over-under order recovery on interlaced mosaic lids."""

import json
from pathlib import Path

CONFIG = json.loads(Path(__file__).with_name("config.json").read_text())

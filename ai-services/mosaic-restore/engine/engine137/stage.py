"""Re-run the unchanged restoration stack, with the qualified plane in scope."""

from engine136.core import restore
from auto_face import _lid_session, detect
import cv2 as cv
from pathlib import Path
import json


def base(image, mask_file, **options):
    from engine139.context import initial

    token = _lid_session.set(initial(image, mask_file))
    try:
        path, r = restore(image, mask_file, **options)
        if path is not None:
            face = next(iter(_lid_session.get().values()))
            r["lid137"] = face
            r["geometry_version"] = "1.37"
            (path / "report.json").write_text(json.dumps(r, indent=2, allow_nan=False))
        return path, r
    finally:
        _lid_session.reset(token)

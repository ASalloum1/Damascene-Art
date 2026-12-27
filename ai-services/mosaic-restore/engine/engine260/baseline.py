from pathlib import Path
import cv2 as cv, numpy as np
from engine210.pipeline import inputs, write_image, sha, verify
from engine200.assisted import dump, restore
from engine200.cli200 import preview
from engine138.quality import inspect
from .geometry import detect, require


def compute(o, m, physical, d):
    quality = inspect(o, m)
    require(quality["status"] == "pass", "Quality gate")
    plans, owner, area, sides, log = detect(o, m, physical)
    dump(
        d / "geometry.json",
        dict(
            quality=quality,
            area=area,
            log=log,
            sides=sides,
            faces=[
                {k: p[k] for k in ("face", "sym", "estimated_fraction")} for p in plans
            ],
        ),
    )
    write_image(d / "preview.png", preview(o, plans))
    write_image(d / "surface.png", owner)
    require(area["status"] == "eligible" and 0 <= area["upper"] <= 0.40, "Area gate")
    rep = restore(o, m, plans, d)
    dump(d / "report.json", rep)
    return rep

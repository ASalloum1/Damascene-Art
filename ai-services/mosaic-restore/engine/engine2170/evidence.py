"""Reproduce the legacy gate in its actual detector context. No global cache."""

from contextlib import contextmanager
import numpy as np
from engine2150.pipeline import require, eligible
from auto_face import _lid_session
from inlay.pipeline import preflight
from inlay.limit import assess


@contextmanager
def geometry_session():
    # auto_face keys entries by shape and SHA-256 of mask and redacted photo.
    cache = {}
    token = _lid_session.set(cache)
    try:
        yield cache
    finally:
        _lid_session.reset(token)


def validate(area, face, expected):
    require(
        area == expected
        and eligible(area)
        and face
        and face.get("status") == "detected"
        and face.get("mask_outside_face", 1) == 0
        and face.get("side_count") == area.get("side_count") == 4,
        "Inconsistent panel evidence",
    )


def reproduce(image, effective, photo, mask, expected):
    # Old reports preserve the area but not the complete homography. Rebuild
    # it once with the same fallback detectors, then reuse it for area review.
    with geometry_session() as cache:
        a, r, area, face = preflight(image, effective, synthetic=True)
        require(
            np.array_equal(a, photo) and np.array_equal(r, mask),
            "Geometry input changed",
        )
        validate(area, face, expected)
        confirmed, panel = assess(photo, mask, synthetic=True)
        validate(confirmed, panel, area)
        require(
            len(cache) == 1
            and all(
                np.array_equal(panel[k], face[k])
                for k in ("corners", "image_to_face", "rectified_size")
            ),
            "Panel geometry changed",
        )
        return panel

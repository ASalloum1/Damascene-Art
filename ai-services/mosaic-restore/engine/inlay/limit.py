"""Physical eligibility before reconstruction. Never use a fraction of image pixels."""

from pathlib import Path
import sys
from fractions import Fraction
import cv2 as cv, numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "hybrid_mosaic"))
from auto_face import detect, polygon
from face_v2.detector import detect as rescue


def classify(low, high):
    low, high = Fraction(str(low)), Fraction(str(high))
    if (
        not np.isfinite([float(low), float(high)]).all()
        or low < 0
        or high > 1
        or low > high
    ):
        raise ValueError("Invalid damage bounds")
    return (
        "outside_limit"
        if low > Fraction(2, 5)
        else "eligible" if high <= Fraction(2, 5) else "unknown"
    )


def inventory(data):
    if data.get("complete_surface_inventory") is not True:
        return dict(status="unknown", reason="incomplete_inventory")
    areas = {}
    lo = hi = Fraction(0)
    for item in data["faces"]:
        key = str(item["id"]).strip().casefold()
        if not key or key in areas:
            raise ValueError("Supply each physical face once")
        size, a, b = (
            Fraction(str(item[n])) for n in ("area", "damaged_min", "damaged_max")
        )
        if not 0 <= a <= b <= size or size <= 0:
            raise ValueError("Invalid physical areas")
        areas[key] = size
        lo += a
        hi += b
    total = sum(areas.values())
    if not total or not np.isfinite(float(total)):
        raise ValueError("Invalid surface inventory")
    return dict(
        status=classify(lo / total, hi / total),
        lower=float(lo / total),
        upper=float(hi / total),
        basis="supplied_unique_surface_bounds",
    )


def assess(photo, mask, synthetic=False, physical=None):
    if mask.dtype != bool or mask.shape != photo.shape[:2] or not mask.any():
        raise ValueError("Invalid mask")
    if synthetic and physical is not None:
        raise ValueError("Conflicting area evidence")
    if physical is not None:
        report = inventory(physical)
        if report["status"] != "eligible":
            return report, None
    elif not synthetic:
        return dict(status="unknown", reason="missing_surface_areas"), None
    safe = photo.copy()
    safe[mask] = 127
    face = detect(safe, mask)
    if face["status"] != "detected":
        if face.get("corners"):
            face["rejected_candidate"] = dict(corners=face["corners"])
        face, _ = rescue(safe, mask, face)
    if physical is not None:
        return report, face if face["status"] == "detected" else None
    if face["status"] != "detected" or face.get("mask_outside_face", 1) != 0:
        return dict(status="unknown", reason="cannot_confirm_single_surface"), None
    field = polygon(mask.shape, np.float32(face["corners"]))
    H = np.array(face["image_to_face"])
    size = tuple(face["rectified_size"])

    def warp(a):
        return cv.warpPerspective(np.float32(a), H, size)

    projected = warp(field)
    damaged = warp(mask)
    # Synthetic loss is confined to one face. A reduced denominator provides
    # an additional sensitivity check on the projected boundary, not a 3D calibration.
    trim = 0.06 * min(size)
    interior = (
        cv.distanceTransform(np.uint8(np.pad(projected > 0.999, 1)), cv.DIST_L2, 5)[
            1:-1, 1:-1
        ]
        > trim
    )
    if not interior.any():
        return dict(status="unknown", reason="insufficient_support"), None
    frac = float(damaged.sum() / projected.sum())
    upper = min(1.0, float(damaged.sum() / interior.sum()))
    return (
        dict(
            status=classify(0, upper),
            basis="synthetic_only_one_surface",
            estimated_face_fraction=frac,
            lower=0.0,
            upper=upper,
            trim_px=trim,
            side_count=face["side_count"],
            other_loss_assumed_zero=True,
        ),
        face,
    )

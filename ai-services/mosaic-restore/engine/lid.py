"""Which face is the lid, and which part of a hand-painted damage lies on it.

The engine places the damage itself, on the lid, on a side or on both. This is for
what it cannot place: a finger paints over the rim, and a single damaged pixel beside
the box can make it answer "unknown"; or it does not find the lid. Then the lid comes
from its corners or from a second search, and the damage is cut to it.
"""

from collections import namedtuple
from contextlib import contextmanager
import cv2 as cv
import numpy as np
from inlay.limit import assess
from auto_face import _known_lid, _lid_session, detect, ordered, polygon, rectify
from engine2120 import geometry as pair
from engine2150 import corner
from face_v2.detector import detect as rescue

# The engine may widen a round or square damage by up to 2 pixels.
MARGIN = 2

# mask: the damage on the lid. share: its part of the lid. face: the lid the engine must use.
Job = namedtuple("Job", "mask share face")


class Refused(Exception):
    def __init__(self, reason, share=None):
        super().__init__(reason)
        self.reason = reason
        self.share = share


def from_corners(shape, points):
    p = np.asarray(points, np.float64)
    if p.shape not in ((4, 2), (8, 2)) or not np.isfinite(p).all():
        raise ValueError("Expected 4 or 8 corners")
    x, y = (p - p.mean(0)).T
    p = np.clip(p[np.argsort(np.arctan2(y, x))], 0, np.array(shape[::-1]) - 1)
    p = ordered(p)
    sides = np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1)
    fit = None
    if (
        cv.isContourConvex(p)
        and sides.min() >= 8
        and cv.contourArea(p) >= 0.01 * np.prod(shape)
    ):
        fit = rectify(p)
    if fit is None:
        raise ValueError("Corners do not outline a lid")
    H, size, error = fit
    return dict(
        status="detected",
        whole_box_eligibility="unknown",
        method="marked_corners",
        candidates=1,
        corners=p.tolist(),
        side_count=len(p),
        image_size=list(shape[::-1]),
        mask_outside_face=0,
        rectified_size=list(size),
        image_to_face=H.tolist(),
        face_to_image=np.linalg.inv(H).tolist(),
        fit_error_fraction=error,
        edge_support=[1.0] * len(p),
        visible_fraction=[1.0] * len(p),
        ranking_score=1.0,
    )


@contextmanager
def known(face):
    token = _known_lid.set(face)
    try:
        yield
    finally:
        _known_lid.reset(token)


def on_lid(mask, face):
    return mask & polygon(mask.shape, np.float32(face["corners"]))


def cut(mask, face):
    inside = np.uint8(polygon(mask.shape, np.float32(face["corners"])))
    size = 2 * MARGIN + 1
    return mask & (cv.erode(inside, np.ones((size, size), "uint8")) > 0)


def three_sides(photo, mask):
    return corner.outline(photo, mask)[0]


def two_sides(photo, mask):
    return pair.detect(photo, mask, place=lambda *_: None)[0].values()


def sides(photo, mask):
    """Every pixel of the two or three sides of a box that the engine can tell apart."""
    safe = photo.copy()
    safe[mask] = 127
    for search in (three_sides, two_sides):
        try:
            found = search(safe, mask)
        except (ValueError, cv.error, np.linalg.LinAlgError):
            continue
        whole = np.zeros(mask.shape, "uint8")
        for side in found:
            cv.fillConvexPoly(whole, np.int32(np.rint(side)), 1)
        return whole


def on_sides(photo, mask):
    """The damage on those sides, or None when that changes nothing or leaves too little."""
    whole = sides(photo, mask)
    if whole is None:
        return None
    size = 2 * MARGIN + 1
    inside = mask & (cv.erode(whole, np.ones((size, size), "uint8")) > 0)
    return inside if 0.5 * mask.sum() <= inside.sum() < mask.sum() else None


def find(photo, mask):
    """The engine's own search, in the order that its gate uses."""
    safe = photo.copy()
    safe[mask] = 127
    token = _lid_session.set({})
    try:
        face = detect(safe, mask)
        if face["status"] != "detected":
            face, _ = rescue(safe, mask, face)
    finally:
        _lid_session.reset(token)
    if face["status"] == "detected":
        return dict(face, image_size=list(mask.shape[::-1]))


def look_again(photo, mask):
    """The search gives up when more than a few percent of the damage lies beside the
    lid, or when the damage hides too much of its outline. The outline is still in
    the photo, so hide a single point of the damage and search once more."""
    depth = cv.distanceTransform(np.uint8(mask), cv.DIST_L2, 3)
    point = np.zeros_like(mask)
    point[np.unravel_index(depth.argmax(), depth.shape)] = True
    return find(photo, point)


def shown(photo, mask):
    """The lid that this job already knows, else the one that a search finds."""
    return _known_lid.get() or find(photo, mask) or look_again(photo, mask)


def lost_share(photo, damage, face):
    """The damage's share of the lid, or None, and whether the engine takes that much."""
    with known(face):
        area, _ = assess(photo, damage, synthetic=True)
    return area.get("estimated_face_fraction"), area["status"] == "eligible"


def prepare(photo, mask, corners=None):
    """The lid, marked or found, and the damage on it."""
    if corners is None:
        face = shown(photo, mask)
        if face is None:
            raise Refused("geometry")
    else:
        try:
            face = from_corners(mask.shape, corners)
        except ValueError:
            raise Refused("corners")
    if on_lid(mask, face).sum() < 0.5 * mask.sum():
        raise Refused("outside_lid")
    damage = cut(mask, face)
    share, allowed = lost_share(photo, damage, face)
    if share is not None and not allowed:
        raise Refused("area_limit", share)
    return Job(damage, share, face)

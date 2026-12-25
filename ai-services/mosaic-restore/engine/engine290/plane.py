"""Estimate the working plane using only a masked observation and lid loss."""

import cv2 as cv
import numpy as np
from engine260.geometry import align, require
from .candidates import CFG
from inlay.limit import assess
from engine270.geometry import UNIT


def project(obs, mask, lid):
    area, f = assess(obs, lid, synthetic=True)
    require(
        f is not None and f.get("side_count") == 8 and area["status"] == "eligible",
        "No supported octagonal cover",
    )
    corners = np.float32(f["corners"])
    i = np.argmin(corners[:, 1] + np.roll(corners[:, 1], -1))
    H = cv.findHomography(UNIT, np.roll(corners, 2 - i, axis=0))[0]
    require(H is not None, "No lid mapping")
    c = np.rint(H[:2, 2]).astype(int)
    require(
        0 <= c[1] < lid.shape[0] and 0 <= c[0] < lid.shape[1], "Center outside cover"
    )
    require(lid[c[1], c[0]], "Unmasked center")
    H, n, scores = align(obs, mask, H)
    require(
        n == 8 and scores[n] > CFG["min_radial_agreement"],
        "No verified eightfold repeat",
    )
    return H, scores

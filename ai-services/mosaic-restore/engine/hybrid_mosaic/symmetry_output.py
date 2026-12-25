"""Non-destructive symmetry overlays and CLI diagnostics."""

import cv2 as cv
import numpy as np
from auto_symmetry import analyze, ORDERS
from face_output import export_detection


def overlay(photo, mask, result):
    image = photo.copy()
    image[mask] = [45, 41, 38]
    if result["status"] != "detected":
        return image
    P = np.array(result["plane_px"])
    n = result["order"]
    r0, r1 = result["radial_support"]

    def points(angles, r):
        return np.int32(
            np.rint(
                cv.perspectiveTransform(
                    np.float32(np.c_[r * np.cos(angles), r * np.sin(angles)])[:, None], P
                )[:, 0]
            )
        )

    thickness = max(1, round(min(image.shape[:2]) / 620))
    color = (65, 243, 235)
    angles = np.linspace(0, 2 * np.pi, 241)
    for radius in (r0, r1):
        cv.polylines(image, [points(angles, radius)], True, (24, 23, 17), thickness + 2, cv.LINE_AA)
        cv.polylines(image, [points(angles, radius)], True, color, thickness, cv.LINE_AA)
    for k in range(n):
        rad = -np.pi / 2 + 2 * np.pi * k / n
        a, b = [points([rad], r)[0] for r in (0, r1)]
        cv.line(image, a, b, (38, 40, 35), thickness + 2, cv.LINE_AA)
        cv.line(image, a, b, color, thickness, cv.LINE_AA)
    center = tuple(np.int32(np.rint(result["center_xy"])))
    cv.circle(image, center, 5 * thickness + 2, (23, 25, 29), -1, cv.LINE_AA)
    cv.circle(image, center, 5 * thickness, (99, 250, 91), -1, cv.LINE_AA)
    cv.circle(image, center, 2 * thickness, (15, 20, 20), -1, cv.LINE_AA)
    return image


def export_symmetry(photo, mask, work, write):
    face = export_detection(photo, mask, work, write)
    result = analyze(photo, mask, face)
    result.update(
        face=face,
        whole_box_eligibility="unknown",
        tested_orders=list(ORDERS),
        use="diagnostic only: angular spacing, not star tip coordinates or permission to copy",
    )
    if result["status"] == "detected":
        write(work / "symmetry.png", overlay(photo, mask, result))
    return result

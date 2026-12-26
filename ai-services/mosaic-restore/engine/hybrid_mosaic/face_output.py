"""Diagnostic files for automatic face detection. Never modifies the input."""

import cv2 as cv
import numpy as np
from auto_face import detect, polygon


def annotate(image, report):
    canvas = image.copy()
    if "corners" not in report:
        return canvas
    p = np.rint(report["corners"]).astype(np.int32)
    color = (90, 245, 107) if report["status"] == "detected" else (30, 165, 255)
    thin = max(2, round(min(canvas.shape[:2]) / 375))
    radius = 6 * thin
    cv.polylines(canvas, [p], True, (12, 20, 20), thin + 3, cv.LINE_AA)
    cv.polylines(canvas, [p], True, color, thin, cv.LINE_AA)
    for k, point in enumerate(p, 1):
        cv.circle(canvas, point, radius + 2, (12, 20, 20), -1, cv.LINE_AA)
        cv.circle(canvas, point, radius, color, -1, cv.LINE_AA)
        size = cv.getTextSize(str(k), 0, radius / 22, thin)[0]
        xy = point + [-size[0] // 2, size[1] // 2]
        cv.putText(canvas, str(k), xy, 0, radius / 22, (12, 20, 20), thin, cv.LINE_AA)
    return canvas


def export_detection(image, mask, work, write):
    report = detect(image, mask)
    report["image_size"] = list(image.shape[1::-1])
    report["coordinate_order"] = (
        "clockwise xy pixels from top-left origin, starting at highest edge"
    )
    # Hide the entire missing region even for synthetic originals supplied with a mask.
    observed = image.copy()
    observed[mask] = 45
    write(work / "overlay.png", annotate(observed, report))
    write(work / "mask.png", np.uint8(mask) * 255)
    if report["status"] != "detected":
        if "corners" in report:
            report["rejected_candidate"] = {
                key: report.pop(key)
                for key in (
                    "corners",
                    "image_to_face",
                    "face_to_image",
                    "rectified_size",
                    "side_count",
                )
            }
        return report
    face = polygon(mask.shape, report["corners"])
    H, size = np.array(report["image_to_face"]), tuple(report["rectified_size"])
    write(work / "face.png", np.uint8(face) * 255)

    def warp(field):
        return cv.warpPerspective(field, H, size, flags=cv.INTER_LINEAR)

    valid = warp((face & ~mask).astype(np.float32)) > 0.99999
    plane = warp(observed)
    plane[~valid] = 0
    write(work / "rectified.png", plane)
    write(work / "rectified_valid.png", np.uint8(valid) * 255)
    for field, name in [(face, "face"), (mask & face, "mask")]:
        atlas = cv.warpPerspective(np.uint8(field), H, size, flags=cv.INTER_NEAREST)
        write(work / f"rectified_{name}.png", atlas * 255)
    report["projection_assumption"] = {
        4: "rectangle with estimated aspect ratio",
        6: "regular hexagon",
        8: "rectangle with chamfered corners",
    }[len(report["corners"])]
    return report

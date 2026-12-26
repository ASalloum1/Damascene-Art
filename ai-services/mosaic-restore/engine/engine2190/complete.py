"""Evaluate every surface independently. No unfinished image may be published."""

import cv2 as cv
import numpy as np
from engine2150.transfer import render_face
from engine2150.symmetry import require
from .strips import repeat
from .patch import patch, quilt


def components(mask):
    n, _, boxes, _ = cv.connectedComponentsWithStats(np.uint8(mask))
    return dict(count=n - 1, boxes=sorted(boxes[1:].tolist(), key=lambda z: -z[4])[:20])


def run(s, r, owner, faces):
    out = s.copy()
    src = np.zeros(r.shape, "uint16")
    gaps = np.zeros_like(owner)
    info = {}
    for i, q in enumerate(faces, 1):
        take = owner == i
        if not take.any():
            continue
        record = info[str(i)] = {"pixels": int(take.sum())}
        try:
            values, ids, log = render_face(s, r, q, take, i == 1)
            out[take] = values
            src[take] = ids
            record.update(log)
            void = take & (src == 0)
            gaps[void] = i
            if not void.any():
                continue
            record["initial_gaps"] = components(void)
            details = record["completion"] = {}
            if i == 1:
                require(void.sum() <= 0.02 * take.sum(), "Large central loss")
                require(
                    max(z["correlation"] for z in log["validation"].values()) > 0.5,
                    "Uncertain lid",
                )
                try:
                    val, _ = patch(s, r, q, void, out, details)
                except ValueError as ex:
                    details["single_patch_failure"] = str(ex)
                    val = quilt(s, r, q, void, out, details)
                out[void] = val
                src[void] = (
                    1904 if details.get("method") == "small_patch_quilt" else 1901
                )
            else:
                require(
                    log["validation"]["flip"]["correlation"] >= 0.27,
                    "Insufficient symmetry",
                )
                val, ok, _ = repeat(s, r, q, void, details)
                values = out[void]
                values[ok] = val[ok]
                out[void] = values
                src[void] = np.where(ok, 1902, 0)
                residual = take & (src == 0)
                if (
                    residual.any()
                    and residual.sum() <= min(150, 0.025 * take.sum())
                    and cv.distanceTransform(np.uint8(residual), 2, 5).max() <= 3
                ):
                    border = cv.dilate(np.uint8(residual), np.ones((9, 9), "uint8")) > 0
                    require(not (border & r & ~take).any(), "Adjacent unresolved loss")
                    out[residual] = cv.inpaint(
                        out, np.uint8(residual), 3, cv.INPAINT_TELEA
                    )[residual]
                    src[residual] = 1903
            record["source"].update(
                {
                    "1901": "rim_exemplar",
                    "1902": "same_plane_strip",
                    "1903": "thin_seam",
                    "1904": "small_patch_quilt",
                }
            )
        except (ValueError, cv.error, np.linalg.LinAlgError) as err:
            record["reason"] = str(err)
            if "missing" not in record:
                gaps[take] = i
        finally:
            record["unresolved"] = int((take & (src == 0)).sum())
            record["added"] = int((take & (src >= 1901)).sum())
    return out, src, gaps, info

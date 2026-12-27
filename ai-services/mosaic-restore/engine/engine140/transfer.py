"""Refine weak or incomplete multi-surface transfers without crossing physical edges."""

import numpy as np
import cv2 as cv
from scipy.spatial import cKDTree
from engine139.transfer import transfer as previous
from .geometry import Plane
from .corner import corner
from .strip import reflect, bridge
from .rail import weave


def transfer(photo, mask, labels, faces):
    out, code, logs = previous(photo, mask, labels, faces)
    for i, face in enumerate(faces, 1):
        field = labels == i
        n, region = cv.connectedComponents(np.uint8(field))
        p = None
        for j in range(1, n):
            target = region == j
            if target.sum() < 100:
                continue
            absent = code[target] == 0
            frac = absent.mean()
            src = max(
                (
                    r
                    for r in logs
                    if r["face"] == i and r.get("component") == j and r.get("used")
                ),
                key=lambda r: r["used"],
                default={},
            )
            if 0 < absent.sum() <= min(150, 0.02 * target.sum()):
                # Bound the repair radius even when v139 has already extended the rim.
                known = np.argwhere(target & (code > 0) & (code < 9))
                pos = np.argwhere(target & (code == 0))
                distance, near = cKDTree(known).query(pos)
                close = distance <= 5**0.5
                dest = tuple(pos[close].T)
                out[dest] = out[tuple(known[near[close]].T)]
                code[dest] = 13
                logs.append(
                    dict(face=i, component=j, method="local_rim", used=int(close.sum()))
                )
                continue
            if frac <= 0.1 and (i > 1 or src.get("relative_detail", 1) >= 0.60):
                continue
            if p is None:
                p = Plane(photo, mask, face, flipy=i == 1, flipx=i == 2, side=i > 1)
            if i == 1:
                proposal = reflect(p, target)
                route = 10
                if (
                    proposal is None
                    or proposal[2]["support"] < 0.95
                    or proposal[2]["validation"] < 0.30
                ):
                    if frac <= 0.1:
                        continue
                    proposal = corner(p, target)
                    route = 11
            else:
                proposal = weave(p, target)
                route = 12
            if proposal is None:
                continue
            pix, ok, log = proposal
            if route == 10 and not ok.all():
                pix, ok, log["interpolated_pixels"] = bridge(p, target, pix, ok)
            if route == 12:
                ok = ok & absent
            if not ok.any():
                continue
            out[target] = np.where(ok[:, None], pix, out[target])
            code[target] = np.where(ok, route, code[target])
            logs.append(
                dict(
                    dict(method="adjacent_reflection"),
                    **log,
                    face=i,
                    component=j,
                    route=route,
                    used=int(ok.sum()),
                    new_pixels=int((ok & absent).sum()),
                    aesthetic=route in (11, 12)
                )
            )
    assert np.array_equal(out[~mask], photo[~mask])
    return out, code, logs

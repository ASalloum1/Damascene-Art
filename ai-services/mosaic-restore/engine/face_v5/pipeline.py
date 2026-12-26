"""Only extend unresolved pixels of a frozen 1.21 prediction."""

import json
import cv2 as cv
import numpy as np
from .plane import cfg, recover, polygon


def finish(photo, mask, base, dest, write):
    if mask.dtype != np.bool_ or photo.shape[:2] != mask.shape or not mask.any():
        raise ValueError("bad mask")
    read = lambda p: json.loads(p.read_text())
    r = read(base / "report.json")
    old = cv.imread(str(base / "restored.png"))
    labels = cv.imread(str(base / "restored_source.png"), -1)
    left = cv.imread(str(base / "unresolved_final.png"), 0) > 0
    if (
        r["version"] != "1.21"
        or labels.shape != mask.shape
        or not np.array_equal(old[~mask], photo[~mask])
        or labels[~mask].any()
        or not np.array_equal(left, mask & (labels == 0))
    ):
        raise ValueError("bad baseline")
    obs = photo.copy()
    obs[mask] = 127
    out = old.copy()
    added = np.zeros_like(mask)
    report = dict(
        version=cfg["version"],
        mode="preserved",
        previous_coverage=r["coverage"],
        baseline_sha256=r["restored_sha256"],
        source_legend={
            **r["source_legend"],
            "29": "Wood lid, verified same-face half turn with inset registration",
        },
        whole_box_eligibility="unknown",
        trials=[],
        decision="no_substantial_gap",
    )
    result = None
    if left.sum() >= max(64, cfg["minimum_remaining"] * mask.sum()):
        f = base
        for n in range(20, 16, -1):
            f = f / f"baseline_1_{n}"
        prior = read(f / "report.json")
        if (
            prior["image_sha256"] != r["image_sha256"]
            or prior["mask_sha256"] != r["mask_sha256"]
        ):
            raise ValueError("prior input mismatch")
        report["decision"] = "no_verified_transfer"
        try:
            result, report["trials"] = recover(obs, mask, left, prior)
        except (np.linalg.LinAlgError, cv.error, FloatingPointError) as err:
            report.update(decision="geometry_error", detail=str(err))
    dest.mkdir(parents=True, exist_ok=False)
    if result is not None:
        patch, added, geo = result
        p = np.float32(geo["corners"])
        support = polygon(mask.shape, p)
        if (added & ~(left & support)).any():
            raise RuntimeError("invalid support")
        out[added] = patch[added]
        labels[added] = 29
        report["geometry"] = geo
        if added.any():
            report.update(mode="wood_plane", decision="verified")
        else:
            report.update(decision="verified_frame_without_new_support")
        overlay = obs.copy()
        cv.polylines(
            overlay,
            [np.rint(p).astype("int32")],
            True,
            (70, 242, 104),
            max(2, round(max(mask.shape) / 300)),
            cv.LINE_AA,
        )
        cv.drawMarker(
            overlay,
            tuple(np.rint(geo["center"]).astype(int)),
            (0, 200, 255),
            cv.MARKER_CROSS,
            45,
            5,
        )
        write(dest / "face_overlay.png", overlay)
        H = np.array(geo["image_to_face"])
        size = tuple(geo["rectified_size"])
        view = obs.copy()
        view[~support] = 35
        write(
            dest / "rectified.png",
            cv.warpPerspective(view, H, size, borderValue=(35, 35, 35)),
        )
        write(
            dest / "rectified_mask.png",
            cv.warpPerspective(
                np.uint8(mask & support) * 255, H, size, flags=cv.INTER_NEAREST
            ),
        )
    if not np.array_equal(out[~added], old[~added]) or not np.array_equal(
        out[~mask], photo[~mask]
    ):
        raise RuntimeError("composite violation")
    unresolved = mask & (labels == 0)
    report.update(
        coverage=float((labels > 0).sum() / mask.sum()),
        added_pixels=int(added.sum()),
        unresolved_pixels=int(unresolved.sum()),
        outside_changed=0,
        previous_changed=0,
        status=(
            "complete"
            if not unresolved.any()
            else ("partial" if labels.any() else "needs_review")
        ),
    )
    for n, img in [
        ("restored", out),
        ("restored_source", labels),
        ("unresolved_final", np.uint8(unresolved) * 255),
        ("added", np.uint8(added) * 255),
    ]:
        write(dest / (n + ".png"), img)
    return report

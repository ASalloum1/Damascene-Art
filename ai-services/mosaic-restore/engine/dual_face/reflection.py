"""Estimate independent mirror hypotheses, using original same-face pixels only."""

import cv2 as cv, numpy as np, json
from auto_face import polygon, rectify
from auto_rotation import native
from refine_rotation import CONFIG
from .geometry import cfg


def mirrors(obs, mask, q, target, front):
    field = polygon(mask.shape, q)
    models = [("outline", q)]
    if front:
        r = q.copy()
        t = q[1] - q[0]
        # Test a parallel lower rail when feet or shadows bias the bottom corners.
        r[2:, 1] = r[2:, 1].mean() + (r[2:, 0] - r[2:, 0].mean()) * t[1] / t[0]
        if cv.isContourConvex(r) and np.linalg.norm(
            r - q, axis=1
        ).max() < 0.12 * np.linalg.norm(q[3] - q[0]):
            models.append(("parallel_rail", r))
    trials = []
    best = None
    best_score = -1.0
    for name, r in models:
        plane = rectify(r)
        if plane is None:
            continue
        H, (w, h), _ = plane
        K = np.linalg.inv(H) @ np.array([[-1.0, 0, w - 1], [0, 1, 0], [0, 0, 1]]) @ H
        roi, take, v, de = native(
            obs, mask, field, target, K, json.loads(CONFIG.read_text())
        )
        score = de["correlation"][int(de["alignment_used"])]
        passed = (
            score is not None
            and score >= cfg["min_reflection"]
            and de["check_pixels"] >= cfg["min_checks"]
            and de["matches"] >= cfg["min_pairs"]
            and take.any()
        )
        trials.append(
            dict(
                name=name,
                accepted=bool(passed),
                matrix=K.tolist(),
                validation=de,
                pixels=int(take.sum()),
            )
        )
        if passed and score > best_score:
            im = obs.copy()
            im[roi][take] = v[take]
            used = np.zeros_like(mask)
            used[roi] = take
            best_score = score
            best = (im, used, name)
    return best, trials

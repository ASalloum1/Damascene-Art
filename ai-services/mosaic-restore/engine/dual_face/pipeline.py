"""Dual-plane branch. Inputs are a damaged photo and its binary mask."""

import cv2 as cv, numpy as np, json, copy
from auto_face import polygon, rectify
from auto_symmetry import SIDE
from auto_center import finish_center
from local import write_image as write, verify
from face_v2.pipeline import downstream, record
from .seam import ownership
from .geometry import detect, assign, cfg
from .reflection import mirrors


def surface(q):
    H, size, _ = rectify(q)
    return dict(
        status="detected",
        method="automatic_dual_face",
        corners=q.tolist(),
        side_count=4,
        image_to_face=H.tolist(),
        face_to_image=np.linalg.inv(H).tolist(),
        rectified_size=list(map(int, size)),
    )


def lid_run(obs, mask, face, d):
    result, rr = downstream(obs, mask, face, None, d, write)
    labels = cv.imread(str(d / "restored_source.png"), -1)
    image = cv.imread(str(d / "restored.png"))
    sym = rr["symmetry"]
    info = dict(
        order=sym.get("order"),
        center=sym.get("center_xy"),
        status=result["status"],
        route="automatic",
    )
    k = max(face["rectified_size"]) / SIDE
    if (
        sym["status"] == "detected"
        and result.get("reason") == "no_aesthetic_center"
        and k > 1
        and (mask & (labels == 0)).any()
    ):
        # Convert lengths from the symmetry search grid to the long side of the
        # rectified face. Keep the center, phases and physical support invariant.
        tmp = d / "center_native"
        tmp.mkdir()
        fixed = copy.deepcopy(rr)
        s = fixed["symmetry"]
        s["plane_px"] = (np.array(s["plane_px"]) @ np.diag([1 / k, 1 / k, 1])).tolist()
        s["radial_support"] = (np.array(s["radial_support"]) * k).tolist()
        record(tmp, "rotation.json", fixed)
        baseline = d / "baseline_1_7/baseline_1_6"
        core = finish_center(obs, mask, baseline, tmp, tmp, write)
        record(tmp, "report.json", core)
        material = cv.imread(str(tmp / "restored_source.png"), -1)
        take = (material >= 4) & mask & (labels == 0)
        if take.any():
            image[take] = cv.imread(str(tmp / "restored.png"))[take]
            labels[take] = material[take]
            info.update(
                designed_pixels=int(take.sum()),
                design="alternative_center_v1",
                grid_scale=k,
            )
    return image, labels, info


def integrate(img, source, mask, mirror, used):
    chosen = ownership(img, source, mask, mirror, used)
    img[chosen] = mirror[chosen]
    source[chosen] = 20


def run(photo, mask, dest):
    if not mask.any() or mask.shape != photo.shape[:2]:
        raise ValueError("Expected a nonempty matching binary mask")
    obs = photo.copy()
    obs[mask] = 127
    g = detect(obs, mask)
    if g is not None and any(rectify(g[n]) is None for n in ("lid", "front")):
        g = None
    zones = assign(mask, g)
    strict = assign(mask, g, False)
    source = np.zeros_like(zones)
    output = obs.copy()
    overlay = obs.copy()
    report = dict(
        version=cfg["version"],
        whole_box_eligibility="unknown",
        faces={},
        mask_pixels=int(mask.sum()),
        tolerance_pixels=int((zones != strict).sum()),
        unassigned=int((mask & (zones == 0)).sum()),
        source_labels={
            "0": "unfilled or untouched",
            "1-3": "lid rotation, APF, hybrid",
            "4-5": "center design",
            "6-19": "legacy lid refinement",
            "20": "lid mirror",
            "21": "front mirror",
            "22": "edge extension",
        },
    )
    for i, n, color in [(1, "lid", (166, 213, 50)), (2, "front", (32, 159, 255))]:
        target = zones == i
        write(dest / (n + "_mask.png"), np.uint8(target) * 255)
        if g is None:
            continue
        q = g[n]
        face = surface(q)
        report["faces"][n] = info = dict(
            geometry=face, checks=g["checks"][i - 1], pixels=int(target.sum())
        )
        overlay[target] = color
        cv.polylines(overlay, [np.int32(q.round())], True, color, 3, cv.LINE_AA)
        for xy in q:
            cv.circle(overlay, tuple(np.int32(xy.round())), 5, color, -1, cv.LINE_AA)
        plane = cv.warpPerspective(
            obs, np.array(face["image_to_face"]), tuple(face["rectified_size"])
        )
        write(dest / ("rectified_" + n + ".png"), plane)
        if not target.any():
            continue
        if i == 1:
            im, labels, info["restoration"] = lid_run(
                obs, target, face, dest / "lid_run"
            )
            output[target] = im[target]
            source[target] = labels[target]
        best, info["mirrors"] = mirrors(obs, mask, q, target, i == 2)
        if best is not None:
            mirror, used, info["selected_mirror"] = best
            if i == 2:
                output[used] = mirror[used]
                source[used] = 21
            else:
                integrate(output, source, target, mirror, used)
        # Extrapolate only raster fringe pixels with a verified adjacent repair.
        fringe = target & (strict == 0) & (source == 0)
        if fringe.any() and (target & (source != 0)).any():
            from scipy.ndimage import distance_transform_edt

            dist, ij = distance_transform_edt(
                ~(target & (source != 0)), return_indices=True
            )
            take = fringe & (dist <= max(1.0, 0.002 * max(mask.shape)))
            output[take] = output[ij[0][take], ij[1][take]]
            source[take] = 22
        info["filled"] = int((target & (source > 0)).sum())
    left = mask & (source == 0)
    if (
        source[zones == 0].any()
        or np.any((source == 21) & (zones != 2))
        or np.any((zones == 2) & ~np.isin(source, [0, 21, 22]))
    ):
        raise ValueError("Invalid ownership")
    for name, img in [
        ("restored", output),
        ("restored_source", source),
        ("overlay", overlay),
        ("labels", zones),
        ("unknown", np.uint8(mask & (zones == 0)) * 255),
        ("unresolved_final", np.uint8(left) * 255),
    ]:
        write(dest / (name + ".png"), img)
    verify(photo, mask, cv.imread(str(dest / "restored.png")))
    report.update(
        status=(
            ("partial" if left.any() else "complete")
            if source.any()
            else "needs_review"
        ),
        outside_changed=0,
        unresolved_pixels=int(left.sum()),
        coverage=float((source > 0).sum() / mask.sum()),
        sources={
            str(int(v)): int((source == v).sum()) for v in np.unique(source[mask])
        },
    )
    return report

"""One automatic surface assignment drives both the area gate and restoration."""

from pathlib import Path
import tempfile, json, shutil
import cv2 as cv
import numpy as np
from engine200.assisted import restore as run_plans
from engine210.pipeline import inputs, sha, write_image, verify, dump
from engine260.sector_join import combine
from engine260.center import design
from .geometry import detect, require
from .panels import panel_transfer


def calibrate(o, m, prior):
    try:
        plans, owner, area, sides, log = detect(o, m)
    except (ValueError, cv.error, np.linalg.LinAlgError) as ex:
        return dict(prior, version="2.7-rc", calibration_error=str(ex)), None
    gate = dict(
        version="2.7-rc",
        status=area["status"],
        mode="geometric_planes",
        area=area,
        synthetic=True,
        quality=prior["quality"],
        manual_calibration=False,
        previous_reason=prior["calibration_error"],
        center=log["center"].tolist(),
        order=int(log["order"]),
        surfaces=[p["id"] for p in plans],
        assignment={p["id"]: int(p["loss"].sum()) for p in plans},
    )
    geometry = dict(
        quality=prior["quality"],
        area=area,
        log=log,
        sides=sides,
        faces=[{k: p[k] for k in ("face", "sym", "estimated_fraction")} for p in plans],
    )
    return gate, (plans, owner, geometry)


def check(image, mask, prior):
    _, m, o = inputs(image, mask)
    return calibrate(o, m, prior)[0]


def restore(image, mask, dest, prior, keep=False):
    hashes = sha(image), sha(mask)
    a, m, o = inputs(image, mask)
    gate, state = calibrate(o, m, prior)
    if gate["status"] != "eligible":
        return gate
    require(not dest.exists(), "Choose a new destination")
    require(
        gate["quality"]["status"] == "pass" and 0 <= gate["area"]["upper"] <= 0.40,
        "Unsafe area or quality",
    )
    plans, owner, geometry = state
    require(
        sum(gate["assignment"].values()) == int(m.sum()) and np.all(owner[m] > 0),
        "Mask assignment mismatch",
    )
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        d = Path(tmp) / "run"
        b = d / "automatic_base"
        b.mkdir(parents=True)
        dump(b / "geometry.json", geometry)
        write_image(b / "surface.png", owner)
        raw = run_plans(o, m, plans, b)
        dump(b / "report.json", raw)

        def read(name):
            return json.loads((b / name).read_text())

        def get(name):
            return cv.imread(str(b / name), -1)

        geo = read("geometry.json")
        require(gate["area"] == geo["area"], "Area mismatch")
        owner = get("surface.png")
        base = get("restored.png")
        out, ids, log = combine(
            o,
            m,
            owner,
            base,
            get("restored_source.png"),
            geo,
            read("face_01/rotation.json"),
        )
        panel = panel_transfer(o, m, owner, geo, out, ids)
        heart = design(o, m, owner, geo, read("face_01/center_report.json"), out, ids)
        # Match fine inlay contrast only inside the transferred areas.
        eligible = (
            (ids >= 100) & (ids < 700) & (cv.distanceTransform(np.uint8(m), 2, 3) > 2)
        )
        out[eligible] = cv.addWeighted(
            out, 1.35, cv.GaussianBlur(out, (7, 7), 1), -0.35, 0
        )[eligible]
        complete = ids > 0
        require(
            not complete[~m].any() and np.array_equal(o[~complete], out[~complete]),
            "Edit outside supported area",
        )
        for name, value in [
            ("restored", out),
            ("restored_source", ids),
            ("surface", owner),
            ("unresolved_final", np.uint8(m & ~complete) * 255),
        ]:
            write_image(d / (name + ".png"), value)
        view = o.copy()
        for i, face in enumerate(geo["faces"]):
            cv.polylines(
                view,
                [np.int32(face["face"]["corners"])],
                True,
                (90, 230, 245) if i == 0 else (255, 209, 15),
                3,
                16,
            )
        H = np.array(geo["log"]["orientation"])
        for theta in np.arange(gate["order"]) * 2 * np.pi / gate["order"]:
            v = H @ [0.58 * np.cos(theta), 0.58 * np.sin(theta), 1]
            cv.line(
                view,
                tuple(np.int32(H[:2, 2])),
                tuple(np.int32(v[:2] / v[2])),
                (100, 245, 140),
                2,
                16,
            )
        cv.drawMarker(view, tuple(np.int32(H[:2, 2])), (0, 40, 255), 0, 20, 3)
        write_image(d / "detection.png", view)
        saved = cv.imread(str(d / "restored.png"))
        verify(a, m, saved)
        require(
            np.array_equal(saved, out) and hashes == (sha(image), sha(mask)),
            "Output or input changed",
        )
        report = dict(
            gate,
            image_sha256=hashes[0],
            mask_sha256=hashes[1],
            status="complete" if complete.sum() == m.sum() else "partial",
            selected="geometric_planes",
            reason="octagonal_rings_and_wall_rails",
            trials=sum(isinstance(key, int) for key in log),
            restored_sha256=sha(d / "restored.png"),
            coverage=float(complete.sum() / m.sum()),
            unresolved_pixels=int((m & ~complete).sum()),
            outside_changed=0,
            base_coverage=raw["coverage"],
            sector_registration=log,
            panel=panel,
            center_design=heart,
            requires_visual_review=True,
            source_counts={int(i): int(np.sum(ids == i)) for i in np.unique(ids[m])},
            source_key="1-6 automatic base; 100+rotation degrees; 600/601 left/right decorative transfer; 602 front row blend; 700 adapted rosette",
        )
        shutil.copy2(b / "geometry.json", d / "geometry.json")
        if not keep:
            shutil.rmtree(b)
        dump(d / "report.json", report)
        d.rename(dest)
        return report

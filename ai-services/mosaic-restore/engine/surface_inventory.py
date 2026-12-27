"""Measure damage once per registered plane, from the existing session manifest."""

from pathlib import Path
import argparse, json, sys
from fractions import Fraction
import numpy as np
import cv2 as cv
from inlay.limit import inventory
from faces import homography
from session import load, maskwarp


def measure(path):
    root = path.parent
    spec = json.loads(path.read_text())
    seen_ids = set()
    planes = []
    for face in spec["faces"]:
        size = tuple(face["size"])
        name = face["id"]
        if (
            not isinstance(name, str)
            or not name.strip()
            or len(size) != 2
            or any(type(q) != int or not 2 <= q <= 2048 for q in size)
        ):
            raise ValueError("Missing name or invalid face dimensions")
        shape = size[::-1]
        surface = (
            load(root, face["domain"], True)
            if "domain" in face
            else np.ones(shape, bool)
        )
        if surface.shape != shape or not surface.any():
            raise ValueError("Invalid face domain")
        area = Fraction(str(face["area"]))
        if area <= 0:
            raise ValueError("Invalid area")
        loss = np.zeros(shape, bool)
        seen = loss.copy()
        for view in face["views"]:
            vid = view["id"]
            if vid in seen_ids:
                raise ValueError("Repeated view ID")
            seen_ids.add(vid)
            image = load(root, view["image"])
            damage = load(root, view["mask"], True)
            visible = (
                load(root, view["visible"], True)
                if "visible" in view
                else np.ones_like(damage)
            )
            if visible.shape != damage.shape or damage.shape != image.shape[:2]:
                raise ValueError("Shape mismatch")
            matrix = homography(view["corners"], size, image.shape)
            seen |= maskwarp(visible, matrix, size) & surface
            loss |= maskwarp(damage & visible, matrix, size) & surface
        low = loss
        high = loss | (surface & ~seen)
        error = face.get("registration_error_px", 0)
        if type(error) != int or not 0 <= error <= min(size):
            raise ValueError("Invalid registration tolerance")
        if error:
            kernel = cv.getStructuringElement(cv.MORPH_RECT, (2 * error + 1,) * 2)
            low = (cv.erode(np.uint8(loss), kernel, borderValue=0) > 0) & surface
            high = (cv.dilate(np.uint8(high), kernel) > 0) & surface
        weight = area / int(surface.sum())
        planes.append(
            dict(
                id=name,
                area=str(area),
                damaged_min=str(weight * int(low.sum())),
                damaged_max=str(weight * int(high.sum())),
                views=len(face["views"]),
                domain_pixels=int(surface.sum()),
                observed_pixels=int(seen.sum()),
                union_pixels=int(loss.sum()),
                registration_error_px=error,
            )
        )
    info = dict(
        complete_surface_inventory=spec.get("complete_surface_inventory") is True,
        faces=planes,
        estimated=True,
    )
    bounds = inventory(dict(info, complete_surface_inventory=True))
    info["assessment"] = (
        bounds if info["complete_surface_inventory"] else inventory(info)
    )
    return info


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        data = measure(args.manifest)
        with args.output.open("x") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
    except (
        KeyError,
        ValueError,
        TypeError,
        OSError,
        OverflowError,
        ZeroDivisionError,
    ) as e:
        parser.error(str(e))
    print(json.dumps(data["assessment"]))
    sys.exit(0 if data["assessment"]["status"] == "eligible" else 2)

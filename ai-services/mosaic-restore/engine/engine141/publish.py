import numpy as np, cv2 as cv
from engine136.core import sha, load, verify, write_image
from .recover import review


def audit(path, r, image, mask_file):
    a = load(image.parent, image.name)
    m = load(mask_file.parent, mask_file.name, True)
    if not all(sha(path / n) == h for n, h in r["artifacts"].items()):
        raise ValueError("baseline changed")
    o = load(path, "restored.png")
    src = cv.imread(str(path / "restored_source.png"), -1)
    route = cv.imread(str(path / "route.png"), -1)
    r["review141"] = review(a, m, r, o, src, route)
    r["weak_detail_review"] = any(
        q["decision"] == "review_weak_detail" for q in r["review141"]
    )
    if not (route == 141).any():
        return
    done = route > 0
    verify(a, m, o)
    if (
        not np.array_equal(done, src > 0)
        or not np.array_equal(a[~done], o[~done])
        or np.any(done & ~m)
    ):
        raise ValueError("invalid revision")
    r.update(
        prior_coverage=r["coverage"],
        prior_status=r["status"],
        prior_output_sha256=r["restored_sha256"],
        coverage=float(done.sum() / m.sum()),
        unresolved_pixels=int((m & ~done).sum()),
        status="complete" if done.sum() == m.sum() else "partial",
        engine="1.41",
    )
    r[
        "source_key"
    ] += " Route 141: 48 adjacent reflection with local join, 49 designed wood frame. See review141."
    for name, value in [
        ("restored", o),
        ("restored_source", src),
        ("route", route),
        ("unresolved_final", np.uint8(m & ~done) * 255),
        ("revised", np.uint8(route == 141) * 255),
    ]:
        n = name + ".png"
        write_image(path / n, value)
        if not np.array_equal(cv.imread(str(path / n), -1), value):
            raise ValueError("failed PNG round trip")
        r["artifacts"][n] = sha(path / n)
    r["restored_sha256"] = r["artifacts"]["restored.png"]

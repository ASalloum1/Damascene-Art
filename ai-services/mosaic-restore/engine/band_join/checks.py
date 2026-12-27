"""Measure rail alignment in rendered pixels, without using any reference."""

from .detect import *
from .stripe import rail_points


def alignment(img, mask, H, meta, info):
    gray = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
    c = info["center_radius"]
    n = meta["order"]
    phase = meta["design"]["phase"]
    a = c * np.tan(np.pi / n)
    fits = np.array(info["raw_rails"])
    angles = phase + (np.arange(n) + 0.5) * 2 * np.pi / n
    ts = np.linspace(-1.48, -1.13, 29)
    offset = np.linspace(-0.125, 0.125, 51)
    Y = ts[:, None]
    X = offset[None, :]
    records = []
    occupied = np.float32(mask)
    for i, ang in enumerate(angles):
        for j, dim in enumerate([1, -1]):
            rails = fits[i, j, 0]
            # Compare two predicted pale rail peaks only on the inward
            # extensions, beyond the crossing and away from the mitre.
            expected = rail_points(rails, Y, np.arange(2))
            pts = np.stack(
                np.broadcast_arrays(-expected[:, :, None] - X, ts[:, None, None]), -1
            )
            uv = lattice(a * pts[..., ::dim], c, ang)
            val = sample(gray, H, uv).astype("f")
            known = sample(occupied, H, uv).min((1, 2)) > 0.999
            if known.sum() < 18:
                continue
            v = val[known]
            strength = v.max(2) - 0.5 * (v[:, :, :4].mean(2) + v[:, :, -4:].mean(2))
            w = np.maximum(0, v - v.mean(2, keepdims=True))
            delta = (w * X).sum(2) / np.maximum(w.sum(2), 1)
            intensity = (strength > 58) & (v.max(2) > 118) & (abs(delta) < 0.070)
            supported = intensity.all(1)
            fraction = float(supported.mean())
            rec = dict(sector=i, side=j, rail_support=fraction, passed=False)
            if fraction >= 0.72:
                width = expected[known][supported]
                errors = delta[supported]
                width_err = float(
                    np.median(abs(np.diff(errors, axis=1) / np.diff(width, axis=1)))
                )
                slope = np.polyfit(ts[known][supported], errors.mean(1), 1)[0]
                angle = float(abs(np.degrees(np.arctan(slope))))
                rec.update(
                    width_rel=width_err,
                    angle_deg=angle,
                    passed=(
                        width_err <= cfg["max_width_error"]
                        and angle <= cfg["max_rail_angle_deg"]
                    ),
                )
            records.append(rec)
    return dict(
        tested=len(records),
        passed=sum(z["passed"] for z in records),
        extensions=records,
    )

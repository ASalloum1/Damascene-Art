"""Measure line crossings from the intact side, using the same probes for every candidate."""

import numpy as np, cv2 as cv, json
from pathlib import Path

C = json.loads(Path(__file__).with_name("policy.json").read_text())


def sample(a, pts):
    return cv.remap(
        a,
        np.ascontiguousarray(pts.astype("f")),
        None,
        cv.INTER_LINEAR,
        borderMode=cv.BORDER_REPLICATE,
    )


def deriv(a):
    g = cv.GaussianBlur(cv.cvtColor(a, cv.COLOR_BGR2GRAY).astype("f"), (5, 5), 0.82)
    return cv.Sobel(g, cv.CV_32F, 1, 0), cv.Sobel(g, cv.CV_32F, 0, 1)


def mag(a):
    return cv.magnitude(*deriv(a))


def profile(dx, dy, n):
    return dx * n[:, 0, None, None] + dy * n[:, 1, None, None]


class Score:
    def __init__(self, a, known, t):
        self.t = t
        self.n = 0
        self.pairs = 0
        self.refs = []
        self.inner = cv.distanceTransform(t.astype("uint8"), cv.DIST_L2, 5)
        self.outer = cv.distanceTransform(np.uint8(~t), cv.DIST_L2, 5)
        g = mag(a)
        safe = cv.erode(np.uint8(known), np.ones((5, 5), "uint8"), borderValue=0) > 0
        collar = safe & (self.outer < 32)
        self.base = float(np.percentile(g[collar], 90)) if collar.any() else 0
        self.seam = []
        for axis in (0, 1):
            for step in (1, -1):
                y, x = np.where(t & np.roll(known, step, axis))
                z = (y if axis == 0 else x) - step
                ok = (z >= 0) & (z < a.shape[axis])
                y, x = y[ok], x[ok]
                if len(x):
                    self.seam.append(
                        ((y, x), (y - step, x) if axis == 0 else (y, x - step))
                    )
        gray = cv.cvtColor(a, cv.COLOR_BGR2GRAY)
        gray[~known] = 127
        seg = cv.createLineSegmentDetector(cv.LSD_REFINE_STD).detect(gray)[0]
        if seg is None:
            return
        q = seg[:, 0, :].reshape(-1, 2, 2)
        q = np.concatenate([q, q[:, ::-1]])
        length = np.linalg.norm(q[:, 0] - q[:, 1], axis=1)
        end = q[:, 1]
        sel = (length >= C["min_length"]) & (
            sample(self.outer, end[:, None])[:, 0] < 15
        )
        end = end[sel]
        length = length[sel]
        if len(end) == 0:
            return
        v = (end - q[sel, 0]) / length[:, None]
        n = v[:, ::-1] * np.float32([-1, 1])
        line = end[:, None] + v[:, None] * np.arange(-6, 32)[None, :, None]
        touch = sample(np.float32(t), line) > 0.5
        i = touch.argmax(1)
        p = end + v * (i - 6.5)[:, None]
        use = (i > 0) & (i < 22) & (touch.sum(1) >= 11)
        # All rows of a validation probe must lie within its physical surface.
        s = (
            p[:, None]
            + v[:, None] * np.float32([-11, -9, -7, -5, 5, 8, 11])[None, :, None]
        )
        use &= (sample(safe.astype("f"), s[:, :4]) > 0.8).all(1) & (
            sample(self.inner, s[:, 4:]) > 1.0
        ).all(1)
        ids = []
        for j in np.argsort(-length):
            if not use[j]:
                continue
            if any(
                np.linalg.norm(p[j] - p[h]) < 1.6 and v[j] @ v[h] > 0.94 for h in ids
            ):
                continue
            ids.append(j)
        if not ids:
            return
        n = n[ids]
        v = v[ids]
        p = p[ids]
        offsets = np.arange(-13, 14)

        def grid(ds):
            return (
                p[:, None, None]
                + v[:, None, None] * np.array(ds)[None, :, None, None]
                + n[:, None, None] * offsets[None, None, :, None]
            )

        def gather(b, grid):
            return sample(b, grid.reshape(-1, 27, 2)).reshape(len(ids), -1, 27)

        ext = grid([-11, -9, -7, -5])
        good = gather(np.float32(safe), ext) > 0.9
        dx, dy = deriv(a)
        u = profile(gather(dx, ext), gather(dy, ext), n)
        ref = np.median(u * good, axis=1)
        z = np.argmax(abs(ref[:, 12:15]), axis=1) + 12
        amp = ref[np.arange(len(ids)), z]
        strong = (abs(amp) > max(38, self.base * 0.17)) & (
            np.mean((u[:, :, 13] * np.sign(amp)[:, None]) > 20, axis=1) >= 0.75
        )
        if not strong.any():
            return
        # Pair an edge with the nearest visible edge of reverse polarity.
        dist = offsets[None, :] + 13 - z[:, None]
        back = ref * np.sign(amp)[:, None]
        low = (back < -np.maximum(38, abs(amp[:, None]) * 0.24)) & (abs(dist) >= 2)
        low &= (
            (back <= np.roll(back, 1, axis=1))
            & (back <= np.roll(back, -1, axis=1))
            & good.all(1)
        )
        k = np.argmin(np.where(low, abs(dist), 99), axis=1)
        self.w = dist[np.arange(len(k)), k][strong]
        self.pair = low.any(1)[strong]
        self.pairs = int(self.pair.sum())
        self.n = int(strong.sum())
        self.xy = grid([4, 6, 9, 12])[strong]
        self.nrm = n[strong]
        self.z = z[strong]
        self.amp = amp[strong]
        self.refs = np.round(np.hstack((p[strong], v[strong])), 3).tolist()

    def evaluate(self, a, done):
        t = self.t
        frac = float(done[t].mean())

        def pull(b):
            return sample(b, self.xy.reshape(-1, 27, 2)).reshape(self.n, -1, 27)

        dx, dy = deriv(a)
        mag = cv.magnitude(dx, dy)
        inside = (self.inner > 4) & done
        detail = (
            float(np.percentile(mag[inside], 90) / max(1, self.base))
            if inside.any()
            else 0.0
        )
        jumps = [abs(a[i].astype("f") - a[j]).mean(1) for i, j in self.seam]
        seam = (
            float(np.mean(np.exp(-np.concatenate(jumps) / max(16, self.base * 0.15))))
            if jumps
            else 0.0
        )
        conn = angle = width = 0.0
        if self.n:
            norm = self.nrm
            x, y = pull(dx), pull(dy)
            g = profile(x, y, norm) * np.sign(self.amp[:, None, None])
            h = np.hypot(x, y)
            d = np.arange(27)[None, None, :] - self.z[:, None, None]
            safe = pull(np.float32(done & t)) > 0.995
            strength = np.clip(g / (abs(self.amp[:, None, None]) * 0.64), 0, 1) * safe
            prob = strength * np.exp(-0.5 * (d / 2.1) ** 2)
            best = np.argmax(prob, axis=2)

            def pick(r):
                return np.take_along_axis(r, best[:, :, None], axis=2)[:, :, 0]

            align = pick(g / np.maximum(h, 1)).clip(0, 1)
            conf = prob.max(2)
            conn = float(np.mean(0.65 * conf.mean(1) + 0.35 * conf.min(1)))
            angle = float(np.mean(align**10 * np.sqrt(conf)))
            if self.pairs:
                gap = np.arange(27)[None, None, :] - best[:, :, None]
                w = self.w[:, None, None]
                reverse = np.clip(
                    -g / np.maximum(38, abs(self.amp[:, None, None]) * 0.34), 0, 1
                )
                fit = np.exp(-0.5 * ((gap - w) / np.maximum(1.0, 0.19 * abs(w))) ** 2)
                width = float(
                    (
                        np.max(reverse * fit * safe * (gap * w > 0), axis=2)
                        * np.sqrt(conf)
                    )[self.pair].mean()
                )
            else:
                width = conn
        row = dict(
            connection=conn, direction=angle, width=width, seam=seam, coverage=frac
        )
        return dict(
            row, detail=detail, score=sum(C["weights"][k] * v for k, v in row.items())
        )

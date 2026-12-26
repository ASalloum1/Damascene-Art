"""Coordinates are normalized within each visible plane. Only intact RGB can be sampled."""

import numpy as np, cv2 as cv
from scipy.ndimage import distance_transform_edt
from auto_face import polygon


class Plane:
    def __init__(self, a, m, f, flipx=False, flipy=False, side=False):
        w, h = 1000, (265 if side else 1000)
        scales = [(v - 1) / (n - 1) for v, n in zip([w, h], f["rectified_size"])]
        H = np.diag(scales + [1]) @ np.float64(f["image_to_face"])
        if flipx:
            H[0] = (w - 1) * H[2] - H[0]
        if flipy:
            H[1] = (h - 1) * H[2] - H[1]
        self.H = H
        self.inv = np.linalg.inv(H)
        self.field = polygon(m.shape, f["corners"])
        self.safe = self.field & ~m
        self.a = a.copy()
        self.a[~self.safe] = 127
        self.w = w
        self.h = h
        self.im = self.warp(self.a)
        self.ok = self.warp(self.safe.astype("f")) > 0.99999
        self.gray = cv.cvtColor(self.im, cv.COLOR_BGR2GRAY).astype("f")
        self._nearest = None

    def warp(self, x):
        return cv.warpPerspective(x, self.H, (self.w, self.h))

    def coords(self, sel):
        xy = np.float32(np.column_stack(np.where(sel)[::-1]))
        return cv.perspectiveTransform(xy[:, None], self.H)[:, 0].T

    def sample(self, u, v):
        # Remap once from the native observation. Reject bilinear footprints
        # crossing the loss, except for a tiny inward snap at the polygon rim.
        q = np.float32(np.column_stack([u, v]))
        src = cv.perspectiveTransform(q[:, None], self.inv)[:, 0]

        def remap(a, c, flag):
            return cv.remap(a, c.reshape(-1, 1, 2), None, flag)[:, 0]

        out = []
        valid = []
        for s in np.array_split(src, 1 + len(src) // 24000):
            ok = remap(np.float32(self.safe), s, cv.INTER_LINEAR) > 0.99999
            pix = remap(self.a, s, cv.INTER_LINEAR)
            sharp = (
                remap(
                    cv.erode(np.uint8(self.safe), np.ones((5, 5), "uint8")),
                    s,
                    cv.INTER_NEAREST,
                )
                > 0
            )
            pix[sharp] = remap(self.a, s, cv.INTER_CUBIC)[sharp]
            if (~ok).any():
                if self._nearest is None:
                    self._nearest = distance_transform_edt(
                        ~self.safe, return_distances=False, return_indices=True
                    )
                yy, xx = np.rint(s[~ok]).astype(int).T[::-1]
                y, x = self._nearest[
                    :, yy.clip(0, len(self.a) - 1), xx.clip(0, self.a.shape[1] - 1)
                ]
                pix[~ok] = self.a[y, x]
                ok[~ok] = np.hypot(y - yy, x - xx) <= 4
            out.append(pix)
            valid.append(ok)
        return np.vstack(out), np.concatenate(valid)

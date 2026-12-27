"""Recompose native wood, repeating inlay and a verified local medallion. No hidden examples."""

from .detect import cfg, cv, np, sample

diamond = np.float32([[0, -1], [1, 0], [0, 1], [-1, 0]])


def correlation(x, y):
    if min(x.std(), y.std()) < 1:
        return 0.0
    return float(np.corrcoef(x.ravel(), y.ravel())[0, 1])


def inspect(raw, visible, F, I, T):
    g = cv.cvtColor(raw, cv.COLOR_BGR2GRAY)
    H = cv.getPerspectiveTransform(diamond, np.float32(T))
    u = np.linspace(-0.81, 0.81, 99, dtype="f")
    uv = np.dstack(np.meshgrid(u, u))
    xy = cv.perspectiveTransform(uv, H)
    ok = np.abs(uv).sum(2) < 0.77
    if sample(visible, xy[ok]).min() < 0.999:
        return None
    t = sample(g, xy).astype(float)
    repeat = [correlation(t[ok], np.rot90(t, j)[ok]) for j in [1, 2, 3]]
    if min(repeat) < cfg["min_rotation_corr"] or t[ok].std() < 19:
        return None
    rails = []
    contrasts = []
    for j in range(4):
        # Exclude ends, and use only alternating sections to estimate rail structure.
        s = np.linspace(0.12, 0.88, 160)[:, None, None]
        along = lambda q: q[j] * (1 - s) + q[(j + 1) % 4] * s
        xy = (
            along(F)
            + (along(I) - along(F)) * np.linspace(-0.15, 1.10, 51)[None, :, None]
        )
        if sample(visible, xy).min() < 0.999:
            return None
        a = sample(g, xy).astype(float)
        rails.append(
            (
                a.reshape(8, 20, -1)[::2].mean((0, 1)),
                a.reshape(8, 20, -1)[1::2].mean((0, 1)),
            )
        )
        v = rails[-1][0]
        contrasts.append(
            float(min(v[6:14].max() - v[14:19].min(), v[39:46].max() - v[33:39].min()))
        )
    corrs = [correlation(x[1], rails[(i + 2) % 4][0]) for i, x in enumerate(rails)]
    if min(corrs) < cfg["min_stripe_corr"] or min(contrasts) < cfg["min_rail_contrast"]:
        return None
    return dict(local_rotations=repeat, held_out_rails=corrs, contrast=contrasts)


def wood(raw, visible, c, b, r, xy, uv):
    # Estimate lighting from clear surrounding wood. Reuse short grain strips
    # at native resolution, oriented parallel to the visible longitudinal grain.
    zz = np.arange(-1.65, 1.66, 1 / r, dtype="f")
    grid = np.float32(np.dstack(np.meshgrid(zz, zz)))
    pts = c + grid @ b * r
    color = sample(raw, pts).astype("f")
    good = (
        (sample(visible, pts) > 0.999)
        & (np.abs(grid[:, :, 0]) < 1.46)
        & (np.abs(grid[:, :, 1]) < 1.21)
        & (np.abs(grid).sum(2) > 1.21)
    )
    if good.sum() < r * r * 0.27:
        return None
    med = np.median(color[good], axis=0)
    good &= np.linalg.norm(color - med, axis=2) < 53
    if good.sum() < r * r * 0.21 or med[2] - med[0] < 14:
        return None

    def blur(a):
        return cv.GaussianBlur(a, (0, 0), max(2, r * 0.20))

    gridlight = (
        blur(color * good[:, :, None])
        / np.maximum(0.0001, blur(np.float32(good)))[:, :, None]
    )
    target = (uv - zz[0]) * r
    illumination = sample(gridlight, target)
    if (sample(blur(np.float32(good)), target) < 0.0001).any():
        return None
    # Search nearby translations on each flank and keep the first clean sample.
    missing = np.ones(len(xy), bool)
    grain = np.zeros_like(illumination)
    safe = cv.erode(np.uint8(good), np.ones((3, 3), np.uint8)).astype("f")

    # A masked mean prevents the colour of the blank mask from contaminating
    # the high-frequency residual of a nearby patch.
    def local_mean(a):
        return cv.GaussianBlur(a, (0, 0), max(1.7, r * 0.045))

    density = local_mean(np.float32(good))
    fine = (
        color
        - local_mean(color * good[:, :, None]) / np.maximum(0.001, density)[:, :, None]
    )
    for sign in [1, -1]:
        for offset in [0.43, 0.76, 0.26, 0.92, 1.12, 0.13, 0.57, 1.30]:
            ix = np.flatnonzero(missing)
            if not len(ix):
                break
            donor = target[ix].copy()
            donor[:, 0] += np.sign(uv[ix, 0]) * r * offset * sign
            ok = sample(safe, donor) > 0.999
            if ok.any():
                grain[ix[ok]] = np.clip(sample(fine, donor[ok]), -19, 19)
                missing[ix[ok]] = False
    if missing.mean() > 0.15:
        return None
    return illumination + grain


def synthesize(photo, mask, pending, geom):
    region, D, B, F, I, T = geom
    raw = photo.copy()
    raw[mask] = 127
    visible = np.float32(~mask)
    stats = inspect(raw, visible, F, I, T)
    if not stats:
        return None, "weak_rotation_or_rail"
    axis = F[2] - F[0]
    length = np.linalg.norm(axis)
    axis = axis / length
    b = np.array([[axis[1], -axis[0]], axis])
    # Infer a touching diamond from the spacing of the gaps and the
    # measured ends of the intact frame. Use a single shared radius.
    r = (D - length) / 2
    if not 0.075 * D < r < 0.2 * D:
        return None, "inconsistent_spacing"
    n, cc, stat, centroids = cv.connectedComponentsWithStats(np.uint8(region))
    if n != 3:
        return None, "invalid_pair"
    out = np.zeros_like(photo)
    source = np.zeros(mask.shape, "uint8")
    results = []
    H = cv.getPerspectiveTransform(diamond, np.float32(T))
    for sign, tip in [(-1, F[0]), (1, F[2])]:
        # Extend the tip to the first hidden pixel only when an adjoining
        # pale rail actually reaches the mask. Never assume a contact otherwise.
        along = np.arange(-max(4, int(0.065 * r)), max(5, int(0.07 * r)))
        check = tip + sign * along[:, None] * axis
        hidden = sample(visible, check) < 0.5
        if hidden.any() and not hidden[0]:
            j = hidden.argmax()
            if j >= 2 and sample(raw, check[j - 2 : j]).mean() > 135:
                tip = check[j - 1]
        c = tip + sign * r * axis
        if not (0 <= round(c[0]) < mask.shape[1] and 0 <= round(c[1]) < mask.shape[0]):
            return None, "outside_frame"
        idx = cc[round(c[1]), round(c[0])]
        if not idx or np.linalg.norm(centroids[idx] - c) > 0.25 * r:
            return None, "off_center"
        use = (cc == idx) & pending
        xy = np.float32(np.column_stack(np.where(use)[::-1]))
        uv = (xy - c) @ b.T / r
        rho = np.abs(uv).sum(1)
        if not len(rho) or rho.min() > 0.10 or np.max(np.abs(uv)) > 1.55:
            return None, "irregular_extent"
        # Avoid cutting off the proposed rim on an irregular or partly restored mask.
        edge = c + np.concatenate(
            [np.linspace(diamond[i], diamond[(i + 1) % 4], 100) for i in range(4)]
        ) @ b * (r * 0.967)
        clear = float((sample(np.float32(use), edge) > 0.5).mean())
        if clear < cfg["min_clear_fraction"]:
            return None, "clipped_ornament"
        colors = np.zeros((len(xy), 3), "f")
        codes = np.zeros(len(xy), "uint8")
        back = rho > 1.0
        if back.any():
            fill = wood(raw, visible, c, b, r, xy[back], uv[back])
            if fill is None:
                return None, "no_matching_grain"
            colors[back] = fill
            codes[back] = 32
        # The inset measures the original inlay width. Allow modest resizing
        # to keep a complete diamond, including its fine dark outline.
        width = np.median(
            [
                abs(np.linalg.det([F[(j + 1) % 4] - F[j], I[j] - F[j]]))
                / np.linalg.norm(F[(j + 1) % 4] - F[j])
                for j in range(4)
            ]
        )
        inner = np.clip(1 - 1.11 * width / r, 0.67, 0.82)
        core = rho <= inner
        points = cv.perspectiveTransform(
            np.float32(uv[core, None, :] * (-sign / inner)), H
        )[:, 0]
        if sample(cv.erode(visible, np.ones((5, 5), np.uint8)), points).min() < 0.999:
            return None, "masked_unit"
        colors[core] = sample(raw, points, cv.INTER_CUBIC)
        codes[core] = 33
        strip = (rho > inner) & (rho < 1.045)
        sector = (
            np.floor((np.arctan2(uv[:, 1], uv[:, 0]) + np.pi / 2) * 2 / np.pi).astype(
                int
            )
        ) % 4
        for j in range(4):
            take = strip & (sector == j)
            if not take.any():
                continue
            u = (uv[take] @ diamond[(j + 1) % 4]) / rho[take]
            j0 = (j + (2 if sign > 0 else 0)) % 4
            j1 = (j0 + 1) % 4
            frac = np.clip(np.sqrt(2) * r / np.linalg.norm(F[j0] - F[j1]), 0.32, 0.68)
            # Measure position along the strip rather than the radial fan;
            # keep the short inlay cells perpendicular to their original rails.
            tangent = (diamond[(j + 1) % 4] - diamond[j]) / np.sqrt(2)
            along = uv[take] @ tangent * r
            t = (0.5 + (u - 0.5) * frac)[:, None]
            f = (1 - t) * F[j0] + t * F[j1]
            i = (1 - t) * I[j0] + t * I[j1]
            coord = f + (i - f) * ((1 - rho[take]) / (1 - inner))[:, None]
            rail = F[j1] - F[j0]
            line = rail / np.linalg.norm(rail)
            coord += (along - (coord - (F[j0] + F[j1]) * 0.5) @ line)[:, None] * line
            if sample(visible, coord).min() < 0.999:
                return None, "masked_strip"
            band = sample(raw, coord)
            weight = np.clip((1.026 - rho[take]) / 0.026, 0, 1)[:, None]
            colors[take] = colors[take] * (1 - weight) + band * weight
            codes[take & (rho < 1.026)] = 34
        if not codes.all():
            return None, "no_source"
        out[use] = np.uint8(np.clip(np.rint(colors), 0, 255))
        source[use] = codes
        results.append(
            dict(
                center=c.tolist(),
                radius=float(r),
                inset_fraction=float(inner),
                clear=clear,
                component=int(idx),
                pixels=int(use.sum()),
            )
        )
    stats.update(units=results, outer=F.tolist(), inset=I.tolist(), tile=T.tolist())
    return (out, source, stats), None

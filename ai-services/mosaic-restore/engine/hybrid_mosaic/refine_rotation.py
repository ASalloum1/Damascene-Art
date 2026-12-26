"""Optional local registration and colour correction after an evidence-based rotation."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

CONFIG = Path(__file__).with_name('rotation_refinement.json')


def erode(mask, radius):
    kernel = np.ones((2 * radius + 1, 2 * radius + 1), np.uint8)
    return cv2.erode(mask.astype(np.uint8), kernel, borderType=cv2.BORDER_CONSTANT, borderValue=0) > 0


def features(image):
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gray = cv2.GaussianBlur(gray, (0, 0), 1.1)
    gradients = [cv2.Sobel(gray, -1, dx, dy, scale=.25).clip(-55, 55)
                 for dx, dy in [(1, 0), (0, 1)]]
    return np.dstack([*gradients, .35 * (gray - cv2.GaussianBlur(gray, (0, 0), 8))])


def align_donor(target, donor, known, valid, distance, scale, config, *, return_map=False):
    radius = max(4, round(config['template_radius'] * scale))
    search = max(3, round(config['search_radius'] * scale))
    step = max(4, round(config['patch_stride'] * scale))
    extent = radius + search
    target_features, donor_features = features(target), features(donor)
    # Patches and their derivative filters must see valid pixels on both sides.
    eligible = erode(known, radius + 4) & erode(valid, extent + 4)
    check_width = max(6, round(11 * scale))
    eligible &= (distance > radius + check_width + 5) & (distance <= 88 * scale + 5)
    ys, xs = np.nonzero(eligible[::step, ::step])
    ygrid, xgrid = np.mgrid[-search:search+1, -search:search+1]
    penalty = .00034 * (xgrid**2 + ygrid**2) / scale**2
    points, shifts, confidence = [], [], []
    for y, x in zip(ys * step, xs * step):
        patch = target_features[y-radius:y+radius+1, x-radius:x+radius+1]
        if patch.std() < 8:
            continue
        window = donor_features[y-extent:y+extent+1, x-extent:x+extent+1]
        scores = cv2.matchTemplate(window, patch, cv2.TM_CCORR_NORMED)
        v, u = np.unravel_index(np.argmax(scores - penalty), scores.shape)
        score = float(scores[v, u])
        if score >= config['patch_min_correlation']:
            points.append([x, y])
            shifts.append([u-search, v-search])
            confidence.append(score)
    if len(points) < max(2, config['minimum_matches']):
        return (donor, 0, None) if return_map else (donor, 0)
    stride = max(4, round(8 * scale))
    h, w = known.shape
    gy, gx = np.mgrid[0:h+stride:stride, 0:w+stride:stride]
    d, indices = cKDTree(points).query(np.c_[gx.ravel(), gy.ravel()], k=min(90, len(points)))
    weights = np.array(confidence)[indices]**5 * np.exp(-.5 * (d/(68*scale))**2)
    shifts = np.asarray(shifts)[indices]
    for _ in range(3):
        weights /= np.maximum(weights.sum(1, keepdims=True), 1e-9)
        center = (weights[:, :, None] * shifts).sum(1)
        weights /= np.maximum(1, np.linalg.norm(shifts-center[:, None], axis=2)/(3*scale))
    weights /= np.maximum(weights.sum(1, keepdims=True), 1e-9)
    field = (weights[:, :, None]*shifts).sum(1) * np.exp(-.5*(d[:, :1]/(150*scale))**2)
    field = cv2.GaussianBlur(field.reshape(*gx.shape, 2).astype(np.float32), (0, 0), 3.4)
    yy, xx = np.indices((h, w), dtype=np.float32)
    offset = cv2.remap(field, xx/stride, yy/stride, cv2.INTER_LINEAR)
    xy = np.dstack([xx, yy]) + offset
    aligned = cv2.remap(donor, xy, None, cv2.INTER_LINEAR)
    support = cv2.remap(valid.astype(np.float32), xy, None, cv2.INTER_LINEAR) > .99999
    aligned[~support] = donor[~support]
    if return_map:
        xy[~support] = np.dstack([xx, yy])[~support]
        return aligned, len(points), xy
    return aligned, len(points)


def color_field(target, donor, domain, anchors, config):
    """Interpolate observed per-channel residuals across similar donor colours."""
    h, w = domain.shape
    ratio = min(.5, config['maximum_color_grid_side'] / max(w, h))
    dims = (max(1, round(w*ratio)), max(1, round(h*ratio)))
    def small(a):
        return cv2.resize(a.astype(np.float32), dims, interpolation=cv2.INTER_AREA)
    guide = small(cv2.GaussianBlur(donor.astype(np.float32), (0, 0), 1.3))
    obs = small(cv2.GaussianBlur(target.astype(np.float32), (0, 0), 1.3))
    inside = small(domain) > .45
    anchor = (small(anchors) > .999) & inside
    if not anchor.any():
        return donor
    y, x = np.nonzero(inside)
    ids = np.full(inside.shape, -1)
    ids[y, x] = np.arange(len(y))
    starts, ends, weights = [], [], []
    for dy, dx in [(0, 1), (1, 0)]:
        ok = (y+dy < inside.shape[0]) & (x+dx < inside.shape[1])
        a, b = y[ok], x[ok]
        ok = inside[a+dy, b+dx]
        a, b = a[ok], b[ok]
        diff = np.linalg.norm(guide[a, b] - guide[a+dy, b+dx], axis=1)
        starts.append(ids[a, b])
        ends.append(ids[a+dy, b+dx])
        weights.append(.012 + np.exp(-.5 * (diff/11)**2))
    i, j, v = map(np.concatenate, (starts, ends, weights))
    n = len(y)
    fidelity = anchor[inside].astype(float) * 1.5
    diagonal = np.bincount(i, v, minlength=n) + np.bincount(j, v, minlength=n) + fidelity + .00024
    matrix = coo_matrix((np.r_[diagonal, -v, -v], (np.r_[np.arange(n), i, j],
                          np.r_[np.arange(n), j, i])), shape=(n, n)).tocsc()
    residual = np.clip(obs-guide, -config['color_limit'], config['color_limit'])
    correction = np.zeros_like(guide)
    correction[inside] = spsolve(matrix, residual[inside] * fidelity[:, None])
    return np.uint8(np.clip(donor + cv2.resize(correction, (w, h)), 0, 255).round())


def correlation(a, b, region):
    x, y = features(a)[region, :2], features(b)[region, :2]
    norm = np.linalg.norm(x) * np.linalg.norm(y)
    return float((x*y).sum()/norm) if norm > 0 else None


def rotation_variants(image, damage, face, transforms, config):
    """Apply donor-to-image homographies in baseline priority order. Unsupported pixels retain the input."""
    if image is None or image.dtype != np.uint8 or image.ndim != 3 or image.shape[2] != 3:
        raise ValueError('Expected an 8-bit BGR image')
    damage, face = np.asarray(damage, bool), np.asarray(face, bool)
    if face.shape != image.shape[:2] or damage.shape != face.shape:
        raise ValueError('Mask and face must match the image dimensions')
    target = face & damage
    result = {key:image.copy() for key in ('baseline', 'alignment', 'color', 'both', 'guarded')}
    covered = np.zeros_like(target)
    diagnostics = []
    if not target.any():
        return result, covered, diagnostics
    scale = float(np.clip(max(cv2.boundingRect(face.astype('uint8'))[2:])/1200, .32, 1.5))
    x, y, w, h = cv2.boundingRect(target.astype(np.uint8))
    margin = max(90, round(160*scale))
    x0, y0 = max(0,x-margin), max(0,y-margin)
    roi = np.s_[y0:y+h+margin, x0:x+w+margin]
    obs, local_face, hole = image[roi], face[roi], damage[roi]
    known = local_face & ~hole
    distance = cv2.distanceTransform((~hole).astype('uint8'), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    for matrix in transforms:
        H = np.asarray(matrix, dtype=float)
        if H.shape != (3,3) or not np.isfinite(H).all() or np.linalg.matrix_rank(H)<3:
            raise ValueError('Invalid donor homography')
        translation = np.array([[1,0,-x0],[0,1,-y0],[0,0,1]])
        local_H = translation @ H
        size = hole.shape[::-1]
        donor = cv2.warpPerspective(image, local_H, size)
        valid = cv2.warpPerspective((face & ~damage).astype(np.float32), local_H, size) > .999
        take = target[roi] & valid & ~covered[roi]
        if not take.any():
            continue
        aligned, matches = align_donor(obs, donor, known, valid, distance, scale, config)
        outer = max(6, round(11*scale))
        check = erode(valid & known, 4) & (distance >= 5) & (distance <= outer)
        anchors = erode(valid & known, 5) & (distance > outer+6)
        domain = local_face & valid
        colored = color_field(obs, donor, domain, anchors, config)
        both = color_field(obs, aligned, domain, anchors, config) if matches else colored
        enough = check.sum() >= config['minimum_check_pixels']
        before = correlation(obs, donor, check) if enough else None
        after = correlation(obs, aligned, check) if enough else None
        use_align = bool(matches and before is not None and after is not None and
                         after-before >= config['minimum_correlation_gain'])
        base, corrected = (aligned, both) if use_align else (donor, colored)
        def color_error(candidate):
            return float(np.abs(obs[check].astype(float)-candidate[check]).mean()) if enough else None
        old_error, new_error = color_error(base), color_error(corrected)
        use_color = bool(enough and old_error-new_error >= config['minimum_color_gain'])
        options = (donor, aligned, colored, both, corrected if use_color else base)
        for output, candidate in zip(result.values(), options):
            output[roi][take] = candidate[take]
        covered[roi] |= take
        diagnostics.append(dict(matches=matches, check_pixels=int(check.sum()), alignment_used=use_align,
                                color_used=use_color, correlation=[before,after], color_mae=[old_error,new_error]))
    return result, covered, diagnostics


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ('image','mask','face','transforms','output'):
        parser.add_argument('--'+key, type=Path, required=True)
    parser.add_argument('--config', type=Path, default=CONFIG)
    args = parser.parse_args()
    def read(path, mode):
        image = cv2.imread(str(path), mode)
        if image is None:
            raise ValueError(f'Could not read {path}')
        return image
    image = read(args.image, cv2.IMREAD_COLOR)
    outputs, support, log = rotation_variants(image, read(args.mask,0), read(args.face,0),
                                  json.loads(args.transforms.read_text()), json.loads(args.config.read_text()))
    args.output.mkdir(parents=True, exist_ok=True)
    for name, data in {**outputs, 'support':support.astype('uint8')*255}.items():
        path = args.output/(name+'.png')
        if not cv2.imwrite(str(path), data) or not np.array_equal(cv2.imread(str(path), -1),data):
            raise IOError(path)
    (args.output/'decision.json').write_text(json.dumps(log, indent=2))


if __name__ == '__main__':
    main()

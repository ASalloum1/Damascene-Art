"""Aesthetic patch synthesis. Donor pixels are always observed."""
import cv2
import numpy as np


def composite(image, proposal, mask):
    if image.shape != proposal.shape or mask.shape != image.shape[:2] or mask.dtype != bool:
        raise ValueError("Expected matching RGB images and a boolean mask")
    return np.where(mask[..., None], proposal, image)


def seam(cost):
    """Minimum accumulated vertical cut in an overlap strip."""
    energy = cost.copy()
    back = np.zeros(cost.shape, np.int32)
    for y in range(1, len(cost)):
        prev = np.pad(energy[y-1], 1, constant_values=np.inf)
        choices = np.stack([prev[i:i+cost.shape[1]] for i in range(3)])
        back[y] = choices.argmin(0) - 1
        energy[y] += choices.min(0)
    line = np.empty(len(cost), np.int32)
    line[-1] = energy[-1].argmin()
    for y in range(len(cost)-1, 0, -1):
        line[y-1] = line[y] + back[y, line[y]]
    return np.arange(cost.shape[1])[None, :] >= line[:, None]


def synthesize(image, missing, target, cfg, prior=None, donors=None):
    """Propagate offsets on a tile lattice and refine by shrinking random search.
    Optional generated prior guides selection only on unknown pixels.
    """
    if image.dtype != np.uint8 or image.ndim != 3 or image.shape[2] != 3:
        raise ValueError("Expected uint8 BGR")
    if any(m.dtype != bool or m.shape != image.shape[:2] for m in (missing, target)):
        raise ValueError("Invalid mask")
    if np.any(target & ~missing):
        raise ValueError("Target must be marked missing")
    if prior is not None and prior.shape != image.shape:
        raise ValueError("Invalid prior dimensions")
    if not target.any():
        return image.copy()
    p, o = cfg['patch'], cfg['overlap']
    if not 0 < o < p <= min(target.shape):
        raise ValueError("Invalid tile geometry")
    eligible = ~missing if donors is None else donors & ~missing
    valid = cv2.boxFilter(eligible.astype(np.float32), -1, (p,p), anchor=(0,0),
                          normalize=False, borderType=cv2.BORDER_CONSTANT) >= p*p
    locations = np.argwhere(valid)
    if not len(locations):
        raise ValueError("No intact donor tiles")
    rng = np.random.default_rng(cfg['seed'])
    stride = p-o
    ys,xs = np.where(target)
    def axis(lo, hi, end):
        return sorted({min(i,end-p) for i in range(max(0,lo-o),hi+1,stride)})
    tiles = [(y,x) for y in axis(ys.min(),ys.max(),len(image))
             for x in axis(xs.min(),xs.max(),image.shape[1]) if target[y:y+p,x:x+p].any()]
    if not tiles:
        raise ValueError("No target tiles")
    observed = image.copy()
    observed[missing] = 0
    lab = cv2.cvtColor(observed, cv2.COLOR_BGR2LAB).astype(np.float32)
    guide = lab if prior is None else cv2.cvtColor(prior, cv2.COLOR_BGR2LAB).astype(np.float32)
    out = observed.copy()
    known = ~missing.copy()
    offsets = {}
    for y,x in tiles:
        win = np.s_[y:y+p,x:x+p]
        local = cv2.cvtColor(out[win],cv2.COLOR_BGR2LAB).astype(np.float32)
        weights = np.where(known[win], 1., cfg['prior_weight'] if prior is not None else 0.)
        ref = np.where(known[win][...,None],local,guide[win])
        def score(a,b):
            delta = lab[a:a+p,b:b+p]-ref
            return np.sum((delta*delta).sum(2)*weights)
        candidates = list(locations[rng.integers(len(locations),size=cfg['samples'])])
        for neighbor in [(y-stride,x),(y,x-stride)]:
            if neighbor in offsets:
                dy,dx = offsets[neighbor]
                a,b = y+dy,x+dx
                if 0<=a<len(valid) and 0<=b<valid.shape[1] and valid[a,b]:
                    candidates.append((a,b))
        a,b = min(candidates,key=lambda ab:score(*ab))
        best = score(a,b)
        radius = max(image.shape[:2])
        while radius:
            i,j = np.array((a,b))+rng.integers(-radius,radius+1,size=2)
            if 0<=i<len(valid) and 0<=j<valid.shape[1] and valid[i,j]:
                error = score(i,j)
                if error < best:
                    a,b,best = i,j,error
            radius //= 2
        offsets[y,x] = (a-y,b-x)
        patch = image[a:a+p,b:b+p]
        use = target[win].copy()
        cost = ((out[win].astype(np.float32)-patch)**2).mean(2)
        if cfg['quilting']:
            for horizontal in (False,True):
                overlap = known[win][:o].T if horizontal else known[win][:,:o]
                band = cost[:o].T if horizontal else cost[:,:o]
                keep = seam(band) | ~overlap
                if horizontal:
                    use[:o] &= keep.T
                else:
                    use[:,:o] &= keep
        use |= target[win] & ~known[win]
        out[win][use] = patch[use]
        known[win][use] = True
    if not known[target].all():
        raise RuntimeError("Incomplete synthesis")
    return composite(image,out,target)


def texture_fusion(generated, retrieved, mask):
    """Preserve the generator's boundaries; transfer only fine luminance texture."""
    base=cv2.cvtColor(generated,cv2.COLOR_BGR2LAB)
    donor=cv2.cvtColor(retrieved,cv2.COLOR_BGR2LAB)
    l=donor[:,:,0].astype(np.float32)
    detail=l-cv2.GaussianBlur(l,(0,0),1)
    # Suppress donor ornament edges and incompatible material colors.
    delta=np.linalg.norm(base.astype(np.float32)-donor,axis=2)
    confidence=np.exp(-delta/30)*np.exp(-np.abs(detail)/20)
    inward=cv2.distanceTransform(mask.astype(np.uint8),cv2.DIST_L2,3)
    base[:,:,0]=np.clip(base[:,:,0]+detail*confidence*np.minimum(1,inward/3),0,255)
    return composite(generated,cv2.cvtColor(base,cv2.COLOR_LAB2BGR),mask)

"""Compose reviewed native-coordinate proposals; inputs contain no intact reference."""
import hashlib
import importlib.util
import json
from pathlib import Path

import cv2
import numpy as np


LABELS = {0: 'original', 1: 'rotation', 2: 'periodic_estimate', 3: 'retrieved_piece',
          4: 'retrieved_apf_blend', 5: 'designed_completion', 6: 'unresolved'}


def digest(array):
    return hashlib.sha256(np.ascontiguousarray(array).tobytes()).hexdigest()


def artifact(folder, spec, shape, binary=False):
    path = folder / spec['file']
    blob = path.read_bytes()
    if hashlib.sha256(blob).hexdigest() != spec['sha256']:
        raise ValueError(f'Candidate fingerprint mismatch: {path}')
    a = cv2.imdecode(np.frombuffer(blob, np.uint8), cv2.IMREAD_UNCHANGED)
    wanted = shape[:2] if binary else shape
    if a is None or a.shape != wanted or a.dtype != np.uint8:
        raise ValueError(f'Unexpected image dimensions or encoding: {path}')
    if binary:
        if not np.isin(a, [0,1,255]).all():
            raise ValueError(f'Expected binary mask: {path}')
        return a > 0
    return a


def designed_center(photo, damage, geometry):
    """Render using native face corners and consecutive visible star tips."""
    from faces import homography
    module_path = Path(__file__).resolve().parents[1]/'central_design_02/design.py'
    spec = importlib.util.spec_from_file_location('frozen_center_v1',module_path)
    renderer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(renderer)
    size = (600,600)
    H = homography(geometry['corners'],size,photo.shape)
    landmarks = np.asarray(geometry['tips'],np.float32)
    if landmarks.shape != (7,2) or not np.isfinite(landmarks).all():
        raise ValueError('Designed Center v1 requires seven consecutive visible star tips')
    tips = cv2.perspectiveTransform(landmarks[None],H)[0]
    ix, iy = tips.round().astype(int).T
    if np.any((ix<0)|(iy<0)|(ix>=size[0])|(iy>=size[1])):
        raise ValueError('Tip falls outside the rectified face')
    hidden = photo.copy()
    hidden[damage] = 125
    view = cv2.warpPerspective(hidden,H,size)
    visible = cv2.warpPerspective(np.float32(~damage),H,size)>.99999
    if not visible[iy,ix].all():
        raise ValueError('Tip intersects damage')
    view[~visible] = 125
    atlas, info = renderer.construct(view,visible,tips)
    cx,cy = np.rint(info['pose'][2]).astype(int)
    if not (0<=cx<600 and 0<=cy<600) or visible[cy,cx]:
        raise ValueError('The centre of this design must fall inside the loss')
    return renderer.to_native(atlas,H,photo,damage)


def compose(photo, damage, manifest, workdir=None, visible=None):
    """Decisions depend on reviewed evidence per region, not on target-reference scores."""
    manifest = Path(manifest)
    spec = json.loads(manifest.read_text())
    if digest(photo) != spec['observed_bgr_sha256'] or digest(damage) != spec['damage_bool_sha256']:
        raise ValueError('Evidence belongs to a different observation or physical mask')
    folder = manifest.parent
    provenance = np.where(damage, 6, 0).astype(np.uint8)
    result = photo.copy()
    assigned = np.zeros_like(damage)
    log = []
    for index,region in enumerate(spec['regions']):
        use = artifact(folder,region['mask'],photo.shape,True) if 'mask' in region else damage
        if np.any(use & (~damage | assigned)):
            raise ValueError('Regions must be disjoint subsets of damage')
        assigned |= use
        evidence = region['review']
        if not isinstance(evidence,str) or not evidence.strip():
            raise ValueError('A review of visible evidence is required')
        method = 'unresolved'
        if 'rotation' in region:
            block = region['rotation']
            variant = block.get('variant','baseline')
            if variant not in ('baseline','alignment','color','both','guarded'):
                raise ValueError('Unknown rotation variant')
            if 'transforms' in block:
                from refine_rotation import rotation_variants, CONFIG
                face = artifact(folder,block['face'],photo.shape,True)
                matrices = block['transforms']
                candidates, support, _ = rotation_variants(photo,damage,face,matrices,json.loads(CONFIG.read_text()))
                rotated = candidates[variant]
            else:
                support = artifact(folder,block['support'],photo.shape,True)
                rotated = artifact(folder,block['image'],photo.shape)
            sup = support & use
            result[sup] = rotated[sup]
            provenance[sup] = 1
            if sup.any():
                method = 'rotation/'+variant
        if 'periodic' in region:
            take = use & (provenance == 6)
            periodic=region['periodic']
            live='plane' in periodic
            if live:
                if workdir is None or 'piece' in region:
                    raise ValueError('Live periodic reconstruction requires a new work directory and no saved donor')
                from live_periodic import generate
                face=artifact(folder,periodic['face'],photo.shape,True)
                if visible is not None:
                    face=face & visible
                apf,pic,support=generate(photo,damage,face,periodic,workdir/f'region_{index}')
            else:
                apf = artifact(folder,periodic,photo.shape)
            result[take] = apf[take]
            provenance[take] = 2
            if take.any():
                method = 'apf' if method=='unresolved' else method+' + apf'
            if 'piece' in region or (live and support is not None):
                if (periodic.get('folds',12) if live else region.get('folds')) != 12:
                    raise ValueError('Hybrid 12 requires its 12-fold APF candidate')
                if not live:
                    piece = region['piece']
                    support = artifact(folder,piece['support'],photo.shape,True)
                    pic = artifact(folder,piece['image'],photo.shape)
                if (support & ~damage).any():
                    raise ValueError('Retrieved support extends outside damage')
                # Same transition and physical mask as the frozen Hybrid 12 fusion.
                distance = cv2.distanceTransform(np.uint8(~(damage & ~support)), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
                alpha = support * np.clip((distance-.5)/3,0,1)
                donor = take & (alpha > 0)
                w = alpha[donor,None]
                result[donor] = np.rint(pic[donor]*w+apf[donor]*(1-w)).astype(np.uint8)
                provenance[donor] = np.where(alpha[donor] >= 1,3,4)
                if donor.any():
                    method = method.replace('apf','hybrid12')
        elif 'piece' in region:
            raise ValueError('Hybrid donor requires APF')
        if 'design' in region:
            if 'periodic' in region:
                raise ValueError('Assign the unsupported centre a separate region')
            take = use & (provenance == 6)
            block = region['design']
            if take.any():
                candidate = designed_center(photo,damage,block) if 'tips' in block else artifact(folder,block,photo.shape)
                result[take] = candidate[take]
            provenance[take] = 5
            if take.any():
                method = 'designed_center_v1' if method=='unresolved' else method+' + designed_center_v1'
        log.append(dict(region=region['id'],route=method,review=evidence,
                        pixels={name:int(np.count_nonzero(use & (provenance==i))) for i,name in LABELS.items() if i}))
    return result, provenance, log


def write_reviewed(photo, mask, manifest, folder, prefix, *, visible=None):
    result, labels, decisions = compose(photo,mask,manifest,folder/(prefix+'periodic'),visible)
    output = folder / (prefix+'restored.png')
    trace = folder / (prefix+'provenance.png')
    for path, data in ((output,result),(trace,labels)):
        if not cv2.imwrite(str(path),data) or not np.array_equal(cv2.imread(str(path),cv2.IMREAD_UNCHANGED),data):
            raise IOError(f'Failed lossless verification: {path}')
    if not np.array_equal(result[~mask],photo[~mask]):
        raise ValueError('Healthy pixels changed')
    unresolved = int(np.count_nonzero(labels==6))
    return dict(method='reviewed_routes',status='needs_review' if unresolved else 'complete',
                file=output.name,provenance=trace.name,legend=LABELS,unresolved=unresolved,
                outside_mask_changed=0,regions=decisions)

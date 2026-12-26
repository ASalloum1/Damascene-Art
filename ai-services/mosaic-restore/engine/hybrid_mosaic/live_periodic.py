"""Produce per-lid APF and sector donors using only supplied masked native inputs."""
import hashlib
import json
from pathlib import Path
from time import monotonic

import cv2
import numpy as np
import torch

from matched_field import train_face
from sector_retrieval import choose


def generate(photo, damage, face, calibration, out):
    plane=np.asarray(calibration['plane'],dtype=float)
    n=calibration['order']
    folds=calibration.get('folds',12)
    if plane.shape!=(3,3) or not np.isfinite(plane).all() or np.linalg.matrix_rank(plane)<3 or not abs(plane[2,2])>1e-10:
        raise ValueError('Invalid motif calibration')
    if type(n)!=int or not 2<=n<=32 or folds not in (4,12):
        raise ValueError('Invalid sector count')
    if np.any(damage & ~face) or not damage.any() or not (face & ~damage).any():
        raise ValueError('Mask and visible calibration domain must overlap the face correctly')
    hidden=damage | ~face
    obs=photo.copy()
    obs[hidden]=127
    config=json.loads(Path(__file__).with_name('field_adaptive.json').read_text())
    config.update(folds=folds,seed=int(calibration.get('seed',config['seed'])))
    out.mkdir(parents=True,exist_ok=False)
    start=monotonic()
    print(f'Training APF from visible pixels ({config["steps"]} steps)',flush=True)
    apf,model,report=train_face(obs,damage,face,plane,config)
    apf[~damage]=photo[~damage]
    report['training_seconds']=monotonic()-start
    torch.save(model.state_dict(),out/'weights.pt')
    del model
    def save(name,data):
        p=out/(name+'.png')
        if not cv2.imwrite(str(p),data): raise IOError(p)
        return hashlib.sha256(p.read_bytes()).hexdigest()
    report['apf_sha256']=save('apf',apf)
    report['torch_version']=str(torch.__version__)
    (out/'training.json').write_text(json.dumps(report,indent=2))
    if folds!=12:
        return apf,None,None
    y,x=np.indices(damage.shape,dtype=np.float32)
    uv=cv2.perspectiveTransform(np.stack([x,y],-1).reshape(-1,1,2),np.linalg.inv(plane)).reshape(*damage.shape,2)
    radius=np.linalg.norm(uv,axis=2)
    phase=np.arctan2(uv[:,:,0],-uv[:,:,1])*n/(2*np.pi)
    index=np.floor(phase).astype(int)%n
    overlay=photo.copy()
    support=np.zeros_like(damage)
    sectors=[]
    for j in np.unique(index[damage]):
        region=damage & (index==j)
        warped,valid,record=choose(obs,hidden,region,float(j)+.5,(plane,n,radius,phase))
        overlay[valid]=warped[valid]
        support|=valid
        sectors.append(record)
    save('retrieved',overlay)
    save('support',np.uint8(support)*255)
    (out/'donors.json').write_text(json.dumps(sectors,indent=2))
    return apf,overlay,support

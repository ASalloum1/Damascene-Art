"""Fit an image-specific periodic coordinate network on visible octagram pixels.
The physical origin is unknown: this is an aesthetic rendering hypothesis.
"""
import argparse
import json
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
import cv2
import numpy as np
import torch
from torch import nn

from retrieval import composite
from symmetry import CANON,TIPS

ROOT=Path(__file__).resolve().parent


class OrnamentField(nn.Module):
    def __init__(self, adaptive=False):
        super().__init__()
        self.adaptive=adaptive
        self.warp=nn.Sequential(nn.Linear(2,32),nn.Tanh(),nn.Linear(32,2))
        nn.init.zeros_(self.warp[-1].weight)
        nn.init.zeros_(self.warp[-1].bias)
        self.light=nn.Linear(5,3,bias=False)
        nn.init.zeros_(self.light.weight)
        self.scales=(12,28,64,128,256,512) if adaptive else (12,28,64,128,256)
        self.grids=nn.ParameterList([nn.Parameter(torch.randn(1,6,n,n)*.015) for n in self.scales])
        self.color=nn.Sequential(nn.Linear(6*len(self.scales)+2,48),nn.ReLU(),nn.Linear(48,3),nn.Sigmoid())

    def forward(self,coords):
        uv,xy=coords[:,:2],coords[:,2:]
        if self.adaptive:
            # Smooth camera-plane correction rotates with each canonical sector.
            disp=.025*self.warp(xy[:,:2]).tanh()
            c,s=coords[:,4],coords[:,5]
            du=disp[:,0]*c+disp[:,1]*s
            dv=-disp[:,0]*s+disp[:,1]*c
            uv=uv+torch.stack([du,dv],1)
        
        points=uv.reshape(1,1,-1,2)
        features=[torch.nn.functional.grid_sample(g,points,align_corners=True,padding_mode='border')[0,:,0].T for g in self.grids]
        pred=self.color(torch.cat([uv,*features],dim=1))
        if self.adaptive:
            x,y=xy[:,0],xy[:,1]
            pred=pred+.12*self.light(torch.stack([x,y,x*y,x*x,y*y],1)).tanh()
        return pred


fits={}


def learn(image,missing,extra_hold,config,plane=None):
    """Several stages ask for the same fit of the same photo. Compute it once per process."""
    key=sha256(repr((torch.get_num_threads(),sorted(config.items()))).encode())
    for part in (image,missing,extra_hold,plane):
        part=np.asarray(0 if part is None else part)
        key.update(repr((part.shape,part.dtype.str)).encode()+part.tobytes())
    key=key.digest()
    if key not in fits:
        fits[key]=fit(image,missing,extra_hold,config,plane)
    return deepcopy(fits[key])


def fit(image,missing,extra_hold,config,plane=None):
    torch.manual_seed(config['seed'])
    rng=np.random.default_rng(config['seed'])
    # A shared 90-degree sector in planar coordinates encodes fourfold ornament grammar.
    H=plane
    if H is None:
        H,_=cv2.findHomography(CANON,TIPS)
    yy,xx=np.indices(missing.shape,dtype=np.float32)
    xy=cv2.perspectiveTransform(np.stack([xx,yy],2).reshape(-1,1,2),np.linalg.inv(H)).reshape(*missing.shape,2)
    radius=np.linalg.norm(xy,axis=2)
    theta=np.arctan2(xy[:,:,1],xy[:,:,0])
    period=2*np.pi/config.get("folds",4)
    angle=(theta+period/4)%period-period/4
    coords=np.stack([radius*np.cos(angle),radius*np.sin(angle)],2)
    lo=np.array([-.03,-.53],np.float32) if config.get("folds",4)==4 else np.array([-1.4,-1.4],np.float32)
    hi=np.array([1.38,1.28],np.float32) if config.get("folds",4)==4 else np.array([1.4,1.4],np.float32)
    coords=(coords-lo)/(hi-lo)*2-1
    available=(~missing)&(~extra_hold)&(radius<=1.33)
    idx=np.flatnonzero(available)
    if not idx.size:
        raise ValueError("No observed ornament pixels in the calibrated training area")
    sector=theta-angle
    coords=np.concatenate([coords,xy,np.cos(sector)[:,:,None],np.sin(sector)[:,:,None]],axis=2)
    u=torch.from_numpy(coords.reshape(-1,6).astype('float32'))
    values=torch.from_numpy(image.reshape(-1,3).copy()).float()/255.
    model=OrnamentField(config.get("adaptive",False))
    # fused: the same steps, computed in one compiled call. Half the time, and only rounding
    # differs, which changes the picture less than another seed does.
    optimizer=torch.optim.Adam(model.parameters(),lr=config['lr'],fused=True)
    losses=[]
    for step in range(config['steps']):
        pick=rng.choice(idx,config['batch'],replace=True)
        pred=model(u[pick])
        loss=torch.nn.functional.smooth_l1_loss(pred,values[pick],beta=.035)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        optimizer.step()
        if step%100==0:
            losses.append(float(loss.detach()))
    out=image.copy()
    dest=np.flatnonzero(missing|extra_hold)
    with torch.inference_mode():
        for chunk in np.array_split(dest,max(1,len(dest)//8192)):
            out.reshape(-1,3)[chunk]=(255*model(u[chunk])).clamp(0,255).round().byte().numpy()
    return out,model,losses


def main():
    src=ROOT.parent/'sdxl_refinement_2026-11-25/outputs/demo/20261125'
    im=cv2.imread(str(src/'base1024_input.png'))
    mask=cv2.imread(str(src/'base1024_mask.png'),0)>0
    ap=argparse.ArgumentParser()
    ap.add_argument('--config',type=Path,default=ROOT/'field_config.json')
    args=ap.parse_args()
    cfg=json.loads(args.config.read_text())
    label='field_adaptive' if cfg.get('adaptive') else 'field'
    torch.set_num_threads(3)
    hold=np.zeros_like(mask)
    for x,y in [(327,254),(710,353),(212,519)]:
        hold[y:y+28,x:x+28]=True
    assert not (hold&mask).any()
    pred,model,losses=learn(im,mask,hold,cfg)
    diff=np.abs(pred.astype(float)-im)
    directory=ROOT/'demo'
    cv2.imwrite(str(directory/f'{label}_holdout.png'),composite(im,pred,hold))
    # Keep holdouts excluded even for the displayed result, to make the diagnostic reproducible.
    out=composite(im,pred,mask)
    cv2.imwrite(str(directory/f'{label}.png'),out)
    x,y,w,h=cv2.boundingRect(mask.astype(np.uint8))
    cv2.imwrite(str(directory/f'{label}_detail.png'),out[y-40:y+h+40,x-40:x+w+40])
    torch.save(model.state_dict(),directory/f'{label}_weights.pt')
    (directory/f'{label}_run.json').write_text(json.dumps(dict(config=cfg,losses=losses,
        visible_holdout_pixels=int(hold.sum()),holdout_mae=float(diff[hold].mean()),
        outside_mask_changed=int(np.any(out!=im,axis=2)[~mask].sum())),indent=2))


if __name__=='__main__':
    main()

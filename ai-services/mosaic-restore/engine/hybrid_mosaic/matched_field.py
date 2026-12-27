"""Train the frozen adaptive periodic field at the calibrated reference scale."""
import cv2
import numpy as np
import torch
from field import learn
from symmetry import CANON,TIPS


def projected_scale(plane):
    # Area magnification at the ornament centre, expressed as pixels per unit length.
    h=plane/plane[2,2]
    jac=h[:2,:2]-np.outer(h[:2,2],h[2,:2])
    return np.sqrt(abs(np.linalg.det(jac)))


def train_face(obs, mask, face, plane, config):
    torch.set_num_threads(3)
    demo_plane,_=cv2.findHomography(CANON,TIPS,0)
    x,y,w,h=cv2.boundingRect(face.astype("uint8"))
    crop=np.s_[y:y+h,x:x+w]
    scale=projected_scale(demo_plane)/projected_scale(plane)
    size=round(w*scale),round(h*scale)
    sx,sy=size[0]/w,size[1]/h
    matrix=np.float64([[sx,0,(.5-x)*sx-.5],[0,sy,(.5-y)*sy-.5],[0,0,1]])
    if min(size)<2 or max(size)>4096:
        raise ValueError(f"Projected APF grid {size} exceeds the local memory budget")
    def enlarge(a):
        return cv2.resize(a[crop],size,interpolation=cv2.INTER_LINEAR)
    available=(enlarge((face & ~mask).astype("float32")) > .999999)
    damaged=enlarge(obs)
    damaged[~available]=127
    pred,model,loss=learn(damaged,~available,np.zeros_like(available),config,matrix@plane)
    estimate=cv2.resize(pred,(w,h),interpolation=cv2.INTER_AREA if scale>=1 else cv2.INTER_LINEAR)
    out=obs.copy()
    out[crop][mask[crop]]=estimate[mask[crop]]
    return out,model,dict(config=config,scale=scale,size=size,loss=loss)

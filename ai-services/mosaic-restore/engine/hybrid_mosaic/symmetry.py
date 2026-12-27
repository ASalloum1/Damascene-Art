"""Calibration from visible tips of the demo octagram, then independent registration checks.
Geometry gates operate at 1024 pixels; a reconstruction hypothesis is not a verified original.
"""
import json
from pathlib import Path

import cv2
import numpy as np

from faces import qualified_transfer
from retrieval import composite

ROOT=Path(__file__).resolve().parent
TIPS=np.float32([[352,138],[510,228],[563,403],[139,516],[84,346],[176,183]])*1024/700
ANGLES=np.radians(np.array([-90,-45,0,135,180,225]))
CANON=np.stack([np.cos(ANGLES),np.sin(ANGLES)],1).astype(np.float32)


def hypothesis(image,mask,steps):
    base,_=cv2.findHomography(CANON,TIPS)
    a=steps*np.pi/4
    rot=np.array([[np.cos(a),-np.sin(a),0],[np.sin(a),np.cos(a),0],[0,0,1.]])
    nominal=base@rot@np.linalg.inv(base)
    # Locally search repeatable corners near the structural prediction using patches.
    gray=cv2.cvtColor(image,cv2.COLOR_BGR2GRAY)
    visible=cv2.erode((~mask).astype(np.uint8),np.ones((19,19),np.uint8))
    warp=cv2.warpPerspective(gray,nominal,mask.shape[::-1])
    good=cv2.warpPerspective(visible,nominal,mask.shape[::-1]) & visible
    yy,xx=np.indices(mask.shape)
    # The area outside the decorated lid can contain background matches.
    face=cv2.perspectiveTransform(np.stack([xx,yy],2).astype(np.float32).reshape(-1,1,2),np.linalg.inv(base)).reshape(*mask.shape,2)
    good &= (np.linalg.norm(face,axis=2)<1.29).astype(np.uint8)
    corners=cv2.goodFeaturesToTrack(warp,1200,.008,9,mask=good)
    if corners is None:
        return None,{'status':'no features'}
    pts=[]
    for x,y in corners[:,0].round().astype(int):
        radius=13
        if min(y,x)<radius+8 or x+radius+8>=gray.shape[1] or y+radius+8>=gray.shape[0]:
            continue
        template=warp[y-7:y+8,x-7:x+8]
        region=gray[y-20:y+21,x-20:x+21]
        scores=cv2.matchTemplate(region,template,cv2.TM_CCOEFF_NORMED)
        _,score,_,(a,b)=cv2.minMaxLoc(scores)
        if score<.8:
            continue
        scores[max(0,b-3):b+4,max(0,a-3):a+4]=-1
        if scores.max()>score-.07:
            continue
        dest=(x+a-13,y+b-13)
        if not visible[dest[1],dest[0]]:
            continue
        pts.append(((x,y),dest))
    if len(pts)<16:
        return None,{'matches':len(pts)}
    approx,dst=np.float32(pts).transpose(1,0,2)
    src=cv2.perspectiveTransform(approx[:,None],np.linalg.inv(nominal))[:,0]
    hold=((dst[:,0]//48+2*(dst[:,1]//48))%4)==0
    # Points on opposite sides of a split border must still be independently spaced.
    checks=np.where(hold)[0]
    if not (~hold).any():
        return None,{'status':'insufficient controls'}
    checks=[i for i in checks if np.min(np.linalg.norm(src[~hold]-src[i],axis=1))>=7]
    H=qualified_transfer(src[~hold],dst[~hold],src[checks],dst[checks],mask)
    data=dict(matches=len(pts),checks=len(checks),rotation=steps*45)
    fit,inl=cv2.findHomography(src[~hold],dst[~hold],cv2.RANSAC,3)
    if fit is not None and len(checks):
        errors=np.linalg.norm(cv2.perspectiveTransform(src[checks,None],fit)[:,0]-dst[checks],axis=1)
        data.update(p50=float(np.median(errors)),p95=float(np.percentile(errors,95)))
    if H is None:
        return None,{**data,'status':'failed independent support/error checks'}
    src_ok=cv2.warpPerspective(visible,H,mask.shape[::-1])
    if not src_ok[mask].all():
        return None,{**data,'status':'incomplete donor'}
    result=cv2.warpPerspective(image,H,mask.shape[::-1])
    return composite(image,result,mask),{**data,'status':'supported symmetry hypothesis','H':H.tolist()}


def main():
    src=ROOT.parent/'sdxl_refinement_2026-11-25/outputs/demo/20261125'
    image=cv2.imread(str(src/'base1024_input.png'))
    mask=cv2.imread(str(src/'base1024_mask.png'),0)>0
    diag=[]
    for steps in [2,3,4,5,6]:
        result,facts=hypothesis(image,mask,steps)
        diag.append(facts)
        if result is not None:
            cv2.imwrite(str(ROOT/'demo'/f'symmetry_{steps}.png'),result)
    (ROOT/'demo/symmetry.json').write_text(json.dumps(diag,indent=2))
    print(json.dumps(diag,indent=2))


if __name__=='__main__':
    main()

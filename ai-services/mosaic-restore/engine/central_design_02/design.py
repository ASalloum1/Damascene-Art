"""Synthesize a single closed medallion; project only missing pixels back onto the lid."""
import json
from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import minimize
from scipy.ndimage import distance_transform_edt

HERE=Path(__file__).resolve().parent
CFG=json.loads((HERE/'protocol.json').read_text())
cv2.setNumThreads(1)

def basis(theta, radius=1):
    return np.stack((radius*np.cos(theta),radius*np.sin(theta),np.ones_like(theta)),axis=-1)

def rotate(q,a):
    c,s=np.cos(a),np.sin(a)
    return q@np.array([[c,s],[-s,c]])


def sample(im,points):
    xy=np.asarray(points,np.float32)
    pad=(-len(xy))%256
    coords=np.pad(xy,((0,pad),(0,0)),mode='edge').reshape(-1,256,2)
    v=cv2.remap(im,coords,None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
    return v.reshape((-1,)+im.shape[2:])[:len(xy)]


def pose(image,valid,tips):
    gray=cv2.cvtColor(image,cv2.COLOR_BGR2GRAY).astype(np.float32)
    low=cv2.GaussianBlur(gray,(0,0),2)
    feature=gray-cv2.GaussianBlur(gray,(0,0),5)
    features=np.dstack([low*.45,feature]).astype(np.float32)
    safe=cv2.erode(valid.astype(np.uint8),np.ones((25,25),np.uint8)).astype(np.float32)
    y,x=np.nonzero(safe[::3,::3]);grid=np.column_stack((x*3,y*3))
    choices=[]
    for n in CFG['orders']:
        angle=np.arange(len(tips))*2*np.pi/n
        bases=basis(angle)
        A=np.linalg.lstsq(bases,tips,rcond=None)[0]
        error=np.linalg.norm(bases@A-tips,axis=1).mean()
        if error>15: continue
        q=(grid-A[2])@np.linalg.inv(A[:2])
        lo,hi=CFG['ring_test']
        pts=grid[(np.linalg.norm(q,axis=1)>=lo)&(np.linalg.norm(q,axis=1)<=hi)]
        original=sample(features,pts)
        def cost(delta):
            M=A+delta.reshape(3,2)
            local=(pts-M[2])@np.linalg.inv(M[:2])
            costs=[]
            for k in CFG['candidate_periods']:
                xy=rotate(local,2*np.pi*k/n)@M[:2]+M[2]
                ok=sample(safe,xy)>.999
                if ok.sum()<30: return 1000
                diff=np.abs(sample(features,xy)[ok]-original[ok])
                costs.append(np.minimum(diff,28).mean())
            return float(np.mean(costs)+.48*np.mean(np.linalg.norm(bases@M-tips,axis=1)))
        opt=minimize(cost,np.zeros(6),method='Powell',bounds=[(-9,9)]*6,
                     options=dict(maxiter=8,xtol=.20,ftol=.0005))
        choices.append((float(opt.fun),n,A+opt.x.reshape(3,2)))
    choices.sort(key=lambda item:item[0])
    return choices[0][1],choices[0][2],{str(n):cost for cost,n,_ in choices}


def surface_materials(view,valid,radius):
    near=valid&(radius>.66)&(radius<1.32)
    lumin=cv2.cvtColor(view,cv2.COLOR_BGR2GRAY)
    levels=np.percentile(lumin[near],[9,30,46,66,83,97])
    means=cv2.blur(view.astype(np.float32),(9,9))
    intensity=cv2.blur(lumin.astype(np.float32),(9,9))
    sigma=np.sqrt(np.maximum(0,cv2.blur(lumin.astype(np.float32)**2,(9,9))-intensity**2))
    allowed=cv2.erode(near.astype('uint8'),np.ones((11,11),np.uint8))>0
    textures=[]
    for level in levels:
        band=near & (np.abs(lumin.astype(float)-level)<7)
        tone=np.median(view[band],axis=0)
        distance=np.linalg.norm(means-tone,axis=2)+.32*np.abs(sigma-4)
        y,x=np.unravel_index(np.argmin(np.where(allowed,distance,1e6)),valid.shape)
        patch=view[y-4:y+5,x-4:x+5].astype(float)
        textures.append(patch)
    return textures


def collar(view,valid,q,n,A):
    # Translate/rotate each photographed sector as a whole. Where all identical
    # radii are hidden, sample toward a visible tip along the facet's sides.
    phase=np.arctan2(q[:,1],q[:,0])
    angle=np.rint(phase*n/(2*np.pi))*2*np.pi/n
    tip=np.column_stack([np.cos(angle),np.sin(angle)])
    angles=2*np.pi*np.arange(n)/n
    weights=np.zeros(len(q));total=np.zeros((len(q),3))
    best=np.full(len(q),np.inf)
    safe=valid.astype(np.float32)
    y,x=np.nonzero(~valid)
    # Estimate per-sector agreement on actual visible strips, then propagate the
    # evidence to the closest part of the hole. This helps with non-radial frames.
    nearest=distance_transform_edt(~valid,return_distances=False,return_indices=True)
    yy,xx=np.indices(valid.shape,dtype=np.float32)
    grid=(np.dstack([xx,yy])-A[2])@np.linalg.inv(A[:2])
    penalties=[]
    for a in angles:
        maps=(rotate(grid,a)@A[:2]+A[2]).astype(np.float32)
        twin=cv2.remap(view,maps,None,cv2.INTER_LINEAR)
        known=valid & (cv2.remap(safe,maps,None,cv2.INTER_LINEAR)>.9999)
        err=np.minimum(np.abs(view.astype(float)-twin).mean(2),85)*known
        den=cv2.GaussianBlur(known.astype(np.float32),(0,0),6)
        mean=cv2.GaussianBlur(err.astype(np.float32),(0,0),6)/np.maximum(den,.001)
        mean[den<.12]=40
        penalties.append(mean[nearest[0,y,x],nearest[1,y,x]]/155)
    for f in np.linspace(1,.06,20):
        best_possible=3*(1-f)
        use=np.flatnonzero(best>best_possible-.14)
        if not len(use): break
        query=tip[use]+f*(q[use]-tip[use])
        for k,a in enumerate(angles):
            xy=rotate(query,a)@A[:2]+A[2]
            ok=sample(safe,xy)>.9999
            cost=best_possible+.011*min(k,n-k)+.085*(k%2)+penalties[k][use]
            non_square=abs(np.sin(2*a))>.1
            if non_square:
                cost=cost+.28*np.clip((np.linalg.norm(q[use],axis=1)-.86)/.18,0,1)
            ok &= cost<=best[use]+.14
            if not ok.any(): continue
            j=use[ok];v=sample(view,xy[ok]);cost=cost[ok]
            # Stable soft minimum over equivalent sources.
            new=np.minimum(best[j],cost)
            decay=np.exp(-np.minimum(100,(best[j]-new)/.035))
            w=np.exp(-(cost-new)/.035)
            total[j]=total[j]*decay[:,None]+v*w[:,None]
            weights[j]=weights[j]*decay+w;best[j]=new
    return total/np.maximum(weights[:,None],1e-10),weights>0


def medallion(q,n,core,textures):
    # Work in the regularised plane. Nested polygonal rings form one closed
    # design; no rectangle from the donor library is pasted into its centre.
    phase=(np.arctan2(q[:,1],q[:,0])%(2*np.pi))*n/(2*np.pi)
    sector=np.floor(phase+.5).astype(int)%n
    wedge=phase-np.floor(phase+.5)
    alpha=np.abs(wedge)*2*np.pi/n
    r=np.linalg.norm(q,axis=1)/core
    def boundary(valley):
        a=np.pi/n
        return valley*np.sin(a)/(valley*np.sin(a-alpha)+np.sin(alpha))
    star=boundary(CFG['core_valley_ratio'])
    rho=r/star
    half=wedge>=0
    # Triangular facets use target-coloured veneers, with a thin dark keyline
    # and a light double border corresponding to the outer outline.
    mats=np.where(half,3,4)
    mats=np.where(rho<.94,1,mats)
    mats=np.where(rho<.915,4,mats)
    mats=np.where(rho<.88,np.where(half,3,2),mats)
    inner=r/boundary(.48)
    mats=np.where(inner<.74,0,mats)
    mats=np.where(inner<.71,np.where(half,np.where(sector%2,2,4),np.where(sector%2,4,1)),mats)
    inner_phase=phase+0.5
    relative=(inner_phase-np.floor(inner_phase+.5))*2*np.pi/n
    centreline=.31*(.65*np.sin(np.pi/n))/(.65*np.sin(np.pi/n-abs(relative))+np.sin(abs(relative)))
    mats=np.where(r<centreline,np.where(relative>0,5,3),mats)
    mats=np.where(r<.115,np.where(half,2,0),mats)
    mats=np.where((rho>.968)&(rho<=1.0),0,mats)
    # Mirrored repeats remove abrupt texture resets. Alternate the grain
    # direction and tone of neighbouring pieces.
    x=q[:,0]*133;y=q[:,1]*133;angle=sector*2*np.pi/n
    u=x*np.cos(angle)+y*np.sin(angle)
    v=y*np.cos(angle)-x*np.sin(angle)
    def mirror(a):
        return 8-np.abs(a%16-8)
    xy=np.stack([mirror(u),mirror(v)],axis=1)
    color=np.zeros((len(q),3))
    for i,texture in enumerate(textures):
        use=mats==i
        if use.any(): color[use]=sample(texture.astype(np.float32),xy[use])
    return color,np.clip((1-rho)*75+.5,0,1)


def construct(view,valid,tips):
    n,A,costs=pose(view,valid,tips)
    yy,xx=np.indices(valid.shape)
    coords=(np.dstack([xx,yy])-A[2])@np.linalg.inv(A[:2])
    radius=np.linalg.norm(coords,axis=2)
    core=CFG['core_radius_fraction']*radius[valid].min()
    if core<=0: raise ValueError('No fully hidden central disk')
    q=coords[~valid]
    materials=surface_materials(view,valid,radius)
    base,ok=collar(view,valid,q,n,A)
    center,mix=medallion(q,n,core,materials)
    if (~ok & (mix<.99)).any(): raise ValueError('Uncovered collar')
    combined=center*mix[:,None]+base*(1-mix[:,None])
    output=view.copy()
    output[~valid]=combined.clip(0,255).round().astype('uint8')
    # Area-average the synthetic inlay detail to the sharpness of the photographed lid.
    sm=cv2.GaussianBlur(output,(3,3),.65)
    use=np.zeros_like(valid);use[~valid]=mix>.05
    output[use]=sm[use]
    return output,dict(order=n,pose=A.tolist(),geometry_scores=costs,radius=float(core),center_fraction=float(mix.mean()))


def to_native(atlas,H,orig,mask):
    output=orig.copy()
    proposal=cv2.warpPerspective(atlas,np.linalg.inv(H),orig.shape[1::-1])
    output[mask]=proposal[mask]
    return output



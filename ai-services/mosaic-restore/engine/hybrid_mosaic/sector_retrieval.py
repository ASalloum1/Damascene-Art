"""Stateless native-coordinate sector fitting and donor selection from the frozen Hybrid 12 trials."""
import json
from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import least_squares

ROOT=Path(__file__).resolve().parents[1]
ALIGNMENT=json.loads((ROOT/'petal_alignment_289/protocol.json').read_text())
SELECTION=json.loads((ROOT/'petal_donor_289/protocol.json').read_text())
RADIAL_BAND=json.loads((ROOT/'local_rosette_rotation_289/protocol.json').read_text())['holdout_radial_band']


def rotation(a):
    c,s=np.cos(a),np.sin(a)
    return np.array([[c,-s,0],[s,c,0],[0,0,1.]])


def project(points,H):
    # Retain float64 precision for finite differences in the subpixel fit.
    xy=points@H[:2,:2].T+H[:2,2]
    return xy/(points@H[2,:2]+H[2,2])[:,None]


def sample(im,xy):
    x,y=xy.T
    inside=(x>=0)&(y>=0)&(x<im.shape[1]-1)&(y<im.shape[0]-1)
    x=np.where(inside,x,0.)
    y=np.where(inside,y,0.)
    i,j=x.astype(int),y.astype(int)
    dx,dy=x-i,y-j
    out=((1-dy)*((1-dx)*im[j,i]+dx*im[j,i+1])+dy*((1-dx)*im[j+1,i]+dx*im[j+1,i+1]))
    out[~inside]=0
    return out


def fit_petal(inp,hidden,target,center,k,geom):
    frame,n,radius,phase=geom
    cfg=ALIGNMENT
    lo,hi=RADIAL_BAND
    sector_distance=np.abs((phase-center+n/2)%n-n/2)
    arc=(sector_distance<cfg["collar_half_width_periods"])&~hidden
    inner=arc&(radius>=cfg["collar_radial_extent"][0])&(radius<lo)
    outer=arc&(radius>hi)&(radius<=cfg["collar_radial_extent"][1])
    visible=(~hidden).astype(np.float64)
    gray=cv2.cvtColor(inp,cv2.COLOR_BGR2GRAY).astype(float)
    smooth=cv2.GaussianBlur(gray*visible,(0,0),2.5)/np.maximum(.00001,cv2.GaussianBlur(visible,(0,0),2.5))
    feature=.32*gray+.68*(gray-smooth)
    # Tangential and outward coordinates, centred midway along the strip.
    oriented=frame@rotation(center*2*np.pi/n)@np.array([[1/70,0,0],[0,-1/70,-(lo+hi)/2],[0,0,1.]])
    source=frame@rotation(-k*2*np.pi/n)@np.linalg.inv(frame)@oriented
    def move(uv,p):
        u,v=uv.T
        return np.column_stack((u+p[0]+p[2]*u+p[4]*v,v+p[1]+p[3]*v+p[5]*u))
    sides=[]
    limits=np.array(cfg["parameter_limits"])
    # Only retain calibration pixels whose donor neighbourhood is known at initialization.
    dist=cv2.distanceTransform((~hidden).astype("uint8"),cv2.DIST_L2,5)
    for side in [inner,outer]:
        xy=np.column_stack(np.where(side))[:,::-1]
        uv=project(xy,np.linalg.inv(oriented))
        ok=sample(dist,project(uv,source))>3
        xy,uv=xy[ok],uv[ok]
        if len(xy)<30 or not (np.any(uv[:,0]<-2) and np.any(uv[:,0]>2)):
            return None,None,{"reason":"insufficient visible collar on both flanks"}
        sides.append((uv,feature[xy[:,1],xy[:,0]]))
    def residual(p):
        terms=[]
        for uv,target_feature in sides:
            xy=project(move(uv,p),source)
            diff=sample(feature,xy)-target_feature
            # Remove the average illumination shift, retaining local edge contrast.
            diff-=np.median(diff)
            diff=np.where(sample(visible,xy)>.999,diff,64.)
            terms.append(diff*np.sqrt(200/len(uv)))
        terms.append(12*p/np.array(cfg["regularization_scales"]))
        return np.concatenate(terms)
    opt=least_squares(residual,np.zeros(6),bounds=(-limits,limits),loss="soft_l1",f_scale=12.,max_nfev=80)
    # Match signed transverse edge profiles on each flank, separately at both ends.
    # Profiles are sampled only where all target and donor interpolation taps are observed.
    matches=[]
    groups=[]
    shift_grid=np.linspace(-2.5,2.5,21)
    window=np.array([-1.5,-.75,0,.75,1.5])
    def profile(points,matrix):
        xy=project(points,matrix)
        vals=sample(gray,xy)
        valid=sample(visible,xy)>.999999
        return vals,valid
    for end,rows in enumerate((np.arange(-17.,-8.,1.25),np.arange(8.,18.,1.25))):
        for sign in (-1,1):
            group=[]
            for v in rows:
                u=sign*np.arange(.5,11.,.35)
                pos=np.stack(np.broadcast_arrays(u[:,None]+window,np.full((len(u),1),v)),axis=-1)
                vals,valid=profile(pos.reshape(-1,2),oriented)
                vals=vals.reshape(len(u),-1)
                amplitude=np.abs(vals[:,-1]-vals[:,0])
                amplitude[~valid.reshape(len(u),-1).all(axis=1)]=0
                peak=int(np.argmax(amplitude))
                if amplitude[peak]<18:continue
                q=pos[peak]
                native=project(q,oriented)
                native_index=np.rint(native).astype(int)
                if np.any(native_index<0) or np.any(native_index >= np.array(inp.shape[1::-1])):continue
                if not (inner if end==0 else outer)[native_index[:,1],native_index[:,0]].all():continue
                expected=vals[peak]-vals[peak].mean()
                initial=move(q,opt.x)
                candidate=np.broadcast_to(initial,(len(shift_grid),*initial.shape)).copy()
                candidate[:,:,0]+=shift_grid[:,None]
                values,known=profile(candidate.reshape(-1,2),source)
                values=values.reshape(len(shift_grid),-1)
                values-=values.mean(axis=1,keepdims=True)
                # Penalize offsets across unrelated high-contrast bands.
                costs=np.mean((values-expected)**2,axis=1)+9*shift_grid**2
                costs[~known.reshape(len(shift_grid),-1).all(axis=1)]=np.inf
                best=int(np.argmin(costs))
                if not np.isfinite(costs[best]) or best in (0,len(costs)-1):continue
                if np.dot(expected,values[best])<=0:continue
                group.append((q[2],initial[2,0]+shift_grid[best]))
            groups.append(len(group))
            matches.extend(group)
    params=opt.x.copy()
    if min(groups)>=2:
        anchors=np.float64([q for q,_ in matches])
        expected=np.float64([x for _,x in matches])
        # Fit lateral shift, width and lean; keep the radial fit from the collar.
        def edge_residual(lateral):
            candidate=opt.x.copy()
            candidate[[0,2,4]]=lateral
            return np.r_[move(anchors,candidate)[:,0]-expected,
                         (lateral-opt.x[[0,2,4]])/[.85,.11,.10]]
        ix=[0,2,4]
        refined=least_squares(edge_residual,params[ix],bounds=(-limits[ix],limits[ix]),loss="huber",f_scale=.6)
        params[ix]=refined.x
    xy=np.column_stack(np.where(target))[:,::-1]
    uv=project(xy,np.linalg.inv(oriented))
    source_xy=project(move(uv,params),source)
    safe=sample(visible,source_xy)>.999999
    xx,yy=xy[safe].T
    support=np.zeros_like(target)
    support[yy,xx]=True
    out=inp.copy()
    out[yy,xx]=np.rint(np.column_stack([sample(channel,source_xy[safe]) for channel in cv2.split(inp)])).clip(0,255).astype("uint8")
    return out,support,dict(parameters=params.tolist(),collar_parameters=opt.x.tolist(),edge_matches_by_end_and_side=groups,visible_collar_pixels=[len(v) for v,_ in sides],
                            mean_abs_collar_residual_before=float(np.abs(residual(np.zeros(6))).mean()),
                            mean_abs_collar_residual_after=float(np.abs(residual(params)).mean()))


def lab(img):
    return cv2.cvtColor(img.astype("float32")/255,cv2.COLOR_BGR2LAB)


def direction_features(img):
    gray=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).astype("float32")
    return np.stack([cv2.Sobel(gray,cv2.CV_32F,dx,dy,ksize=3,scale=1/8) for dx,dy in [(1,0),(0,1)]],axis=-1)


def choose(inp, hidden, target, center, geom):
    frame,n,radius,phase=geom
    cfg=SELECTION
    best_score=float("inf")
    selected=None
    selected_support=np.zeros_like(target)
    selected_image=inp
    delta=(phase-center+n/2)%n-n/2
    collar=np.zeros_like(target)
    bands=[]
    for low,high in (cfg["inside_collar"],cfg["outside_collar"]):
        band=(radius>=low)&(radius<high)&(np.abs(delta)<.52)&~hidden
        bands.append(band)
        collar|=band
    # Request enough source pixels for native-image gradients around each scoring pixel.
    score_area=cv2.dilate(collar.astype("uint8"),np.ones((5,5),"uint8")).astype(bool)
    observed_grad=direction_features(inp)
    strength=np.linalg.norm(observed_grad,axis=2)
    target_lab=lab(inp)
    visible_margin=cv2.erode((~hidden).astype("uint8"),np.ones((3,3),"uint8")).astype(bool)
    rows=[]
    for k in range(1,n):
        row=dict(rotation_steps=k)
        rows.append(row)
        warped,valid,fit=fit_petal(inp,hidden,target|score_area,center,k,geom)
        if warped is None:
            row["reason"]=fit["reason"]
            continue
        support=target&valid
        coverage=float(support.sum()/target.sum())
        row["coverage"]=coverage
        if coverage<cfg["min_support"]:
            row["reason"]="insufficient source coverage"
            continue
        safe=visible_margin&cv2.erode(valid.astype("uint8"),np.ones((3,3),"uint8")).astype(bool)
        donor_grad=direction_features(warped)
        donor_strength=np.linalg.norm(donor_grad,axis=2)
        donor_lab=lab(warped)
        flank_scores=[]
        color_scores=[]
        for band in bands:
            core=band&(np.abs(delta)<.19)&safe
            if core.sum()>=cfg["min_core_pixels"]:
                diff=donor_lab[core]-target_lab[core]
                # The appearance of the inlay relies heavily on chroma under uneven lighting.
                de=np.sqrt(.25*diff[:,0]**2+diff[:,1]**2+diff[:,2]**2)
                color_scores.append(float(np.median(de)))
            for sign in (-1,1):
                side=band&(sign*delta>0)&(sign*delta<.46)&visible_margin
                if not side.any():continue
                # Strong edges are defined by the observation, identically for all candidates.
                side &= strength>=max(4,float(np.percentile(strength[side],65)))
                if (side&safe).sum()<cfg["min_flank_gradients"] or (side&safe).sum()<.75*side.sum():
                    continue
                g=observed_grad[side&safe]
                d=donor_grad[side&safe]
                # Compare signed orientations and edge strength at the same native point.
                similarity=2*(g*d).sum(axis=1)/(strength[side&safe]**2+donor_strength[side&safe]**2+1e-5)
                flank_scores.append(float(np.mean((1-similarity)/2)))
        if len(flank_scores)!=4 or len(color_scores)!=2:
            row["reason"]="insufficient visible comparisons"
            continue
        shape=.5*max(flank_scores)+.5*np.mean(flank_scores)
        color=np.mean(color_scores)
        row.update(flank_costs=flank_scores,collar_color=color_scores,score=float(cfg["weights"]["flank"]*shape+
                   cfg["weights"]["inlay_color"]*min(color/25.,1.)))
        if row['score']<best_score:
            best_score=row['score']
            selected=k
            selected_support=support
            selected_image=warped
    return selected_image,selected_support,dict(center=center,selected=selected,candidates=rows)

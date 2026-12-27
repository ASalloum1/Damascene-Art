"""Rectify user-identified planar surfaces to a shared physical coordinate system."""
import cv2
import numpy as np


def homography(corners, size, image_shape):
    q = np.asarray(corners, np.float32)
    w,h = size
    if not (2<=w<=2048 and 2<=h<=2048):
        raise ValueError("Atlas dimensions must be between 2 and 2048")
    if q.shape != (4,2) or not np.isfinite(q).all() or not cv2.isContourConvex(q):
        raise ValueError("Four ordered corners of one planar face required")
    if np.any(q<0) or np.any(q[:,0]>=image_shape[1]) or np.any(q[:,1]>=image_shape[0]):
        raise ValueError("Face extends outside image")
    dest = np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]])
    return cv2.getPerspectiveTransform(q,dest)


def damage_bounds(faces):
    """Each entry is (physical area, union damage, observed); unseen area is unknown."""
    total = low = high = 0.
    for area,damage,seen in faces:
        if not np.isfinite(area) or area<=0 or damage.shape!=seen.shape or np.any(damage & ~seen):
            raise ValueError("Invalid surface area or coverage")
        total += area
        low += area*damage.mean()
        high += area*(damage | ~seen).mean()
    if not total:
        raise ValueError("Empty surface inventory")
    return low/total, high/total


def qualified_transfer(src, dst, checks_src, checks_dst, target):
    """Accept only interpolated transfer with distributed independent landmarks."""
    fit=np.asarray(src,np.float32).reshape(-1,2)
    dst=np.asarray(dst,np.float32).reshape(-1,2)
    checks=np.asarray(checks_src,np.float32).reshape(-1,2)
    truth=np.asarray(checks_dst,np.float32).reshape(-1,2)
    if len(fit)<4 or len(checks)<4 or len(fit)!=len(dst) or len(checks)!=len(truth):
        return None
    scale=max(target.shape)/1024
    if any(np.min(np.linalg.norm(fit-p,axis=1))<6*scale for p in checks):
        return None
    H,inliers=cv2.findHomography(fit,dst,cv2.RANSAC,3*scale)
    if H is None or inliers is None:
        return None
    for pts in (dst[inliers.ravel().astype(bool)],truth):
        hull=np.zeros(target.shape,np.uint8)
        cv2.fillConvexPoly(hull,cv2.convexHull(pts).round().astype(np.int32),1)
        if not hull[target].all():
            return None
    errors=np.linalg.norm(cv2.perspectiveTransform(checks[:,None],H)[:,0]-truth,axis=1)
    if np.median(errors)>3*scale or np.percentile(errors,95)>6*scale:
        return None
    return H

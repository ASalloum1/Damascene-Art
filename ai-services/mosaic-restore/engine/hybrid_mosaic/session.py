"""Run an annotated multi-view session: python session.py manifest.json new_output_dir"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from faces import damage_bounds, homography
from reviewed_routes import write_reviewed
from retrieval import composite, synthesize

HERE=Path(__file__).resolve().parent


def load(base, name, gray=False):
    im=cv2.imread(str(base/name),0 if gray else 1)
    if im is None:
        raise FileNotFoundError(base/name)
    if gray and not np.isin(im,[0,1,255]).all():
        raise ValueError("Use a lossless binary mask")
    return im>0 if gray else im


def maskwarp(mask,H,size):
    return cv2.warpPerspective(mask.astype(np.uint8),H,size,flags=cv2.INTER_NEAREST)>0


def run(manifest,output,config,*,synthetic_lid_trial=False):
    base=manifest.parent
    spec=json.loads(manifest.read_text())
    areas=[]
    physical_damage={}
    views={}
    atlas_sizes={}
    records=[]
    output.mkdir(exist_ok=False)
    for face in spec['faces']:
        fid=face['id']
        if fid in atlas_sizes:
            raise ValueError("Repeated physical surface ID")
        size=tuple(face['size'])
        if len(size)!=2 or any(type(v)!=int or not 2<=v<=2048 for v in size):
            raise ValueError("Invalid atlas size")
        atlas_sizes[fid]=size
        seen=np.zeros(size[::-1],bool)
        damaged=seen.copy()
        for item in face['views']:
            image=load(base,item['image'])
            mask=load(base,item['mask'],True)
            if mask.shape!=image.shape[:2]:
                raise ValueError("Mask and image dimensions differ")
            H=homography(item['corners'],size,image.shape)
            visible=load(base,item['visible'],True) if 'visible' in item else np.ones(mask.shape,bool)
            if visible.shape!=mask.shape:
                raise ValueError("Visibility dimensions differ")
            polygon=np.zeros(mask.shape,np.uint8)
            cv2.fillConvexPoly(polygon,np.round(item['corners']).astype(np.int32),1)
            visible &= polygon.astype(bool)
            mask &= visible
            am=maskwarp(mask,H,size)
            av=maskwarp(visible,H,size)
            seen |= av
            damaged |= am
            masked=image.copy()
            masked[mask | ~visible]=127
            atlas=cv2.warpPerspective(masked,H,size)
            if item['id'] in views:
                raise ValueError("Duplicate view id")
            views[item['id']]=(fid,item,image,mask,H,atlas,am,av,visible)
        physical_damage[fid]=damaged
        areas.append((face['area'],damaged,seen))
    low,high=damage_bounds(areas)
    status='outside_limit' if low>0.4+1e-9 else 'eligible' if high<=0.4+1e-9 else 'unknown'
    if not spec.get('complete_surface_inventory'):
        status='unknown'
    if synthetic_lid_trial:
        if len(areas)!=1 or not spec.get('synthetic_damage_confined_to_listed_face') or spec.get('complete_surface_inventory'):
            raise ValueError("Synthetic lid trials require one annotated face and a loss confined to that face")
        # Other surfaces are intact by construction. Even without their areas,
        # the proportion on this face is an upper bound for the whole box.
        low=0.
        status='eligible' if high<=.4+1e-9 else 'unknown'
    reviewed_session=any('reviewed_routes' in data[1] for data in views.values())
    conflicting_faces={fid for fid,item,image,mask,H,atlas,am,av,visible in views.values()
                       if np.any(physical_damage[fid] & av & ~am)}
    generator=None
    for idx,(vid,(fid,item,image,mask,H,atlas,am,av,visible)) in enumerate(views.items()):
        if status!='eligible':
            continue
        variants={}
        # The union in the common face coordinates is unavailable in every view.
        # A second photo cannot serve as a donor for the same physical loss.
        if item.get('references'):
            records.append(dict(view=vid,method='same_surface_reference',status='excluded_physical_loss'))
        if reviewed_session:
            if fid in conflicting_faces:
                records.append(dict(view=vid,method='reviewed_routes',status='reconcile_physical_masks'))
                continue
            if not mask.any():
                continue
            if 'reviewed_routes' not in item:
                records.append(dict(view=vid,method='reviewed_routes',status='needs_region_review'))
                continue
            record=write_reviewed(image,mask,base/item['reviewed_routes'],output,f'{idx}_',visible=visible)
            records.append(dict(view=vid,**record))
            continue
        if not am.any():
            continue
        blocked = physical_damage[fid] | ~av
        atlas=atlas.copy()
        atlas[blocked]=127
        if spec.get('generator')=='MAT' and 'generated' not in item:
            if generator is None:
                from generator import MatGenerator
                generator=MatGenerator()
            variants['generated']=generator(atlas,blocked,config['seed'])
        if 'generated' in item:
            gen=load(base,item['generated'])
            if gen.shape!=image.shape:
                raise ValueError("Generated proposal must be in source image coordinates")
            variants['generated']=cv2.warpPerspective(gen,H,atlas_sizes[fid])
        for label,prior in [('aesthetic_quilt',None),('hybrid',variants.get('generated'))]:
            if label=='hybrid' and prior is None:
                continue
            try:
                variants[label]=synthesize(atlas,blocked,am,config,prior)
            except ValueError as exc:
                if str(exc)!='No intact donor tiles':
                    raise
                records.append(dict(view=vid,method=label,status='insufficient donor area'))
        for label,patch in variants.items():
            # Fill full atlas outside target before resampling back to the input view.
            filled=composite(atlas,patch,am)
            proposal=cv2.warpPerspective(filled,np.linalg.inv(H),image.shape[1::-1],borderMode=cv2.BORDER_REPLICATE)
            result=composite(image,proposal,mask)
            path=output/f'{idx}_{label}.png'
            if not cv2.imwrite(str(path),result) or not np.array_equal(cv2.imread(str(path))[~mask],image[~mask]):
                raise RuntimeError("Lossless composite check failed")
            records.append(dict(view=vid,method=label,file=path.name))
    report=dict(status=status,estimated=True,inventory_damage_bounds=[low,high],results=records)
    if synthetic_lid_trial:
        report['scope']='synthetic_single_damaged_face_upper_bound'
    (output/'session.json').write_text(json.dumps(report,indent=2))
    return report


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('manifest',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--config',type=Path,default=HERE/'config.json')
    p.add_argument('--synthetic-lid-trial',action='store_true',help='Benchmark only: damage was added to one face of an intact box')
    args=p.parse_args()
    print(json.dumps(run(args.manifest,args.output,json.loads(args.config.read_text()),synthetic_lid_trial=args.synthetic_lid_trial),indent=2))

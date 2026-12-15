"""Build offline COOPR terrain datasets from the supplied clipped masters and reference ZIPs."""
import argparse, base64, hashlib, io, json, math, pathlib, tempfile, zipfile
import numpy as np
import rasterio
from rasterio.warp import reproject, Resampling
from affine import Affine
from PIL import Image, __version__ as pillow_version

def sha(b): return hashlib.sha256(b).hexdigest()
def build(src, output):
    root=pathlib.Path(src); holes=[]; inventory=[]
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(root/'COOPR_SOURCE_MASTERS_BACKUP_2026-12-04.zip') as z:
            for name in z.namelist():
                if name.endswith('.tif'):
                    path=pathlib.PurePosixPath(name)
                    if path.is_absolute() or '..' in path.parts or (z.getinfo(name).external_attr >> 16) & 0o170000 == 0o120000:
                        raise ValueError('Unsafe master archive path')
                    z.extract(name,tmp)
        for course, filename in [('auburn','COOPR_REFPACKS_AUBURN.zip'),('high-cedars','COOPR_REFPACKS_HIGH_CEDARS.zip')]:
            paths=sorted(pathlib.Path(tmp).glob(f'coopr-masters/sources/{course}/*.tif'))
            actual_hashes={p.name:sha(p.read_bytes()) for p in paths}
            sources=[rasterio.open(p) for p in paths if p.name.startswith('USGS')]
            if not sources: raise ValueError('Missing DEM sources')
            with zipfile.ZipFile(root/filename) as z:
                for h in range(1,19):
                    pre=f'refpacks/{course}/hole-{h:02d}/'; meta=json.loads(z.read(pre+'hole.json')); trans=json.loads(z.read(pre+'transforms.json')); t=trans['teeToGreen']; w,hpx=t['size']; W,H=w*.6,hpx*.6
                    declared_dems={key for key,info in trans['sources'].items() if info['kind']=='dem'}
                    sampled_dems={pathlib.Path(ds.name).name for ds in sources}
                    if declared_dems != sampled_dems: raise ValueError('Sampled DEM set does not match declared provenance')
                    for key, info in trans['sources'].items():
                        if info['kind'] not in ('dem','naip'): raise ValueError('Unsupported source role: '+key)
                        if (info['kind']=='dem') != key.startswith('USGS'): raise ValueError('Source role mismatch: '+key)
                        if actual_hashes.get(key) != info['sha256']:
                            raise ValueError('Source hash mismatch: '+key)
                    if trans['crs'] != 'EPSG:26910' or t['resolutionM'] != .6:
                        raise ValueError('Unsupported terrain source units or resolution')
                    # Approx 3 m mesh spacing, cap at 160 nodes per axis for phone rendering.
                    nx=min(160,max(2,math.ceil(W/3)+1)); ny=min(160,max(2,math.ceil(H/3)+1)); dx=W/(nx-1); dy=H/(ny-1)
                    # Grid nodes sample original footprint boundaries. The raster cell centers coincide with the nodes.
                    aff=Affine(*t['affine'])*Affine.translation(-dx/1.2,-dy/1.2)*Affine.scale(dx/.6,dy/.6)
                    elev=np.full((ny,nx),np.nan,dtype=np.float32)
                    for ds in sources:
                        reproject(rasterio.band(ds,1),elev,src_transform=ds.transform,src_crs=ds.crs,src_nodata=ds.nodata,dst_transform=aff,dst_crs=trans['crs'],dst_nodata=np.nan,resampling=Resampling.bilinear,init_dest_nodata=False)
                    valid=np.isfinite(elev)
                    if not valid.any(): raise ValueError('No valid DEM coverage')
                    origin=float(np.min(elev[valid])); relative=np.where(valid,np.rint((elev-origin)*100),0)
                    if np.max(relative)>65535 or np.min(relative)<0: raise ValueError('Terrain exceeds uint16 centimetre encoding')
                    enc=relative.astype('<u2')
                    image=z.read(pre+'clean/aerial_tee_to_green_0p6m.png')
                    if sha(image)!=meta['files']['clean/aerial_tee_to_green_0p6m.png']: raise ValueError('Source image hash mismatch')
                    im=Image.open(io.BytesIO(image)).convert('RGB')
                    if im.size!=(w,hpx): raise ValueError('Source image dimensions mismatch')
                    buf=io.BytesIO();im.save(buf,format='JPEG',quality=88,subsampling=0)
                    data=dict(course=course,hole=h,name=meta['courseName'],par=meta['par']['value'],yards=meta['yards']['value'],bearing=meta['gridBearingDeg'],elevation=meta['elevation'],nx=nx,ny=ny,width=W,length=H,dx=dx,dy=dy,origin=origin,heights=base64.b64encode(enc.tobytes()).decode(),valid=base64.b64encode(valid.astype('u1').tobytes()).decode(),texture='data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode(),affine=t['affine'],sourceImageSize=[w,hpx],coverage=round(float(valid.mean())*100,3),sourceHash=sha(image),demSources={k:v['sha256'] for k,v in trans['sources'].items() if v['kind']=='dem'})
                    data.update(crs=trans['crs'],textureSha256=sha(buf.getvalue()),textureRecipe=f'Pillow {pillow_version}: RGB to JPEG quality=88 subsampling=0',sources=[dict(id=k,role='dem' if v['kind']=='dem' else 'aerial',sha256=actual_hashes[k],attribution=v['attribution']) for k,v in trans['sources'].items()])
                    holes.append(data);inventory.append({k:v for k,v in data.items() if k not in ('heights','valid','texture','yards','elevation')})
            for ds in sources:ds.close()
    pathlib.Path(output).write_text(json.dumps(holes,separators=(',',':')));return inventory
def write_delivery(holes, output):
    root=pathlib.Path(output); inventory=[]
    for h in holes:
        folder=root/h['course']/f"hole-{h['hole']:02d}"; folder.mkdir(parents=True,exist_ok=True)
        payloads={'heights':('heights.bin',base64.b64decode(h['heights'],validate=True)),
                  'mask':('mask.bin',base64.b64decode(h['valid'],validate=True)),
                  'texture':('texture.jpg',base64.b64decode(h['texture'].split(',',1)[1],validate=True))}
        assets={}
        for key,(name,body) in payloads.items():
            (folder/name).write_bytes(body);assets[key]={'file':name,'sha256':sha(body),'bytes':len(body)}
        manifest={'schema':'coopr.terrain/1','courseId':h['course'],'hole':h['hole'],'status':'internal',
          'crs':h['crs'],'verticalDatum':h['elevation']['datum'],'heightEncoding':'uint16-centimetres-le','maskEncoding':'uint8-valid',
          'grid':{'nx':h['nx'],'ny':h['ny'],'dx':h['dx'],'dy':h['dy'],'originM':h['origin']},
          'pixelCornerAffine':h['affine'],'textureSize':h['sourceImageSize'],'assets':assets,'sources':h['sources'],
          'sourceImageSha256':h['sourceHash'],'textureRecipe':h['textureRecipe'],
          'attribution':'Source of 3DEP data: U.S. Geological Survey. Imagery: USDA NAIP, 2023.',
          'limitations':['Internal use only; commercial source rights remain pending.',
            'Bare-earth terrain, not surveyed putting contours or current course conditions.',
            'Centimetre quantization is encoding precision, not measurement accuracy.',
            'No geographic overlay approval; no GPS, aim, hazard or caddie target authority.']}
        body=json.dumps(manifest,sort_keys=True,separators=(',',':')).encode();(folder/'terrain.json').write_bytes(body)
        inventory.append({'courseId':h['course'],'hole':h['hole'],'manifest':str((folder/'terrain.json').relative_to(root)),
                          'sha256':sha(body),'bytes':sum(v['bytes'] for v in assets.values())+len(body)})
    (root/'inventory.json').write_text(json.dumps(inventory,indent=2)+'\n')
    return inventory

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source_dir');p.add_argument('output_dir');a=p.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        raw=pathlib.Path(tmp)/'terrain.json';build(a.source_dir,raw)
        rows=write_delivery(json.loads(raw.read_text()),a.output_dir)
    print('Verified and packaged holes:',len(rows),'delivery bytes:',sum(x['bytes'] for x in rows))

"""Rebuilds the stationary wood and pivot plate hidden under the tonearm.

The supplied layers carried a rough reconstruction (smeared bands and a stray
shaft line) under the arm. The swing to the arm rest exposes it, so this fills
the arm footprint: wood by grain-aligned horizontal copies, the brass plate by
its concentric ring profile, both blended in with a harmonic (seamless) offset.
Originals stay untouched in layers/; output goes to repaired/. Then export to
src/assets/cvp/vinyl/focus/web/layers/*.webp (quality 93 wood, 95 plate)."""
import numpy as np
from PIL import Image, ImageFilter
import os
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','Cadence_Visual_Production','vinyl','focus')+'/'
o=lambda n: Image.open(D+n).convert('RGBA')
armA=np.array(o('layers/moving-tonearm.png'))[...,3]
shA=np.array(o('layers/moving-tonearm-shadow.png'))[...,3]
apA=np.array(o('motion/record-aperture.png'))[...,3]
rimA=np.array(o('layers/stationary-platter-rim.png'))[...,3]
plate=np.array(o('layers/stationary-pivot-and-fittings.png')).astype(np.float32)
wood=np.array(o('layers/stationary-wood-base.png')).astype(np.float32)
H=W=1254
def dil(m,r):
  return np.array(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2*r+1)))>0
foot=(armA>0)|(shA>0)
M=dil(armA>0,5)
plA=plate[...,3]
C=np.array([1048.0,270.0])
yy,xx=np.mgrid[0:H,0:W]
r=np.hypot(xx-C[0],yy-C[1])
disc=(r<104)&(plA>0) | (r<96)

def harmonic(field_src, I, Mfill, iters=4000):
  """Return S + Delta where Delta is harmonic in Mfill and equals I-S on its boundary."""
  ys,xs=np.nonzero(Mfill); y0,y1,x0,x1=ys.min()-2,ys.max()+3,xs.min()-2,xs.max()+3
  S=field_src[y0:y1,x0:x1].copy(); Ii=I[y0:y1,x0:x1]; m=Mfill[y0:y1,x0:x1]
  Dl=np.where(m[...,None],0,Ii-S)
  # coarse-to-fine init: start Delta inside at mean of boundary
  ring=dil(m,1)&~m
  Dl[m]=Dl[ring].mean(0)
  for _ in range(iters):
    avg=(np.roll(Dl,1,0)+np.roll(Dl,-1,0)+np.roll(Dl,1,1)+np.roll(Dl,-1,1))/4
    Dl[m]=avg[m]
  out=I.copy(); sub=out[y0:y1,x0:x1]; sub[m]=(S+Dl)[m]; return out

# ---------- wood ----------
T=M & ~(plA>250) & ~(apA>250) & ~(rimA>250)
bad=M | dil(disc,6) | dil(apA>0,3) | (xx>1150) | (yy<90)
valid=~bad
cands=sorted([s*d for d in range(60,300,8) for s in (1,-1)], key=abs)
shift=np.zeros(H,int)
rows=np.nonzero(T.any(1))[0]
for y in rows:
  xs=np.nonzero(T[max(0,y-3):y+4].any(0))[0]
  for dx in cands:
    sx=xs+dx
    if sx.min()>=0 and sx.max()<W and valid[max(0,y-3):y+4][:,sx][T[max(0,y-3):y+4][:,xs]].all() if False else (sx.min()>=0 and sx.max()<W and all(valid[yy2, sx[T[yy2,xs]]].all() for yy2 in range(max(0,y-3),min(H,y+4)))):
      shift[y]=dx; break
  else:
    best=None
    for dx in cands:
      sx=xs+dx
      if sx.min()<0 or sx.max()>=W: continue
      sc=sum(valid[yy2, sx[T[yy2,xs]]].mean() if T[yy2,xs].any() else 1 for yy2 in range(max(0,y-3),min(H,y+4)))
      if best is None or sc>best[0]+1e-9: best=(sc,dx)
    shift[y]=best[1]; print('partial',y,best)
print('shift runs', [(int(y),int(shift[y])) for y in rows if y==rows[0] or shift[y]!=shift[y-1]])
# platter cast-shadow profile k(rho), measured on clean visible wood
Lw=wood[...,:3].mean(-1)
Lb=np.array(Image.fromarray(np.clip(Lw,0,255).astype(np.uint8)).filter(ImageFilter.BoxBlur(10))).astype(float)
rho=np.hypot(xx-584.25,(yy-606.35)/1.03278)
ref=Lb[:,1095:1140].mean(1)+1e-6
kk=Lb/ref[:,None]
cl=valid & (yy>380)&(yy<900)&(xx>900)
bins=np.arange(430,560,3); prof=[]
for b in bins:
  sel=cl&(rho>=b)&(rho<b+3)
  prof.append(np.median(kk[sel]) if sel.sum()>50 else 1.0)
prof=np.array(prof); prof=np.minimum(prof/np.median(prof[-8:]),1.0)
print('profile',np.round(prof,2))
def K(rh): return np.interp(rh,bins+1.5,prof,left=1.0,right=1.0)
S=wood.copy()
for y in rows:
  src=np.roll(wood[y],-shift[y],axis=0)
  ratio=K(rho[y])/K(np.roll(rho[y],-shift[y]))
  S[y,:,:3]=src[:,:3]*ratio[:,None]; S[y,:,3]=src[:,3]
Tf=dil(T,2)
woodNew=harmonic(S,wood,Tf)
Image.fromarray(np.clip(woodNew+0.5,0,255).astype(np.uint8)).save(D+'repaired/stationary-wood-base.png')

# ---------- plate ----------
AX=1048.0
Marm=dil(armA>0,3)
mir=lambda a: a[:, ::-1][:, (W-1-np.round(2*AX).astype(int))%W:][:, :W] if False else None
sx=np.clip(np.round(2*AX-xx).astype(int),0,W-1); sy=yy.copy()
region=((plA>0)|(plA[sy,sx]>0)) & (r<110)
P=Marm & region & (r>17)
validP=~Marm & (r<110)
armI=Image.fromarray(((armA>200)*255).astype(np.uint8))
always=np.ones((H,W),bool)
for ang in np.arange(-21.6,17.0,0.5):
  always&=np.array(armI.rotate(-ang,resample=Image.NEAREST,center=(1048,269)))>0
always=~dil(~always,3)
P=P & ~always
d0=np.hypot(xx-1048,yy-276)
cyF=269+14*np.clip((d0-30)/60,0,1)
rr=np.hypot(xx-1048,yy-cyF)
th=np.degrees(np.arctan2(yy-cyF,xx-1048))
pmP=np.concatenate([plate[...,:3]*plate[...,3:]/255.0, plate[...,3:]],-1)
SPm=pmP.copy()
Pd=dil(P,2)
cleanP=validP & (plA>0)
for side,c0 in ((True,-70),(False,110)):
  sect=(np.abs(((th-c0+180)%360)-180)<40)
  for rb in np.arange(0,112,1.0):
    ring=(rr>=rb)&(rr<rb+1)&sect
    sel=Pd&ring&((th<20)&(th>-160) if side else ~((th<20)&(th>-160)))
    if not sel.any(): continue
    src=cleanP&ring
    if src.sum()<5: src=cleanP&(rr>=rb-2)&(rr<rb+3)&sect
    SPm[sel]=np.median(pmP[src],0) if src.any() else pmP[sel]
mx=np.clip(np.round(2*1048-xx).astype(int),0,W-1)
useM=Pd&(rr>76)&(yy>290)&validP[yy,mx]&~dil(Marm,2)[yy,mx]
SPm[useM]=pmP[yy[useM],mx[useM]]
print('mirror px',useM.sum())
print('unfilled',(P&(SPm[...,3]==0)).sum(), P.sum())
outp=harmonic(SPm, pmP, P, iters=4000)
outp[...,3]=np.clip(outp[...,3],0,255); outp[...,:3]=np.clip(outp[...,:3],0,outp[...,3:])
al=np.clip(outp[...,3],0,255)
plateNew=np.concatenate([np.where(al[...,None]>0.5, outp[...,:3]*255.0/np.maximum(al,1e-3)[...,None],0), al[...,None]],-1)
plateNew=np.where(P[...,None], plateNew, plate)
Image.fromarray(np.clip(plateNew+0.5,0,255).astype(np.uint8)).save(D+'repaired/stationary-pivot-and-fittings.png')

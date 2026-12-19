import sys,numpy as np
from glbu import *
SRC='/root/projects/crownville/survivors/backups/kingcape-20261008/king_rigged_v2.glb'
j,b=load(SRC)
P=acc(j,b,0); J=acc(j,b,3).astype(np.int64); Wt=acc(j,b,4); I=acc(j,b,5).reshape(-1,3); IB=acc(j,b,6).reshape(-1,4,4)
names=[j['nodes'][k]['name'] for k in j['skins'][0]['joints']]
bp={n:np.linalg.inv(m.T)[:3,3] for n,m in zip(names,IB)}
def dseg(a,c):
    ab=c-a; t=np.clip(((P-a)@ab)/(ab@ab),0,1); return np.linalg.norm(P-(a+t[:,None]*ab),axis=1)
segs=[('Hips','LeftUpLeg',.2),('Hips','RightUpLeg',.2),('LeftUpLeg','LeftLeg',.17),('LeftLeg','LeftFoot',.13),('LeftFoot','LeftToeBase',.1),('RightUpLeg','RightLeg',.17),('RightLeg','RightFoot',.13),('RightFoot','RightToeBase',.1),
('LeftArm','LeftForeArm',.12),('RightArm','RightForeArm',.12),('Hips','Spine',.2)]
body=np.zeros(len(P),bool)
for a,c,r in segs: body|=dseg(bp[a],bp[c])<r
for s in('Left','Right'):
    a,c=bp[s+'ForeArm'],bp[s+'Hand']; body|=dseg(a,c+(c-a)*0.7)<0.13
YC=float(sys.argv[1]) if len(sys.argv)>1 else 1.27
key=np.round(P*20000).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel()
ok=(P[:,1]<YC)&~body
tri=inv[I[ok[I].all(1)]]
par=np.arange(inv.max()+1)
def f(x):
    while par[x]!=x: par[x]=par[par[x]]; x=par[x]
    return x
for t in tri:
    a=f(t[0]); par[f(t[1])]=a; par[f(t[2])]=a
used=np.unique(tri); root=np.array([f(x) for x in used])
u,c=np.unique(root,return_counts=True)
best=None
for r in u[np.argsort(-c)][:6]:
    m=np.isin(inv,used[root==r]); p=P[m]; print(m.sum(),np.round(p.min(0),2),np.round(p.max(0),2),np.round(p.mean(0),2))
    if best is None and p[:,2].mean()<-0.05 and m.sum()>300: best=m
cape=best
# дорастить: соседние вершины «тела», лежащие сзади листа (не ближе 0.1 к осям ног) — оставляем телу
tight=np.zeros(len(P),bool)
for a,c,r in segs: tight|=dseg(bp[a],bp[c])<r*0.62
for s_ in('Left','Right'):
    a,c=bp[s_+'ForeArm'],bp[s_+'Hand']; tight|=dseg(a,c+(c-a)*0.7)<0.1
wc=np.zeros(inv.max()+1,bool); wc[inv[cape]]=True
for it in range(3):
    T=inv[I]; hit=wc[T].any(1)
    cand=np.zeros_like(wc); cand[T[hit].ravel()]=True
    add=cand[inv]&~tight&(P[:,1]<YC)&(P[:,2]<0.12)
    n0=wc.sum(); wc[inv[add]]=True; print('grow',it,wc.sum()-n0)
cape=wc[inv]
print('cape verts',cape.sum(), 'of below-cut non-body', ok.sum())
np.save('cape_mask.npy',cape)
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
fig,ax=plt.subplots(1,3,figsize=(24,11))
for a,(xi,t) in zip(ax,[(0,'back'),(2,'side'),(0,'rest (not cape) below 1.3')]):
    m=cape if t!='rest (not cape) below 1.3' else (~cape)&(P[:,1]<1.3)
    a.scatter(P[m,xi],P[m,1],s=2,c=P[m,2],cmap='coolwarm',vmin=-0.28,vmax=0.28); a.set_aspect('equal'); a.set_title(t); a.grid(True)
plt.tight_layout(); plt.savefig('viz3.png',dpi=55)

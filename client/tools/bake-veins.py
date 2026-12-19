# Дрон 06.10: запекание карты свечения «жилы-разряды» в UV облика питомца (donkey / horse / horse_royal / horse_king).
# Запуск: python3 bake-veins.py <имя glb без расширения> — пишет <имя>_veins2/3/4.jpg и <имя>_check.png в текущую папку.
import json,struct,sys,io,numpy as np
from scipy import ndimage
from PIL import Image
name=sys.argv[1]
M='/root/projects/crownville/survivors/client/public/assets/models/'
f=open(M+name+'.glb','rb').read()
jl=struct.unpack('<I',f[12:16])[0]; g=json.loads(f[20:20+jl]); bin=f[20+jl+8:]
def acc(i):
    a=g['accessors'][i]; bv=g['bufferViews'][a['bufferView']]
    n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    dt={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']]
    off=bv.get('byteOffset',0)+a.get('byteOffset',0); st=bv.get('byteStride',0); sz=np.dtype(dt).itemsize*n
    if st and st!=sz:
        raw=np.frombuffer(bin,dtype='u1',count=st*(a['count']-1)+sz,offset=off)
        idx=(np.arange(a['count'])[:,None]*st+np.arange(sz)[None,:])
        return np.frombuffer(raw[idx].tobytes(),dtype=dt).reshape(a['count'],n)
    return np.frombuffer(bin,dtype=dt,count=a['count']*n,offset=off).reshape(a['count'],n)
N=1024
pos=np.zeros((N,N,3),np.float32); cov=np.zeros((N,N),bool)
p=g['meshes'][0]['primitives'][0]
P=acc(p['attributes']['POSITION']).astype(np.float64); UV=acc(p['attributes']['TEXCOORD_0']).astype(np.float64)*N
I=acc(p['indices']).reshape(-1,3)
for tri in I:
    a,b,c=UV[tri]; den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
    if abs(den)<1e-12: continue
    x0=max(int(np.floor(min(a[0],b[0],c[0])-1)),0); x1=min(int(np.ceil(max(a[0],b[0],c[0])+1)),N-1)
    y0=max(int(np.floor(min(a[1],b[1],c[1])-1)),0); y1=min(int(np.ceil(max(a[1],b[1],c[1])+1)),N-1)
    if x1<x0 or y1<y0: continue
    xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
    w0=((b[1]-c[1])*(xs-c[0])+(c[0]-b[0])*(ys-c[1]))/den
    w1=((c[1]-a[1])*(xs-c[0])+(a[0]-c[0])*(ys-c[1]))/den
    w2=1-w0-w1; e=-0.35
    mk=(w0>=e)&(w1>=e)&(w2>=e); inside=(w0>=0)&(w1>=0)&(w2>=0)
    sub=cov[y0:y1+1,x0:x1+1]; mk=mk&(inside|~sub)
    if not mk.any(): continue
    c0,c1,c2=np.clip(w0,0,None),np.clip(w1,0,None),np.clip(w2,0,None); s=c0+c1+c2; w0,w1,w2=c0/s,c1/s,c2/s
    pp=w0[...,None]*P[tri[0]]+w1[...,None]*P[tri[1]]+w2[...,None]*P[tri[2]]
    pos[y0:y1+1,x0:x1+1][mk]=pp[mk]; sub[mk]=True
X=pos[cov].astype(np.float64)
lo,hi=P.min(0),P.max(0); H=hi[1]-lo[1]
print(name,'bbox',lo,hi,'cov',cov.mean())
# точки гривы и хвоста в пространстве сетки (bind-поза, по костям облика)
PTS={'donkey':([[0,1.4,.3],[0,1.49,.5],[0,1.57,.68],[0,1.56,.78]],[[0,.53,-1.01],[0,.64,-1.0],[0,.83,-1.0],[0,1.01,-1.0],[0,1.11,-.96]]),
     'horse':([[0,1.44,.3],[0,1.51,.43],[0,1.62,.63],[0,1.62,.72]],[[.01,.29,-.93],[0,.52,-.9],[0,.82,-.9],[0,1.04,-.83]]),
     'horse_king':([[0,1.36,.3],[0,1.52,.42],[0,1.63,.55],[0,1.67,.68]],[[0,.39,-.91],[0,.47,-.86],[0,.76,-.81],[0,1.01,-.77],[0,1.19,-.64]]),
     'horse_royal':([[.01,1.41,.32],[.01,1.48,.37],[.01,1.57,.52],[0,1.62,.8]],[[.01,.45,-.93],[0,.58,-.91],[0,.95,-.93],[0,1.16,-.89],[0,1.21,-.72]])}
mp,tp=(np.array(a,float) for a in PTS[name])
def segd(X,pts):
    d=np.full(len(X),1e9)
    for a,b in zip(pts[:-1],pts[1:]):
        ab=b-a; t=np.clip(((X-a)@ab)/(ab@ab+1e-12),0,1); d=np.minimum(d,np.linalg.norm(X-(a+t[:,None]*ab),axis=1))
    return d
# 3D-шум: сглаженная случайная решётка
def mknoise(seed):
    r=np.random.default_rng(seed); G=r.standard_normal((48,48,48)); G=ndimage.gaussian_filter(G,1.6,mode='wrap'); return G/G.std()
def samp(G,Q):
    return ndimage.map_coordinates(G,(Q.T%48),order=1,mode='wrap')
# Жила = нулевая изолиния шума; координаты ломаются несколькими октавами (плавный изгиб → изломы → дрожь),
# поэтому линия идёт рваным разрядом, а не гладкой полосой. Возвращает расстояние до жилы в единицах модели.
JIT=((6,0.05),(80,0.010),(210,0.0045),(400,0.002))
def veind(seed,freq,stretch=(1,0.45,1)):
    G=mknoise(seed); W=mknoise(seed+1)
    def fn(Y):
        Q=Y/H*np.array(stretch); wp=0
        for sc,am in JIT: wp=wp+np.stack([samp(W,Q*sc+3),samp(W,Q*sc+17),samp(W,Q*sc+31)],1)*am
        return samp(G,(Q+wp)*freq)
    n=fn(X); e=0.0015*H
    gr=np.sqrt(sum(((fn(X+np.eye(3)[i]*e)-n)/e)**2 for i in range(3)))
    return np.abs(n)/(gr+1e-6)
#   (семя, частота, полуширина сердцевины, радиус ореола, вытянутость) — от главных разрядов к капиллярам
LD=[(5,9,0.0042,0.016,(1,0.45,1)),(23,16,0.003,0.011,(1,0.45,1)),(41,27,0.0021,0.007,(1,0.6,1)),(59,41,0.0017,0.0055,(1,0.7,1))]
D=[veind(s,f,st) for s,f,_,_,st in LD]
near=np.exp(-np.minimum(D[0],D[1])/(0.05*H))           # капилляры ветвятся от главных разрядов, а не лежат ровной сеткой
Bk=mknoise(77)
BR=[np.clip(samp(Bk,X/H*5)*1.5+0.6,0,1),np.clip(samp(Bk,X/H*7+9)*1.7+0.4,0,1),np.clip(samp(Bk,X/H*10+21)*1.7+0.45,0,1)*(0.3+0.7*near),np.clip(samp(Bk,X/H*13+33)*1.7+0.5,0,1)*(0.2+0.8*near)]
TH=[0.0,0.12,0.3,0.5]; ST=[1,0.9,0.8,0.7]
y=(X[:,1]-lo[1])/H
sm=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
leg=1-sm(0.2,0.56,y)
hoof=1-sm(0.02,0.1,y)
mane=1-sm(0.08*H,0.2*H,segd(X,mp)); tail=1-sm(0.07*H,0.17*H,segd(X,tp))
spk=np.clip((samp(mknoise(91),X/H*330)-2.2)*4,0,1)       # редкие искры-точки на шкуре
emb=np.clip(samp(mknoise(93),X/H*60)*0.9+0.25,0,1)**2   # тлеющие пятна копыт (вместо ровной заливки)
def out(w,body,fn):
    w=np.clip(w,0,1)
    c=np.zeros(len(X)); gl=np.zeros(len(X))
    for d,(_,_,core,glowr,_),br,th,stn in zip(D,LD,BR,TH,ST):
        k=(sm(th,th+0.25,w)*stn if th>0 else w)*br
        ck=np.clip(1-d/(core*H*(0.3+0.7*k)),0,1)*sm(0.02,0.3,k)      # к концам разряд сужается и гаснет
        gk=(0.55*np.exp(-d/(glowr*H*0.45))+0.22*np.exp(-d/(glowr*H*1.5)))*k   # узкий яркий ореол + широкий слабый
        c=np.maximum(c,ck); gl=np.maximum(gl,gk)
    hot=hoof*(w>0)*emb
    c=np.maximum(c,spk*w*(0.5+0.5*(1-sm(0.1,0.45,y))))
    hy=np.clip(1-y/0.3,0,1)*w                               # ниже — жарче (жёлтая сердцевина)
    r=np.clip(gl+c+hot*0.4,0,1); gch=np.clip(gl*0.035+c**2*(0.3+0.6*hy)+hot*0.07,0,1); b=np.clip(c**3*(0.2+0.15*hy),0,1)
    img=np.zeros((N,N,3)); img[cov]=np.stack([r,gch,b],1)
    idx=ndimage.distance_transform_edt(~cov,return_distances=False,return_indices=True)
    img=img[idx[0],idx[1]]
    Image.fromarray((img*255).astype(np.uint8)).save(fn,quality=88)
    return np.stack([r,gch,b],1)
E2=out(leg,0,f'{name}_veins2.jpg')
E3=out(np.maximum(leg,np.maximum(mane,tail)),0,f'{name}_veins3.jpg')
E4=out(np.maximum(np.maximum(leg,np.maximum(mane,tail)),0.42+0.2*samp(Bk,X/H*3+5)),1,f'{name}_veins4.jpg')
# проверка: вид сбоку и спереди (z-буфер точками) с базовой текстурой
im=g['images'][0]; bv=g['bufferViews'][im['bufferView']]
base=np.asarray(Image.open(io.BytesIO(bin[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']])).convert('RGB').resize((N,N)))[cov]/255.0
ax=int(np.argmax((hi-lo)*[1,0,1]))  # длинная горизонтальная ось
S=640
def view(E,u,dax,sign):
    cimg=np.zeros((S,S,3))+0.25; zb=np.full((S,S),-1e9)
    sc=S*0.92/max(hi[u]-lo[u],H)
    px=((X[:,u]-(lo[u]+hi[u])/2)*sc*sign+S/2).astype(int).clip(0,S-1); py=(S*0.96-(X[:,1]-lo[1])*sc).astype(int).clip(0,S-1)
    o=np.argsort(X[:,dax]*sign); col=np.clip(base*0.8+E*1.6,0,1)
    for dx in (0,1):
        for dy in (0,1):
            cimg[(py[o]+dy).clip(0,S-1),(px[o]+dx).clip(0,S-1)]=col[o]
    return cimg
oth=2 if ax==0 else 0
rows=[np.concatenate([view(E,ax,oth,1),view(E,oth,ax,1)],1) for E in (E2,E3,E4)]
Image.fromarray((np.concatenate(rows,0)*255).astype(np.uint8)).save(f'{name}_check.png')

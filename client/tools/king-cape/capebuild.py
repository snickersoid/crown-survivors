# Плащ короля: вершины плаща (cape_mask.npy из cape2.py) перевешиваются на свои кости Cape<L|C|R><0..3>
# (3 колонки × 4 звена, дети верхней кости позвоночника 'Spine') + узлы-кончики Cape?4. Физику ведёт клиент (cape-sim.ts).
import sys,numpy as np,struct
from glbu import *
SRC='/root/projects/crownville/survivors/backups/kingcape-20261008/king_rigged_v2.glb'
DST=sys.argv[1]
j,b=load(SRC)
prim=j['meshes'][0]['primitives'][0]['attributes']
P=acc(j,b,prim['POSITION']); J=acc(j,b,prim['JOINTS_0']).astype(np.int64); Wt=acc(j,b,prim['WEIGHTS_0']).astype(np.float64)
skin=j['skins'][0]; IB=acc(j,b,skin['inverseBindMatrices']).reshape(-1,4,4)
names=[j['nodes'][k]['name'] for k in skin['joints']]
cape=np.load('cape_mask.npy')
# подол у пяток: треугольники «не плаща», чьи вершины висят на РАЗНЫХ ногах, — это кромка плаща за пятками (в исходнике тянулась плёнкой между ступнями)
I0=acc(j,b,j['meshes'][0]['primitives'][0]['indices']).reshape(-1,3)
dom=np.array([names[k] for k in J[np.arange(len(P)),Wt.argmax(1)]])
isL=np.char.startswith(dom,'Left')&np.isin(dom,['LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase']); isR=np.isin(dom,['RightUpLeg','RightLeg','RightFoot','RightToeBase'])
key0=np.round(P*20000).astype(np.int64); _,inv0=np.unique(key0,axis=0,return_inverse=True); inv0=inv0.ravel()
t=I0; film=isL[t].any(1)&isR[t].any(1)&(P[t][:,:,1]<0.6).all(1)&~cape[t].all(1)
px0=P[t][:,:,0]
film|=(px0.min(1)<-0.05)&(px0.max(1)>0.05)&(P[t][:,:,1]<0.5).all(1)&(P[t][:,:,2]<0.12).all(1)&~cape[t].all(1)
LN0=[names.index(n) for n in ['LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase']]; RN0=[names.index(n) for n in ['RightUpLeg','RightLeg','RightFoot','RightToeBase']]
sl=(Wt*np.isin(J,LN0)).sum(1)>0.25; sr=(Wt*np.isin(J,RN0)).sum(1)>0.25
film|=sl[t].any(1)&sr[t].any(1)&(P[t][:,:,1]<0.55).all(1)&(P[t][:,:,2]<0.12).all(1)&~cape[t].all(1)
film[:]=False
# вершины ног с весами сразу на обе ноги — оставить только свою сторону
LN=[names.index(n) for n in ['LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase']]; RN=[names.index(n) for n in ['RightUpLeg','RightLeg','RightFoot','RightToeBase']]
wl=(Wt*np.isin(J,LN)).sum(1); wr_=(Wt*np.isin(J,RN)).sum(1)
mixv=np.where((wl>0.05)&(wr_>0.05)&(P[:,1]<0.6)&(P[:,2]<0.1)&(np.abs(P[:,0])>0.1)&~cape)[0]
for v in mixv:
    kill=RN if P[v,0]>0 else LN
    Wt[v,np.isin(J[v],kill)]=0; Wt[v]/=Wt[v].sum()
print('mixed leg verts fixed',len(mixv))
# дефект исходного рига: вершины одной ноги висят на костях ДРУГОЙ (тянулись иглами между ступнями) — вес отдаём своей ноге по высоте
nfix=0
for v in np.where((np.abs(P[:,0])>0.1)&(P[:,1]<0.8)&~cape)[0]:
    own,oth=('Left',RN) if P[v,0]>0 else ('Right',LN)
    m=np.isin(J[v],oth)&(Wt[v]>0)
    if Wt[v,m].sum()<0.5 or (P[v,2]>0.14 and P[v,1]>0.25): continue
    tgt=names.index(own+('Foot' if P[v,1]<0.16 else 'Leg' if P[v,1]<0.56 else 'UpLeg'))
    w=Wt[v,m].sum(); Wt[v,m]=0
    k=np.where(J[v]==tgt)[0]
    if len(k): Wt[v,k[0]]+=w
    else:
        z=np.where(Wt[v]==0)[0][0]; J[v,z]=tgt; Wt[v,z]=w
    nfix+=1
print('wrong-side leg verts',nfix)
# проба: левую ногу сдвигаем вперёд, правую назад — что при этом растягивается ниже колен, то перемычка
sh=np.zeros(len(P)); sh+=(Wt*np.isin(J,LN0)).sum(1)*0.5; sh-=(Wt*np.isin(J,RN0)).sum(1)*0.5; sh[cape]=0
Pz=P.copy(); Pz[:,2]+=sh
def emax(Q): return np.max([np.linalg.norm(Q[t[:,a]]-Q[t[:,c]],axis=1) for a,c in((0,1),(1,2),(2,0))],axis=0)
st=(emax(Pz)>emax(P)*2+0.04)&(P[t][:,:,1]<0.55).all(1)&((P[t][:,:,2]<0.12).all(1)|(P[t][:,:,1]<0.3).all(1))
print('stretch tris',st.sum(),'new',(st&~film).sum()); film|=st
print('film tris after stretch',film.sum())
# верх боковых кромок плаща висел на предплечьях — отдаём грудной кости, иначе кромку рвёт взмахом руки
FA=[names.index(n) for n in ['LeftForeArm','RightForeArm','LeftHand','RightHand']]; SPI=names.index('Spine')
tcap=I0[cape[I0].any(1)]; near=np.zeros(inv0.max()+1,bool); near[inv0[tcap.ravel()]]=True
nf2=0
for v in np.where(near[inv0]&~cape&(np.abs(P[:,2])<0.2))[0]:
    m=np.isin(J[v],FA)&(Wt[v]>0)
    if not m.any(): continue
    w=Wt[v,m].sum(); Wt[v,m]=0; z=np.where(m)[0][0]; J[v,z]=SPI; Wt[v,z]=w; nf2+=1
print('cape edge off forearm',nf2)
W,_=world(j)
spN=[i for i,n in enumerate(j['nodes']) if n.get('name')=='Spine'][0]; hiN=[i for i,n in enumerate(j['nodes']) if n.get('name')=='Hips'][0]
A=W[hiN]@IB[names.index('Hips')].T          # mesh-space bind → мир узлов
COLX=[-0.4,0.0,0.4]; COLZ=[-0.08,-0.15,-0.08]; ROWY=[1.24,0.93,0.62,0.31,0.0]; FLARE=[0,0.03,0.07,0.11,0.15]
nb=len(names); newIB=[]; ids={}
for c,cn in enumerate('LCR'):
    for r in range(5):
        pos=np.array([COLX[c]*(1+FLARE[r]*2),ROWY[r],COLZ[c]-0.02*r])
        M=np.eye(4); M[:3,3]=pos
        loc=np.linalg.inv(W[spN])@A@M
        # локальная матрица → TRS (масштаб равномерный)
        s=np.linalg.norm(loc[:3,0]); R=loc[:3,:3]/s
        qw=np.sqrt(max(0,1+R[0,0]+R[1,1]+R[2,2]))/2
        q=[(R[2,1]-R[1,2])/(4*qw),(R[0,2]-R[2,0])/(4*qw),(R[1,0]-R[0,1])/(4*qw),qw]
        node={'name':'Cape%s%d'%(cn,r),'translation':[float(v) for v in loc[:3,3]],'rotation':[float(v) for v in q],'scale':[float(s)]*3}
        j['nodes'].append(node); ni=len(j['nodes'])-1
        j['nodes'][spN].setdefault('children',[]).append(ni)
        if r<4:
            skin['joints'].append(ni); ids[(c,r)]=nb+len(newIB)
            m=np.eye(4); m[:3,3]=-pos; newIB.append(m.T)
# веса
def hat(v,cs):
    w=np.zeros(len(cs))
    if v<=cs[0]: w[0]=1
    elif v>=cs[-1]: w[-1]=1
    else:
        k=np.searchsorted(cs,v)-1; t=(v-cs[k])/(cs[k+1]-cs[k]); t=t*t*(3-2*t); w[k]=1-t; w[k+1]=t
    return w
mid=[-(ROWY[r]+ROWY[r+1])/2 for r in range(4)]   # центры звеньев (по −y — возрастают)
nJ=J.copy(); nW=Wt.copy()
for v in np.where(cape)[0]:
    x,y,z=P[v]
    wc=hat(x,COLX); wr=hat(-y,mid)
    cand=[(wc[c]*wr[r],ids[(c,r)]) for c in range(3) for r in range(4) if wc[c]*wr[r]>1e-4]
    t=min(1,max(0,(1.25-y)/0.12)); t=t*t*(3-2*t)       # у ворота — плавный переход от прежних весов
    old=sorted([(Wt[v,k]*(1-t),J[v,k]) for k in range(4) if Wt[v,k]*(1-t)>1e-4],reverse=True)
    allw=sorted([(w*t,i) for w,i in cand]+old,reverse=True)[:4]
    s=sum(w for w,_ in allw)
    nJ[v]=0; nW[v]=0
    for k,(w,i) in enumerate(allw): nJ[v,k]=i; nW[v,k]=w/s
def put(arr):
    global b
    while len(b)%4: b+=b'\0'
    off=len(b); b+=arr.tobytes(); j['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':arr.nbytes}); return len(j['bufferViews'])-1
aj=j['accessors'][prim['JOINTS_0']]; aj['bufferView']=put(nJ.astype(np.uint8)); aj['byteOffset']=0; aj['componentType']=5121
aw=j['accessors'][prim['WEIGHTS_0']]; aw['bufferView']=put(nW.astype(np.float32)); aw['byteOffset']=0; aw['componentType']=5126
allIB=np.concatenate([IB,np.array(newIB)]).astype(np.float32)
ai=j['accessors'][skin['inverseBindMatrices']]; ai['bufferView']=put(allIB); ai['byteOffset']=0; ai['count']=len(allIB)
# перемычки «плащ—тело» ниже ворота (плащ был приварен к ногам/руке) — убрать, иначе тянутся плёнкой
ia=j['accessors'][j['meshes'][0]['primitives'][0]['indices']]; I=acc(j,b,j['meshes'][0]['primitives'][0]['indices']).reshape(-1,3)
key=np.round(P*20000).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel()
wc=np.zeros(inv.max()+1,bool); wc[inv[cape]]=True; cw=wc[inv]
tc=cw[I]; py=np.where(tc,-9,P[I][:,:,1]); px=np.where(tc,0,np.abs(P[I][:,:,0]))
low=(py.max(1)<1.08)|((px.max(1)>0.45)&(py.max(1)<1.24))
bad=(tc.any(1)&~tc.all(1)&low)|film
print('bridge tris removed',bad.sum())
I2=I[~bad].astype(np.uint16 if ia['componentType']==5123 else np.uint32)
ia['bufferView']=put(I2.ravel()); ia['byteOffset']=0; ia['count']=int(I2.size)
j['buffers'][0]['byteLength']=len(b)
save(DST,j,b); print('ok',DST,len(skin['joints']),'joints; cape verts',cape.sum())

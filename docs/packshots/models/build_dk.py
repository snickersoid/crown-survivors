import glb, json, struct, numpy as np

mj,mb=glb.load('mesh.glb')
rj,rb=glb.load('rig.glb')

# ---- mesh data ----
prim=mj['meshes'][0]['primitives'][0]
pos=glb.acc(mj,mb,prim['attributes']['POSITION']).astype(np.float64)
nrm=glb.acc(mj,mb,prim['attributes']['NORMAL']).astype(np.float64)
uv =glb.acc(mj,mb,prim['attributes']['TEXCOORD_0']).astype(np.float64)
idx=glb.acc(mj,mb,prim['indices']).astype(np.uint32).reshape(-1)
NV=len(pos)
print("mesh verts",NV,"tris",len(idx)//3)

# image bytes from mesh buffer
def bv_bytes(js,bins,bvi):
    bv=js['bufferViews'][bvi]; o=bv.get('byteOffset',0); return bins[o:o+bv['byteLength']]
imgs=[]
BASE=mj['textures'][mj['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
for im in [mj['images'][BASE]]:
    imgs.append((im['mimeType'], bv_bytes(mj,mb,im['bufferView']), im.get('name','img')))

# ---- rig ----
nodes=rj['nodes']; nm=[n.get('name') for n in nodes]
child2par={}
for i,n in enumerate(nodes):
    for c in n.get('children',[]): child2par[c]=i
def worldM(i):
    M=glb.trs(nodes[i]); p=child2par.get(i)
    while p is not None:
        M=glb.trs(nodes[p])@M; p=child2par.get(p)
    return M
W=[worldM(i) for i in range(len(nodes))]
wp=np.array([M[:3,3] for M in W])

# controllers = nodes that have children AND are not Armature/output_unwrapped
ARM=nm.index('Armature'); MESHNODE=nm.index('output_unwrapped') if 'output_unwrapped' in nm else None
controllers=[i for i,n in enumerate(nodes) if n.get('children') and i not in (ARM,)]
# exclude the pure spine-root Armature; keep all deform joints
print("controllers:",[nm[i] for i in controllers])

# segments per controller (to each child)
segs={}  # ci -> list of (A,B)
for ci in controllers:
    ss=[]
    for c in nodes[ci].get('children',[]):
        ss.append((wp[ci],wp[c]))
    segs[ci]=ss

# ---- align mesh -> skeleton space ----
ymin,ymax=pos[:,1].min(),pos[:,1].max()
xmid=(pos[:,0].min()+pos[:,0].max())/2; zmid=(pos[:,2].min()+pos[:,2].max())/2
skel_top=wp[:,1].max(); skel_foot=wp[:,1].min()
hips=nm.index('Hips')
s=(skel_top-skel_foot)/(ymax-ymin)
tx=wp[hips,0]-s*xmid; ty=skel_foot-s*ymin; tz=wp[hips,2]-s*zmid
pos=pos*s+np.array([tx,ty,tz])
print("align scale=%.4f t=(%.3f,%.3f,%.3f)"%(s,tx,ty,tz))
print("aligned mesh y[%.3f,%.3f] skel y[%.3f,%.3f]"%(pos[:,1].min(),pos[:,1].max(),skel_foot,skel_top))

# ---- envelope weights ----
def pt_seg_dist(P,A,B):
    AB=B-A; L2=np.dot(AB,AB)
    if L2<1e-12: return np.linalg.norm(P-A,axis=1)
    t=np.clip((P-A)@AB/L2,0,1)
    proj=A+np.outer(t,AB)
    return np.linalg.norm(P-proj,axis=1)

P=fp=pos
D=np.full((NV,len(controllers)),1e9)
for k,ci in enumerate(controllers):
    dmin=np.full(NV,1e9)
    for (A,B) in segs[ci]:
        dmin=np.minimum(dmin,pt_seg_dist(P,A,B))
    D[:,k]=dmin
eps=0.02; pexp=6.0
Wgt=1.0/np.power(D+eps,pexp)
# top-4
order=np.argsort(-Wgt,axis=1)[:,:4]
J=np.zeros((NV,4),dtype=np.uint16); Wt=np.zeros((NV,4),dtype=np.float64)
for r in range(NV):
    ks=order[r]; w=Wgt[r,ks]; w=w/w.sum()
    J[r]=ks; Wt[r]=w
# report bone usage
prim_joint=order[:,0]
import collections
cnt=collections.Counter(prim_joint.tolist())
print("primary bone vert counts:",{nm[controllers[k]]:v for k,v in sorted(cnt.items(),key=lambda x:-x[1])[:10]})

# ---- inverse bind matrices (skel space) ----
IBM=np.stack([np.linalg.inv(W[ci]) for ci in controllers]).astype(np.float32)  # (NJ,4,4)
# glTF stores column-major; our W are row-major math matrices -> transpose each
IBM_gl=np.transpose(IBM,(0,2,1)).reshape(-1,16)

# node index -> joint slot
node2joint={ci:k for k,ci in enumerate(controllers)}
# (J already stores slot index because controllers order == weights order) OK

# ==================== BUILD GLB ====================
blob=bytearray(); bviews=[]; accs=[]
def align4():
    while len(blob)%4: blob.append(0)
def add_bv(data,target=None,stride=None):
    align4(); off=len(blob); blob.extend(data)
    bv={'buffer':0,'byteOffset':off,'byteLength':len(data)}
    if target: bv['target']=target
    if stride: bv['byteStride']=stride
    bviews.append(bv); return len(bviews)-1
def add_acc(data_np, comp_type, atype, target=None, minmax=False):
    arr=np.ascontiguousarray(data_np)
    bv=add_bv(arr.tobytes(),target)
    a={'bufferView':bv,'componentType':comp_type,'count':len(data_np),'type':atype}
    if minmax:
        a['min']=data_np.min(0).tolist(); a['max']=data_np.max(0).tolist()
    accs.append(a); return len(accs)-1

# vertex accessors (34962), indices (34963)
acc_pos=add_acc(pos.astype('<f4'),5126,'VEC3',34962,minmax=True)
acc_nrm=add_acc(nrm.astype('<f4'),5126,'VEC3',34962)
acc_uv =add_acc(uv.astype('<f4'),5126,'VEC2',34962)
acc_j  =add_acc(J.astype('<u2'),5123,'VEC4',34962)
acc_w  =add_acc(Wt.astype('<f4'),5126,'VEC4',34962)
acc_idx=add_acc(idx.astype('<u4'),5125,'SCALAR',34963)
acc_ibm=add_acc(IBM_gl.astype('<f4'),5126,'MAT4')

# images
img_bv=[]
for mime,data,name in imgs:
    img_bv.append(add_bv(bytes(data)))

# animation: anim0 retarget_clip -> "walk"
a0=rj['animations'][0]
out_channels=[]; out_samplers=[]
for ch in a0['channels']:
    s0=a0['samplers'][ch['sampler']]; tgt=ch['target']
    ti=glb.acc(rj,rb,s0['input']).astype('<f4').reshape(-1,1)
    path=tgt['path']
    to=glb.acc(rj,rb,s0['output']).astype(np.float64)
    if path=='rotation': atype='VEC4'; to=to.astype('<f4')
    elif path in ('translation','scale'): atype='VEC3'; to=to.astype('<f4')
    else: continue
    ai=add_acc(ti,5126,'SCALAR',minmax=True)
    ao=add_acc(to,5126,atype)
    si=len(out_samplers); out_samplers.append({'input':ai,'output':ao,'interpolation':s0.get('interpolation','LINEAR')})
    out_channels.append({'sampler':si,'target':{'node':tgt['node'],'path':path}})
animation={'name':'walk','channels':out_channels,'samplers':out_samplers}

# nodes: copy rig nodes, attach mesh+skin to output_unwrapped
outnodes=[]
for i,n in enumerate(nodes):
    nn={}
    for kk in ('name','translation','rotation','scale','matrix','children'):
        if kk in n: nn[kk]=n[kk]
    outnodes.append(nn)
EXTRA=[]
if MESHNODE is None:
    outnodes.append({'name':'output_unwrapped','mesh':0,'skin':0}); EXTRA=[len(outnodes)-1]
else:
    outnodes[MESHNODE]['mesh']=0
    outnodes[MESHNODE]['skin']=0
# match on-stage forest_warden height (2.2765, feet at y=0) via root scale on Armature.
# feet at y=0 stay grounded under uniform scale; skinning unaffected (rotations preserved).
nativeH=skel_top-skel_foot; TARGET_H=nativeH
k=TARGET_H/nativeH
base=outnodes[ARM].get('scale',[1,1,1])
outnodes[ARM]['scale']=[base[0]*k,base[1]*k,base[2]*k]
print("root scale k=%.4f -> height %.4f"%(k,nativeH*k))

gltf={
 'asset':{'version':'2.0','generator':'crownville-autoskin'},
 'scene':0,'scenes':[{'nodes':[ARM]+EXTRA}],
 'nodes':outnodes,
 'meshes':[{'primitives':[{'attributes':{'POSITION':acc_pos,'NORMAL':acc_nrm,'TEXCOORD_0':acc_uv,'JOINTS_0':acc_j,'WEIGHTS_0':acc_w},'indices':acc_idx,'material':0}]}],
 'skins':[{'inverseBindMatrices':acc_ibm,'joints':controllers,'skeleton':hips}],
 'materials':[{'name':'BakedMaterial','doubleSided':True,'pbrMetallicRoughness':{'roughnessFactor':0.85,'metallicFactor':0,'baseColorTexture':{'index':0}}}],
 'textures':[{'sampler':0,'source':0}],
 'samplers':mj['samplers'],
 'images':[{'bufferView':img_bv[i],'mimeType':imgs[i][0],'name':imgs[i][2]} for i in range(len(imgs))],
 'animations':[animation],
 'accessors':accs,'bufferViews':bviews,
 'buffers':[{'byteLength':len(blob)}],
}
# write GLB
jchunk=json.dumps(gltf,separators=(',',':')).encode()
while len(jchunk)%4: jchunk+=b' '
while len(blob)%4: blob.append(0)
out=bytearray()
out+=b'glTF'+struct.pack('<II',2,12+8+len(jchunk)+8+len(blob))
out+=struct.pack('<I',len(jchunk))+b'JSON'+jchunk
out+=struct.pack('<I',len(blob))+b'BIN\x00'+blob
open('dk_raw.glb','wb').write(out)
print("WROTE dk_raw.glb size=%.2fMB joints=%d"%(len(out)/1e6,len(controllers)))

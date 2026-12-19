# Воин (Meshy z8ivMp, Animation_Walking_withSkin.glb) → облик героя по образцу короля:
# кости из сантиметров в метры (как king_rigged), рост как у короля, клип 'walk', облик из emissive в baseColor.
import json, struct, sys, io
import numpy as np
SRC, DST = sys.argv[1], sys.argv[2]
import os
TARGET_H = float(os.environ.get('TARGET_H') or 1.85 * 1.2305405405405405)     # рост короля в мире (bbox × масштаб Armature); рыцарям-агентам — вдвое выше
b = open(SRC, 'rb').read()
assert b[:4] == b'glTF'
jl = struct.unpack('<I', b[12:16])[0]
js = json.loads(b[20:20 + jl])
bo = 20 + jl
bl = struct.unpack('<I', b[bo:bo + 4])[0]
buf = bytearray(b[bo + 8:bo + 8 + bl])
def view(i, comps):
    a = js['accessors'][i]; bv = js['bufferViews'][a['bufferView']]
    assert a['componentType'] == 5126 and not bv.get('byteStride')
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(buf, dtype='<f4', count=a['count'] * comps, offset=off).reshape(a['count'], comps), a
nodes = js['nodes']; skin = js['skins'][0]
arm_i = next(i for i, n in enumerate(nodes) if n.get('name') == 'Armature'); arm = nodes[arm_i]
s = (arm.get('scale') or [1.0])[0]   # 0.01 — кости в сантиметрах (родной файл Meshy), 1 — уже в метрах (авто-скиннинг)
# все узлы под Armature: переносы × s
def walk(i):
    for c in nodes[i].get('children', []):
        if 'translation' in nodes[c]: nodes[c]['translation'] = [v * s for v in nodes[c]['translation']]
        assert 'matrix' not in nodes[c]
        walk(c)
walk(arm_i)
# обратные матрицы привязки: S(s)·IBM — верхние три строки каждой колонки
ibm, _ = view(skin['inverseBindMatrices'], 16)
ibm = ibm.copy()
for col in range(4):
    ibm[:, col * 4:col * 4 + 3] *= s
a = js['accessors'][skin['inverseBindMatrices']]; bv = js['bufferViews'][a['bufferView']]; off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
buf[off:off + ibm.nbytes] = ibm.astype('<f4').tobytes()
# анимация: переносы × s; клип → walk
done = set()
for an in js.get('animations', []):
    for ch in an['channels']:
        if ch['target']['path'] != 'translation': continue
        oi = an['samplers'][ch['sampler']]['output']
        if oi in done: continue
        done.add(oi)
        tr, a = view(oi, 3); tr = (tr * s).astype('<f4')
        bv = js['bufferViews'][a['bufferView']]; off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        buf[off:off + tr.nbytes] = tr.tobytes()
        if 'min' in a: a['min'] = [v * s for v in a['min']]
        if 'max' in a: a['max'] = [v * s for v in a['max']]
    an['name'] = 'walk'
js['animations'] = js['animations'][:1]
# рост
pos = js['accessors'][js['meshes'][0]['primitives'][0]['attributes']['POSITION']]
h = pos['max'][1] - pos['min'][1]
k = TARGET_H / h
arm['scale'] = [k, k, k]
# материал: облик сидит в emissive → baseColor, без свечения
for m in js.get('materials', []):
    pbr = m.setdefault('pbrMetallicRoughness', {})
    if m.get('emissiveTexture'): pbr['baseColorTexture'] = {'index': m['emissiveTexture']['index']}
    m.pop('emissiveTexture', None); m.pop('emissiveFactor', None)
    pbr['metallicFactor'] = 0.0; pbr['roughnessFactor'] = 1.0; pbr.pop('baseColorFactor', None)
# текстура: PNG → JPEG 1024 (если есть Pillow)
note = 'текстура оставлена как есть'
try:
    from PIL import Image
    used = {t['source'] for m in js['materials'] for t in [js['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]]}
    keep = bytearray(); newviews = [];
    for ii, im in enumerate(js['images']):
        if ii not in used: continue
        bv = js['bufferViews'][im['bufferView']]; raw = bytes(buf[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
        img = Image.open(io.BytesIO(raw)).convert('RGB')
        if max(img.size) > 1024: img = img.resize((1024, 1024), Image.LANCZOS)
        out = io.BytesIO(); img.save(out, 'JPEG', quality=88); data = out.getvalue()
        while len(buf) % 4: buf.append(0)
        js['bufferViews'].append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(data)})
        buf += data
        im['bufferView'] = len(js['bufferViews']) - 1; im['mimeType'] = 'image/jpeg'
        note = f'текстура {img.size} JPEG {len(data)//1024} КБ (старые PNG остались в файле неиспользуемыми — убираются ниже)'
except Exception as e:
    note = 'Pillow нет или ошибка: ' + str(e)[:80]
# выбросить неиспользуемые куски буфера (старые картинки): пересобрать буфер по используемым bufferView
usedbv = set()
for a in js['accessors']:
    if 'bufferView' in a: usedbv.add(a['bufferView'])
usedimg = {t['source'] for m in js['materials'] for t in [js['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]]}
for ii, im in enumerate(js['images']):
    if ii in usedimg: usedbv.add(im['bufferView'])
nb = bytearray()
for i, bv in enumerate(js['bufferViews']):
    if i not in usedbv: bv['byteOffset'] = 0; bv['byteLength'] = 0; continue
    while len(nb) % 4: nb.append(0)
    o = bv.get('byteOffset', 0); d = buf[o:o + bv['byteLength']]
    bv['byteOffset'] = len(nb); nb += d
for ii, im in enumerate(js['images']):
    if ii not in usedimg:   # заглушка на используемую картинку, чтобы не было пустых ссылок
        im['bufferView'] = js['images'][sorted(usedimg)[0]]['bufferView']; im['mimeType'] = js['images'][sorted(usedimg)[0]]['mimeType']
while len(nb) % 4: nb.append(0)
js['buffers'][0]['byteLength'] = len(nb)
jb = json.dumps(js, separators=(',', ':')).encode()
while len(jb) % 4: jb += b' '
out = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(jb) + 8 + len(nb)) + struct.pack('<I4s', len(jb), b'JSON') + jb + struct.pack('<I4s', len(nb), b'BIN\x00') + bytes(nb)
open(DST, 'wb').write(out)
print('готово:', DST, round(len(out) / 1e6, 2), 'МБ | рост в мире', round(h * k, 3), '| Armature', round(k, 4), '|', note, '| клипы', [a['name'] for a in js['animations']])

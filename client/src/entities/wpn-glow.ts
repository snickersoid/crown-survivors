import * as pc from 'playcanvas';

// Дрон 10.10 (стейдж): свечение оружия в оружейной по числу HydraNFT — тот же цвет и сила яруса, что в Открытом мире
// (WPN_FX в kingdom-world.ts), но облегчённо: зарево вдоль клинка, ореолы и немного искр. Всё рисуется один раз на холсте.
export type WpnGlowDef = { tier: number; col: [number, number, number]; gain: number; beam: number; halo: number; sparks: number; prism: boolean };
export type WpnGlow = { tier: number; update: (dt: number, cam: pc.Entity, on: boolean) => void; destroy: () => void };

const PRISM: [number, number, number][] = [[1, 0.3, 0.4], [1, 0.8, 0.2], [0.3, 1, 0.4], [0.3, 0.8, 1], [0.7, 0.4, 1]];
const mats = new Map<string, pc.StandardMaterial>();
const glowMat = (app: pc.AppBase, col: [number, number, number]): pc.StandardMaterial => {
  const key = col.join(',');
  let m = mats.get(key);
  if (m) return m;
  const N = 64, cv = document.createElement('canvas');
  cv.width = N; cv.height = N;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = Math.pow(Math.max(0, 1 - Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * 2), 2.2);
    const wk = Math.max(0, Math.min(1, (a * 0.9 - 0.5) * 2.2)), k = Math.min(1, a * 1.6) * 255, i = (y * N + x) * 4;   // к сердцевине белеет
    for (let j = 0; j < 3; j++) img.data[i + j] = (col[j] + (1 - col[j]) * wk) * k;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new pc.Texture(app.graphicsDevice, { addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, mipmaps: true, flipY: false });
  tex.setSource(cv);
  tex.upload();
  m = new pc.StandardMaterial();
  m.diffuse = new pc.Color(0, 0, 0);
  m.emissive = new pc.Color(1, 1, 1);
  m.emissiveMap = tex;
  m.useLighting = false;
  m.useFog = false;
  // Холст оружейной прозрачный (зал — картинка под ним): обычное сложение дописывало альфу, и вне фигуры героя
  // спрайт закрывал зал чёрным прямоугольником. Цвет складываем, альфу холста не трогаем.
  m.blendState = new pc.BlendState(true, pc.BLENDEQUATION_ADD, pc.BLENDMODE_ONE, pc.BLENDMODE_ONE, pc.BLENDEQUATION_ADD, pc.BLENDMODE_ZERO, pc.BLENDMODE_ONE);
  m.depthWrite = false;
  m.cull = pc.CULLFACE_NONE;
  m.update();
  mats.set(key, m);
  return m;
};

/** Свечение на оружии wpn (уже прикреплённом к руке). bow — лук светится по всей дуге; low — меньше искр. */
export function makeWpnGlow(app: pc.AppBase, wpn: pc.Entity, layerId: number, d: WpnGlowDef, bow: boolean, low: boolean): WpnGlow | null {
  const mis: pc.MeshInstance[] = [];
  for (const r of wpn.findComponents('render') as pc.RenderComponent[]) mis.push(...r.meshInstances);
  if (!mis.length) return null;
  // Габарит оружия в его собственных координатах — по коробкам самих сеток (как dressHydraFire в Открытом мире).
  const invM = new pc.Mat4().copy(wpn.getWorldTransform()).invert();
  const mn = new pc.Vec3(1e9, 1e9, 1e9), mx = new pc.Vec3(-1e9, -1e9, -1e9), c = new pc.Vec3();
  for (const mi of mis) {
    const bb = mi.mesh?.aabb ?? mi.aabb, ce = bb.center, he = bb.halfExtents, toW = mi.mesh ? mi.node.getWorldTransform() : null;
    for (let i = 0; i < 8; i++) {
      c.set(ce.x + (i & 1 ? he.x : -he.x), ce.y + (i & 2 ? he.y : -he.y), ce.z + (i & 4 ? he.z : -he.z));
      if (toW) toW.transformPoint(c, c);
      invM.transformPoint(c, c);
      mn.min(c); mx.max(c);
    }
  }
  const lo3 = [mn.x, mn.y, mn.z], hi3 = [mx.x, mx.y, mx.z], ext = [hi3[0] - lo3[0], hi3[1] - lo3[1], hi3[2] - lo3[2]];
  const ax = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
  if (!(ext[ax] > 1e-4)) return null;
  // Светится от середины к концу, дальнему от ладони (ладонь — кость-родитель оружия).
  const palmV = wpn.parent ? invM.transformPoint(wpn.parent.getPosition(), new pc.Vec3()) : pc.Vec3.ZERO;
  const palm = [palmV.x, palmV.y, palmV.z][ax], lo = lo3[ax], hi = hi3[ax];
  const far = Math.abs(hi - palm) >= Math.abs(lo - palm);
  const nodes: pc.Entity[] = [];
  const point = (u: number): pc.Entity => {
    const an = new pc.Entity('wpn-glow-a');
    const p = [(lo3[0] + hi3[0]) / 2, (lo3[1] + hi3[1]) / 2, (lo3[2] + hi3[2]) / 2];
    p[ax] = far ? lo + (hi - lo) * u : hi - (hi - lo) * u;
    wpn.addChild(an);
    an.setLocalPosition(p[0], p[1], p[2]);
    return an;
  };
  // Спрайты живут в корне сцены (масштаб кости на них не действует) — их убирает destroy().
  const sprite = (col: [number, number, number]): pc.Entity => {
    const e = new pc.Entity('wpn-glow');
    e.addComponent('render', { type: 'plane', castShadows: false, receiveShadows: false, layers: [layerId] });
    if (e.render) e.render.material = glowMat(app, col);
    app.root.addChild(e);
    nodes.push(e);
    return e;
  };
  const a0 = point(bow ? 0.02 : 0.28), a1 = point(bow ? 0.98 : 1.05);
  const beam = sprite(d.col);
  const halos = d.halo > 0 ? (bow ? [0.12, 0.5, 0.88] : [0.4, 0.66, 0.92]).map((u, i) => ({ e: sprite(d.col), an: point(u), ph: i * 1.7 })) : [];
  const sparks: { e: pc.Entity; p: pc.Vec3; v: pc.Vec3; t: number; max: number }[] = [];
  for (let i = 0, m = Math.min(low ? 4 : 8, d.sparks); i < m; i++) sparks.push({ e: sprite(d.prism ? PRISM[i % PRISM.length] : d.col), p: new pc.Vec3(), v: new pc.Vec3(), t: Math.random(), max: 0 });
  const U = new pc.Vec3(), V = new pc.Vec3(), X = new pc.Vec3(), Nn = new pc.Vec3(), M = new pc.Mat4(), Qt = new pc.Quat();
  const lit = (e: pc.Entity, v: number): void => { e.render?.meshInstances[0]?.setParameter('material_emissiveIntensity', v); };
  let t = 0, shown = true;
  return {
    tier: d.tier,
    update: (dt, cam, on) => {
      if (on !== shown) { shown = on; for (const e of nodes) e.enabled = on; }
      if (!on) return;
      t += dt;
      const p0 = a0.getPosition(), p1 = a1.getPosition(), cp = cam.getPosition(), cr = cam.getRotation();
      U.sub2(p1, p0);
      const len = U.length();
      if (!(len > 1e-4)) return;
      U.mulScalar(1 / len);
      const ws = Math.max(0.3, Math.min(1.6, len * (bow ? 1 : 1.3))) * 0.8;
      // Зарево вдоль клинка: плоскость, вытянутая по оси оружия и развёрнутая к камере.
      const mxp = (p0.x + p1.x) / 2, myp = (p0.y + p1.y) / 2, mzp = (p0.z + p1.z) / 2;
      V.set(cp.x - mxp, cp.y - myp, cp.z - mzp);
      X.cross(U, V);
      if (X.length() > 1e-5) {
        X.normalize(); Nn.cross(U, X).normalize();
        const m = M.data;
        m[0] = X.x; m[1] = X.y; m[2] = X.z; m[3] = 0; m[4] = Nn.x; m[5] = Nn.y; m[6] = Nn.z; m[7] = 0;
        m[8] = U.x; m[9] = U.y; m[10] = U.z; m[11] = 0; m[12] = 0; m[13] = 0; m[14] = 0; m[15] = 1;
        beam.setRotation(Qt.setFromMat4(M));
      }
      beam.setPosition(mxp, myp, mzp);
      beam.setLocalScale(d.beam * ws * (bow ? 1.6 : 1.1), 1, len * 1.5);
      const pulse = 0.82 + 0.14 * Math.sin(t * 2.6) + 0.04 * Math.sin(t * 9.1);
      lit(beam, d.gain * 1.5 * pulse);
      for (const h of halos) {
        const s = d.halo * ws * (1.15 + 0.1 * Math.sin(t * 3.1 + h.ph));
        h.e.setPosition(h.an.getPosition());
        h.e.setRotation(cr);
        h.e.rotateLocal(90, 0, 0);
        h.e.setLocalScale(s, 1, s);
        lit(h.e, d.gain * (0.75 + 0.25 * Math.sin(t * 4.3 + h.ph)));
      }
      for (const s of sparks) {
        s.t += dt;
        if (s.t >= s.max) {
          const u = Math.random();
          s.p.set(p0.x + (p1.x - p0.x) * u, p0.y + (p1.y - p0.y) * u, p0.z + (p1.z - p0.z) * u);
          s.v.set((Math.random() - 0.5) * 0.12, 0.1 + Math.random() * 0.16, (Math.random() - 0.5) * 0.12).mulScalar(ws);
          s.t = 0; s.max = 0.7 + Math.random() * 0.8;
        }
        const k = s.t / s.max, sc = 0.07 * ws * (1 - 0.5 * k);
        s.e.setPosition(s.p.x + s.v.x * s.t, s.p.y + s.v.y * s.t, s.p.z + s.v.z * s.t);
        s.e.setRotation(cr);
        s.e.rotateLocal(90, 0, 0);
        s.e.setLocalScale(sc, 1, sc);
        lit(s.e, 2.2 * Math.sin(Math.PI * k));
      }
    },
    destroy: () => { for (const e of nodes) e.destroy(); nodes.length = 0; },
  };
}

/** Дрон 10.10 (15): свечение щита (на спине или в руке) по числу HydraNFT — зарево в центре и искры по ободу. */
export function makeShieldGlow(app: pc.AppBase, sh: pc.Entity, layerId: number, d: WpnGlowDef, low: boolean): WpnGlow | null {
  const mis: pc.MeshInstance[] = [];
  for (const r of sh.findComponents('render') as pc.RenderComponent[]) mis.push(...r.meshInstances);
  if (!mis.length) return null;
  const invM = new pc.Mat4().copy(sh.getWorldTransform()).invert();
  const mn = new pc.Vec3(1e9, 1e9, 1e9), mx = new pc.Vec3(-1e9, -1e9, -1e9), c = new pc.Vec3();
  for (const mi of mis) {
    const bb = mi.mesh?.aabb ?? mi.aabb, ce = bb.center, he = bb.halfExtents, toW = mi.mesh ? mi.node.getWorldTransform() : null;
    for (let i = 0; i < 8; i++) {
      c.set(ce.x + (i & 1 ? he.x : -he.x), ce.y + (i & 2 ? he.y : -he.y), ce.z + (i & 4 ? he.z : -he.z));
      if (toW) toW.transformPoint(c, c);
      invM.transformPoint(c, c);
      mn.min(c); mx.max(c);
    }
  }
  const lo = [mn.x, mn.y, mn.z], hi = [mx.x, mx.y, mx.z], ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  // Плоскость щита — две длинные оси модели.
  const thin = ext[0] <= ext[1] && ext[0] <= ext[2] ? 0 : ext[1] <= ext[2] ? 1 : 2, a1 = (thin + 1) % 3, a2 = (thin + 2) % 3;
  if (!(Math.max(ext[a1], ext[a2]) > 1e-4)) return null;
  const nodes: pc.Entity[] = [];
  const point = (u: number, v: number): pc.Entity => {
    const an = new pc.Entity('wpn-glow-a');
    const p = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    p[a1] += ext[a1] * u; p[a2] += ext[a2] * v;
    sh.addChild(an);
    an.setLocalPosition(p[0], p[1], p[2]);
    return an;
  };
  const sprite = (col: [number, number, number]): pc.Entity => {
    const e = new pc.Entity('wpn-glow');
    e.addComponent('render', { type: 'plane', castShadows: false, receiveShadows: false, layers: [layerId] });
    if (e.render) e.render.material = glowMat(app, col);
    app.root.addChild(e);
    nodes.push(e);
    return e;
  };
  const mid = point(0, 0), e1 = point(0.5, 0), e2 = point(0, 0.5);
  // Толщина щита: центр модели лежит за пластиной (у щита-рюкзака ещё и лямки) — зарево выносим к камере, иначе его не видно.
  const eT = new pc.Entity('wpn-glow-a');
  { const p = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]; p[thin] += ext[thin] * 0.5; sh.addChild(eT); eT.setLocalPosition(p[0], p[1], p[2]); }
  const O = new pc.Vec3();
  const halo = sprite(d.col);
  const rim = [0, 1, 2, 3].map((i) => { const a = (i + 0.5) / 4 * Math.PI * 2; return point(Math.cos(a) * 0.42, Math.sin(a) * 0.42); });
  const sparks: { e: pc.Entity; p: pc.Vec3; v: pc.Vec3; t: number; max: number }[] = [];
  for (let i = 0, m = Math.min(low ? 3 : 6, d.sparks); i < m; i++) sparks.push({ e: sprite(d.prism ? PRISM[i % PRISM.length] : d.col), p: new pc.Vec3(), v: new pc.Vec3(), t: Math.random(), max: 0 });
  const lit = (e: pc.Entity, v: number): void => { e.render?.meshInstances[0]?.setParameter('material_emissiveIntensity', v); };
  let t = 0, shown = true;
  return {
    tier: d.tier,
    update: (dt, cam, on) => {
      if (on !== shown) { shown = on; for (const e of nodes) e.enabled = on; }
      if (!on) return;
      t += dt;
      const cr = cam.getRotation(), cp = mid.getPosition();
      const size = Math.max(e1.getPosition().distance(cp), e2.getPosition().distance(cp)) * 2;
      const ws = Math.max(0.3, Math.min(1.6, size)) * 0.8;
      const s = ws * (1.5 + d.halo * 0.8) * (1 + 0.06 * Math.sin(t * 3.1));
      O.sub2(cam.getPosition(), cp);
      const od = O.length();
      O.mulScalar(od > 1e-4 ? Math.min(od * 0.5, eT.getPosition().distance(cp) + 0.06 * size) / od : 0);
      halo.setPosition(cp.x + O.x, cp.y + O.y, cp.z + O.z);
      halo.setRotation(cr);
      halo.rotateLocal(90, 0, 0);
      halo.setLocalScale(s, 1, s);
      lit(halo, d.gain * (0.55 + d.halo * 0.6) * (0.85 + 0.15 * Math.sin(t * 2.6)));
      for (const k of sparks) {
        k.t += dt;
        if (k.t >= k.max) {
          k.p.copy(rim[Math.floor(Math.random() * rim.length)]!.getPosition()).add(O);
          k.v.set((Math.random() - 0.5) * 0.12, 0.1 + Math.random() * 0.16, (Math.random() - 0.5) * 0.12).mulScalar(ws);
          k.t = 0; k.max = 0.7 + Math.random() * 0.8;
        }
        const q = k.t / k.max, sc = 0.07 * ws * (1 - 0.5 * q);
        k.e.setPosition(k.p.x + k.v.x * k.t, k.p.y + k.v.y * k.t, k.p.z + k.v.z * k.t);
        k.e.setRotation(cr);
        k.e.rotateLocal(90, 0, 0);
        k.e.setLocalScale(sc, 1, sc);
        lit(k.e, 2.2 * Math.sin(Math.PI * q));
      }
    },
    destroy: () => { for (const e of nodes) e.destroy(); nodes.length = 0; },
  };
}

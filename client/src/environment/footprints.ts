import * as pc from 'playcanvas';
import { globeSurface } from './world-decor';

// ══ Следы на земле (владелец 13.10.2026, только стейдж, часть «Деталей мира»): лорд оставляет отпечатки подошв,
// питомец под седлом и рядом — отпечатки копыт. Следы тают за ~20 секунд. ══
// Одна сетка на все следы (один вызов отрисовки), кольцевой запас на MAX отпечатков, в кадре память не выделяется:
// позиции пишутся при постановке ноги, прозрачность пересчитывается 5 раз в секунду.

const HERO_N = 56;         // из них у лорда свой запас: питомец его следы не вытесняет
const MAX = 96;            // отпечатков одновременно
const LIFE = 21;           // секунд живёт отпечаток
const FADE = 9;            // последние секунды тает
const LIFT = 0.028;        // над гранью шара (плюс сдвиг глубины в материале)

export class Footprints {
  private ent: pc.Entity;
  private mesh: pc.Mesh;
  private mi: pc.MeshInstance;
  private mat: pc.StandardMaterial;
  private tex: pc.Texture;
  private pos = new Float32Array(MAX * 12);
  private nor = new Float32Array(MAX * 12);
  private uv = new Float32Array(MAX * 8);
  private col = new Uint8Array(MAX * 16);
  private born = new Float32Array(MAX);
  private next = 0;
  private nextHoof = 0;
  private live = 0;
  private time = 0;
  private t = 0;
  private dirty = false;
  private hoofN = 0;
  private vN = new pc.Vec3();
  private dead = false;

  constructor(app: pc.AppBase, root: pc.Entity, private R: number, private bands: number) {
    const dev = app.graphicsDevice;
    for (let i = 0; i < MAX; i++) this.born[i] = -1e9;
    for (let i = 0; i < this.col.length; i += 4) { this.col[i] = 255; this.col[i + 1] = 255; this.col[i + 2] = 255; this.col[i + 3] = 0; }
    const idx = new Uint16Array(MAX * 6);
    for (let i = 0; i < MAX; i++) { const v = i * 4, o = i * 6; idx[o] = v; idx[o + 1] = v + 2; idx[o + 2] = v + 1; idx[o + 3] = v; idx[o + 4] = v + 3; idx[o + 5] = v + 2; }
    this.tex = this.makeTex(dev);
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.13, 0.1, 0.07); mat.useMetalness = false; mat.specular.set(0, 0, 0); mat.gloss = 0;
    mat.opacityMap = this.tex; mat.opacityMapChannel = 'r';
    mat.opacityVertexColor = true; mat.opacityVertexColorChannel = 'a';
    mat.blendType = pc.BLEND_NORMAL; mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
    mat.depthBias = -3; mat.slopeDepthBias = -3;
    mat.update();
    this.mat = mat;
    const mesh = new pc.Mesh(dev);
    mesh.setPositions(this.pos); mesh.setNormals(this.nor); mesh.setUvs(0, this.uv); mesh.setColors32(this.col); mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES, false);
    this.mesh = mesh;
    this.ent = new pc.Entity('kw-footprints', app);
    this.mi = new pc.MeshInstance(mesh, mat, this.ent);
    this.ent.addComponent('render', { castShadows: false, receiveShadows: false });
    if (this.ent.render) this.ent.render.meshInstances = [this.mi];
    this.mi.cull = false; this.mi.castShadow = false; this.mi.visible = false;
    this.mi.calculateSortDistance = () => 1e9;   // среди прозрачного — после пятен и луж, до воды и эффектов
    root.addChild(this.ent);
  }

  /** Маска отпечатков: слева подошва (носок вверх), справа подкова. */
  private makeTex(dev: pc.GraphicsDevice): pc.Texture {
    const W = 128, H = 64, px = new Uint8Array(W * H * 4);
    const sm = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let a = 0;
      const v = (y + 0.5) / H;
      if (x < W / 2) {
        const u = (x + 0.5) / (W / 2) - 0.5;                       // −0.5..0.5 поперёк
        // подошва: овал носка и овал пятки с перемычкой
        const toe = 1 - Math.hypot(u / 0.3, (v - 0.66) / 0.27);
        const heel = 1 - Math.hypot(u / 0.24, (v - 0.2) / 0.15);
        const mid = (1 - Math.abs(u) / 0.17) * (v > 0.2 && v < 0.66 ? 1 : 0);
        a = sm(0, 0.3, Math.max(toe, heel, mid * 0.6));
      } else {
        const u = (x - W / 2 + 0.5) / (W / 2) - 0.5;
        // подкова: кольцо, разомкнутое сзади
        const r = Math.hypot(u / 0.36, (v - 0.52) / 0.36);
        const ring = 1 - Math.abs(r - 0.74) / 0.3;
        const gap = v < 0.3 && Math.abs(u) < 0.13 ? 0 : 1;
        a = Math.max(sm(0, 0.5, ring) * gap, sm(0.2, 1, 1 - r) * 0.35);
      }
      const n = 0.82 + 0.18 * (((x * 73856093) ^ (y * 19349663)) & 255) / 255;
      const c = Math.round(Math.max(0, Math.min(1, a * n)) * 255), i = (y * W + x) * 4;
      px[i] = c; px[i + 1] = c; px[i + 2] = c; px[i + 3] = 255;
    }
    const tex = new pc.Texture(dev, { width: W, height: H, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name: 'kwFootprint', levels: [px] });
    tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE; tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
    tex.minFilter = pc.FILTER_LINEAR_MIPMAP_LINEAR; tex.magFilter = pc.FILTER_LINEAR;
    return tex;
  }

  /** Отпечаток. dir — где стоит (единичное направление), fwd — куда идёт; hoof — копыто; side — −1 левая, 1 правая нога. */
  add(dir: pc.Vec3, fwd: pc.Vec3, hoof: boolean, side: number): void {
    if (this.dead) return;
    const R = this.R, n = this.vN;
    // вправо = вперёд × вверх
    let rx = fwd.y * dir.z - fwd.z * dir.y, ry = fwd.z * dir.x - fwd.x * dir.z, rz = fwd.x * dir.y - fwd.y * dir.x;
    const rl = Math.hypot(rx, ry, rz);
    if (rl < 1e-6) return;
    rx /= rl; ry /= rl; rz /= rl;
    // вперёд по касательной
    const fx = dir.y * rz - dir.z * ry, fy = dir.z * rx - dir.x * rz, fz = dir.x * ry - dir.y * rx;
    let off = side * 0.17, along = 0, hw = 0.115, hl = 0.24;
    if (hoof) {
      const q = this.hoofN = (this.hoofN + 1) % 4;      // перед-лев, зад-прав, перед-прав, зад-лев
      off = (q === 0 || q === 3 ? -1 : 1) * 0.24; along = q % 2 === 0 ? 0.62 : -0.55; hw = 0.15; hl = 0.15;
    }
    let cx = dir.x * R + rx * off + fx * along, cy = dir.y * R + ry * off + fy * along, cz = dir.z * R + rz * off + fz * along;
    const cl = Math.hypot(cx, cy, cz);
    cx /= cl; cy /= cl; cz /= cl;
    const gr = globeSurface(cx, cy, cz, R, this.bands, n) + LIFT;
    cx *= gr; cy *= gr; cz *= gr;
    // оси отпечатка в плоскости грани
    const d1 = rx * n.x + ry * n.y + rz * n.z, d2 = fx * n.x + fy * n.y + fz * n.z;
    const ax = (rx - n.x * d1) * hw, ay = (ry - n.y * d1) * hw, az = (rz - n.z * d1) * hw;
    const bx = (fx - n.x * d2) * hl, by = (fy - n.y * d2) * hl, bz = (fz - n.z * d2) * hl;
    let s: number;
    if (hoof) { s = HERO_N + this.nextHoof; this.nextHoof = (this.nextHoof + 1) % (MAX - HERO_N); } else { s = this.next; this.next = (s + 1) % HERO_N; }
    const p = this.pos, o = s * 12;
    p[o] = cx - ax - bx; p[o + 1] = cy - ay - by; p[o + 2] = cz - az - bz;
    p[o + 3] = cx + ax - bx; p[o + 4] = cy + ay - by; p[o + 5] = cz + az - bz;
    p[o + 6] = cx + ax + bx; p[o + 7] = cy + ay + by; p[o + 8] = cz + az + bz;
    p[o + 9] = cx - ax + bx; p[o + 10] = cy - ay + by; p[o + 11] = cz - az + bz;
    for (let i = 0; i < 12; i += 3) { this.nor[o + i] = n.x; this.nor[o + i + 1] = n.y; this.nor[o + i + 2] = n.z; }
    const u0 = hoof ? 0.5 : (side < 0 ? 0.5 : 0), u1 = hoof ? 1 : (side < 0 ? 0 : 0.5), t = this.uv, q8 = s * 8;   // левая подошва — зеркально
    t[q8] = u0; t[q8 + 1] = 0; t[q8 + 2] = u1; t[q8 + 3] = 0; t[q8 + 4] = u1; t[q8 + 5] = 1; t[q8 + 6] = u0; t[q8 + 7] = 1;
    this.born[s] = this.time;
    this.dirty = true;
  }

  update(dt: number): void {
    if (this.dead) return;
    this.time += dt;
    this.t -= dt;
    if (this.t > 0 && !this.dirty) return;
    if (!this.dirty && !this.live) { this.t = 0.2; return; }
    this.t = 0.2;
    let live = 0;
    const c = this.col;
    for (let i = 0; i < MAX; i++) {
      const age = this.time - this.born[i]!;
      let a = 0;
      if (age < LIFE) { a = Math.round(170 * Math.min(1, (LIFE - age) / FADE) * Math.min(1, 0.35 + age * 4)); live++; }
      const o = i * 16;
      c[o + 3] = a; c[o + 7] = a; c[o + 11] = a; c[o + 15] = a;
    }
    this.live = live;
    if (this.dirty) { this.mesh.setPositions(this.pos); this.mesh.setNormals(this.nor); this.mesh.setUvs(0, this.uv); this.dirty = false; }
    this.mesh.setColors32(this.col);
    this.mesh.update(pc.PRIMITIVE_TRIANGLES, false);
    this.mi.visible = live > 0;
  }

  setShown(on: boolean): void { if (this.ent.enabled !== on) this.ent.enabled = on; }
  count(): number { return this.live; }

  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    try { this.ent.destroy(); } catch { /* */ }
    try { this.mesh.destroy(); } catch { /* */ }
    try { this.mat.destroy(); } catch { /* */ }
    try { this.tex.destroy(); } catch { /* */ }
  }
}

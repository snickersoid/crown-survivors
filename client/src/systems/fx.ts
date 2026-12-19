import * as pc from 'playcanvas';
import { makeSoftCircleTexture } from '../assets/proc-textures';

interface Particle {
  entity: pc.Entity;
  vx: number;
  vy: number;
  vz: number;
  born: number;
  life: number;
  base: number;
  gravity: number;
}

/**
 * Лёгкие процедурные эффекты частицами (без particlesystem-компонента, чтобы
 * полностью контролировать пул). Частицы «тают» через уменьшение масштаба, так
 * что материал общий на цвет (без per-particle прозрачности) — дёшево.
 */
export class Fx {
  private app: pc.Application;
  private now = 0;
  private parts: Particle[] = [];
  private arcs: { entity: pc.Entity; mat: pc.StandardMaterial; born: number; life: number; base: number }[] = [];
  private rings: { entity: pc.Entity; mat: pc.StandardMaterial; born: number; life: number; base: number; grow: number }[] = [];
  private decals: { entity: pc.Entity; mat: pc.StandardMaterial; born: number; life: number }[] = [];
  private mats = new Map<string, pc.StandardMaterial>();
  private readonly cap = 220;
  private readonly decalCap = 44;
  private discTex: pc.Texture | null;
  private ringTex: pc.Texture | null;
  private cam: pc.Entity | null = null;
  private fxTex = new Map<string, pc.Texture>();
  private flares: { entity: pc.Entity; mat: pc.StandardMaterial; born: number; life: number; base: number; spin: number; rot: number }[] = [];

  constructor(app: pc.Application, camera?: pc.Entity) {
    this.app = app;
    this.cam = camera ?? null;
    this.discTex = makeSoftCircleTexture(app, false);
    this.ringTex = makeSoftCircleTexture(app, true);
    const FX_TEX = ['muzzle_04', 'light_02', 'light_03', 'spark_04', 'magic_04', 'magic_05', 'smoke_04', 'flame_04', 'fire_01', 'flare_01', 'star_08'];
    for (const n of FX_TEX) {
      this.app.assets.loadFromUrl(`assets/fx/${n}.png`, 'texture', (err: string | null, asset?: pc.Asset) => {
        if (!err && asset && asset.resource) this.fxTex.set(n, asset.resource as pc.Texture);
      });
    }
  }

  private mat(color: pc.Color): pc.StandardMaterial {
    const key = `${color.r.toFixed(2)}_${color.g.toFixed(2)}_${color.b.toFixed(2)}`;
    let m = this.mats.get(key);
    if (m) return m;
    m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(0, 0, 0);
    m.emissive = color;
    m.useLighting = false;
    m.update();
    this.mats.set(key, m);
    return m;
  }

  private spawn(x: number, y: number, z: number, color: pc.Color, opts: {
    count: number; speed: number; up: number; life: number; size: number; gravity: number; shape?: 'sphere' | 'cone';
  }): void {
    for (let i = 0; i < opts.count; i++) {
      if (this.parts.length >= this.cap) break;
      const e = new pc.Entity('fx');
      e.addComponent('render', { type: opts.shape ?? 'sphere', castShadows: false });
      const base = opts.size * (0.6 + Math.random() * 0.8);
      e.setLocalScale(base, base, base);
      e.setPosition(x, y, z);
      const r = e.render;
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.mat(color);
      this.app.root.addChild(e);

      const ang = Math.random() * Math.PI * 2;
      const sp = opts.speed * (0.4 + Math.random() * 0.9);
      this.parts.push({
        entity: e,
        vx: Math.cos(ang) * sp,
        vy: opts.up * (0.5 + Math.random()),
        vz: Math.sin(ang) * sp,
        born: this.now,
        life: opts.life * (0.7 + Math.random() * 0.6),
        base,
        gravity: opts.gravity,
      });
    }
  }

  /** Яркая вспышка-«поп» (сфера, быстро гаснет) — акцент удара/выстрела/смерти. */
  private pop(x: number, y: number, z: number, color: pc.Color, size: number, life: number): void {
    if (this.parts.length >= this.cap) return;
    const e = new pc.Entity('fx-pop');
    e.addComponent('render', { type: 'sphere', castShadows: false });
    e.setLocalScale(size, size, size);
    e.setPosition(x, y, z);
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.mat(color);
    this.app.root.addChild(e);
    this.parts.push({ entity: e, vx: 0, vy: 0, vz: 0, born: this.now, life, base: size, gravity: 0 });
  }

  /** Текстурная аддитивная вспышка-билборд (Kenney) — смотрит в камеру, растёт и гаснет. */
  private flare(x: number, y: number, z: number, tex: string, color: pc.Color, size: number, life: number, spin = 0): void {
    const t = this.fxTex.get(tex);
    if (!t) return;
    const e = new pc.Entity('flare');
    e.addComponent('render', { type: 'plane', castShadows: false });
    e.setLocalScale(size, 1, size);
    e.setPosition(x, y, z);
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(0, 0, 0);
    m.emissive = color;
    m.emissiveMap = t;
    m.opacityMap = t;
    m.opacityMapChannel = 'a';
    m.useLighting = false;
    m.blendType = pc.BLEND_ADDITIVE;
    m.depthWrite = false;
    m.update();
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = m;
    this.app.root.addChild(e);
    this.flares.push({ entity: e, mat: m, born: this.now, life, base: size, spin, rot: Math.random() * 360 });
  }

  /** Искры удара по врагу. */
  hitSparks(pos: pc.Vec3, color = new pc.Color(1, 0.85, 0.4)): void {
    this.pop(pos.x, pos.y + 0.85, pos.z, new pc.Color(1, 1, 0.92), 0.55, 0.1);
    this.flare(pos.x, pos.y + 0.85, pos.z, 'light_02', new pc.Color(1, 0.95, 0.75), 1.2, 0.16, 1);
    this.flare(pos.x, pos.y + 0.85, pos.z, 'spark_04', new pc.Color(1, 0.9, 0.6), 1.5, 0.22, 1);
    this.spawn(pos.x, pos.y + 0.8, pos.z, color, { count: 14, speed: 6.5, up: 4, life: 0.4, size: 0.14, gravity: 12 });
    this.spawn(pos.x, pos.y + 0.85, pos.z, new pc.Color(1, 1, 0.85), { count: 5, speed: 3, up: 2, life: 0.25, size: 0.09, gravity: 6 });
  }

  /** «Пуф» при смерти врага — облачко + осколки. */
  deathPoof(pos: pc.Vec3, color = new pc.Color(0.8, 0.85, 0.9)): void {
    this.pop(pos.x, pos.y + 0.7, pos.z, color, 0.7, 0.13);
    this.flare(pos.x, pos.y + 0.78, pos.z, 'smoke_04', new pc.Color(0.62, 0.62, 0.7), 1.9, 0.55);
    this.flare(pos.x, pos.y + 0.78, pos.z, 'light_02', color, 1.2, 0.2);
    this.spawnRing(pos, color);
    this.spawn(pos.x, pos.y + 0.7, pos.z, color, { count: 14, speed: 4, up: 2.6, life: 0.55, size: 0.2, gravity: 5 });
    this.spawn(pos.x, pos.y + 0.7, pos.z, new pc.Color(0.5, 0.55, 0.6), { count: 6, speed: 1.5, up: 1.5, life: 0.7, size: 0.32, gravity: 1.5 });
  }

  /** Пыль из-под ног при беге. */
  dust(pos: pc.Vec3): void {
    this.spawn(pos.x, pos.y + 0.1, pos.z, new pc.Color(0.6, 0.55, 0.42), { count: 3, speed: 1.2, up: 0.8, life: 0.5, size: 0.16, gravity: 2 });
  }

  /** Взмах меча — веер жёлто-белых искр по направлению атаки. */
  slash(pos: pc.Vec3, yawDeg: number, color = new pc.Color(1, 0.95, 0.7)): void {
    const yaw = yawDeg * pc.math.DEG_TO_RAD;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let i = 0; i < 7; i++) {
      if (this.parts.length >= this.cap) break;
      const e = new pc.Entity('fx-slash');
      e.addComponent('render', { type: 'sphere', castShadows: false });
      const base = 0.12 + Math.random() * 0.08;
      e.setLocalScale(base, base, base);
      const spread = (i / 6 - 0.5) * 1.4;
      const dist = 1.4 + Math.random() * 0.6;
      const dx = fx * dist + fz * spread;
      const dz = fz * dist - fx * spread;
      e.setPosition(pos.x + dx, pos.y + 0.9, pos.z + dz);
      const r = e.render;
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.mat(color);
      this.app.root.addChild(e);
      this.parts.push({ entity: e, vx: dx * 1.5, vy: 1.2, vz: dz * 1.5, born: this.now, life: 0.28, base, gravity: 3 });
    }
  }

  /** Дуга-росчерк меча по земле перед героем — яркая, быстро гаснет. */
  slashArc(pos: pc.Vec3, yawDeg: number): void {
    const yaw = yawDeg * pc.math.DEG_TO_RAD;
    const e = new pc.Entity('slash-arc');
    e.addComponent('render', { type: 'plane', castShadows: false });
    const base = 2.2;
    e.setLocalScale(base, 1, base * 0.5);
    e.setPosition(pos.x + Math.sin(yaw) * 1.1, pos.y + 0.14, pos.z + Math.cos(yaw) * 1.1);
    e.setLocalEulerAngles(0, yawDeg, 0);
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0, 0, 0);
    mat.emissive = new pc.Color(0.85, 0.92, 1);
    mat.useLighting = false;
    mat.blendType = pc.BLEND_ADDITIVE;
    mat.opacity = 0.85;
    mat.depthWrite = false;
    if (this.discTex) { mat.opacityMap = this.discTex; mat.opacityMapChannel = 'a'; mat.emissiveMap = this.discTex; }
    mat.update();
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;
    this.app.root.addChild(e);
    this.arcs.push({ entity: e, mat, born: this.now, life: 0.22, base });
  }

  /** Кольцо-телеграф в месте появления врага (расширяется и гаснет). */
  spawnRing(pos: pc.Vec3, color = new pc.Color(1, 0.4, 0.3), grow = 3.4, life = 0.5): void {
    const e = new pc.Entity('spawn-ring');
    e.addComponent('render', { type: 'plane', castShadows: false });
    const base = 0.6;
    e.setLocalScale(base, 1, base);
    e.setPosition(pos.x, pos.y + 0.07, pos.z);
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0, 0, 0);
    mat.emissive = color;
    mat.useLighting = false;
    mat.blendType = pc.BLEND_ADDITIVE;
    mat.opacity = 0.85;
    mat.depthWrite = false;
    if (this.ringTex) { mat.opacityMap = this.ringTex; mat.opacityMapChannel = 'a'; mat.emissiveMap = this.ringTex; }
    mat.update();
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;
    this.app.root.addChild(e);
    this.rings.push({ entity: e, mat, born: this.now, life, base, grow });
  }

  /**
   * Мощный залп при касте активного скилла — чтобы в бою было ЯВНО видно, что скилл
   * сработал: белая вспышка + магический билборд + двойное расширяющееся кольцо на
   * весь радиус AoE + фонтан искр цвета скилла. Дёшево (переиспользует пул частиц).
   */
  castBurst(pos: pc.Vec3, color: pc.Color, radius = 3.5): void {
    this.pop(pos.x, pos.y + 1.0, pos.z, new pc.Color(1, 1, 1), 1.5, 0.14);
    this.flare(pos.x, pos.y + 1.05, pos.z, 'magic_05', color, radius * 1.4, 0.42, 1);
    this.flare(pos.x, pos.y + 1.05, pos.z, 'flare_01', new pc.Color(1, 1, 1), radius * 0.9, 0.3, -1);
    // Кольцо-ударная волна ровно на радиус поражения — «читается» зона скилла.
    this.spawnRing(pos, color, radius * 2.2, 0.55);
    this.spawnRing(pos, new pc.Color(1, 1, 1), radius * 1.4, 0.4);
    this.spawn(pos.x, pos.y + 0.4, pos.z, color, { count: 40, speed: 9, up: 5, life: 0.6, size: 0.22, gravity: 8 });
    this.spawn(pos.x, pos.y + 0.55, pos.z, new pc.Color(1, 1, 0.92), { count: 16, speed: 5, up: 8, life: 0.5, size: 0.16, gravity: 9 });
  }

  /** Тёмная отметина на земле в месте смерти врага (долго держится, потом тает). */
  deathDecal(pos: pc.Vec3): void {
    const e = new pc.Entity('decal');
    e.addComponent('render', { type: 'plane', castShadows: false });
    const s = 0.9 + Math.random() * 0.5;
    e.setLocalScale(s, 1, s);
    e.setPosition(pos.x, pos.y + 0.04, pos.z);
    e.setLocalEulerAngles(0, Math.random() * 360, 0);
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.16, 0.06, 0.05);
    mat.useLighting = false;
    mat.blendType = pc.BLEND_NORMAL;
    mat.opacity = 0.5;
    mat.depthWrite = false;
    if (this.discTex) { mat.opacityMap = this.discTex; mat.opacityMapChannel = 'a'; }
    mat.update();
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;
    this.app.root.addChild(e);
    this.decals.push({ entity: e, mat, born: this.now, life: 9 });
    if (this.decals.length > this.decalCap) {
      const old = this.decals.shift();
      old?.entity.destroy();
    }
  }

  /** Снаряд дальнего боя (стрела/магия): яркая головка + короткий шлейф по направлению. */
  bolt(pos: pc.Vec3, yawDeg: number, color = new pc.Color(0.7, 1, 0.5)): void {
    const yaw = yawDeg * pc.math.DEG_TO_RAD;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const speed = 24;
    this.pop(pos.x + dx * 0.9, pos.y + 0.95, pos.z + dz * 0.9, color, 0.5, 0.09);
    this.flare(pos.x + dx * 0.9, pos.y + 0.95, pos.z + dz * 0.9, 'muzzle_04', color, 1.1, 0.13);
    if (this.parts.length < this.cap) {
      const e = new pc.Entity('bolt');
      e.addComponent('render', { type: 'sphere', castShadows: false });
      const base = 0.24;
      e.setLocalScale(base, base, base);
      e.setPosition(pos.x + dx * 0.8, pos.y + 0.95, pos.z + dz * 0.8);
      const r = e.render;
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.mat(color);
      this.app.root.addChild(e);
      this.parts.push({ entity: e, vx: dx * speed, vy: 0, vz: dz * speed, born: this.now, life: 0.42, base, gravity: 0 });
    }
    for (let i = 0; i < 4; i++) {
      if (this.parts.length >= this.cap) break;
      const e = new pc.Entity('bolt-trail');
      e.addComponent('render', { type: 'sphere', castShadows: false });
      const base = 0.1 + Math.random() * 0.05;
      e.setLocalScale(base, base, base);
      e.setPosition(pos.x + dx * 0.8, pos.y + 0.95, pos.z + dz * 0.8);
      const r = e.render;
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.mat(color);
      this.app.root.addChild(e);
      const jit = (Math.random() - 0.5) * 2.4;
      this.parts.push({ entity: e, vx: dx * speed * 0.65 - dz * jit, vy: 0.6, vz: dz * speed * 0.65 + dx * jit, born: this.now, life: 0.3, base, gravity: 1.5 });
    }
  }

  /**
   * Огненное дыхание дракона — конус пламени из пасти по направлению yaw (град).
   * Струя раскалённых частиц летит вперёд с разбросом и всплывает вверх (gravity<0),
   * плюс текстурные вспышки огня у пасти.
   */
  fireBreath(x: number, y: number, z: number, yawDeg: number): void {
    const yaw = yawDeg * pc.math.DEG_TO_RAD;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    this.pop(x, y, z, new pc.Color(1, 0.75, 0.25), 1.3, 0.12);
    this.flare(x, y, z, 'fire_01', new pc.Color(1, 0.6, 0.2), 3.4, 0.34, 1);
    this.flare(x + dx * 2.2, y + 0.3, z + dz * 2.2, 'flame_04', new pc.Color(1, 0.5, 0.15), 5.0, 0.42, -1);
    this.flare(x + dx * 4.2, y + 0.5, z + dz * 4.2, 'flame_04', new pc.Color(1, 0.45, 0.12), 4.0, 0.4, 1);
    for (let i = 0; i < 30; i++) {
      if (this.parts.length >= this.cap) break;
      const e = new pc.Entity('firebreath');
      e.addComponent('render', { type: 'sphere', castShadows: false });
      const base = 0.45 + Math.random() * 0.55;
      e.setLocalScale(base, base, base);
      e.setPosition(x, y, z);
      const r = e.render;
      const col = Math.random() < 0.5 ? new pc.Color(1, 0.55, 0.15) : new pc.Color(1, 0.85, 0.35);
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.mat(col);
      this.app.root.addChild(e);
      const spread = (Math.random() - 0.5) * 0.55;
      const sp = 9 + Math.random() * 9;
      const vx = (dx * Math.cos(spread) - dz * Math.sin(spread)) * sp;
      const vz = (dz * Math.cos(spread) + dx * Math.sin(spread)) * sp;
      this.parts.push({ entity: e, vx, vy: 1 + Math.random() * 1.8, vz, born: this.now, life: 0.45 + Math.random() * 0.35, base, gravity: -3.5 });
    }
  }

  /** Вспышка при лвл-апе — золотой фонтан вверх. */
  levelUp(pos: pc.Vec3): void {
    this.pop(pos.x, pos.y + 1.0, pos.z, new pc.Color(1, 0.9, 0.5), 1.1, 0.18);
    this.flare(pos.x, pos.y + 1.0, pos.z, 'magic_04', new pc.Color(1, 0.9, 0.55), 2.4, 0.5, 1);
    this.spawnRing(pos, new pc.Color(1, 0.85, 0.4));
    this.spawn(pos.x, pos.y + 0.3, pos.z, new pc.Color(1, 0.85, 0.35), { count: 34, speed: 3.5, up: 8, life: 0.95, size: 0.2, gravity: 7 });
  }

  update(dt: number): void {
    this.now += dt;
    let w = 0;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i]!;
      const age = this.now - p.born;
      if (age >= p.life) {
        p.entity.destroy();
        continue;
      }
      p.vy -= p.gravity * dt;
      const pos = p.entity.getPosition();
      p.entity.setPosition(pos.x + p.vx * dt, Math.max(0.02, pos.y + p.vy * dt), pos.z + p.vz * dt);
      const s = p.base * (1 - age / p.life);
      p.entity.setLocalScale(s, s, s);
      this.parts[w++] = p;
    }
    this.parts.length = w;

    let aw = 0;
    for (let i = 0; i < this.arcs.length; i++) {
      const a = this.arcs[i]!;
      const age = this.now - a.born;
      if (age >= a.life) { a.entity.destroy(); continue; }
      const k = age / a.life;
      a.mat.opacity = 0.75 * (1 - k);
      a.mat.update();
      const s = a.base * (1 + k * 0.5);
      a.entity.setLocalScale(s, 1, s * 0.5);
      this.arcs[aw++] = a;
    }
    this.arcs.length = aw;

    let rw = 0;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i]!;
      const age = this.now - r.born;
      if (age >= r.life) { r.entity.destroy(); continue; }
      const t = age / r.life;
      const s = r.base + t * r.grow;
      r.entity.setLocalScale(s, 1, s);
      r.mat.opacity = 0.85 * (1 - t);
      r.mat.update();
      this.rings[rw++] = r;
    }
    this.rings.length = rw;

    let dw = 0;
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i]!;
      const age = this.now - d.born;
      if (age >= d.life) { d.entity.destroy(); continue; }
      const t = age / d.life;
      d.mat.opacity = 0.5 * Math.min(1, (1 - t) / 0.3); // держится, тает в конце
      d.mat.update();
      this.decals[dw++] = d;
    }
    this.decals.length = dw;

    let fw = 0;
    for (let i = 0; i < this.flares.length; i++) {
      const f = this.flares[i]!;
      const age = this.now - f.born;
      if (age >= f.life) { f.entity.destroy(); continue; }
      const k = age / f.life;
      if (this.cam) { f.entity.setRotation(this.cam.getRotation()); f.entity.rotateLocal(90, f.rot + f.spin * k * 90, 0); }
      const s = f.base * (0.6 + k * 1.0);
      f.entity.setLocalScale(s, 1, s);
      f.mat.opacity = Math.max(0, 1 - k);
      f.mat.update();
      this.flares[fw++] = f;
    }
    this.flares.length = fw;
  }

  reset(): void {
    for (const p of this.parts) p.entity.destroy();
    this.parts.length = 0;
    for (const a of this.arcs) a.entity.destroy();
    this.arcs.length = 0;
    for (const r of this.rings) r.entity.destroy();
    this.rings.length = 0;
    for (const d of this.decals) d.entity.destroy();
    this.decals.length = 0;
    for (const f of this.flares) f.entity.destroy();
    this.flares.length = 0;
  }
}

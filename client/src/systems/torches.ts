import * as pc from 'playcanvas';

interface Flame {
  ent: pc.Entity;
  mat: pc.StandardMaterial;
  base: number;
  aspect: number;
}
interface Torch {
  holder: pc.Entity;
  light: pc.Entity;
  flames: Flame[];
  phase: number;
}

/**
 * Факелы на башнях/замке: мерцающий оранжевый свет + живой ОГОНЬ — текстурные
 * билборд-язычки пламени (Kenney flame), смотрят в камеру и мерцают. Плюс
 * поднимающиеся угольки-искры. Всё аддитивное, без внешних зависимостей кроме текстур.
 */
export class Torches {
  private torches: Torch[] = [];
  private t = 0;
  private cam: pc.Entity | null;
  private flameTex: pc.Texture | null = null;
  private sparkTex: pc.Texture | null = null;
  private embers: { ent: pc.Entity; mat: pc.StandardMaterial; born: number; life: number; vy: number; x: number; z: number }[] = [];
  private app: pc.Application;
  private emitAcc = 0;

  constructor(app: pc.Application, points: pc.Vec3[], camera?: pc.Entity) {
    this.app = app;
    this.cam = camera ?? null;
    app.assets.loadFromUrl('assets/fx/flame_04.png', 'texture', (err: string | null, asset?: pc.Asset) => {
      if (!err && asset && asset.resource) { this.flameTex = asset.resource as pc.Texture; this.applyTex(); }
    });
    app.assets.loadFromUrl('assets/fx/spark_04.png', 'texture', (err: string | null, asset?: pc.Asset) => {
      if (!err && asset && asset.resource) this.sparkTex = asset.resource as pc.Texture;
    });

    points.forEach((p, i) => {
      const holder = new pc.Entity('torch');
      holder.setPosition(p.x, p.y, p.z);
      app.root.addChild(holder);

      const light = new pc.Entity('torch-light');
      light.addComponent('light', { type: 'point', color: new pc.Color(1, 0.55, 0.2), intensity: 2.6, range: 13, castShadows: false });
      light.setLocalPosition(0, 0.4, 0);
      holder.addChild(light);

      const flames: Flame[] = [];
      // Внешний язык (оранжевый) + внутреннее ядро (жёлто-белое).
      const layers: [number, number, pc.Color, number][] = [
        [1.15, 0.62, new pc.Color(1, 0.45, 0.12), 1.7],
        [0.7, 0.5, new pc.Color(1, 0.85, 0.4), 1.6],
      ];
      for (const [sz, yy, col, aspect] of layers) {
        const e = new pc.Entity('flame');
        e.addComponent('render', { type: 'plane', castShadows: false });
        e.setLocalScale(sz, 1, sz * aspect);
        e.setLocalPosition(0, yy, 0);
        const m = new pc.StandardMaterial();
        m.diffuse = new pc.Color(0, 0, 0);
        m.emissive = col;
        m.useLighting = false;
        m.blendType = pc.BLEND_ADDITIVE;
        m.depthWrite = false;
        m.opacity = 0.95;
        m.update();
        const r = e.render;
        if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = m;
        holder.addChild(e);
        flames.push({ ent: e, mat: m, base: sz, aspect });
      }
      this.torches.push({ holder, light, flames, phase: i * 1.7 });
    });
  }

  private applyTex(): void {
    if (!this.flameTex) return;
    for (const tr of this.torches) for (const f of tr.flames) {
      f.mat.emissiveMap = this.flameTex;
      f.mat.opacityMap = this.flameTex;
      f.mat.opacityMapChannel = 'a';
      f.mat.update();
    }
  }

  /** Билборд плоскости-пламени: стоит вертикально и поворачивается лицом к камере. */
  private faceCamera(e: pc.Entity): void {
    if (!this.cam) return;
    const cp = this.cam.getPosition();
    const tp = e.getPosition();
    const yaw = Math.atan2(cp.x - tp.x, cp.z - tp.z) * pc.math.RAD_TO_DEG;
    e.setEulerAngles(0, yaw, 0);
    e.rotateLocal(90, 0, 0);
  }

  update(dt: number): void {
    this.t += dt;
    for (const tr of this.torches) {
      const f = 0.78 + 0.22 * (Math.sin(this.t * 11 + tr.phase) * 0.6 + Math.sin(this.t * 23 + tr.phase * 2) * 0.4);
      const lc = tr.light.light;
      if (lc) lc.intensity = 2.6 * f;
      for (let k = 0; k < tr.flames.length; k++) {
        const fl = tr.flames[k]!;
        const flick = f * (0.9 + 0.18 * Math.sin(this.t * 17 + tr.phase + k * 2));
        this.faceCamera(fl.ent);
        fl.ent.setLocalScale(fl.base * flick, 1, fl.base * fl.aspect * (0.9 + 0.25 * flick));
        fl.mat.opacity = 0.9 * flick;
        fl.mat.update();
      }
    }

    // Поднимающиеся угольки.
    this.emitAcc += dt;
    if (this.emitAcc > 0.12 && this.sparkTex && this.embers.length < 60) {
      this.emitAcc = 0;
      for (const tr of this.torches) {
        if (Math.random() > 0.5) continue;
        const p = tr.holder.getPosition();
        const e = new pc.Entity('ember');
        e.addComponent('render', { type: 'plane', castShadows: false });
        const s = 0.12 + Math.random() * 0.1;
        e.setLocalScale(s, 1, s);
        e.setPosition(p.x + (Math.random() - 0.5) * 0.3, p.y + 0.5, p.z + (Math.random() - 0.5) * 0.3);
        const m = new pc.StandardMaterial();
        m.diffuse = new pc.Color(0, 0, 0);
        m.emissive = new pc.Color(1, 0.7, 0.3);
        m.emissiveMap = this.sparkTex;
        m.opacityMap = this.sparkTex;
        m.opacityMapChannel = 'a';
        m.useLighting = false;
        m.blendType = pc.BLEND_ADDITIVE;
        m.depthWrite = false;
        m.update();
        const r = e.render;
        if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = m;
        this.app.root.addChild(e);
        this.embers.push({ ent: e, mat: m, born: this.t, life: 1.0 + Math.random() * 0.6, vy: 1.2 + Math.random() * 0.8, x: e.getPosition().x, z: e.getPosition().z });
      }
    }
    let w = 0;
    for (let i = 0; i < this.embers.length; i++) {
      const em = this.embers[i]!;
      const age = this.t - em.born;
      if (age >= em.life) { em.ent.destroy(); continue; }
      const k = age / em.life;
      const p = em.ent.getPosition();
      em.ent.setPosition(em.x + Math.sin(this.t * 3 + i) * 0.15, p.y + em.vy * dt, em.z);
      this.faceCamera(em.ent);
      em.mat.opacity = 1 - k;
      em.mat.update();
      this.embers[w++] = em;
    }
    this.embers.length = w;
  }
}

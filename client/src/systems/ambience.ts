import * as pc from 'playcanvas';

interface Mote {
  entity: pc.Entity;
  phase: number;
  speed: number;
  driftX: number;
  driftZ: number;
  baseY: number;
}

/**
 * Летающие частицы атмосферы — мягкие светлячки/пыльца, медленно дрейфуют вокруг
 * героя. Держатся рядом: улетевшие переносятся обратно в радиус вокруг игрока.
 */
interface Leaf {
  entity: pc.Entity;
  vy: number;
  swayPhase: number;
  swayAmp: number;
  spin: number;
}

export class Ambience {
  private app: pc.Application;
  private motes: Mote[] = [];
  private leaves: Leaf[] = [];
  private t = 0;
  private mat!: pc.StandardMaterial;
  private leafMats: pc.StandardMaterial[] = [];
  private readonly radius = 26;

  constructor(app: pc.Application, count = 60, leafCount = 14) {
    this.app = app;
    this.mat = new pc.StandardMaterial();
    this.mat.diffuse = new pc.Color(0, 0, 0);
    this.mat.emissive = new pc.Color(1, 0.92, 0.62);
    this.mat.useLighting = false;
    this.mat.blendType = pc.BLEND_ADDITIVE;
    this.mat.opacity = 0.8;
    this.mat.depthWrite = false;
    this.mat.update();

    for (let i = 0; i < count; i++) {
      const e = new pc.Entity('mote');
      e.addComponent('render', { type: 'sphere', castShadows: false });
      const s = 0.05 + Math.random() * 0.07;
      e.setLocalScale(s, s, s);
      const r = e.render;
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.mat;
      this.app.root.addChild(e);
      this.motes.push({
        entity: e,
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 0.8,
        driftX: (Math.random() - 0.5) * 0.6,
        driftZ: (Math.random() - 0.5) * 0.6,
        baseY: 0.6 + Math.random() * 3.2,
      });
    }

    // Падающие листья — маленькие плоские квадратики, кружатся и опускаются.
    for (const col of [new pc.Color(0.72, 0.5, 0.2), new pc.Color(0.55, 0.65, 0.25), new pc.Color(0.8, 0.35, 0.15)]) {
      const m = new pc.StandardMaterial();
      m.diffuse = col;
      m.cull = pc.CULLFACE_NONE;
      m.update();
      this.leafMats.push(m);
    }
    for (let i = 0; i < leafCount; i++) {
      const e = new pc.Entity('leaf');
      e.addComponent('render', { type: 'plane', castShadows: false });
      const s = 0.12 + Math.random() * 0.1;
      e.setLocalScale(s, s, s);
      const r = e.render;
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = this.leafMats[i % this.leafMats.length]!;
      this.app.root.addChild(e);
      this.leaves.push({
        entity: e,
        vy: 0.8 + Math.random() * 0.7,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.4 + Math.random() * 0.6,
        spin: (Math.random() - 0.5) * 120,
      });
    }
  }

  update(dt: number, heroPos: pc.Vec3): void {
    this.t += dt;
    for (const m of this.motes) {
      const p = m.entity.getPosition();
      let x = p.x + m.driftX * dt;
      let z = p.z + m.driftZ * dt;
      const dx = x - heroPos.x;
      const dz = z - heroPos.z;
      // Улетевших возвращаем в кольцо вокруг героя.
      if (dx * dx + dz * dz > this.radius * this.radius) {
        const a = Math.random() * Math.PI * 2;
        const r = this.radius * (0.3 + Math.random() * 0.5);
        x = heroPos.x + Math.cos(a) * r;
        z = heroPos.z + Math.sin(a) * r;
      }
      const y = m.baseY + Math.sin(this.t * m.speed + m.phase) * 0.5;
      m.entity.setPosition(x, y, z);
    }

    for (const l of this.leaves) {
      const p = l.entity.getPosition();
      let y = p.y - l.vy * dt;
      let x = p.x + Math.sin(this.t * 1.5 + l.swayPhase) * l.swayAmp * dt;
      let z = p.z + Math.cos(this.t * 1.2 + l.swayPhase) * l.swayAmp * dt;
      // Упавший лист — заново сверху в кольце вокруг героя.
      const dx = x - heroPos.x;
      const dz = z - heroPos.z;
      if (y < heroPos.y - 1 || dx * dx + dz * dz > this.radius * this.radius) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * this.radius * 0.7;
        x = heroPos.x + Math.cos(a) * r;
        z = heroPos.z + Math.sin(a) * r;
        y = heroPos.y + 7 + Math.random() * 3;
      }
      l.entity.setPosition(x, y, z);
      l.entity.rotate(l.spin * dt, l.spin * 0.7 * dt, 0);
    }
  }
}

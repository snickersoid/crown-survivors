import * as pc from 'playcanvas';

interface FP {
  entity: pc.Entity;
  mat: pc.StandardMaterial;
  born: number;
}

type HeightFn = (x: number, z: number) => number;

/**
 * Следы героя: тёмные отпечатки на земле, роняются по мере движения (лево/право
 * поочерёдно) и плавно затухают. Лёгкий пул — живёт ~3 сек, максимум ~25 штук.
 */
export class Footprints {
  private app: pc.Application;
  private heightAt: HeightFn;
  private list: FP[] = [];
  private lastX = 0;
  private lastZ = 0;
  private accum = 0;
  private side = 1;
  private readonly life = 3.0;
  private readonly stride = 0.55;

  constructor(app: pc.Application, heightAt: HeightFn) {
    this.app = app;
    this.heightAt = heightAt;
  }

  reset(): void {
    for (const f of this.list) f.entity.destroy();
    this.list.length = 0;
    this.accum = 0;
  }

  update(now: number, heroPos: pc.Vec3, yawDeg: number, moving: boolean): void {
    if (moving) {
      const dx = heroPos.x - this.lastX;
      const dz = heroPos.z - this.lastZ;
      this.accum += Math.hypot(dx, dz);
      if (this.accum >= this.stride) {
        this.drop(now, heroPos, yawDeg);
        this.accum = 0;
      }
    }
    this.lastX = heroPos.x;
    this.lastZ = heroPos.z;

    let w = 0;
    for (let i = 0; i < this.list.length; i++) {
      const f = this.list[i]!;
      const age = now - f.born;
      if (age >= this.life) {
        f.entity.destroy();
        continue;
      }
      f.mat.opacity = (1 - age / this.life) * 0.5;
      f.mat.update();
      this.list[w++] = f;
    }
    this.list.length = w;
  }

  private drop(now: number, heroPos: pc.Vec3, yawDeg: number): void {
    const yaw = yawDeg * pc.math.DEG_TO_RAD;
    // Смещение вбок (перпендикуляр к направлению) — чередуем левую/правую ногу.
    const ox = Math.cos(yaw) * 0.17 * this.side;
    const oz = -Math.sin(yaw) * 0.17 * this.side;
    this.side *= -1;
    const x = heroPos.x + ox;
    const z = heroPos.z + oz;

    const e = new pc.Entity('footprint');
    e.addComponent('render', { type: 'cylinder', castShadows: false });
    e.setLocalScale(0.16, 0.02, 0.24);
    e.setPosition(x, this.heightAt(x, z) + 0.03, z);
    e.setLocalEulerAngles(0, yawDeg, 0);

    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.16, 0.11, 0.06);
    mat.blendType = pc.BLEND_NORMAL;
    mat.opacity = 0.5;
    mat.depthWrite = false;
    mat.update();
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;

    this.app.root.addChild(e);
    this.list.push({ entity: e, mat, born: now });
  }
}

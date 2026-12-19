import * as pc from 'playcanvas';
import type { Enemy } from '../entities/enemy';

interface Mark {
  entity: pc.Entity;
  mat: pc.StandardMaterial;
  born: number;
}

interface WalkState {
  lx: number;
  lz: number;
  acc: number;
}

type HeightFn = (x: number, z: number) => number;

/**
 * Следы врагов: маленькие тёмные отпечатки под юнитами, роняются по мере их
 * движения и быстро тают. Своё состояние движения на врага держим в WeakMap
 * (само чистится при удалении врага). Общий пул ограничен.
 */
export class EnemyTracks {
  private app: pc.Application;
  private heightAt: HeightFn;
  private marks: Mark[] = [];
  private state = new WeakMap<Enemy, WalkState>();
  private readonly life = 1.5;
  private readonly stride = 0.7;
  private readonly cap = 150;

  constructor(app: pc.Application, heightAt: HeightFn) {
    this.app = app;
    this.heightAt = heightAt;
  }

  reset(): void {
    for (const m of this.marks) m.entity.destroy();
    this.marks.length = 0;
    this.state = new WeakMap<Enemy, WalkState>();
  }

  update(now: number, enemies: Enemy[]): void {
    for (const e of enemies) {
      if (!e.alive) continue;
      const p = e.entity.getPosition();
      let st = this.state.get(e);
      if (!st) {
        this.state.set(e, { lx: p.x, lz: p.z, acc: 0 });
        continue;
      }
      st.acc += Math.hypot(p.x - st.lx, p.z - st.lz);
      st.lx = p.x;
      st.lz = p.z;
      if (st.acc >= this.stride && this.marks.length < this.cap) {
        this.drop(now, p.x, p.z);
        st.acc = 0;
      }
    }

    let w = 0;
    for (let i = 0; i < this.marks.length; i++) {
      const m = this.marks[i]!;
      const age = now - m.born;
      if (age >= this.life) {
        m.entity.destroy();
        continue;
      }
      m.mat.opacity = (1 - age / this.life) * 0.4;
      m.mat.update();
      this.marks[w++] = m;
    }
    this.marks.length = w;
  }

  private drop(now: number, x: number, z: number): void {
    const e = new pc.Entity('enemy-track');
    e.addComponent('render', { type: 'cylinder', castShadows: false });
    const s = 0.1 + Math.random() * 0.05;
    e.setLocalScale(s, 0.02, s * 1.3);
    e.setPosition(x, this.heightAt(x, z) + 0.02, z);
    e.setLocalEulerAngles(0, Math.random() * 360, 0);

    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.12, 0.09, 0.06);
    mat.blendType = pc.BLEND_NORMAL;
    mat.opacity = 0.4;
    mat.depthWrite = false;
    mat.update();
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;

    this.app.root.addChild(e);
    this.marks.push({ entity: e, mat, born: now });
  }
}

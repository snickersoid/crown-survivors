import * as pc from 'playcanvas';
import type { Enemy } from '../entities/enemy';

interface Bar {
  wrap: HTMLElement;
  fill: HTMLElement;
}

/**
 * HP-полоски над элитными врагами (DOM-оверлей, проекция мировой точки камерой).
 * Обычные враги без полосок — только элиты/боссы.
 */
export class HealthBars {
  private cam: pc.CameraComponent;
  private layer: HTMLElement;
  private bars = new Map<Enemy, Bar>();
  private tmp = new pc.Vec3();

  constructor(cameraEntity: pc.Entity) {
    this.cam = cameraEntity.camera as pc.CameraComponent;
    if (!document.getElementById('hpbar-style')) {
      const st = document.createElement('style');
      st.id = 'hpbar-style';
      st.textContent = `
        #hpbar-layer{position:fixed;inset:0;pointer-events:none;z-index:19;overflow:hidden}
        #hpbar-layer .hb{position:absolute;width:46px;height:6px;margin-left:-23px;margin-top:-3px;
          background:rgba(0,0,0,.55);border:1px solid rgba(0,0,0,.6);border-radius:3px;overflow:hidden}
        #hpbar-layer .hb i{display:block;height:100%;background:linear-gradient(90deg,#ff5a3c,#ffb14a);
          box-shadow:0 0 6px rgba(255,120,40,.8)}
      `;
      document.head.appendChild(st);
    }
    const layer = document.createElement('div');
    layer.id = 'hpbar-layer';
    document.body.appendChild(layer);
    this.layer = layer;
  }

  update(enemies: Enemy[]): void {
    const present = new Set<Enemy>();
    const _cv = this.cam.system.app.graphicsDevice.canvas;
    const sx = _cv.width ? _cv.clientWidth / _cv.width : 1;
    const sy = _cv.height ? _cv.clientHeight / _cv.height : 1;
    for (const e of enemies) {
      if (!e.alive || !e.elite) continue;
      present.add(e);
      let bar = this.bars.get(e);
      if (!bar) {
        const wrap = document.createElement('div');
        wrap.className = 'hb';
        const fill = document.createElement('i');
        wrap.appendChild(fill);
        this.layer.appendChild(wrap);
        bar = { wrap, fill };
        this.bars.set(e, bar);
      }
      const p = e.entity.getPosition();
      this.cam.worldToScreen(new pc.Vec3(p.x, p.y + 2.4, p.z), this.tmp);
      bar.wrap.style.left = `${this.tmp.x * sx}px`;
      bar.wrap.style.top = `${this.tmp.y * sy}px`;
      bar.fill.style.width = `${Math.max(0, Math.min(1, e.hp / e.maxHp)) * 100}%`;
    }
    for (const [e, bar] of this.bars) {
      if (!present.has(e)) {
        bar.wrap.remove();
        this.bars.delete(e);
      }
    }
  }

  reset(): void {
    for (const [, bar] of this.bars) bar.wrap.remove();
    this.bars.clear();
  }
}

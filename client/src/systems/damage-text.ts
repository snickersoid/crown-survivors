import * as pc from 'playcanvas';

interface DItem {
  el: HTMLElement;
  wx: number;
  wy: number;
  wz: number;
  born: number;
  life: number;
}

/**
 * Всплывающие числа урона (боевой текст). DOM-оверлей: мировая точка над врагом
 * проецируется камерой на экран, число всплывает вверх и гаснет. Криты — крупнее/золотые.
 */
export class DamageText {
  private cam: pc.CameraComponent;
  private layer: HTMLElement;
  private items: DItem[] = [];
  private now = 0;
  private tmp = new pc.Vec3();

  constructor(cameraEntity: pc.Entity) {
    this.cam = cameraEntity.camera as pc.CameraComponent;

    if (!document.getElementById('dmg-style')) {
      const st = document.createElement('style');
      st.id = 'dmg-style';
      st.textContent = `
        #dmg-layer{position:fixed;inset:0;pointer-events:none;z-index:20;overflow:hidden}
        #dmg-layer .dmg{position:absolute;font-weight:800;font-size:18px;color:#fff;
          text-shadow:0 2px 4px rgba(0,0,0,.8);transform:translate(-50%,-50%);white-space:nowrap}
        #dmg-layer .dmg.crit{font-size:26px;color:#ffd166;text-shadow:0 0 10px rgba(255,180,40,.9),0 2px 4px rgba(0,0,0,.8)}
      `;
      document.head.appendChild(st);
    }
    const layer = document.createElement('div');
    layer.id = 'dmg-layer';
    document.body.appendChild(layer);
    this.layer = layer;
  }

  spawn(pos: pc.Vec3, dmg: number, crit: boolean): void {
    const el = document.createElement('div');
    el.className = crit ? 'dmg crit' : 'dmg';
    el.textContent = (crit ? '✦' : '') + String(Math.round(dmg));
    this.layer.appendChild(el);
    this.items.push({
      el,
      wx: pos.x + (Math.random() - 0.5) * 0.4,
      wy: pos.y + 1.7,
      wz: pos.z + (Math.random() - 0.5) * 0.4,
      born: this.now,
      life: crit ? 0.95 : 0.7,
    });
  }

  update(dt: number): void {
    this.now += dt;
    const _cv = this.cam.system.app.graphicsDevice.canvas;
    const sx = _cv.width ? _cv.clientWidth / _cv.width : 1;
    const sy = _cv.height ? _cv.clientHeight / _cv.height : 1;
    let w = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i]!;
      const age = this.now - it.born;
      if (age >= it.life) {
        it.el.remove();
        continue;
      }
      const t = age / it.life;
      this.cam.worldToScreen(new pc.Vec3(it.wx, it.wy + t * 1.3, it.wz), this.tmp);
      it.el.style.left = `${this.tmp.x * sx}px`;
      it.el.style.top = `${this.tmp.y * sy}px`;
      it.el.style.opacity = String(1 - t * t);
      this.items[w++] = it;
    }
    this.items.length = w;
  }

  reset(): void {
    for (const it of this.items) it.el.remove();
    this.items.length = 0;
  }
}

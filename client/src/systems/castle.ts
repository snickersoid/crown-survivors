import * as pc from 'playcanvas';
import type { ModelStore } from '../assets/models';

/**
 * Замок-объектив режима 2 «Оборона». Стоит в центре, имеет HP; враги идут к нему
 * и грызут его. Если HP падает до 0 — поражение. Реальной модели замка нет в
 * наборе — собираем узнаваемый силуэт из примитивов (башня + зубцы + флаг).
 */
export class Castle {
  readonly entity: pc.Entity;
  readonly radius = 4.5;
  maxHp = 1200;
  hp = 1200;
  private flag: pc.Entity;

  constructor(app: pc.Application, _models: ModelStore, heightAt: (x: number, z: number) => number) {
    const y = heightAt(0, 0);
    const root = new pc.Entity('castle');
    root.setPosition(0, y, 0);
    app.root.addChild(root);
    this.entity = root;

    const stoneMat = new pc.StandardMaterial();
    stoneMat.diffuse = new pc.Color(0.55, 0.55, 0.6);
    stoneMat.gloss = 0.1;
    stoneMat.useMetalness = false;
    stoneMat.update();

    // Основание.
    const base = new pc.Entity('castle-base');
    base.addComponent('render', { type: 'cylinder', castShadows: true });
    base.setLocalScale(6, 1.4, 6);
    base.setLocalPosition(0, 0.7, 0);
    this.paint(base, stoneMat);
    root.addChild(base);

    // Центральная башня.
    const tower = new pc.Entity('castle-tower');
    tower.addComponent('render', { type: 'cylinder', castShadows: true });
    tower.setLocalScale(3.2, 4.2, 3.2);
    tower.setLocalPosition(0, 2.8, 0);
    this.paint(tower, stoneMat);
    root.addChild(tower);

    // Зубцы по кругу.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const merlon = new pc.Entity('merlon');
      merlon.addComponent('render', { type: 'box', castShadows: true });
      merlon.setLocalScale(0.6, 0.9, 0.6);
      merlon.setLocalPosition(Math.cos(a) * 1.5, 5.1, Math.sin(a) * 1.5);
      this.paint(merlon, stoneMat);
      root.addChild(merlon);
    }

    // Флаг на вершине.
    const pole = new pc.Entity('pole');
    pole.addComponent('render', { type: 'cylinder', castShadows: false });
    pole.setLocalScale(0.12, 1.6, 0.12);
    pole.setLocalPosition(0, 6.2, 0);
    const poleMat = new pc.StandardMaterial();
    poleMat.diffuse = new pc.Color(0.3, 0.2, 0.12);
    poleMat.update();
    this.paint(pole, poleMat);
    root.addChild(pole);

    const flag = new pc.Entity('flag');
    flag.addComponent('render', { type: 'plane', castShadows: false });
    flag.setLocalScale(1.1, 1, 0.7);
    flag.setLocalPosition(0.55, 6.7, 0);
    flag.setLocalEulerAngles(90, 0, 0);
    const flagMat = new pc.StandardMaterial();
    flagMat.diffuse = new pc.Color(0.9, 0.75, 0.2);
    flagMat.emissive = new pc.Color(0.4, 0.32, 0.08);
    flagMat.useLighting = true;
    flagMat.cull = pc.CULLFACE_NONE;
    flagMat.update();
    this.paint(flag, flagMat);
    root.addChild(flag);
    this.flag = flag;

    // Тёплый свет от замка.
    const light = new pc.Entity('castle-light');
    light.addComponent('light', { type: 'point', color: new pc.Color(1, 0.85, 0.55), intensity: 1.4, range: 12, castShadows: false });
    light.setLocalPosition(0, 5, 0);
    root.addChild(light);
  }

  private paint(e: pc.Entity, mat: pc.StandardMaterial): void {
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;
  }

  update(now: number): void {
    // Флаг чуть колышется.
    this.flag.setLocalEulerAngles(90, Math.sin(now * 2) * 8, 0);
  }

  damage(amount: number): void {
    this.hp = Math.max(0, this.hp - amount);
  }

  isAlive(): boolean {
    return this.hp > 0;
  }

  reset(): void {
    this.hp = this.maxHp;
  }
}

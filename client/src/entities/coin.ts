import * as pc from 'playcanvas';

const PICKUP_DIST = 0.6;
const MAGNET_BASE_SPEED = 9;
const MAGNET_ACCEL = 14;

/**
 * Золотая монета: собираемый пикап (с карты, с ботов, с мобов).
 * Bobbing + вращение; при попадании в радиус подбора летит к герою (магнит).
 */
export class Coin {
  readonly entity: pc.Entity;
  readonly value: number;
  alive = true;

  private bobPhase: number;
  private isMagnet = false;
  private magnetSpeed = 0;
  private baseY: number;

  constructor(app: pc.Application, position: pc.Vec3, value = 10) {
    this.value = value;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.baseY = position.y + 0.45;

    const entity = new pc.Entity('coin');
    entity.addComponent('render', { type: 'cylinder', castShadows: false });
    entity.setLocalScale(0.44, 0.07, 0.44);
    entity.setPosition(position.x, this.baseY, position.z);
    entity.setLocalEulerAngles(90, 0, 0); // ребром вверх, «монета стоит»

    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.95, 0.72, 0.2);
    mat.emissive = new pc.Color(0.9, 0.66, 0.16);
    mat.emissiveIntensity = 1.4;
    mat.useMetalness = true;
    mat.metalness = 0.6;
    mat.gloss = 0.7;
    mat.update();

    app.root.addChild(entity);
    const render = entity.render;
    if (render && render.meshInstances) {
      for (const mi of render.meshInstances) mi.material = mat;
    }

    this.entity = entity;
  }

  /** true, если игрок подобрал монету. */
  update(dt: number, heroPos: pc.Vec3, pickupRadius: number): boolean {
    if (!this.alive) return false;

    const pos = this.entity.getPosition();
    const dx = heroPos.x - pos.x;
    const dz = heroPos.z - pos.z;
    const dist = Math.hypot(dx, dz);

    if (!this.isMagnet && dist <= pickupRadius) {
      this.isMagnet = true;
      this.magnetSpeed = MAGNET_BASE_SPEED;
    }

    if (this.isMagnet) {
      this.magnetSpeed += MAGNET_ACCEL * dt;
      const step = this.magnetSpeed * dt;
      if (dist <= step || dist < PICKUP_DIST) {
        this.alive = false;
        return true;
      }
      const nx = dx / dist;
      const nz = dz / dist;
      this.entity.setPosition(pos.x + nx * step, pos.y, pos.z + nz * step);
    } else {
      this.bobPhase += dt * 4;
      const y = this.baseY + Math.sin(this.bobPhase) * 0.1;
      this.entity.setPosition(pos.x, y, pos.z);
      this.entity.rotate(0, 130 * dt, 0);
    }

    return false;
  }

  destroy(): void {
    this.alive = false;
    this.entity.destroy();
  }
}

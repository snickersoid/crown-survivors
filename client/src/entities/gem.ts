import * as pc from 'playcanvas';

const PICKUP_DIST = 0.6;
const MAGNET_BASE_SPEED = 9;
const MAGNET_ACCEL = 14;

/**
 * XP-гем: маленький голубой кристалл.
 * Покоится с лёгким bobbing'ом, при попадании в радиус магнита — летит к герою.
 */
export class XpGem {
  readonly entity: pc.Entity;
  /** ценность в очках опыта */
  readonly value: number;
  alive = true;

  private bobPhase: number;
  private isMagnet = false;
  private magnetSpeed = 0;
  private baseY: number;

  constructor(app: pc.Application, position: pc.Vec3, value = 1) {
    this.value = value;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.baseY = position.y + 0.4; // сидит на рельефе (position.y = высота земли)

    const entity = new pc.Entity('xp-gem');
    // Кристалл-шард: вытянутый «ромб» (box, повёрнутый на 45°), светится, без тени.
    entity.addComponent('render', { type: 'box', castShadows: false });
    entity.setLocalScale(0.2, 0.42, 0.2);
    entity.setPosition(position.x, this.baseY, position.z);
    entity.setLocalEulerAngles(18, 45, 0);

    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.1, 0.3, 0.6);
    mat.emissive = new pc.Color(0.35, 0.7, 1.0);
    mat.emissiveIntensity = 2.0;
    mat.useLighting = false;
    mat.update();

    app.root.addChild(entity);
    const render = entity.render;
    if (render && render.meshInstances) {
      for (const mi of render.meshInstances) mi.material = mat;
    }

    this.entity = entity;
  }

  /**
   * Возвращает true, если игрок подобрал гем.
   * @param pickupRadius радиус магнита (рост от апгрейдов)
   */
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
      this.entity.rotate(0, 90 * dt, 0);
    }

    return false;
  }

  destroy(): void {
    this.alive = false;
    this.entity.destroy();
  }
}

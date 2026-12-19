import type * as pc from 'playcanvas';

export interface ZoneConfig {
  startRadius: number;
  endRadius: number;
  /** время до полного сжатия, сек */
  shrinkDuration: number;
  /** урон в секунду, если игрок вне зоны */
  dpsOutside: number;
}

const DEFAULT_CONFIG: ZoneConfig = {
  startRadius: 32,
  endRadius: 6,
  shrinkDuration: 8 * 60,
  dpsOutside: 7,
};

/**
 * Сужающийся круг (PUBG-style). Игрок вне круга получает постоянный урон.
 * Визуализация — на миникарте + DOM warning + vignette.
 * В 3D-сцене стену намеренно не рисуем (полупрозрачные большие меши дают артефакты).
 */
export class Zone {
  cfg: ZoneConfig;
  private elapsed = 0;
  private radius: number;

  constructor(_app: pc.Application, cfg: Partial<ZoneConfig> = {}) {
    this.cfg = { ...DEFAULT_CONFIG, ...cfg };
    this.radius = this.cfg.startRadius;
  }

  update(dt: number): void {
    this.elapsed += dt;

    const t = Math.min(1, this.elapsed / this.cfg.shrinkDuration);
    this.radius = this.cfg.startRadius - (this.cfg.startRadius - this.cfg.endRadius) * t;
  }

  getRadius(): number {
    return this.radius;
  }

  /** Расстояние от точки до края (положительное = внутри, отрицательное = снаружи). */
  distanceToEdge(pos: pc.Vec3): number {
    const d = Math.hypot(pos.x, pos.z);
    return this.radius - d;
  }

  isOutside(pos: pc.Vec3): boolean {
    return this.distanceToEdge(pos) < 0;
  }

  /** Урон вне зоны за указанный промежуток. */
  damagePerStep(pos: pc.Vec3, dt: number): number {
    if (!this.isOutside(pos)) return 0;
    return this.cfg.dpsOutside * dt;
  }

  reset(): void {
    this.elapsed = 0;
    this.radius = this.cfg.startRadius;
  }
}

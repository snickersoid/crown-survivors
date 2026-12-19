import * as pc from 'playcanvas';
import { Enemy, type EnemyType } from '../entities/enemy';
import type { Zone } from './zone';
import type { ModelStore, ModelKey } from '../assets/models';
import type { Obstacle } from '../environment/scenery';

const SPAWN_RADIUS_MIN = 14;
const SPAWN_RADIUS_MAX = 22;

/** Детерминированный PRNG (mulberry32): один сид → одна последовательность.
 *  Нужен, чтобы в Королевской битве все игроки видели один и тот же состав
 *  скелетонов (тип/модель/размер/оттенок), а не случайный у каждого. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Спавнит врагов кольцом вокруг героя.
 * Типы появляются с задержкой:
 *   0:00+ regular
 *   0:45+ scout
 *   1:45+ brute
 * Темп ускоряется со временем, в духе survivors-like.
 */
// KayKit skeleton characters, upgraded visuals. The char glbs ship WITHOUT
// animations (0 clips) but share the exact Rig_Medium joint names with the
// animation containers, so we pour `anim-move` (Running_A / Walking_A) onto the
// instantiated skeleton — DefaultAnimBinder binds the tracks by bone name.
// (The earlier "enemies vanished" bug was NOT a bind failure — it was scale: a
// human-metre KayKit char at the fox's ×0.015 scale renders ~2 cm tall. Fixed
// by passing the KayKit-appropriate scale below.)
// Each enemy type draws from a POOL of KayKit skeletons for visual variety —
// warriors, minions, rogues, mages, golems all share the Rig_Medium joint names
// (golem is Rig_Large but same names, so poured move anims still bind).
const TYPE_TO_SKELETON: Record<EnemyType, ModelKey[]> = {
  regular: ['skel-warrior', 'skel-minion', 'skel-rogue', 'char-barbarian', 'skel2-minion', 'skel2-warrior'],
  scout: ['skel-minion', 'skel-mage', 'char-rogue', 'necromancer', 'skel2-mage', 'skel2-minion'],
  brute: ['skel-golem', 'necromancer', 'char-barbarian', 'skel2-warrior'],
};
// Per-skeleton scale, normalised to a natural on-screen height from each model's
// real bbox (warrior/minion ~2.2, mage ~2.6, rogue ~3.3, golem ~4.2 units tall).
// Масштаб подобран так, чтобы экранная высота у всех была ~2.3-2.5 (герой ~2.9),
// т.е. враги немного ниже героя, но одного порядка. Разброс размеров — небольшой.
const SKELETON_SCALE: Record<string, number> = {
  'skel-warrior': 1.05,
  'skel-minion': 1.02,
  'skel-mage': 0.90,
  'skel-rogue': 0.70,
  'skel-golem': 0.58,
  'char-barbarian': 0.95,
  'char-mage': 0.90,
  'char-rogue': 0.92,
  'necromancer': 0.95,
  'skel2-warrior': 1.0, 'skel2-mage': 0.95, 'skel2-minion': 0.9,
};
// Fallback to the old pre-animated fox/primitive models if a KayKit skeleton
// (or its anim container) failed to load — never leave the arena empty.
const TYPE_TO_FALLBACK: Record<EnemyType, ModelKey> = {
  regular: 'enemy-regular',
  scout: 'enemy-scout',
  brute: 'enemy-brute',
};

export class EnemySpawner {
  private app: pc.Application;
  private zone: Zone | null;
  private models: ModelStore | null;
  private obstacles: Obstacle[] = [];
  private elapsed = 0;
  private accumulator = 0;
  // Общий сид матча (Королевская битва). shared=false → обычный случайный спавн.
  private seed = 0;
  private shared = false;
  private spawnIndex = 0;

  baseInterval = 2.0;
  minInterval = 0.5;
  baseBurst = 1;
  maxBurst = 3;
  maxAlive = 22;

  /** callback при появлении врага (для телеграф-кольца). */
  onSpawn?: (pos: pc.Vec3) => void;

  constructor(app: pc.Application, zone?: Zone, models?: ModelStore) {
    this.app = app;
    this.zone = zone ?? null;
    this.models = models ?? null;
  }

  setObstacles(obstacles: Obstacle[]): void {
    this.obstacles = obstacles;
  }

  /** Королевская битва: включить общий детерминированный спавн по сиду матча.
   *  Один и тот же seed у всех клиентов → одинаковый состав скелетонов
   *  (тип/модель/размер/элита/оттенок). seed<=0 — обычный случайный спавн. */
  setSharedSeed(seed: number): void {
    this.seed = (seed | 0) >>> 0;
    this.shared = !!seed && seed > 0;
    this.spawnIndex = 0;
  }

  update(dt: number, heroPos: pc.Vec3, enemies: Enemy[]): void {
    this.elapsed += dt;
    this.accumulator += dt;

    const minutes = this.elapsed / 60;
    const interval = Math.max(this.minInterval, this.baseInterval - minutes * 0.5);
    const burst = Math.min(this.maxBurst, this.baseBurst + Math.floor(minutes * 0.6));

    while (this.accumulator >= interval) {
      this.accumulator -= interval;
      for (let i = 0; i < burst; i++) {
        if (this.shared) {
          // Слот в общем графике учитываем ВСЕГДА (индекс = «имя» скелетона у
          // всех клиентов), даже если локально уже переполнено — тогда просто
          // не спавним его тут. Так состав остаётся согласованным между игроками.
          const idx = this.spawnIndex++;
          if (enemies.length >= this.maxAlive) continue;
          const rng = mulberry32((this.seed ^ Math.imul(idx + 1, 0x9e3779b1)) >>> 0);
          this.spawnOne(heroPos, enemies, minutes, rng);
        } else {
          if (enemies.length >= this.maxAlive) { this.accumulator = 0; break; }
          this.spawnOne(heroPos, enemies, minutes, Math.random);
        }
      }
    }
  }

  /** Один скелетон. Все «случайные» решения берутся из rnd() в фиксированном
   *  порядке и количестве (7 вызовов) — в общем режиме это гарантирует, что
   *  скелетон #idx одинаков у всех клиентов. */
  private spawnOne(heroPos: pc.Vec3, enemies: Enemy[], minutes: number, rnd: () => number): void {
    const angle = rnd() * Math.PI * 2;

    let radius = SPAWN_RADIUS_MIN + rnd() * (SPAWN_RADIUS_MAX - SPAWN_RADIUS_MIN);
    if (this.zone) {
      const zoneR = this.zone.getRadius();
      const cap = Math.max(4, zoneR - 1.5);
      if (radius > cap) radius = cap;
    }

    const pos = new pc.Vec3(
      heroPos.x + Math.cos(angle) * radius,
      0,
      heroPos.z + Math.sin(angle) * radius,
    );
    if (this.zone) this.clampInsideZone(pos);

    const type = this.pickType(minutes, rnd);
    const hpMul = 1 + minutes * 0.18;
    const speedMul = 1 + Math.min(0.5, minutes * 0.08);
    // Prefer a random KayKit skeleton from the type's pool (mesh + poured move
    // anims); fall back to the old self-animated model if it didn't load.
    const pool = TYPE_TO_SKELETON[type];
    const skelKey = pool[Math.floor(rnd() * pool.length)]!;
    // Разброс размеров: кто-то крупнее, кто-то мельче (крупные чуть живучее/жирнее по XP).
    const sizeVar = 0.92 + rnd() * 0.2; // 0.92..1.12 — небольшой разброс
    // Все rnd() вызываются безусловно (fixed draw-count), даже если модель не
    // загрузилась — иначе последовательность разъедется между клиентами.
    const eliteRoll = rnd() < 0.06; // ~6% — элита
    const tintIndex = Math.floor(rnd() * 8);
    const eAnim: ModelKey[] = (skelKey.startsWith('adv') || skelKey.startsWith('skel2') || skelKey === 'necromancer') ? ['adv-move', 'adv-melee'] : ['anim-move', 'anim-melee'];
    let model = this.models?.instantiate(skelKey, eAnim) ?? null;
    let modelScale: number | undefined;
    if (model) {
      modelScale = (SKELETON_SCALE[skelKey] ?? 0.9) * sizeVar;
    } else {
      model = this.models?.instantiate(TYPE_TO_FALLBACK[type]) ?? null;
    }
    // ~6% — элита: чуть крупнее, светится, живучее (не гигант).
    const elite = !!model && eliteRoll;
    if (elite && modelScale) modelScale *= 1.25;
    // Меч в руку у воинов/разбойников.
    const weapon = (model && (skelKey === 'skel-warrior' || skelKey === 'skel-rogue' || skelKey === 'char-barbarian'))
      ? (this.models?.instantiate('sword-enemy')?.entity ?? null)
      : null;
    enemies.push(
      new Enemy(this.app, pos, type, {
        hpMultiplier: hpMul * (0.7 + sizeVar * 0.4) * (elite ? 3 : 1),
        speedMultiplier: speedMul / (0.85 + sizeVar * 0.2) / (elite ? 1.3 : 1),
        model,
        modelScale,
        obstacles: this.obstacles,
        elite,
        weapon,
        tintIndex,
      }),
    );
    this.onSpawn?.(pos);
  }

  /** Создать врага по данным сервера (авторитетный MP): позиция/тип/элита/размер заданы;
   *  локальный RNG/спавн не используется, движение задаёт сервер (интерполяция в game.ts). */
  spawnServerEnemy(type: EnemyType, pos: pc.Vec3, elite: boolean, sizeVar: number, tintIndex: number): Enemy {
    const pool = TYPE_TO_SKELETON[type];
    const skelKey = pool[Math.floor(Math.random() * pool.length)]!;
    const eAnim: ModelKey[] = (skelKey.startsWith('adv') || skelKey.startsWith('skel2') || skelKey === 'necromancer') ? ['adv-move', 'adv-melee'] : ['anim-move', 'anim-melee'];
    let model = this.models?.instantiate(skelKey, eAnim) ?? null;
    let modelScale: number | undefined;
    if (model) modelScale = (SKELETON_SCALE[skelKey] ?? 0.9) * sizeVar;
    else model = this.models?.instantiate(TYPE_TO_FALLBACK[type]) ?? null;
    if (elite && modelScale) modelScale *= 1.25;
    const weapon = (model && (skelKey === 'skel-warrior' || skelKey === 'skel-rogue' || skelKey === 'char-barbarian'))
      ? (this.models?.instantiate('sword-enemy')?.entity ?? null) : null;
    return new Enemy(this.app, pos, type, {
      hpMultiplier: 1, speedMultiplier: 0, model, modelScale,
      obstacles: this.obstacles, elite: !!elite, weapon, tintIndex,
    });
  }

  private clampInsideZone(pos: pc.Vec3): void {
    if (!this.zone) return;
    const r = this.zone.getRadius() - 0.5;
    const d = Math.hypot(pos.x, pos.z);
    if (d > r && d > 0) {
      const k = r / d;
      pos.x *= k;
      pos.z *= k;
    }
  }

  private pickType(minutes: number, rnd: () => number = Math.random): EnemyType {
    const roll = rnd();
    if (minutes >= 1.75) {
      if (roll < 0.55) return 'regular';
      if (roll < 0.85) return 'scout';
      return 'brute';
    }
    if (minutes >= 0.75) {
      return roll < 0.65 ? 'regular' : 'scout';
    }
    return 'regular';
  }

  reset(): void {
    this.elapsed = 0;
    this.accumulator = 0;
    this.spawnIndex = 0; // сид/shared сохраняем — состав снова с #0
  }

  getElapsed(): number {
    return this.elapsed;
  }
}

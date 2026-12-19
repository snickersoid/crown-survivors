import * as pc from 'playcanvas';
import type { InstantiatedModel } from '../assets/models';
import type { Animator } from '../assets/animator';
import type { Obstacle } from '../environment/scenery';
import { resolveObstacleCollisions } from '../systems/collision';
import { stepAngle, enableShadowsOnTree } from './player';
import { DragonRig } from './dragon-rig';
import { HumanoidRig } from './humanoid-rig';

export type EnemyType = 'regular' | 'scout' | 'brute';

export interface EnemyTypeDef {
  speed: number;
  hp: number;
  damage: number;
  scale: pc.Vec3;
  yOffset: number;
  color: pc.Color;
  shape: 'cone' | 'box' | 'capsule';
  xpValue: number;
  modelScale: number;
  modelYOffset: number;
  /** Поворот модели внутри rotor, чтобы compensate GLB forward axis (deg). */
  modelYawOffset: number;
}

const TYPE_DEFS: Record<EnemyType, EnemyTypeDef> = {
  regular: {
    speed: 2.4,
    hp: 30,
    damage: 10,
    scale: new pc.Vec3(0.7, 1.1, 0.7),
    yOffset: 0.55,
    color: new pc.Color(0.85, 0.25, 0.25),
    shape: 'cone',
    xpValue: 1,
    modelScale: 0.015,
    modelYOffset: 0,
    modelYawOffset: 0,
  },
  scout: {
    speed: 3.8,
    hp: 14,
    damage: 7,
    scale: new pc.Vec3(0.5, 0.9, 0.5),
    yOffset: 0.45,
    color: new pc.Color(1.0, 0.45, 0.7),
    shape: 'capsule',
    xpValue: 1,
    modelScale: 0.012,
    modelYOffset: 0,
    modelYawOffset: 0,
  },
  brute: {
    speed: 1.5,
    hp: 110,
    damage: 22,
    scale: new pc.Vec3(1.1, 1.1, 1.1),
    yOffset: 0.55,
    color: new pc.Color(0.5, 0.1, 0.6),
    shape: 'box',
    xpValue: 4,
    modelScale: 0.7,
    modelYOffset: 0.7,
    modelYawOffset: 0,
  },
};

export function getEnemyTypeDef(type: EnemyType): EnemyTypeDef {
  return TYPE_DEFS[type];
}

export interface EnemyOptions {
  hpMultiplier?: number;
  speedMultiplier?: number;
  model?: InstantiatedModel | null;
  /** Overrides def.modelScale — the fox fallbacks and the KayKit skeletons are
   *  authored at wildly different scales (fox ~×80, KayKit ~human-metre), so the
   *  spawner passes the scale that matches whichever model it actually got. */
  modelScale?: number;
  /** Overrides def.modelYOffset — при нестандартном modelScale ступни модели
   *  надо поднять/опустить, чтобы они стояли на земле (offset ≈ mScale × базовый). */
  modelYOffset?: number;
  obstacles?: Obstacle[];
  /** Элита/босс: крупнее, светится, живучее (масштаб/HP задаёт спавнер). */
  elite?: boolean;
  /** Оружие в руку (KayKit меч) — крепится к костям кисти. */
  weapon?: pc.Entity | null;
  /** Индекс оттенка (0..7). Общий у всех клиентов в Королевской битве,
   *  чтобы скелетон выглядел одинаково. Не задан → случайный. */
  tintIndex?: number;
  /** Родные цвета модели (дракон/ходок, просьба Олега): без оттенка палитры
   *  и без красного элитного свечения/подсветки. */
  naturalColors?: boolean;
  /** Летающий (дракон): парит над землёй и «машет крыльями» (модель без рига —
   *  имитируем взмахи покачиванием корпуса). */
  flying?: boolean;
  /** Дремлет на месте (дракон в логове), пока цель не подойдёт ближе wakeRadius —
   *  тогда «просыпается» и переходит к обычному преследованию/атаке. */
  dormant?: boolean;
  /** Радиус пробуждения из dormant (по умолчанию 13). */
  wakeRadius?: number;
  /** Замах корпусом при атаке даже для ригнутой модели (у которой есть клип ходьбы,
   *  но нет клипа удара) — «Ходок» рубит мечом поверх скелетной ходьбы. */
  procSwing?: boolean;
  /** Локальный поворот оружия в кости кисти (град.), если модель требует довертеть меч. */
  weaponRot?: [number, number, number];
}

const HAND_BONES = ['handslot.r', 'hand.r', 'handslotr', 'hand_r', 'wrist.r'];

function findHandBone(root: pc.Entity): pc.Entity | null {
  const queue: pc.Entity[] = [root];
  while (queue.length > 0) {
    const e = queue.shift()!;
    const n = (e.name ?? '').toLowerCase();
    if (HAND_BONES.includes(n)) return e;
    if (n.includes('hand') && n.includes('r') && !n.includes('left')) return e;
    for (const c of e.children) if (c instanceof pc.Entity) queue.push(c);
  }
  return null;
}

const MOVE_ANIM_PRIORITY = ['running_a', 'walking_a', 'running_b', 'walking_c', 'run', 'walk', 'walking', 'survey'];
const ATTACK_ANIM_HINTS = ['attack', 'chop', 'slice', 'stab', 'swing', 'melee'];
function pickAttackAnim(names: string[]): string | null {
  for (const h of ATTACK_ANIM_HINTS) { const f = names.find((n) => n.toLowerCase().includes(h)); if (f) return f; }
  return null;
}

// Палитра оттенков для скелетов — каждый враг красится случайно, чтобы толпа
// выглядела разнообразно (костяные, замшелые, пепельные, ржавые, проклятые…).
// Естественные, близкие оттенки (кость/пепел/песок) — различия небольшие,
// чтобы толпа выглядела живо, но без «радуги».
const ENEMY_TINTS: pc.Color[] = [
  new pc.Color(0.92, 0.90, 0.82), // светлая кость
  new pc.Color(0.86, 0.83, 0.73), // старая кость / тан
  new pc.Color(0.82, 0.83, 0.79), // пепельно-серый
  new pc.Color(0.88, 0.82, 0.72), // песочный
  new pc.Color(0.80, 0.82, 0.76), // бледный мох-серый
  new pc.Color(0.84, 0.80, 0.75), // пыльный
  new pc.Color(0.78, 0.79, 0.82), // холодный серый
  new pc.Color(0.90, 0.86, 0.80), // светло-бежевый
];

function pickAnim(names: string[], priority: string[]): string | null {
  for (const p of priority) {
    const found = names.find((n) => n.toLowerCase() === p);
    if (found) return found;
  }
  return null;
}

/**
 * Враг с типизацией. AI: бежит к целевой позиции (герою) по плоскости XZ.
 * Если в opts.model передана инстанцированная 3D-модель — отображаем её.
 * Иначе fallback: примитивный mesh (cone/capsule/box).
 */
export class Enemy {
  readonly entity: pc.Entity;
  readonly type: EnemyType;
  readonly xpValue: number;
  speed: number;
  hp: number;
  damage: number;
  alive = true;
  private hitFlashUntil = 0;
  private materials: pc.StandardMaterial[] = [];
  private originalEmissive: { r: number; g: number; b: number }[] = [];
  private flashing = false;
  private animator: Animator | null = null;
  private moveAnimName: string | null = null;
  private attackAnimName: string | null = null;
  private attackT = 0;
  private attackCd = 0;
  private modelChild: pc.Entity | null = null;
  private modelRotor: pc.Entity | null = null;
  private modelYOffset = 0;
  private modelYawOffset = 0;
  private modelInitialRot: pc.Quat | null = null;
  private currentYaw = 0;
  private rotationSpeed = 720;
  private obstacles: Obstacle[] = [];
  readonly collisionRadius = 0.6;
  private knockVx = 0;
  private knockVz = 0;
  readonly elite: boolean;
  readonly maxHp: number;
  private mScale = 1;
  private spawnT = 0;
  private readonly spawnDur = 0.35;
  private deathT = -1;
  private flying = false;
  // «Ходок»: модель без клипов анимации (Meshy-меш, напр. frost-guardian) — риг
  // отсутствует, поэтому «ходьбу»/удар мечом имитируем процедурно на уровне
  // корпуса (покачивание при шаге + замах телом), как у бескостного дракона.
  private walker = false;
  private naturalColors = false;
  private procSwing = false;                    // рубит мечом корпусом поверх скелетной анимации
  private swordRig: HumanoidRig | null = null;  // «Ходок»: замах/удар РУКОЙ с мечом (не всем корпусом)
  private gaitT = Math.random() * Math.PI * 2; // фаза шага (bob/sway)
  private swingT = 0;                            // фаза удара мечом (сек, убывает)
  private readonly swingDur = 0.5;
  private dragonRig: DragonRig | null = null;
  private flyT = 0;
  private jumpCd = 2 + Math.random() * 2; // таймер до следующего прыжка-пикирования
  private jumpT = 0;                       // фаза активного прыжка (сек, убывает)
  private readonly jumpDur = 0.75;
  private hopT = 0;                         // таймер до следующего наземного подскока (арена)
  private readonly hopDur = 0.62;           // пауза между подскоками на обеих лапах
  private airborne = false;                // сейчас в воздухе (true) или ходит по земле (false)
  private stateT = 2.5 + Math.random() * 2.5; // таймер до смены состояния земля<->воздух
  private airLevel = 0;                     // сглаженная высота: 0 — на земле, 1 — в воздухе
  private grounded = false;                  // держать на 4 лапах (не взлетать) — арена 1×1
  private halted = false;                    // стоять на месте (набор жара / извержение огнём)
  private flyover = false;                    // пролёт высоко над героем (интро/анти-затык)
  private flyPasses = 0;                      // сколько заходов прямо над героем сделал
  private flyOverhead = false;               // сейчас прямо над героем (детектор захода)
  private flyHasWp = false;                   // есть ли активная путевая точка пролёта
  private flyWpX = 0; private flyWpZ = 0;    // путевая точка за спиной героя (летит «сквозь»)
  private hoverH = 0;                         // текущая высота модели над землёй (для тени)
  private dormant = false;                   // дремлет в логове, пока герой не подойдёт
  private wakeRadius = 13;                    // на какой дистанции просыпается
  private breathVulnUntil = 0;               // окно уязвимости во время замаха огнём (now-время)
  private static readonly BREATH_VULN_MULT = 3; // во сколько раз больше урона получает на замахе

  /** Летающий ли враг (дракон) — читает игровой цикл для огненного дыхания. */
  get isFlying(): boolean { return this.flying; }

  /** Держать дракона на 4 лапах (не взлетать) — арена 1×1: гоняется по земле. */
  setGrounded(on: boolean): void { this.grounded = on; if (on) this.airborne = false; }

  /** Остановить на месте (набор жара / извержение) — гоняться перестаёт, но целится в героя. */
  setHalt(on: boolean): void { this.halted = on; }

  /** Пролёт над героем: высоко взлетает и заходит над ним (интро после пробуждения /
   *  анти-затык). Игнорирует препятствия и не пикирует — просто скользит тенью. */
  setFlyover(on: boolean): void {
    this.flyover = on;
    if (on) {
      this.grounded = false; this.airborne = true; this.halted = false;
      this.flyPasses = 0; this.flyOverhead = false; this.flyHasWp = false;
      this.jumpT = 0; this.jumpCd = 999;
    }
  }

  /** Сколько раз уже прошёл прямо над героем в текущем пролёте. */
  get flyoverPasses(): number { return this.flyPasses; }

  /** Текущая высота модели над землёй (тень-блоб + гейт контактного урона). */
  get flyAltitude(): number { return this.hoverH; }

  /** Дремлет ли ещё в логове (не преследует, не дышит огнём). */
  get isDormant(): boolean { return this.dormant; }

  /** Замах перед извержением: головы запрокидываются назад + окно уязвимости. */
  chargeBreath(dur: number, now: number): void {
    this.dragonRig?.triggerCharge(dur);
    this.breathVulnUntil = now + dur;
    this.setBreathGlow(true);
  }

  /** Извержение: головы выбрасываются вперёд веером, уязвимость снимается. */
  eruptBreath(dur = 0.5): void {
    this.dragonRig?.triggerBreath(dur);
    this.breathVulnUntil = 0;
    this.setBreathGlow(false);
  }

  /** Уязвим ли сейчас (набирает жар для огня) — читает игровой цикл для FX. */
  isBreathVulnerable(now: number): boolean {
    return this.breathVulnUntil > 0 && now < this.breathVulnUntil;
  }

  /** Импульс отбрасывания (при ударе героя). */
  applyKnockback(nx: number, nz: number, force: number): void {
    this.knockVx += nx * force;
    this.knockVz += nz * force;
  }

  /** Запустить анимацию смерти (оседание + сжатие). */
  beginDeath(): void {
    this.deathT = 0;
  }

  /** Проиграть кадр смерти. @returns true когда закончилось (пора удалять). */
  updateDeath(dt: number): boolean {
    if (this.deathT < 0) return true;
    this.deathT += dt;
    // Дракон (по просьбе Олега): не сжимается, а ПАДАЕТ и обмякает. Гасим высоту
    // зависания, кладём тушу на землю с завалом набок и роняем кости рига в
    // безвольную позу. Дольше обычной смерти, чтобы падение читалось.
    if (this.dragonRig && this.modelChild) {
      const t = Math.min(1, this.deathT / 1.9);
      const ease = t * t * (3 - 2 * t);           // smoothstep — мягкое осёдание
      this.dragonRig.collapse(ease);
      // Опускаем модель на землю (гасим зависание), туша заваливается набок/вперёд.
      const y = this.modelYOffset + (this.hoverH || 0) * (1 - ease);
      this.modelChild.setLocalPosition(0, y, 0);
      const off = new pc.Quat().setFromEulerAngles(ease * 34, 0, ease * 74);  // клюёт вниз + валится набок
      const base = this.modelInitialRot ?? pc.Quat.IDENTITY;
      this.modelChild.setLocalRotation(new pc.Quat().mul2(base, off));
      return t >= 1;
    }
    const t = Math.min(1, this.deathT / 0.45);
    if (this.modelChild) {
      const s = this.mScale * (1 - t);
      this.modelChild.setLocalScale(Math.max(0.0001, s), Math.max(0.0001, s), Math.max(0.0001, s));
    }
    const p = this.entity.getPosition();
    this.entity.setPosition(p.x, p.y - dt * 1.1, p.z);
    return t >= 1;
  }

  constructor(app: pc.Application, position: pc.Vec3, type: EnemyType, opts: EnemyOptions = {}) {
    const def = TYPE_DEFS[type];
    this.type = type;
    this.speed = def.speed * (opts.speedMultiplier ?? 1);
    this.hp = def.hp * (opts.hpMultiplier ?? 1);
    this.maxHp = this.hp;
    this.elite = !!opts.elite;
    this.flying = !!opts.flying;
    this.dormant = !!opts.dormant;
    if (opts.wakeRadius) this.wakeRadius = opts.wakeRadius;
    // В логове дракон стоит на земле (не парит), пока не проснётся.
    if (this.dormant) this.airborne = false;
    this.damage = def.damage;
    this.xpValue = def.xpValue;
    if (opts.obstacles) this.obstacles = opts.obstacles;

    const entity = new pc.Entity(`enemy-${type}`);
    entity.setPosition(position.x, 0, position.z);
    app.root.addChild(entity);
    this.entity = entity;

    this.naturalColors = !!opts.naturalColors;
    if (opts.model) {
      const model = opts.model.entity;
      this.animator = opts.model.animator;
      this.modelChild = model;
      this.modelYOffset = opts.modelYOffset ?? def.modelYOffset;
      this.modelYawOffset = def.modelYawOffset;

      const rotor = new pc.Entity('enemy-rotor');
      this.modelRotor = rotor;
      entity.addChild(rotor);

      const mScale = opts.modelScale ?? def.modelScale;
      this.mScale = mScale;
      model.setLocalScale(mScale * 0.05, mScale * 0.05, mScale * 0.05); // «появление» — вырастает в moveTowards
      model.setLocalPosition(0, this.modelYOffset, 0);
      rotor.addChild(model);
      this.modelInitialRot = model.getLocalRotation().clone();

      // Летающий босс-дракон: пробуем настоящую костную анимацию (крылья/шеи/
      // лапы). Если рига-дракона нет — риг инертен, остаётся корпусная имитация.
      if (this.flying) {
        const rig = new DragonRig(model);
        if (rig.valid) this.dragonRig = rig;
      }

      enableShadowsOnTree(model, false);
      this.collectMaterials(model);

      // Случайный оттенок на клонированные материалы — разнообразие толпы.
      const tint = ENEMY_TINTS[(opts.tintIndex ?? Math.floor(Math.random() * ENEMY_TINTS.length)) % ENEMY_TINTS.length]!;
      if (!opts.naturalColors) for (const m of this.materials) {
        m.diffuse.set(tint.r, tint.g, tint.b);
        m.update();
      }

      // Элита: раскалённое свечение + точечный свет. originalEmissive тоже
      // выставляем в цвет свечения, чтобы flash при ударе не гасил его.
      if (opts.elite && !opts.naturalColors) {
        for (let i = 0; i < this.materials.length; i++) {
          const m = this.materials[i]!;
          m.emissive.set(0.55, 0.22, 0.07);
          m.emissiveIntensity = 0.7;
          m.update();
          this.originalEmissive[i] = { r: 0.55, g: 0.22, b: 0.07 };
        }
        const glow = new pc.Entity('elite-glow');
        glow.addComponent('light', { type: 'point', color: new pc.Color(1, 0.5, 0.2), intensity: 2.2, range: 5, castShadows: false });
        glow.setLocalPosition(0, 1.2, 0);
        entity.addChild(glow);
        // Аура-кольцо (жёлтая точка на земле) под ногами — для летающего дракона убрана
        // по просьбе Олега (не «ездит» с ним по земле), у наземных элиток остаётся.
        if (!this.flying) {
        const aura = new pc.Entity('elite-aura');
        aura.addComponent('render', { type: 'cylinder', castShadows: false });
        aura.setLocalScale(1.7, 0.02, 1.7);
        aura.setLocalPosition(0, 0.06, 0);
        const am = new pc.StandardMaterial();
        am.diffuse = new pc.Color(0, 0, 0);
        am.emissive = new pc.Color(1, 0.5, 0.2);
        am.useLighting = false;
        am.blendType = pc.BLEND_ADDITIVE;
        am.opacity = 0.5;
        am.depthWrite = false;
        am.update();
        const ar = aura.render;
        if (ar?.meshInstances) for (const mi of ar.meshInstances) mi.material = am;
        entity.addChild(aura);
        }
      }

      // Оружие в руку (меч), если передано.
      if (opts.weapon) {
        const bone = findHandBone(model);
        if (bone) {
          bone.addChild(opts.weapon);
          opts.weapon.setLocalPosition(0, 0, 0);
          const wr = opts.weaponRot;
          opts.weapon.setLocalEulerAngles(wr ? wr[0] : 0, wr ? wr[1] : 0, wr ? wr[2] : 0);
        } else {
          opts.weapon.destroy();
        }
      }
      if (opts.procSwing) {
        this.procSwing = true;
        // Ригнутый «Ходок»: замах и удар ведём РУКОЙ с мечом (RightArm), меч вшит в кулак.
        const rig = new HumanoidRig(model);
        if (rig.valid) this.swordRig = rig;
      }

      const animName = pickAnim(opts.model.animations, MOVE_ANIM_PRIORITY) ?? opts.model.animations[0] ?? null;
      this.moveAnimName = animName;
      this.attackAnimName = pickAttackAnim(opts.model.animations);
      // Нет клипов ходьбы и не летающий (frost-guardian и пр. статичные Meshy-меши)
      // → включаем процедурную «ходьбу» корпусом.
      this.walker = !this.flying && !animName;
      if (animName) this.animator.play(animName);
      this.animator.update(0.3 + Math.random() * 0.6);
      model.setLocalPosition(0, this.modelYOffset, 0);
      if (this.modelInitialRot) {
        model.setLocalRotation(this.modelInitialRot);
      }
    } else {
      entity.addComponent('render', { type: def.shape, castShadows: false });
      entity.setLocalScale(def.scale.x, def.scale.y, def.scale.z);
      entity.setLocalPosition(position.x, def.yOffset, position.z);

      const mat = new pc.StandardMaterial();
      mat.diffuse = def.color;
      mat.update();
      const render = entity.render;
      if (render?.meshInstances) {
        for (const mi of render.meshInstances) mi.material = mat;
      }
      this.materials.push(mat);
      this.originalEmissive.push({ r: 0, g: 0, b: 0 });
    }
  }

  /** Замах: проигрываем attack-клип разово, moveTowards вернёт move по таймеру. */
  startAttack(): void {
    if (this.attackCd > 0) return;
    // «Ходок» — процедурный замах мечом (корпусом): и бескостные меши (walker),
    // и ригнутые модели без клипа удара (procSwing) рубят телом поверх ходьбы.
    if (this.walker || this.procSwing) {
      this.attackCd = 1.1;
      this.swingT = this.swingDur;
      if (this.walker) return; // бескостный меш дальше не анимируется
      // ригнутый: даём и клипу удара сыграть, если он вдруг есть
    }
    if (!this.attackAnimName || !this.animator) return;
    this.attackCd = 1.1;
    this.attackT = 0.6;
    this.animator.playOneShot(this.attackAnimName);
  }

  moveTowards(dt: number, target: pc.Vec3): number {
    // Логово: дракон дремлет на месте в жерле пещеры, пока герой далеко. Стоит на
    // земле, крылья сложены, лишь тихо «дышит» ригом и смотрит на вход. Как только
    // герой подходит ближе wakeRadius — просыпается: расправляется, взлетает, атакует.
    if (this.dormant) {
      // Появление модели (рост от нуля), как и у обычных врагов.
      if (this.spawnT < this.spawnDur && this.modelChild) {
        this.spawnT += dt;
        const s = this.mScale * Math.min(1, this.spawnT / this.spawnDur);
        this.modelChild.setLocalScale(s, s, s);
      }
      const p = this.entity.getPosition();
      const ddx = target.x - p.x, ddz = target.z - p.z;
      const dist = Math.hypot(ddx, ddz);
      // Держим на земле, крылья сложены; тихое «дыхание» костей.
      this.flyT += dt;
      if (this.modelChild) {
        this.modelChild.setLocalPosition(0, this.modelYOffset, 0);
        if (this.modelInitialRot) this.modelChild.setLocalRotation(this.modelInitialRot);
      }
      if (this.dragonRig) this.dragonRig.update(dt, false, -1, 0.12);
      else if (this.animator) this.animator.update(dt * 0.5);
      // Медленно поворачивается мордой ко входу (к герою).
      if (dist > 0.01) {
        const targetYaw = Math.atan2(ddx / dist, ddz / dist) * pc.math.RAD_TO_DEG;
        this.currentYaw = stepAngle(this.currentYaw, targetYaw, 60 * dt);
        if (this.modelRotor) this.modelRotor.setLocalEulerAngles(0, this.currentYaw + this.modelYawOffset, 0);
        else this.entity.setEulerAngles(0, this.currentYaw, 0);
      }
      if (dist <= this.wakeRadius) {
        // Пробуждение: расправляет крылья, рывком встаёт. На арене 1×1 остаётся
        // на 4 лапах (grounded) и гоняется по земле; иначе — взлетает и пикирует.
        this.dormant = false;
        this.airborne = !this.grounded;
        this.stateT = 2.5 + Math.random() * 2;
        this.jumpCd = this.grounded ? 999 : 0.8;
        this.dragonRig?.triggerAttack();
      }
      return 0; // на месте, пока спит
    }

    // Отбрасывание: смещаем и гасим импульс до AI-движения (эффект «стаггера»).
    if (this.knockVx !== 0 || this.knockVz !== 0) {
      const p = this.entity.getPosition();
      this.entity.setPosition(p.x + this.knockVx * dt, p.y, p.z + this.knockVz * dt);
      const decay = Math.max(0, 1 - dt * 6);
      this.knockVx *= decay;
      this.knockVz *= decay;
      if (Math.abs(this.knockVx) + Math.abs(this.knockVz) < 0.05) {
        this.knockVx = 0;
        this.knockVz = 0;
      }
    }

    // Появление: модель вырастает от нуля до полного размера.
    if (this.spawnT < this.spawnDur && this.modelChild) {
      this.spawnT += dt;
      const s = this.mScale * Math.min(1, this.spawnT / this.spawnDur);
      this.modelChild.setLocalScale(s, s, s);
    }

    if (this.animator) {
      if (this.attackCd > 0) this.attackCd -= dt;
      if (this.attackT > 0) {
        this.attackT -= dt;
        this.animator.update(dt * 1.5);
        if (this.attackT <= 0 && this.moveAnimName) this.animator.play(this.moveAnimName, true);
      } else {
        this.animator.update(dt);
      }
      if (this.modelChild) {
        this.modelChild.setLocalPosition(0, this.modelYOffset, 0);
        if (this.modelInitialRot) {
          this.modelChild.setLocalRotation(this.modelInitialRot);
        }
      }
    }

    // Дракон: по умолчанию ХОДИТ по земле, а периодически взмахивает крыльями и
    // поднимается в воздух (парит/пикирует), затем садится обратно. Ставим ПОСЛЕ
    // сброса позы аниматором.
    if (this.flying && this.modelChild) {
      this.flyT += dt;

      // Смена состояния земля<->воздух по таймеру. На арене 1×1 (grounded) дракон
      // всегда на 4 лапах — цикл земля/воздух пропускаем. В пролёте — всегда в воздухе.
      if (this.flyover) {
        this.airborne = true;
      } else if (this.grounded) {
        this.airborne = false;
      } else {
        this.stateT -= dt;
        if (this.stateT <= 0) {
          this.airborne = !this.airborne;
          if (this.airborne) {
            this.stateT = 3.5 + Math.random() * 3.5;     // сколько побудет в воздухе
            this.jumpCd = 1.0 + Math.random() * 1.5;     // вскоре после взлёта — пикирование
            this.jumpT = this.jumpDur;                   // отталкивается лапами и прыгает при взлёте с земли
            this.dragonRig?.triggerAttack();             // рывок телом при отрыве от земли
          } else {
            this.stateT = 3 + Math.random() * 3;          // сколько походит по земле
            this.jumpT = 0;                               // на земле не пикирует
          }
        }
      }
      // Плавный набор/сброс высоты (взлёт живее, посадка мягче).
      const airTarget = this.airborne ? 1 : 0;
      const airRate = this.airborne ? 1.7 : 1.2;
      this.airLevel += (airTarget - this.airLevel) * Math.min(1, dt * airRate);

      // Прыжок-пикирование ТОЛЬКО в воздухе (когда уже поднялся достаточно высоко).
      let jumpArc = 0, jumpPitch = 0, jumpPhase = -1;
      if (this.airborne && !this.flyover && this.airLevel > 0.6) {
        this.jumpCd -= dt;
        if (this.jumpCd <= 0 && this.jumpT <= 0) {
          this.jumpT = this.jumpDur; this.jumpCd = 3.2 + Math.random() * 2.2;
          this.dragonRig?.triggerAttack();             // выпад головами при пикировании
        }
      }
      // Наземный подскок (арена, «атака»): дракон НЕ шагает, а прыгает на обеих лапах —
      // приседает (сгибаются колени), отталкивается и подпрыгивает к герою. Ступни при
      // этом стоят ровно; между подскоками — короткая пауза. Использует ту же механику
      // прыжка (jumpT → присед/разгибание лап в риге + дуга + рывок к цели).
      if (this.grounded && !this.flyover && !this.halted && this.jumpT <= 0) {
        const gp = this.entity.getPosition();
        const movingG = Math.hypot(target.x - gp.x, target.z - gp.z) > 1.4;
        if (movingG) {
          this.hopT -= dt;
          if (this.hopT <= 0) { this.hopT = this.hopDur; this.jumpT = this.jumpDur; }
        } else { this.hopT = 0; }
      }
      if (this.jumpT > 0) {
        this.jumpT -= dt;
        const jp = 1 - Math.max(0, this.jumpT) / this.jumpDur; // 0→1 по ходу прыжка
        jumpPhase = jp;                                        // фаза прыжка для рига (толчок лапами)
        // Наземный подскок пониже воздушного пикирования (это «подпрыгивание», а не пике).
        const arcH = this.grounded ? 1.7 : 3.5;
        jumpArc = Math.sin(jp * Math.PI) * arcH;               // взлёт-падение дугой
        jumpPitch = -Math.sin(jp * Math.PI * 2) * (this.grounded ? 12 : 22); // клевок вниз при пикировании
        // Горизонтальный рывок в прыжке: отталкивается лапами и сигает вперёд к цели.
        const pj = this.entity.getPosition();
        const hx = target.x - pj.x, hz = target.z - pj.z;
        const hl = Math.hypot(hx, hz);
        if (hl > 0.01) {
          const lunge = Math.sin(jp * Math.PI) * this.speed * 1.6 * dt;
          this.entity.setPosition(pj.x + (hx / hl) * lunge, pj.y, pj.z + (hz / hl) * lunge);
        }
      }

      const beat = this.flyT * 5.2;                     // частота взмахов
      const flap = Math.sin(beat);
      // Высота: airLevel*высота парения; на земле — лёгкое покачивание при ходьбе.
      // В пролёте дракон уходит существенно выше — тень хорошо видна на земле.
      const airH = this.flyover ? 16 : 4.5;
      const bob = Math.sin(this.flyT * (this.airborne ? 1.5 : 2.6)) * (0.12 + this.airLevel * 0.4);
      // jumpArc даём независимо от airLevel — «выпрыгивает» с земли вверх при толчке лапами.
      // Подброс корпуса в такт крыльям: с ригом — из его фазы (тело идёт вверх на
      // мощном downstroke), на земле — лёгкий «вздох» корпусом при угрожающих взмахах.
      const liftSig = this.dragonRig ? this.dragonRig.bodyLift : flap;
      const liftH = this.dragonRig ? liftSig * (0.3 * this.airLevel + 0.1 * (1 - this.airLevel)) : (flap * 0.3) * this.airLevel;
      const hover = this.airLevel * airH + bob + liftH + jumpArc;
      this.hoverH = hover;
      this.modelChild.setLocalPosition(0, this.modelYOffset + hover, 0);

      // Сила взмаха крыльев: на земле почти сложены, при взлёте — мощный мах,
      // в устойчивом полёте — ровные взмахи.
      const rising = this.airborne && this.airLevel < 0.98;
      const flapPower = 0.22 + this.airLevel * 0.85 + (rising ? 0.6 : 0);

      // Летит ли сейчас (высокий пролёт или устойчивый воздух) — тогда задние лапы
      // ПОЛНОСТЬЮ выпрямлены в коленях (по просьбе Олега) и вытянуты назад, корпус
      // держим горизонтально. На земле в погоне — крылья сложены.
      const flyingNow = this.flyover || (this.airborne && this.airLevel > 0.5);
      const groundChase = !this.airborne && this.airLevel < 0.2;
      const legExtend = flyingNow ? 1 : 0;   // в полёте лапы распрямлены (не поджаты)
      const wingFold = groundChase ? 1 : 0;

      // Костный риг: настоящие взмахи крыльев/шеи/лапы. На земле (арена) дракон НЕ
      // шагает — только подскоки на обеих лапах (см. hop-логику выше), поэтому шаг
      // ногами гасим; ступни стоят ровно между прыжками. В полёте — лапы выпрямлены.
      const dpos = this.entity.getPosition();
      const movingNow = !this.halted && Math.hypot(target.x - dpos.x, target.z - dpos.z) > 0.5;
      const walkLegs = movingNow && !flyingNow && !this.grounded;
      if (this.dragonRig) this.dragonRig.update(dt, walkLegs, jumpPhase, flapPower, 0, wingFold, legExtend);
      // Крен/тангаж корпуса гасим у земли (крылья сложены), нарастает с высотой.
      // В высоком пролёте корпус держим строго горизонтально (без качки) — дракон
      // ровно скользит над героем, а не рыскает.
      const corp = this.flyover ? 0 : (this.dragonRig ? 0.5 : 1) * (0.25 + this.airLevel * 0.75);
      const pitch = (this.dragonRig ? -liftSig : flap) * 5 * corp + jumpPitch * this.airLevel * (this.flyover ? 0 : 1); // клевок носом в такт + при пикировании
      const roll = Math.cos(beat) * 9 * corp;                    // крен «крыльев»
      const off = new pc.Quat().setFromEulerAngles(pitch, 0, roll);
      const base = this.modelInitialRot ?? pc.Quat.IDENTITY;
      this.modelChild.setLocalRotation(new pc.Quat().mul2(base, off));
    }

    const pos = this.entity.getPosition();
    // Пролёт над героем (интро после пробуждения / анти-затык): летит высоко «сквозь»
    // героя к дальней путевой точке за его спиной, засчитывая каждый заход. Так тень
    // скользит по земле над героем, а сам дракон не стопорится об цель/препятствия.
    let tgtX = target.x, tgtZ = target.z;
    if (this.flyover) {
      const dh = Math.hypot(target.x - pos.x, target.z - pos.z);
      if (dh < 3 && !this.flyOverhead) { this.flyOverhead = true; this.flyPasses++; }
      else if (dh > 6) this.flyOverhead = false;
      // Нет путевой точки или достигли её — назначаем новую за спиной героя (заход).
      if (!this.flyHasWp || Math.hypot(this.flyWpX - pos.x, this.flyWpZ - pos.z) < 4) {
        const a = Math.atan2(target.x - pos.x, target.z - pos.z);
        this.flyWpX = target.x + Math.sin(a) * 22;
        this.flyWpZ = target.z + Math.cos(a) * 22;
        this.flyHasWp = true;
      }
      tgtX = this.flyWpX; tgtZ = this.flyWpZ;
    }
    const dx = tgtX - pos.x;
    const dz = tgtZ - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return 0;

    const nx = dx / dist;
    const nz = dz / dist;
    // Набор жара / извержение: стоит на месте, но продолжает разворачиваться к герою.
    // В пролёте — на повышенной скорости мощным заходом.
    const spd = this.flyover ? this.speed * 1.5 : this.speed;
    const step = this.halted ? 0 : Math.min(spd * dt, dist);
    const newX = pos.x + nx * step;
    const newZ = pos.z + nz * step;
    if (this.obstacles.length > 0 && !this.flyover) {
      const tmp = new pc.Vec3(newX, 0, newZ);
      resolveObstacleCollisions(tmp, this.collisionRadius, this.obstacles);
      this.entity.setPosition(tmp.x, 0, tmp.z);
    } else {
      this.entity.setPosition(newX, 0, newZ);
    }

    const targetYaw = Math.atan2(nx, nz) * pc.math.RAD_TO_DEG;
    this.currentYaw = stepAngle(this.currentYaw, targetYaw, this.rotationSpeed * dt);

    if (this.modelRotor) {
      this.modelRotor.setLocalEulerAngles(0, this.currentYaw + this.modelYawOffset, 0);
    } else {
      this.entity.setEulerAngles(0, this.currentYaw, 0);
    }

    // «Ходок» (модель без рига): процедурная ходьба корпусом + замах мечом.
    // Аниматор выше сбросил позу модели в bind — накладываем поверх неё.
    if ((this.walker || this.procSwing) && this.modelChild) {
      const moving = step > 0.0005 && !this.halted;
      // Корпусная «ходьба» (bob/sway/lean) — только для бескостных мешей (walker).
      // У ригнутого «Ходока» ноги уже шагают скелетным клипом, поэтому корпус не
      // качаем (иначе двойной подскок) — оставляем только замах мечом.
      const gait = this.walker;
      // Фаза шага бежит быстрее при движении (частота = темп шагов), при стойке —
      // медленное «дыхание». Вертикальный подскок вдвое чаще шага (два касания/цикл).
      this.gaitT += (moving ? 8.5 : 1.6) * dt;
      const amp = (gait && moving) ? 1 : 0;
      const bob = Math.abs(Math.sin(this.gaitT)) * 0.12 * amp;          // подпрыгивание корпуса при шаге
      const sway = gait ? Math.sin(this.gaitT) * (moving ? 6.5 : 0) : 0; // перенос веса вправо/влево (крен)
      const lean = (gait && moving) ? 7 : 0;                            // наклон вперёд при ходьбе
      const breathe = (gait && !moving) ? Math.sin(this.gaitT * 0.9) * 0.02 : 0; // лёгкое дыхание на месте

      // Замах мечом: «Ходок» вскидывает РУКУ с мечом над головой и рубит героя вниз-вперёд
      // (swordRig — оверлей кости RightArm поверх скелетной ходьбы). Корпус лишь слегка
      // приседает и разворачивается в боевую стойку; у бескостных мешей (нет рига) —
      // fallback на прежний рубящий наклон всем корпусом.
      let swingPitch = 0;  // fallback-наклон корпусом (только если рига руки нет)
      let swingPhase = -1; // фаза удара рукой (0..1), −1 = не бьёт
      let stanceDip = 0;   // приседание в боевую стойку
      let stanceRoll = 0;  // разворот корпуса в стойку
      if (this.swingT > 0) {
        this.swingT -= dt;
        const p = 1 - Math.max(0, this.swingT) / this.swingDur; // 0→1 по ходу удара
        swingPhase = p;
        const stance = Math.sin(p * Math.PI);                  // 0→1→0 — плавный вход/выход из стойки
        stanceDip = -0.2 * stance;                             // присел, встал в стойку
        stanceRoll = 12 * stance;                              // корпус в боевой разворот
        if (!this.swordRig) {
          // Нет рига руки — рубим всем корпусом (как раньше).
          if (p < 0.3) swingPitch = -(p / 0.3) * 26;
          else { const q = (p - 0.3) / 0.7; swingPitch = -26 + Math.sin(q * Math.PI * 0.5) * 84; }
        }
      }

      this.modelChild.setLocalPosition(0, this.modelYOffset + bob + breathe + stanceDip, 0);
      const off = new pc.Quat().setFromEulerAngles(lean + swingPitch, 0, sway + stanceRoll);
      const base = this.modelInitialRot ?? pc.Quat.IDENTITY;
      this.modelChild.setLocalRotation(new pc.Quat().mul2(base, off));
      // Оверлей руки с мечом ПОВЕРХ позы клипа/корпуса (после сброса корпуса аниматором).
      if (this.swordRig && swingPhase >= 0) this.swordRig.swingSword(swingPhase);
    }

    return dist - step;
  }

  takeDamage(amount: number, now: number): void {
    if (!this.alive) return;
    // На замахе перед огнём дракон уязвим — получает кратно больше урона.
    if (this.breathVulnUntil > 0 && now < this.breathVulnUntil) amount *= Enemy.BREATH_VULN_MULT;
    this.hp -= amount;
    this.hitFlashUntil = now + 0.08;
    this.setFlash(true);
    if (this.hp <= 0) {
      this.alive = false;
    }
  }

  updateVisual(now: number): void {
    if (this.flashing && this.hitFlashUntil > 0 && now > this.hitFlashUntil) {
      this.hitFlashUntil = 0;
      this.setFlash(false);
    }
  }

  destroy(): void {
    this.entity.destroy();
    // Освобождаем клоны материалов (иначе утечка GPU-памяти при churn врагов -> WEBGL_CONTEXT_LOST).
    for (const m of this.materials) { try { m.destroy(); } catch { /* */ } }
    this.materials.length = 0;
    this.alive = false;
  }

  /**
   * Клонирует материалы per-instance, чтобы tinting/flash одной лисы не задевал других
   * (instantiateRenderEntity по умолчанию шарит материалы между instances).
   */
  private collectMaterials(root: pc.Entity): void {
    root.findComponents('render').forEach((c) => {
      const render = c as pc.RenderComponent;
      if (!render.meshInstances) return;
      for (const mi of render.meshInstances) {
        const original = mi.material as pc.StandardMaterial | null;
        if (!original) continue;
        const cloned = original.clone();
        mi.material = cloned;
        this.materials.push(cloned);
        this.originalEmissive.push({ r: cloned.emissive.r, g: cloned.emissive.g, b: cloned.emissive.b });
      }
    });
  }

  private setFlash(on: boolean): void {
    this.flashing = on;
    for (let i = 0; i < this.materials.length; i++) {
      const m = this.materials[i]!;
      if (on) {
        m.emissive.set(0.7, 0.5, 0.5);
      } else {
        const orig = this.originalEmissive[i] ?? { r: 0, g: 0, b: 0 };
        m.emissive.set(orig.r, orig.g, orig.b);
      }
      m.update();
    }
  }

  /** Телеграф замаха: раскаляется добела-оранжевым (виден набор жара + уязвимость).
   *  Меняем и originalEmissive, чтобы flash при попадании не сбрасывал накал. */
  private glowBaseline: { r: number; g: number; b: number }[] | null = null;
  private setBreathGlow(on: boolean): void {
    if (on) {
      if (!this.glowBaseline) this.glowBaseline = this.originalEmissive.map((e) => ({ ...e }));
      for (let i = 0; i < this.materials.length; i++) {
        const m = this.materials[i]!;
        m.emissive.set(1.0, 0.5, 0.12);
        m.emissiveIntensity = 1.8;
        m.update();
        this.originalEmissive[i] = { r: 1.0, g: 0.5, b: 0.12 };
      }
    } else if (this.glowBaseline) {
      for (let i = 0; i < this.materials.length; i++) {
        const m = this.materials[i]!;
        const b = this.glowBaseline[i] ?? { r: 0, g: 0, b: 0 };
        m.emissive.set(b.r, b.g, b.b);
        m.emissiveIntensity = this.naturalColors ? 1 : 0.7; // возвращаем штатное свечение
        m.update();
        this.originalEmissive[i] = { ...b };
      }
      this.glowBaseline = null;
    }
  }
}

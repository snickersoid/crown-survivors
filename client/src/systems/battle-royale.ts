import * as pc from 'playcanvas';
import type { CombatTarget } from './combat';
import type { Zone } from './zone';
import type { ModelStore, ModelKey } from '../assets/models';
import type { Animator } from '../assets/animator';
import type { Obstacle } from '../environment/scenery';
import { resolveObstacleCollisions } from './collision';
import { t } from '../i18n';

export interface MatchResult {
  won: boolean;
  placement: number;   // 1 = победитель, 10 = выбыл первым
  total: number;       // всего игроков (10)
  kills: number;       // PvP-килы игрока
  survivedSec: number;
  reward: number;      // монеты (пока витрина, без начисления на сервере)
}

const BOT_NAMES = [
  t('br.bot-dragon'), t('br.bot-viking'), t('br.bot-shadow'), t('br.bot-thunder'),
  t('br.bot-falcon'), t('br.bot-baron'), t('br.bot-ranger'), t('br.bot-ghost'),
  t('br.bot-titan'), t('br.bot-warden'), t('br.bot-raven'),
];
const BOT_COLORS: [number, number, number][] = [
  [0.9, 0.3, 0.3], [0.3, 0.6, 0.95], [0.6, 0.85, 0.4], [0.9, 0.7, 0.3], [0.7, 0.4, 0.9],
  [0.35, 0.85, 0.8], [0.95, 0.55, 0.75], [0.55, 0.55, 0.6], [0.95, 0.85, 0.4],
  [0.5, 0.75, 0.95], [0.85, 0.5, 0.35],
];
// Разные модели-скины «игроков» (KayKit humans). Анимации подливаем из anim-move.
const BOT_MODELS: ModelKey[] = ['adv-knight', 'adv-barbarian', 'adv-rogue', 'adv-mage', 'adv-ranger'];
const BOT_MODEL_SCALE: Record<string, number> = {
  'adv-knight': 1.0, 'adv-barbarian': 1.0, 'adv-rogue': 1.0, 'adv-mage': 1.0, 'adv-ranger': 1.0,
};
const MOVE_HINTS = ['running_a', 'walking_a', 'running', 'walking', 'run', 'walk', 'survey'];
const ATTACK_HINTS = ['attack', 'chop', 'slice', 'stab', 'swing', 'melee'];

function pickAtk(names: string[]): string | null {
  for (const h of ATTACK_HINTS) { const f = names.find((n) => n.toLowerCase().includes(h)); if (f) return f; }
  return null;
}

function pickMove(names: string[]): string | null {
  for (const h of MOVE_HINTS) { const f = names.find((n) => n.toLowerCase() === h); if (f) return f; }
  for (const h of MOVE_HINTS) { const f = names.find((n) => n.toLowerCase().includes(h)); if (f) return f; }
  return names[0] ?? null;
}

/** Бот-игрок: анимированный персонаж-скин (или капсула на low), которого можно
 *  убить (PvP) и который сам выбывает. Реализует CombatTarget. */
class Bot implements CombatTarget {
  readonly entity: pc.Entity;
  alive = true;
  hp: number;
  maxHp: number;
  name: string;
  readonly collisionRadius = 0.55;
  private obstacles: Obstacle[] = [];
  private tx = 0;
  private tz = 0;
  private retargetAt = 0;
  private bob: number;
  private speed: number;
  private drainBase: number;
  lastSource: 'player' | 'attrition' = 'attrition';

  // модель/анимация (если не капсула)
  private animator: Animator | null = null;
  private modelChild: pc.Entity | null = null;
  private modelRotor: pc.Entity | null = null;
  private modelInitialRot: pc.Quat | null = null;
  private curYaw = 0;
  private moveAnimName: string | null = null;
  private attackAnimName: string | null = null;
  private atkT = 0;
  private nextAtk = 4;

  constructor(
    app: pc.Application, models: ModelStore | null, low: boolean,
    name: string, color: [number, number, number], idx: number,
    x: number, z: number, y: number, obstacles: Obstacle[] = [],
  ) {
    this.name = name;
    this.obstacles = obstacles;
    this.maxHp = 90 + Math.floor((color[0] + color[1]) * 30);
    this.hp = this.maxHp;
    this.bob = x + z;
    this.speed = 3.4 + color[2] * 1.6;
    this.drainBase = 0.35 + color[0] * 0.5;

    const e = new pc.Entity(`bot-${name}`);
    e.setPosition(x, y, z);
    app.root.addChild(e);
    this.entity = e;

    const key = BOT_MODELS[idx % BOT_MODELS.length]!;
    // Скины-персонажи даже на low-пресете (это те же low-poly KayKit, что и герой) —
    // иначе боты выглядят «воздушными шариками»-капсулами. На low только гасим тени.
    const inst = (models && models.has(key)) ? models.instantiate(key, ['adv-move', 'adv-melee', 'adv-general']) : null;

    if (inst) {
      // Анимированный скин: контейнер-rotor + модель, тонировка в цвет команды.
      const rotor = new pc.Entity('bot-rotor');
      this.modelRotor = rotor;
      e.addChild(rotor);
      const model = inst.entity;
      this.modelChild = model;
      this.animator = inst.animator;
      const s = BOT_MODEL_SCALE[key] ?? 0.95;
      model.setLocalScale(s, s, s);
      model.setLocalPosition(0, 0, 0);
      rotor.addChild(model);
      this.modelInitialRot = model.getLocalRotation().clone();
      // клонируем материалы + красим в цвет команды (skin бота)
      model.findComponents('render').forEach((c) => {
        const rc = c as pc.RenderComponent;
        rc.castShadows = !low;
        if (!rc.meshInstances) return;
        for (const mi of rc.meshInstances) {
          const orig = mi.material as pc.StandardMaterial | null;
          if (!orig) continue;
          const m = orig.clone();
          // Лёгкий тон команды поверх палитры (не заменяем diffuse насыщенным цветом —
          // иначе плоские свотчи KayKit схлопываются в «блоб»).
          const mix = 0.3;
          m.diffuse = new pc.Color(1 - mix + color[0] * mix, 1 - mix + color[1] * mix, 1 - mix + color[2] * mix);
          m.emissive = new pc.Color(color[0] * 0.05, color[1] * 0.05, color[2] * 0.05);
          m.update();
          mi.material = m;
        }
      });
      const anim = pickMove(inst.animations);
      if (anim) { this.animator.play(anim); this.animator.update(Math.abs(this.bob) % 1); }
      this.moveAnimName = anim;
      this.attackAnimName = pickAtk(inst.animations);
    } else {
      // Капсула-фоллбэк (low / модель не загрузилась).
      e.addComponent('render', { type: 'capsule', castShadows: true });
      e.setLocalScale(0.85, 1.0, 0.85);
      const mat = new pc.StandardMaterial();
      mat.diffuse = new pc.Color(color[0], color[1], color[2]);
      mat.emissive = new pc.Color(color[0] * 0.2, color[1] * 0.2, color[2] * 0.2);
      mat.useMetalness = false;
      mat.update();
      const r = e.render;
      if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;
      e.setLocalPosition(x, y + 0.9, z);
    }
  }

  takeDamage(dmg: number, _now: number): void {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.lastSource = 'player';
  }

  /** Урон от мобов/среды — НЕ считается PvP-киллом игрока. */
  hitByEnv(dmg: number): void {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - dmg);
    if (this.lastSource !== 'player') this.lastSource = 'attrition';
  }

  applyKnockback(nx: number, nz: number, force: number): void {
    if (!this.alive) return;
    const p = this.entity.getPosition();
    this.entity.setPosition(p.x + nx * force * 0.05, p.y, p.z + nz * force * 0.05);
  }

  /** Урон вне зоны + истощение (симуляция боёв), ускоряется со временем. */
  simulateAttrition(dt: number, now: number, outside: boolean, dpsOutside: number): void {
    if (!this.alive) return;
    if (outside) {
      this.hp -= dpsOutside * dt;
      if (this.lastSource !== 'player') this.lastSource = 'attrition';
    }
    this.hp -= this.drainBase * (1 + now / 150) * dt;
  }

  /** ИИ-шаг: бродим к точке (ближе к центру по мере сжатия зоны), садимся на рельеф. */
  step(dt: number, now: number, zoneR: number, heightAt: (x: number, z: number) => number): void {
    if (!this.alive) return;
    if (now >= this.retargetAt) {
      const rad = zoneR * (0.15 + Math.abs(Math.sin(now * 1.3 + this.bob)) * 0.6);
      const ang = (this.bob * 2.3 + now * 0.15) % (Math.PI * 2);
      this.tx = Math.cos(ang) * rad;
      this.tz = Math.sin(ang) * rad;
      this.retargetAt = now + 2 + (this.bob % 3);
    }
    const p = this.entity.getPosition();
    const dx = this.tx - p.x;
    const dz = this.tz - p.z;
    const d = Math.hypot(dx, dz);
    const modelY = this.modelChild ? 0 : 0.9;
    if (d > 0.2) {
      let nx = p.x + (dx / d) * this.speed * dt;
      let nz = p.z + (dz / d) * this.speed * dt;
      if (this.obstacles.length > 0) {
        const tmp = new pc.Vec3(nx, 0, nz);
        resolveObstacleCollisions(tmp, this.collisionRadius, this.obstacles);
        nx = tmp.x; nz = tmp.z;
      }
      const y = heightAt(nx, nz) + modelY + Math.sin(now * 6 + this.bob) * 0.04;
      this.entity.setPosition(nx, y, nz);
      // повернуть скин по ходу движения
      if (this.modelRotor) {
        const targetYaw = Math.atan2(dx, dz) * pc.math.RAD_TO_DEG;
        let diff = targetYaw - this.curYaw;
        while (diff > 180) diff -= 360; while (diff < -180) diff += 360;
        this.curYaw += Math.max(-360 * dt, Math.min(360 * dt, diff));
        this.modelRotor.setLocalEulerAngles(0, this.curYaw, 0);
      }
    }
    // анимация шага + редкий замах мечом (живость толпы)
    if (this.animator) {
      if (this.atkT > 0) {
        this.atkT -= dt;
        this.animator.update(dt * 1.4);
        if (this.atkT <= 0 && this.moveAnimName) this.animator.play(this.moveAnimName, true);
      } else {
        this.animator.update(dt);
        if (this.attackAnimName && now >= this.nextAtk) {
          this.nextAtk = now + 4 + (Math.abs(this.bob) % 4);
          this.atkT = 0.6;
          this.animator.playOneShot(this.attackAnimName);
        }
      }
      if (this.modelChild && this.modelInitialRot) this.modelChild.setLocalRotation(this.modelInitialRot);
    }
  }

  destroy(): void {
    // Освобождаем клоны материалов бота (иначе утечка GPU-памяти -> WEBGL_CONTEXT_LOST).
    try { this.entity.findComponents('render').forEach((c) => { const rc = c as pc.RenderComponent; if (rc.meshInstances) for (const mi of rc.meshInstances) { try { (mi.material as pc.Material | null)?.destroy(); } catch { /* */ } } }); } catch { /* */ }
    this.entity.destroy();
  }
}

/**
 * Режим 1 «Королевская битва»: 10 участников (ты + 9 ботов). Боты бродят,
 * получают урон вне зоны и постепенно выбывают; их можно убивать в бою (PvP),
 * и МОБЫ тоже нападают на них (не только на героя). Матч идёт до последнего
 * выжившего: завершается, когда живым остаётся ровно 1 (либо стена-зона
 * сжимается к центру и добивает всех, кто застрял снаружи).
 */
export class BattleRoyale {
  private app: pc.Application;
  private models: ModelStore | null;
  private low: boolean;
  private heightAt: (x: number, z: number) => number;
  private bots: Bot[] = [];
  private obstacles: Obstacle[] = [];
  private now = 0;
  private total = 12;
  private customNoBots = false;
  private winAt = 3; // победа при 3 живых (топ-3); кастом 1x1 ставит 1 в setCustomNoBots
  private goneRemotes = new Set<number>();
  private youAlive = true;
  private remoteAlive = 0;
  private ended = false;
  kills = 0;

  onKillFeed?: (text: string) => void;
  onAliveChange?: (alive: number) => void;
  onMatchEnd?: (result: MatchResult) => void;
  onBotKilled?: (pos: pc.Vec3, byPlayer: boolean) => void;

  constructor(
    app: pc.Application,
    heightAt: (x: number, z: number) => number,
    zoneR: number,
    models: ModelStore | null = null,
    low = false,
    obstacles: Obstacle[] = [],
  ) {
    this.app = app;
    this.heightAt = heightAt;
    this.models = models;
    this.low = low;
    this.obstacles = obstacles;
    this.spawnBots(zoneR);
  }

  private spawnBots(zoneR: number): void {
    for (let i = 0, __bn = this.low ? 5 : 8; i < __bn; i++) {
      const ang = (i / BOT_NAMES.length) * Math.PI * 2;
      const rad = zoneR * 0.7;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      this.bots.push(new Bot(this.app, this.models, this.low, BOT_NAMES[i]!, BOT_COLORS[i]!, i, x, z, this.heightAt(x, z), this.obstacles));
    }
  }

  /** Живые цели-боты для передачи в автоатаку игрока. */
  targets(): CombatTarget[] {
    return this.bots.filter((b) => b.alive);
  }

  /** Данные для табличек над бойцами (живые боты). */
  plateData(): { entity: pc.Entity; name: string; hp: number; maxHp: number; real: boolean }[] {
    return this.bots.filter((b) => b.alive).map((b) => ({ entity: b.entity, name: b.name, hp: b.hp, maxHp: b.maxHp, real: false }));
  }

  aliveCount(): number {
    return (this.youAlive ? 1 : 0) + this.bots.filter((b) => b.alive).length + this.remoteAlive;
  }

  /** Онлайн: держим общее число бойцов = total. За каждого живого
   *  удалённого игрока убираем одного бота, чтобы на карте было ровно `total`. */
  /** Кастом-бой: убрать всех ботов, играют только приглашённые. Бой — до последнего. */
  setCustomNoBots(participants: number): void {
    for (const b of this.bots) { if (b.alive) { b.alive = false; b.destroy(); } }
    this.bots = [];
    this.customNoBots = true;
    this.winAt = 1;
    this.total = Math.max(1, participants);
    this.remoteAlive = Math.max(0, participants - 1); // seed: остальные живы (states придут позже)
    this.goneRemotes.clear();
    this.onAliveChange?.(this.aliveCount());
  }

  /** Кастом: реальный игрок погиб/вышел (сообщил сервер) — уменьшаем живых. */
  remotePlayerGone(pid: number): void {
    if (!this.customNoBots || this.goneRemotes.has(pid)) return;
    this.goneRemotes.add(pid);
    this.remoteAlive = Math.max(0, this.remoteAlive - 1);
    this.onAliveChange?.(this.aliveCount());
  }

  setHumanSlots(remoteCount: number): void {
    if (this.customNoBots) return; // кастом: живых считаем по событиям смерти с сервера
    this.remoteAlive = remoteCount;
    const wantBots = Math.max(0, (this.total - 1) - remoteCount);
    const alive = this.bots.filter((b) => b.alive);
    for (let i = alive.length - 1; i >= wantBots; i--) {
      const b = alive[i]!;
      b.alive = false;
      b.destroy();
    }
    if (alive.length > wantBots) this.onAliveChange?.(this.aliveCount());
  }

  /** Ближайшая цель для моба: герой или живой бот. botIndex=-1 → герой. */
  nearestTarget(fromX: number, fromZ: number, heroPos: pc.Vec3): { x: number; z: number; botIndex: number } {
    let best = { x: heroPos.x, z: heroPos.z, botIndex: -1 };
    let bestD = (fromX - heroPos.x) ** 2 + (fromZ - heroPos.z) ** 2;
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]!;
      if (!b.alive) continue;
      const p = b.entity.getPosition();
      const d = (fromX - p.x) ** 2 + (fromZ - p.z) ** 2;
      if (d < bestD) { bestD = d; best = { x: p.x, z: p.z, botIndex: i }; }
    }
    return best;
  }

  /** Урон боту от моба (env-источник, не PvP). */
  damageBotByIndex(idx: number, dmg: number): void {
    const b = this.bots[idx];
    if (b && b.alive) {
      b.hitByEnv(dmg);
      if (b.hp <= 0) this.killBot(b);
    }
  }

  update(dt: number, zone: Zone): void {
    if (this.ended) return;
    this.now += dt;
    const zoneR = zone.getRadius();

    for (const b of this.bots) {
      if (!b.alive) continue;
      b.step(dt, this.now, zoneR, this.heightAt);
      const p = b.entity.getPosition();
      const outside = zone.isOutside(new pc.Vec3(p.x, 0, p.z));
      b.simulateAttrition(dt, this.now, outside, zone.cfg.dpsOutside);
      if (b.hp <= 0) this.killBot(b);
    }

    if (this.aliveCount() <= this.winAt && this.youAlive && !this.ended) {
      this.finish(true);
    }
  }

  /** Убрать всех локальных ботов (когда боты приходят с сервера — синхронный онлайн). */
  clearAllBots(): void {
    for (const bt of this.bots) { try { bt.destroy(); } catch { /* */ } }
    this.bots = [];
    this.onAliveChange?.(this.aliveCount());
  }

  /** Спектейт: двигаем ботов без проверки победы (матч для наблюдателя уже завершён). */
  updateBotsOnly(dt: number, zone: Zone): void {
    this.now += dt;
    const zoneR = zone.getRadius();
    for (const b of this.bots) {
      if (!b.alive) continue;
      b.step(dt, this.now, zoneR, this.heightAt);
      const p = b.entity.getPosition();
      const outside = zone.isOutside(new pc.Vec3(p.x, 0, p.z));
      b.simulateAttrition(dt, this.now, outside, zone.cfg.dpsOutside);
      if (b.hp <= 0) this.killBot(b);
    }
  }

  private killBot(b: Bot): void {
    if (!b.alive) return;
    b.alive = false;
    const p = b.entity.getPosition().clone();
    const byPlayer = b.lastSource === 'player';
    b.destroy();
    const placement = this.aliveCount() + 1; // место, которое занял выбывший
    if (byPlayer) {
      this.kills++;
      this.onKillFeed?.(t('br.you-beat', { name: b.name }));
    } else {
      this.onKillFeed?.(t('br.eliminated', { name: b.name, n: placement }));
    }
    this.onBotKilled?.(p, byPlayer);
    this.onAliveChange?.(this.aliveCount());
  }

  /** Игрок погиб — фиксируем место и завершаем матч поражением. */
  youDied(survivedSec: number): MatchResult {
    this.youAlive = false;
    const result = this.buildResult(false, survivedSec);
    this.onAliveChange?.(this.aliveCount());
    this.ended = true;
    return result;
  }

  private finish(won: boolean): void {
    if (this.ended) return;
    this.ended = true;
    this.onMatchEnd?.(this.buildResult(won, this.now));
  }

  private buildResult(won: boolean, survivedSec: number): MatchResult {
    const placement = won ? 1 : this.aliveCount() + 1;
    const reward = this.kills * 15 + Math.floor(survivedSec) + (won ? 120 : placement <= 3 ? 60 : 0);
    return { won, placement, total: this.total, kills: this.kills, survivedSec: Math.floor(survivedSec), reward };
  }

  hasEnded(): boolean {
    return this.ended;
  }

  reset(zoneR: number): void {
    for (const b of this.bots) b.destroy();
    this.bots.length = 0;
    this.now = 0;
    this.kills = 0;
    this.youAlive = true;
    this.ended = false;
    this.spawnBots(zoneR);
    this.onAliveChange?.(this.aliveCount());
  }
}

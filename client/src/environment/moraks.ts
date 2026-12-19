import * as pc from 'playcanvas';
import { MorakRig } from '../entities/morak-rig';
import { Q_LEVEL } from './quality';
import { t } from '../i18n';
import { WolfHowl } from '../audio/wolf-howl';

// ══ Мораки на сухих деревьях (Олег 03.10) ══
// На каждом сухом дереве сидит Морак. Он чует ДВИЖЕНИЕ: герой подошёл к дереву ближе 150 м и двигается —
// Морак выпрыгивает, раскинув руки, и гонится. Герой замер — Морак теряет его, прислушивается и уходит к дереву.
// Ночью Мораки слезают и бродят рядом с деревом, волоча руки по земле.
// Дёшево для телефона: считаются только Мораки рядом с лордом; моделей — маленький пул (ближайшие),
// анимация процедурная по костям (entities/morak-rig.ts), без клипов.

export const DEADTREE_URL = 'assets/models/planet_deadtree.glb';
const MORAK_URL = 'assets/models/planet_morak.glb';
const MORAK_SC = 1.3;                 // модель 3.2 → в полный рост ~4.2 (сгорбленный ~2.9)
const MORAK_H = 2.9;
const PERCH_H = 0.7;                  // развилка ствола: доля от масштаба дерева (высота модели дерева 1.385)
const TRIGGER = 150;                  // от дерева до героя: ближе — Морак чует движение
const SNEAK_R = 25;                   // крадущегося героя чует только совсем рядом
const LEASH = 230;                    // дальше от своего дерева не уходит
const STILL_T = 6, STILL_T_NIGHT = 10;   // столько герой должен простоять, чтобы Морак ушёл
const LOSE_T = 0.9;                   // с без движения — Морак теряет героя и прислушивается
const CALM_T = 8;                     // с после возвращения не реагирует
const MORAK_HP = 2450, MORAK_ATK = 94, MORAK_DEF = 80, MORAK_LVL = 40;
const MORAK_REGEN = 60;               // ХП/с вне боя
const MORAK_REACH = 4.4;
const MORAK_SWING = 1.5;
const WALK = 2.4, RUN = 10.5, RUN_NIGHT = 11.5;   // герой бежит 8.5, с ускорением 13.6
const WANDER_R = 24;                  // ночью бродит не дальше от дерева
const MORAK_RESPAWN = 10 * 60;        // с
const MORAK_GOLD = 400;
const ACT_R = 330;                    // дальше от лорда Морак не считается
const SHOW_R = [150, 190, 230, 320][Q_LEVEL] ?? 190;
const POOL = [3, 4, 6, 8][Q_LEVEL] ?? 4;
const SEEN_R = 90;                    // лорд подошёл к дереву ближе — оно «обнаружено» и отмечается на карте
const SEEN_KEY = 'surv:kw-morak-seen';
const HIDE_T = 7;                     // с — столько Морак отсиживается на дереве после нападения зверей

export interface MorakTree { dir: pc.Vec3; sc: number }
export interface MorakHost {
  app: pc.AppBase;
  R: number;
  heroDir(): pc.Vec3;
  heroPos(): pc.Vec3;
  heroSafe(): boolean;
  heroDef(): number;
  heroJumping(): boolean;
  heroCrouch(): boolean;
  /** Герой только что атаковал (выстрел/взмах) — это тоже движение. */
  heroActing(): boolean;
  isNight(): boolean;
  hurtHero(dmg: number, why: string): void;
  thorns?(hit: (atk: number) => unknown): void;
  /** Дрон 04.10: лошадь лорда (null — нет/под седлом/ранена) — моб, которого она ударила, переагривается на неё. */
  horsePos(): pc.Vec3 | null;
  hurtHorse(atk: number): void;
  dmg(atk: number, def: number): { dmg: number; crit: boolean };
  floatText(p: pc.Vec3, txt: string, color: string, big: boolean): void;
  /** Олег 13.10: куда пришёлся удар по монстру — там вспышка и брызги (кровь / костяная крошка / нефть). */
  hitAt?(p: pc.Vec3, kind?: 'flesh' | 'bone' | 'oil'): void;
  /** Монстр ошеломлён серией ударов — тяжёлый хруст. */
  dazed?(): void;
  tag(key: string, p: pc.Vec3, html: string): void;
  hpBar(hp: number, max: number, color: string): string;
  toast(msg: string): void;
  /** Дрон 10.10: монстр убит лордом — опыт облику и питомцам. */
  killXp(lvl: number, hp: number): void;
  /** Умение «Тихий шаг»: множитель дальности, с которой монстр замечает лорда. */
  sightMul?(): number;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  isOcean(d: pc.Vec3): boolean;
  /** Высота земли над шаром (скалы, руины). */
  ground(d: pc.Vec3): number;
  mapMode(): boolean;
  reward(gold: number): number;
  /** Олег 04.10: взмах Морака задевает ночных зверей (волков/оленей) перед ним. */
  hitBeasts(p: pc.Vec3, fwd: pc.Vec3, reach: number, atk: number): void;
  /** Общий монстр (Дрон 10.10 (4)): урон уходит на сервер, награду лучшему по урону выдаст give. false — считаем по-старому. */
  mobHit(key: string, dmg: number, max: number, kill: boolean, give: () => void): boolean;
}
/** Ночной зверь (волк/олень), напавший на Морака. */
export interface BeastFoe { pos(): pc.Vec3; alive(): boolean }
/** Морак как цель зверя: hiding — сидит/лезет на дерево (звери уходят); busy — дерётся с лордом (не убегает, отвечает). */
export interface MorakPrey { pos(): pc.Vec3; alive(): boolean; hiding(): boolean; busy(): boolean; threaten(b: BeastFoe): void; hit(atk: number, b: BeastFoe): void }

type Mode = 'perch' | 'leap' | 'scream' | 'chase' | 'attack' | 'listen' | 'return' | 'climb' | 'wander' | 'dead';
interface Morak {
  dmgMine?: number; dmgBeast?: number;   // Дрон 10.10: кто нанёс больше урона — тому награда и опыт
  i: number; tree: pc.Vec3; sc: number;
  dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; hp: number;
  t: number;                 // время в текущем режиме
  from: pc.Vec3; to: pc.Vec3;   // прыжок: откуда → куда (направления)
  lift: number;              // высота над землёй (на дереве / в прыжке)
  speed: number;
  swingT: number; hitDone: boolean; recT: number;
  stillT: number; rage: number; calm: number;
  goal: pc.Vec3 | null; waitT: number;
  respawnAt: number; hitAt: number;
  slot: number; near: boolean;
  foe: 'hero' | 'horse' | 'beast';     // кого бьёт (лошадь — если она его ударила; зверь — если укусил в общей драке)
  bf: BeastFoe | null;
  hideT: number;             // с — прячется от зверей на дереве
  // Олег 12.10 «страшные и непредсказуемые»: то бежит в рост, то на четвереньках зигзагом; замирает и срывается; удары разные
  crawl?: boolean; gaitT?: number; pauseT?: number; burstT?: number; style?: number; weave?: number;
  // Олег 13.10: отдача удара — отшатнулся (flinch), ошеломлён серией ударов (stun, копится в poise); roarCd — пауза между рёвом в рост
  flinch?: number; stun?: number; poise?: number; roarCd?: number;
  prey: MorakPrey | null;
}
interface Slot { holder: pc.Entity; model: pc.Entity; rig: MorakRig; owner: number }

const _q = new pc.Quat();
function rotAbout(v: pc.Vec3, axis: pc.Vec3, rad: number): pc.Vec3 { _q.setFromAxisAngle(axis, rad * pc.math.RAD_TO_DEG); return _q.transformVector(v, new pc.Vec3()); }

/** Визг Морака: синтез (шум + падающий тон), без файла. Уважает surv:sfx / surv:vol. */
class MorakVoice {
  private ctx: AudioContext | null = null;
  private last = 0;
  private unlock = (): void => { if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume(); };
  constructor() { window.addEventListener('pointerdown', this.unlock); }
  play(gain: number): void {
    if (gain <= 0.02 || document.hidden || Date.now() - this.last < 1500) return;
    let on = true, vol = 0.5;
    try {
      on = localStorage.getItem('surv:sfx') !== '0';
      vol = Math.max(0, Math.min(1, parseFloat(localStorage.getItem('surv:vol') ?? '0.5') || 0.5));
    } catch { /* */ }
    if (!on) return;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try { this.ctx = new Ctor(); } catch { return; }
    }
    const ctx = this.ctx;
    if (ctx.state !== 'running') { void ctx.resume(); return; }
    this.last = Date.now();
    const now = ctx.currentTime, dur = 1.25;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(Math.min(1, gain) * vol * 0.55, now + 0.06);
    out.gain.setValueAtTime(Math.min(1, gain) * vol * 0.5, now + dur * 0.55);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(ctx.destination);
    // два расстроенных «голоса» с дрожью — сиплый визг
    for (const [f0, f1, type] of [[1450, 520, 'sawtooth'], [1530, 610, 'square']] as const) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0 * 0.6, now);
      o.frequency.exponentialRampToValueAtTime(f0, now + 0.12);
      o.frequency.exponentialRampToValueAtTime(f1, now + dur);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 31;
      const lg = ctx.createGain(); lg.gain.value = 90;
      lfo.connect(lg); lg.connect(o.frequency);
      const g = ctx.createGain(); g.gain.value = 0.16;
      o.connect(g); g.connect(out);
      o.start(now); o.stop(now + dur); lfo.start(now); lfo.stop(now + dur);
    }
    const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(2600, now); bp.frequency.exponentialRampToValueAtTime(900, now + dur);
    src.connect(bp); bp.connect(out);
    src.start(now);
  }
  destroy(): void {
    window.removeEventListener('pointerdown', this.unlock);
    if (this.ctx) { void this.ctx.close().catch(() => { /* */ }); this.ctx = null; }
  }
}

export class Moraks {
  private list: Morak[] = [];
  private near: Morak[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private scanT = 0;
  private prevHero = new pc.Vec3();
  private heroMoveT = 9;              // с — сколько герой уже не двигается
  private voice: MorakVoice | null = null;
  private leapSnd: WolfHowl | null = null;   // Олег 04.10: сэмпл, когда Морак выпрыгивает на лорда
  private leapSndAt = 0;
  private destroyed = false;
  private seen = new Set<number>();   // индексы обнаруженных деревьев (хранятся на устройстве)

  constructor(private host: MorakHost, trees: MorakTree[]) {
    trees.forEach((tr, i) => {
      const dir = tr.dir.clone().normalize();
      this.list.push({ i, tree: dir, sc: tr.sc, dir: dir.clone(), fwd: this.anyTangent(dir), mode: 'perch', hp: MORAK_HP, t: 0,
        from: dir.clone(), to: dir.clone(), lift: PERCH_H * tr.sc, speed: 0, swingT: 0, hitDone: false, recT: 0,
        stillT: 0, rage: 0, calm: 0, goal: null, waitT: (i * 7.3) % 9, respawnAt: 0, hitAt: 0, slot: -1, near: false, foe: 'hero', bf: null, hideT: 0, prey: null });
    });
    this.prevHero.copy(host.heroPos());
    try { this.voice = new MorakVoice(); } catch { this.voice = null; }
    try { this.leapSnd = new WolfHowl('assets/sounds/morak-leap.mp3', 0.06); } catch { this.leapSnd = null; }
    try {
      const a = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') as unknown;
      if (Array.isArray(a)) for (const i of a) if (Number.isInteger(i) && i >= 0 && i < this.list.length) this.seen.add(i as number);
    } catch { /* */ }
  }

  /** Олег 04.10: деревья Мораков, которые лорд уже обнаружил, — метки на карте мира. */
  seenTrees(): pc.Vec3[] { const out: pc.Vec3[] = []; for (const i of this.seen) out.push(this.list[i]!.tree); return out; }

  // ——— Олег 04.10: ночью звери и Мораки дерутся, если пересеклись ———
  /** Ближайший Морак на земле рядом с точкой — добыча для волка/оленя. */
  prey(p: pc.Vec3, maxD: number): MorakPrey | null {
    let best: Morak | null = null, bd = maxD;
    for (const m of this.near) {
      if (m.mode === 'dead' || m.mode === 'perch' || m.mode === 'climb' || m.mode === 'leap' || !this.shown(m)) continue;
      const d = this.pos(m).distance(p);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return m.prey ??= {
      pos: () => this.pos(m),
      alive: () => m.mode !== 'dead' && m.near && this.shown(m),
      hiding: () => m.mode === 'perch' || m.mode === 'climb',
      busy: () => this.fighting(m) || m.mode === 'listen',
      threaten: () => { if (m.mode === 'wander' || m.mode === 'return') this.hide(m); },
      hit: (atk, b) => {
        if (m.mode === 'dead') return;
        const H = this.host, r = H.dmg(atk, MORAK_DEF);
        m.hp -= r.dmg; m.hitAt = Date.now(); m.dmgBeast = (m.dmgBeast ?? 0) + r.dmg;
        H.floatText(this.pos(m, MORAK_H + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, '#9fd8ff', r.crit);
        if (m.hp <= 0) { this.set(m, 'dead'); m.hp = 0; m.lift = 0; m.respawnAt = Date.now() + MORAK_RESPAWN * 1000; return; }   // загрызли звери — без награды
        // напал на лорда вместе со зверями — не убегает: огрызается на укусившего и возвращается к лорду
        if (this.fighting(m) || m.mode === 'listen') {
          if (m.foe === 'hero' && (m.mode === 'chase' || m.mode === 'listen')) { m.foe = 'beast'; m.bf = b; if (m.mode === 'listen') this.set(m, 'chase'); }
        } else this.hide(m);
      },
    };
  }
  /** Звери напали, а лорда рядом нет — Морак бежит к дереву и отсиживается на нём. */
  private hide(m: Morak): void {
    m.hideT = HIDE_T;
    if (m.mode === 'wander') { this.set(m, 'return'); m.goal = null; }
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private anyTangent(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private tangentTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from);
    v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-12 ? null : v.normalize();
  }
  private pos(m: Morak, lift = 0): pc.Vec3 { return m.dir.clone().mulScalar(this.host.R + this.host.ground(m.dir) + m.lift + lift); }
  private shown(m: Morak): boolean { return m.slot >= 0 && this.pool[m.slot]!.holder.enabled; }
  private fighting(m: Morak): boolean { return m.mode === 'chase' || m.mode === 'attack' || m.mode === 'scream' || m.mode === 'leap'; }

  /** Шаг по шару к точке; в воду и на отвесную скалу не лезет. true — сдвинулся. */
  private step(m: Morak, goal: pc.Vec3, speed: number, dt: number): boolean {
    const want = this.tangentTo(m.dir, goal);
    if (!want) return false;
    const R = this.host.R, st = speed * dt, g0 = this.host.ground(m.dir);
    for (const defl of [0, 0.6, -0.6, 1.2, -1.2]) {
      const md = defl ? rotAbout(want, m.dir, defl) : want;
      const cand = m.dir.clone().add(md.clone().mulScalar(st / R)).normalize();
      if (this.host.ground(cand) - g0 > 0.4 + st * 1.6 || this.host.isOcean(cand)) continue;
      m.dir = cand;
      const f = md.clone().sub(cand.clone().mulScalar(md.dot(cand)));
      if (f.lengthSq() > 1e-8) m.fwd.lerp(m.fwd, f.normalize(), Math.min(1, dt * 6)).normalize();
      return true;
    }
    return false;
  }
  private face(m: Morak, p: pc.Vec3, dt: number): void {
    const f = this.tangentTo(m.dir, p.clone().normalize());
    if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 7)).normalize();
  }
  private set(m: Morak, mode: Mode): void { m.mode = mode; m.t = 0; m.speed = 0; if (mode === 'return' || mode === 'dead' || mode === 'perch') { m.foe = 'hero'; m.bf = null; } }

  // ——— бой: попадания героя ———
  /** Ближайший Морак на земле — для автонаводки героя. */
  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.near) {
      if (m.mode === 'dead' || m.mode === 'perch' || !this.shown(m)) continue;
      const p = this.pos(m, MORAK_H * 0.5), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** Бой с Мораком идёт (герой бил его последние секунды) — автоатака не прекращается. Просто погоня автоатаку
   *  не включает: иначе герой не сможет замереть, а выстрел — тоже движение. */
  engaged(): boolean {
    for (const m of this.near) if (m.rage > 0 && (m.mode === 'chase' || m.mode === 'attack') && this.shown(m) && this.arc(m.dir, this.host.heroDir()) < 60) return true;
    return false;
  }
  meleeHit(hp: pc.Vec3, f: pc.Vec3, atk: number, reach: number): void {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const d = this.pos(m).sub(hp);
      const dl = d.length();
      if (dl > reach + 1.2) continue;
      if (dl > 1.6 && d.mulScalar(1 / dl).dot(f) < 0.1) continue;
      this.takeHit(m, atk);
    }
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const base = this.pos(m), up = m.dir;
      const v = p.clone().sub(base), h = Math.max(0.4, Math.min(MORAK_H, v.dot(up)));
      if (v.sub(up.clone().mulScalar(h)).lengthSq() > 1.5 * 1.5) continue;
      this.takeHit(m, atk);
      return true;
    }
    return false;
  }
  private give(): void { const H = this.host; H.toast('☠️ ' + t('k.morak_down', { n: String(H.reward(MORAK_GOLD)) })); H.killXp(MORAK_LVL, MORAK_HP); }
  /** Морак как общий монстр: сервер правит его жизни и называет убитым (Дрон 10.10 (4)). */
  net(i: number): { alive(): boolean; hp(): number; setHp(n: number): void; kill(): void; give(): void } | null {
    const m = this.list.find((x) => x.i === i);
    return !m ? null : { alive: () => m.mode !== 'dead', hp: () => m.hp, setHp: (n) => { m.hp = n; },
      kill: () => { this.set(m, 'dead'); m.hp = 0; m.lift = 0; m.respawnAt = Date.now() + MORAK_RESPAWN * 1000; }, give: () => this.give() };
  }
  private takeHit(m: Morak, atk: number, quiet = false, horse = false): { dmg: number; kill: boolean } {
    const H = this.host, r = H.dmg(atk, MORAK_DEF);
    m.hp -= r.dmg; m.hitAt = Date.now(); m.dmgMine = (m.dmgMine ?? 0) + r.dmg;
    H.floatText(this.pos(m, MORAK_H + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(this.pos(m, MORAK_H * 0.55));
    const net = H.mobHit('m' + m.i, r.dmg, MORAK_HP, m.hp <= 0, () => this.give());
    if (m.hp <= 0) {
      this.set(m, 'dead'); m.hp = 0; m.lift = 0; m.respawnAt = Date.now() + MORAK_RESPAWN * 1000;
      // общий монстр — награду лучшему по урону назовёт сервер; иначе: звери нанесли больше — награды и опыта нет
      if (!net && m.dmgMine >= (m.dmgBeast ?? 0)) { H.toast('☠️ ' + t('k.morak_down', { n: String(H.reward(MORAK_GOLD)) })); H.killXp(MORAK_LVL, MORAK_HP); }
      return { dmg: r.dmg, kill: true };
    }
    // Дрон 04.10: ударила лошадь — переагривается на неё (героя это не выдаёт)
    const hpos = horse ? H.horsePos() : null;
    if (hpos) {
      m.foe = 'horse'; m.rage = 6; m.calm = 0; m.stillT = 0;
      if (m.mode === 'perch') this.leap(m, hpos.normalize());
      else if (m.mode === 'listen' || m.mode === 'return' || m.mode === 'wander' || m.mode === 'climb') { m.lift = 0; this.set(m, 'chase'); }
      return { dmg: r.dmg, kill: false };
    }
    if (quiet) return { dmg: r.dmg, kill: false };       // удар лошади героя не выдаёт — замереть по-прежнему можно
    m.rage = 6; m.calm = 0;                              // ударили — знает, где герой, даже если тот замер
    if (m.mode === 'chase' || m.mode === 'attack' || m.mode === 'scream') this.recoil(m, r.crit);
    if (m.mode === 'perch') this.leap(m);
    else if (m.mode === 'listen' || m.mode === 'return' || m.mode === 'wander' || m.mode === 'climb') { m.lift = 0; this.set(m, 'chase'); }
    return { dmg: r.dmg, kill: false };
  }
  /** Олег 13.10: отдача удара — отшатнулся от лорда; серия ударов ошеломляет: шатается, замах сбит, сам не бьёт. */
  private recoil(m: Morak, crit: boolean): void {
    const H = this.host;
    m.poise = (m.poise ?? 0) + (crit ? 2 : 1);
    const daze = m.poise >= 4;
    const away = this.tangentTo(m.dir, H.heroDir());
    if (away) {
      const f = m.fwd.clone();
      this.step(m, m.dir.clone().sub(away.mulScalar(8 / H.R)).normalize(), daze ? 1.2 : crit ? 0.8 : 0.4, 1);
      m.fwd.copy(f);   // пятится, не отворачиваясь
    }
    m.flinch = 0.24;
    if (daze) {
      m.poise = 0; m.stun = 1.1; m.pauseT = 0;
      if (m.mode === 'attack') this.set(m, 'chase');
      H.floatText(this.pos(m, MORAK_H + 1.3), '💫', '#ffe9a0', false); H.dazed?.();
    }
  }
  /** Дрон 04.10: ближайший Морак, напавший на героя, — цель для лошади-защитницы. */
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    const hp = this.host.heroPos();
    let best: Morak | null = null, bd = 45;
    for (const m of this.near) {
      if (!this.fighting(m) || !this.shown(m)) continue;
      const d = this.pos(m).distance(hp);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.pos(m), alive: () => this.fighting(m) && this.shown(m), hit: (atk, horse) => this.takeHit(m, atk, true, horse) };
  }
  /** Дрон 04.10: Мораки рядом — выбор тапом и цель лошади по команде «Атаковать» (onlyGround — без сидящих на дереве). */
  targets(onlyGround: boolean): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    const out = [];
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m) || (onlyGround && (m.mode === 'perch' || m.mode === 'climb'))) continue;
      out.push({ pos: () => this.pos(m), at: () => this.pos(m), alive: () => m.mode !== 'dead' && this.shown(m), hit: (atk: number, horse?: boolean) => this.takeHit(m, atk, false, horse), h: MORAK_H, r: 1.2 });
    }
    return out;
  }
  /** Герой пал — Мораки расходятся по деревьям. */
  heroLost(): void {
    for (const m of this.near) if (this.fighting(m) || m.mode === 'listen') { if (m.mode === 'leap') { m.dir = m.to.clone(); m.lift = 0; } this.set(m, 'return'); m.calm = CALM_T; m.rage = 0; }
    this.heroMoveT = 9;
    this.prevHero.copy(this.host.heroPos());
  }

  private leap(m: Morak, hd = this.host.heroDir()): void {
    const f = this.tangentTo(m.tree, hd) ?? this.anyTangent(m.tree);
    m.from = m.tree.clone();
    let to = m.tree.clone().add(f.clone().mulScalar(Math.min(11, Math.max(5, this.arc(m.tree, hd) - 4)) / this.host.R)).normalize();
    if (this.host.isOcean(to)) to = m.tree.clone().add(f.clone().mulScalar(2.5 / this.host.R)).normalize();
    m.to = to; m.fwd = f;
    this.set(m, 'leap');
    this.scream(m, true);
  }
  private scream(m: Morak, leap = false): void {
    const d = this.arc(m.dir, this.host.heroDir());
    const gain = Math.max(0, 1 - d / 190);
    if (leap && this.leapSnd) { if (Date.now() - this.leapSndAt > 1500) { this.leapSndAt = Date.now(); this.leapSnd.play(gain); } }
    else this.voice?.play(gain);
  }

  private loadModel(): void {
    if (this.loading) return;
    this.loading = true;
    void this.host.loadGlb(MORAK_URL).then((res) => { if (res && !this.destroyed) this.res = res; });
  }
  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const m = this.res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
    m.setLocalScale(MORAK_SC, MORAK_SC, MORAK_SC);
    // свой же рисунок слабо светится мертвенно-бледным — ночью силуэт читается
    for (const c of m.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
      const mt = (mi.material as pc.StandardMaterial).clone();
      mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.75, 0.85, 0.8); mt.emissiveIntensity = 0.28;
      mt.useMetalness = false; mt.specular = new pc.Color(0, 0, 0); mt.gloss = 0;
      mt.update();
      mi.material = mt;
    }
    const holder = new pc.Entity('kw-morak', this.host.app);
    holder.addChild(m);
    this.host.app.root.addChild(holder);
    holder.enabled = false;
    const rig = new MorakRig(m);
    return { holder, model: m, rig, owner: -1 };
  }

  /** Кто рядом с лордом и кому из них достанется модель (ближайшим; активные — в первую очередь). */
  private scan(hd: pc.Vec3): void {
    const cosA = Math.cos(ACT_R / this.host.R);
    const near: Morak[] = [];
    for (const m of this.list) {
      const was = m.near;
      m.near = m.tree.dot(hd) > cosA;
      if (m.near) near.push(m);
      else if (was) {
        // лорд ушёл — Морак снова на дереве
        if (m.mode !== 'dead') { m.mode = 'perch'; m.dir = m.tree.clone(); m.lift = PERCH_H * m.sc; m.hp = MORAK_HP; m.dmgMine = 0; m.dmgBeast = 0; m.rage = 0; m.speed = 0; m.foe = 'hero'; m.bf = null; m.hideT = 0; }
        if (m.slot >= 0) { const sl = this.pool[m.slot]!; sl.owner = -1; sl.holder.enabled = false; m.slot = -1; }
      }
    }
    this.near = near;
    if (!near.length) return;
    const cosSeen = Math.cos(SEEN_R / this.host.R);
    let fresh = false;
    for (const m of near) if (!this.seen.has(m.i) && m.tree.dot(hd) > cosSeen) { this.seen.add(m.i); fresh = true; }
    if (fresh) { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...this.seen])); } catch { /* */ } }
    if (!this.res) { this.loadModel(); return; }
    const score = (m: Morak): number => this.arc(m.dir, hd) - (m.mode !== 'perch' && m.mode !== 'dead' ? 400 : 0);
    const want = near.filter((m) => this.arc(m.dir, hd) < SHOW_R && !(m.mode === 'dead' && m.t > 25)).sort((a, b) => score(a) - score(b)).slice(0, POOL);
    for (const m of near) if (m.slot >= 0 && !want.includes(m)) { const sl = this.pool[m.slot]!; sl.owner = -1; sl.holder.enabled = false; m.slot = -1; }
    for (const m of want) {
      if (m.slot >= 0) continue;
      let k = this.pool.findIndex((s) => s.owner < 0);
      if (k < 0 && this.pool.length < POOL) { const s = this.makeSlot(); if (s) { this.pool.push(s); k = this.pool.length - 1; } }
      if (k < 0) continue;
      this.pool[k]!.owner = m.i; m.slot = k;
    }
  }

  update(dt: number): void {
    if (this.destroyed || !this.list.length) return;
    const H = this.host, hd = H.heroDir(), hp = H.heroPos();
    // движение героя: скорость по смещению за кадр (телепорт/возрождение не считаем)
    const mv = hp.distance(this.prevHero);
    this.prevHero.copy(hp);
    const moving = dt > 0 && mv / dt > 1.0 && mv < 12;
    if (moving || H.heroActing()) this.heroMoveT = 0; else this.heroMoveT += dt;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.5; this.scan(hd); }
    if (!this.near.length) return;
    const night = H.isNight(), safe = H.heroSafe(), crouch = H.heroCrouch();
    const map = H.mapMode();
    for (const m of this.near) {
      this.think(m, dt, hd, hp, night, safe, crouch);
      if (m.slot >= 0) this.draw(m, this.pool[m.slot]!, dt, map);
    }
  }

  private think(m: Morak, dt: number, hd: pc.Vec3, hp: pc.Vec3, night: boolean, safe: boolean, crouch: boolean): void {
    const H = this.host;
    m.t += dt;
    m.recT = Math.max(0, m.recT - dt); m.rage = Math.max(0, m.rage - dt); m.calm = Math.max(0, m.calm - dt);
    if (m.mode === 'dead') {
      if (Date.now() > m.respawnAt) { m.mode = 'perch'; m.t = 0; m.hp = MORAK_HP; m.dmgMine = 0; m.dmgBeast = 0; m.dir = m.tree.clone(); m.lift = PERCH_H * m.sc; }
      return;
    }
    m.flinch = Math.max(0, (m.flinch ?? 0) - dt); m.poise = Math.max(0, (m.poise ?? 0) - dt * 0.3); m.roarCd = Math.max(0, (m.roarCd ?? 0) - dt);
    if ((m.stun ?? 0) > 0) {
      m.stun! -= dt; m.speed = 0;
      // очнулся — встаёт в полный рост, руки в стороны, и ревёт на лорда
      if (m.stun! <= 0 && (m.mode === 'chase' || m.mode === 'attack')) { this.set(m, 'scream'); this.scream(m); m.roarCd = 9; }
      return;
    }
    // Дрон 04.10: переагрился на лошадь — гонится за ней и бьёт её, пока она в строю
    let onHorse = false;
    if (m.foe === 'horse') {
      const p = H.horsePos();
      if (p && this.fighting(m)) { onHorse = true; hd = p.normalize(); hp = hd.clone().mulScalar(H.R + H.ground(hd)); safe = false; }
      else m.foe = 'hero';
    }
    // Олег 04.10: в общей драке за лорда его укусил зверь — один взмах в ответ, потом снова к лорду
    m.hideT = Math.max(0, m.hideT - dt);
    let onBeast = false;
    if (m.foe === 'beast') {
      const b = m.bf, p = b && b.alive() && this.fighting(m) ? b.pos() : null;
      if (p && p.distance(this.pos(m)) < 14) { onBeast = true; hd = p.clone().normalize(); hp = p; safe = false; }
      else { m.foe = 'hero'; m.bf = null; }
    }
    const dHero = this.arc(m.dir, hd), dTree = this.arc(m.tree, hd);
    // чует движение: герой двигается (крадущегося — только вблизи) или только что ударил
    const felt = onHorse || onBeast || (!safe && this.heroMoveT < 0.15 && (!crouch || dHero < SNEAK_R * (H.sightMul?.() ?? 1) || H.heroActing()));
    const idle = m.mode === 'perch' || m.mode === 'wander' || m.mode === 'return' || m.mode === 'climb';
    if (idle && m.hp < MORAK_HP && Date.now() - m.hitAt > 5000) m.hp = Math.min(MORAK_HP, m.hp + MORAK_REGEN * dt);
    if (idle && felt && m.calm <= 0 && dTree < TRIGGER && this.shown(m)) {
      if (m.mode === 'perch' || m.mode === 'climb') { m.dir = m.tree.clone(); m.lift = PERCH_H * m.sc; this.leap(m); }
      else { this.set(m, 'scream'); this.scream(m); }
      m.stillT = 0;
      return;
    }
    switch (m.mode) {
      case 'perch': {
        // ночью слезает и бродит у дерева
        if (night && m.calm <= 0 && m.hideT <= 0) { m.waitT -= dt; if (m.waitT <= 0) { this.set(m, 'climb'); m.from = m.tree.clone(); m.to = m.tree.clone().add(m.fwd.clone().mulScalar(3 / H.R)).normalize(); m.goal = null; m.waitT = -1; } }
        break;
      }
      case 'leap': {
        // дуга с развилки на землю перед деревом
        const k = Math.min(1, m.t / 0.85);
        m.dir.lerp(m.from, m.to, k).normalize();
        m.lift = PERCH_H * m.sc * (1 - k) + Math.sin(Math.PI * k) * 2.6;
        if (k >= 1) { m.lift = 0; this.set(m, 'scream'); }
        break;
      }
      case 'scream': {
        this.face(m, hp, dt);
        if (m.t > 1.1) { this.set(m, 'chase'); m.stillT = 0; }
        break;
      }
      case 'chase': {
        if (felt || m.rage > 0) m.stillT = 0; else m.stillT += dt;
        if (safe || this.arc(m.tree, m.dir) > LEASH || dHero > TRIGGER + 60) { this.set(m, 'return'); m.calm = CALM_T; break; }
        if (m.stillT > LOSE_T) { this.set(m, 'listen'); break; }
        const d = this.pos(m).distance(hp);
        // повадка меняется каждые несколько секунд: в рост / на четвереньках; изредка замирает как вкопанный и срывается рывком
        m.gaitT = (m.gaitT ?? 0) - dt; m.burstT = Math.max(0, (m.burstT ?? 0) - dt);
        if (m.gaitT <= 0) {
          m.gaitT = 2.2 + Math.random() * 4.5; m.crawl = Math.random() < 0.5; m.weave = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random());
          if (d > 9 && d < 45 && m.rage <= 0 && Math.random() < 0.35) m.pauseT = 0.45 + Math.random() * 0.9;
          // Олег 13.10: посреди боя временами встаёт в рост, вскидывает руки и ревёт на лорда — пугает
          else if (!onHorse && !onBeast && d > 5 && d < 30 && (m.roarCd ?? 0) <= 0 && Math.random() < 0.45) { m.roarCd = 9 + Math.random() * 8; this.set(m, 'scream'); this.scream(m); break; }
        }
        if (d < MORAK_REACH && m.recT <= 0) { this.set(m, 'attack'); m.swingT = 0; m.hitDone = false; m.pauseT = 0; m.style = m.crawl ? 3 : Math.floor(Math.random() * 4); }
        else if ((m.pauseT ?? 0) > 0) { m.pauseT! -= dt; m.speed = 0; this.face(m, hp, dt); if (m.pauseT! <= 0) m.burstT = 1.3; }
        else if (d > MORAK_REACH - 1.4) {
          m.speed = m.recT > 0 ? WALK * 1.6 : (night ? RUN_NIGHT : RUN) * (m.crawl ? 1.1 : 1) * (m.burstT > 0 ? 1.3 : 1);
          // на четвереньках заходит дугой, а не по прямой — не угадать, с какой стороны выскочит
          let goal = hd;
          if (m.crawl && d > 7) { const sd = new pc.Vec3().cross(m.dir, hd); if (sd.lengthSq() > 1e-12) goal = hd.clone().add(sd.normalize().mulScalar(Math.sin(m.t * 1.9 + m.i) * (m.weave ?? 1) * Math.min(d, 16) * 0.55 / H.R)).normalize(); }
          if (!this.step(m, goal, m.speed, dt)) { m.speed = 0; this.face(m, hp, dt); }
        }
        else this.face(m, hp, dt);
        break;
      }
      case 'attack': {
        m.swingT += dt;
        this.face(m, hp, dt);
        const ph = m.swingT / MORAK_SWING;
        if (!m.hitDone && ph >= 0.56) {
          m.hitDone = true;
          if (night) H.hitBeasts(this.pos(m), m.fwd, MORAK_REACH, MORAK_ATK);
          const d = hp.clone().sub(this.pos(m)), dl = d.length();
          if (!onBeast && !safe && dl < MORAK_REACH + 1.4 && (dl < 2.2 || d.mulScalar(1 / dl).dot(m.fwd) > 0.2)) {
            const tp = hp.clone().add(hd.clone().mulScalar(2.4));
            if (onHorse) H.hurtHorse(MORAK_ATK);
            else if (H.heroJumping() || Math.random() < 0.08) H.floatText(tp, t('k.miss'), '#cfd8e6', false);
            else {
              const r = H.dmg(MORAK_ATK, H.heroDef());
              H.floatText(tp, `-${r.dmg}`, '#ff5a4a', true);
              H.hurtHero(r.dmg, t('k.morak_won'));
              H.thorns?.((a) => this.takeHit(m, a));
            }
          }
        }
        if (ph >= 1) { this.set(m, 'chase'); m.recT = 0.6; if (m.foe === 'beast') { m.foe = 'hero'; m.bf = null; } }
        break;
      }
      case 'listen': {
        // герой замер — Морак его не видит: стоит, вертит головой; дождался — уходит к дереву
        if (felt || m.rage > 0) { this.set(m, 'chase'); m.stillT = 0; break; }
        m.stillT += dt;
        m.fwd = rotAbout(m.fwd, m.dir, Math.sin(m.t * 1.3) * dt * 0.9).normalize();
        if (safe || m.stillT > (night ? STILL_T_NIGHT : STILL_T)) { this.set(m, 'return'); m.calm = CALM_T; }
        break;
      }
      case 'return': {
        if (this.arc(m.dir, m.tree) > 2.6) { m.speed = m.hideT > 0 ? RUN : WALK * 1.5; if (!this.step(m, m.tree, m.speed, dt)) { m.speed = 0; if (m.t > 40) m.dir = m.tree.clone(); } }
        else if (night && m.hideT <= 0) { this.set(m, 'wander'); m.goal = null; m.waitT = 1 + Math.random() * 3; }
        else { this.set(m, 'climb'); m.from = m.dir.clone(); m.to = m.tree.clone(); m.waitT = 1; }
        break;
      }
      case 'climb': {
        // waitT > 0 — лезет на дерево, иначе — слезает
        const up = m.waitT > 0, k = Math.min(1, m.t / 1.0);
        m.dir.lerp(m.from, m.to, k).normalize();
        m.lift = PERCH_H * m.sc * (up ? k : 1 - k);
        if (k >= 1) { if (up) { this.set(m, 'perch'); m.dir = m.tree.clone(); m.waitT = 4 + Math.random() * 10; } else { m.lift = 0; this.set(m, 'wander'); m.waitT = 0.5; } }
        break;
      }
      case 'wander': {
        if (!night) { this.set(m, 'return'); break; }
        if (m.waitT > 0) { m.waitT -= dt; break; }
        if (!m.goal) {
          const a = Math.random() * Math.PI * 2, r = (6 + Math.random() * (WANDER_R - 6)) / H.R;
          const e = this.anyTangent(m.tree), n = new pc.Vec3().cross(m.tree, e);
          m.goal = m.tree.clone().add(e.mulScalar(Math.cos(a) * r)).add(n.mulScalar(Math.sin(a) * r)).normalize();
          m.crawl = Math.random() < 0.4;      // ночью у дерева то бредёт, то ползёт
        }
        m.speed = WALK;
        if (this.arc(m.dir, m.goal) < 1.5 || !this.step(m, m.goal, WALK, dt) || m.t > 30) { m.goal = null; m.waitT = 1.5 + Math.random() * 5; m.speed = 0; m.t = 0; }
        break;
      }
    }
  }

  private draw(m: Morak, sl: Slot, dt: number, map: boolean): void {
    const H = this.host, h = sl.holder;
    const on = !map && !(m.mode === 'dead' && m.t > 25) && this.arc(m.dir, H.heroDir()) < SHOW_R + 20;
    if (h.enabled !== on) h.enabled = on;
    if (!on) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.8) : 0;
    const fe = fall * fall * (3 - 2 * fall);
    h.setPosition(this.pos(m, 0.25 * fe));
    H.orient(h, m.dir, 0, m.fwd);
    if (fe > 0) h.rotateLocal(-86 * fe, 0, 0);
    else if ((m.stun ?? 0) > 0) {   // ошеломлён: осел и шатается
      const tt = performance.now() / 1000, k = Math.min(1, m.stun! / 0.25);
      h.rotateLocal((8 + Math.sin(tt * 9) * 5) * k, Math.sin(tt * 12) * 15 * k, Math.sin(tt * 7.3) * 11 * k);
    } else if ((m.flinch ?? 0) > 0) h.rotateLocal(-24 * Math.min(1, m.flinch! / 0.2), 0, 0);              // отшатнулся
    else if (m.mode === 'scream') h.rotateLocal(-14 * Math.sin(Math.PI * Math.min(1, m.t / 1.1)), 0, 0);   // ревёт: в рост, откинувшись назад
    const moving = m.mode === 'chase' || m.mode === 'return' || m.mode === 'wander';
    sl.rig.update(dt, moving ? m.speed : 0, {
      perch: m.mode === 'perch' || (m.mode === 'climb' && (m.waitT > 0 ? m.t > 0.55 : m.t < 0.3)),
      spread: m.mode === 'leap' || m.mode === 'scream' || m.mode === 'dead',
      air: m.mode === 'leap' || m.mode === 'dead',
      atk: m.mode === 'attack' ? Math.min(1, m.swingT / MORAK_SWING) : 0,
      sniff: m.mode === 'listen' || (m.mode === 'chase' && (m.pauseT ?? 0) > 0) || (m.stun ?? 0) > 0,
      crawl: !!m.crawl && (m.mode === 'chase' || m.mode === 'wander' || m.mode === 'attack'),
      style: m.style ?? 0,
    });
    if (m.mode !== 'dead' && m.mode !== 'perch') {
      H.tag('morak' + m.slot, this.pos(m, MORAK_H + 0.9),
        `<div style="font:900 14px system-ui,sans-serif;color:#d8e6dc;text-align:center;text-shadow:0 1px 3px #000,0 0 8px #10301c">👁 ${t('k.morak')} · ${t('k.lvl')} ${MORAK_LVL}</div>`
        + (m.hp < MORAK_HP || this.fighting(m) ? H.hpBar(m.hp, MORAK_HP, 'linear-gradient(90deg,#1d3a2a,#8fc7a0)') : ''));
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    this.pool = [];
    try { this.voice?.destroy(); } catch { /* */ }
    try { this.leapSnd?.destroy(); } catch { /* */ }
  }
}

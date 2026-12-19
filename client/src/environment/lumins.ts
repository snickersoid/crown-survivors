// Люмины (Олег 06.10, только стейдж): монстры шахт. Днём сидят под землёй, ночью выходят у своей шахты,
// бродят, волоча длинные пальцы; заметив лорда — раскрывают пасть, растопыривают пальцы, орут и гонятся
// со скоростью волка. На гору не лезут: лорд забрался высоко — Люмин уходит. Модель Meshy V2Srhz
// (planet_lumin.glb, 79 костей: jaw0, fl*/fr* — пальцы). Хост — тот же, что у Мораков (MorakHost).
import * as pc from 'playcanvas';
import { Q_LEVEL } from './quality';
import { t } from '../i18n';
import type { MorakHost } from './moraks';

const LUMIN_URL = 'assets/models/planet_lumin.glb';
const LUMIN_SC = 1.9, LUMIN_H = 3.2;       // модель 1.7 → ~3.2
const LUMIN_HP = 1100, LUMIN_ATK = 35, LUMIN_DEF = 40, LUMIN_LVL = 30;
const LUMIN_GOLD = 150, LUMIN_RESPAWN = 10 * 60;
const WALK = 2.2, RUN = 18.6;              // бег — как у волка (6.2 × WOLF_FAST)
const TRIGGER = 70, LEASH = 320, REACH = 3.6, SWING = 1.2;
const WANDER_R = 30;
const CLIMB_MAX = 3;                       // выше над землёй Люмин не лезет (подножье)
const HERO_HIGH = 7;                       // лорд выше — «на вершине», Люмин теряет интерес
const ACT_R = 380;
const SHOW_R = [150, 190, 230, 320][Q_LEVEL] ?? 190;
const POOL = [2, 3, 4, 6][Q_LEVEL] ?? 3;

type Mode = 'hidden' | 'wander' | 'scream' | 'chase' | 'attack' | 'return' | 'dead';
interface Lumin { mine: pc.Vec3; dir: pc.Vec3; fwd: pc.Vec3; mode: Mode; t: number; hp: number; speed: number; slot: number; goal: pc.Vec3 | null; waitT: number; swingT: number; hitDone: boolean; calm: number; respawnAt: number; emerge: number; crawl?: boolean; gaitT?: number; style?: number;
  flinch?: number; stun?: number; poise?: number }   // Олег 13.10: отшатнулся от удара / ошеломлён серией ударов
interface Bone { e: pc.Entity; bind: pc.Quat; pw: pc.Quat; pwi: pc.Quat }
interface Slot { holder: pc.Entity; bones: Map<string, Bone>; owner: number; ph: number; open: number; spread: number; atk: number; crawl: number; tw: number; twT: number; twG: number; snT?: number; sn?: number }   // sn — с, сколько ещё скалится; snT — до следующего оскала

const X = new pc.Vec3(1, 0, 0), Y = new pc.Vec3(0, 1, 0), Z = new pc.Vec3(0, 0, 1);
const qa = new pc.Quat(), qb = new pc.Quat(), qc = new pc.Quat();

export class Lumins {
  private list: Lumin[] = [];
  private near: Lumin[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private destroyed = false;
  private scanT = 0;

  constructor(private host: MorakHost, mines: pc.Vec3[]) {
    for (const d of mines) {
      const dir = d.clone().normalize();
      this.list.push({ mine: dir.clone(), dir, fwd: this.anyTangent(dir), mode: 'hidden', t: 0, hp: LUMIN_HP, speed: 0, slot: -1, goal: null, waitT: 0, swingT: 0, hitDone: false, calm: 0, respawnAt: 0, emerge: 0 });
    }
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.host.R; }
  private anyTangent(d: pc.Vec3): pc.Vec3 { return new pc.Vec3().cross(d, Math.abs(d.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(); }
  private tangentTo(from: pc.Vec3, to: pc.Vec3): pc.Vec3 | null {
    const v = to.clone().sub(from);
    v.sub(from.clone().mulScalar(v.dot(from)));
    return v.lengthSq() < 1e-12 ? null : v.normalize();
  }
  private pos(m: Lumin, lift = 0): pc.Vec3 { return m.dir.clone().mulScalar(this.host.R + this.host.ground(m.dir) + lift - (1 - m.emerge) * LUMIN_H); }
  private shown(m: Lumin): boolean { return m.slot >= 0 && this.pool[m.slot]!.holder.enabled && m.mode !== 'hidden'; }
  private fighting(m: Lumin): boolean { return m.mode === 'chase' || m.mode === 'attack' || m.mode === 'scream'; }
  private set(m: Lumin, mode: Mode): void { m.mode = mode; m.t = 0; m.speed = 0; }

  /** Шаг по шару; в воду, сквозь скалы и выше подножья гор не идёт. */
  private step(m: Lumin, goal: pc.Vec3, speed: number, dt: number): boolean {
    const want = this.tangentTo(m.dir, goal);
    if (!want) return false;
    const R = this.host.R, st = speed * dt, g0 = this.host.ground(m.dir);
    for (const defl of [0, 0.6, -0.6, 1.2, -1.2]) {
      const md = defl ? qa.setFromAxisAngle(m.dir, defl * 57.3).transformVector(want, new pc.Vec3()) : want;
      const cand = m.dir.clone().add(md.clone().mulScalar(st / R)).normalize();
      const g = this.host.ground(cand);
      if (g - g0 > 0.4 + st * 1.2 || (g > CLIMB_MAX && g > g0) || this.host.isOcean(cand)) continue;
      m.dir = cand;
      const f = md.clone().sub(cand.clone().mulScalar(md.dot(cand)));
      if (f.lengthSq() > 1e-8) m.fwd.lerp(m.fwd, f.normalize(), Math.min(1, dt * 6)).normalize();
      return true;
    }
    return false;
  }
  private face(m: Lumin, p: pc.Vec3, dt: number): void {
    const f = this.tangentTo(m.dir, p.clone().normalize());
    if (f) m.fwd.lerp(m.fwd, f, Math.min(1, dt * 7)).normalize();
  }

  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const p = this.pos(m, LUMIN_H * 0.5), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  engaged(): boolean {
    for (const m of this.near) if (this.fighting(m) && this.shown(m) && this.arc(m.dir, this.host.heroDir()) < 40) return true;
    return false;
  }
  meleeHit(hp: pc.Vec3, f: pc.Vec3, atk: number, reach: number): void {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const d = this.pos(m).sub(hp), dl = d.length();
      if (dl > reach + 1.2 || (dl > 1.6 && d.mulScalar(1 / dl).dot(f) < 0.1)) continue;
      this.takeHit(m, atk);
    }
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      const v = p.clone().sub(this.pos(m)), h = Math.max(0.4, Math.min(LUMIN_H, v.dot(m.dir)));
      if (v.sub(m.dir.clone().mulScalar(h)).lengthSq() > 1.4 * 1.4) continue;
      this.takeHit(m, atk);
      return true;
    }
    return false;
  }
  private takeHit(m: Lumin, atk: number): { dmg: number; kill: boolean } {
    const H = this.host, r = H.dmg(atk, LUMIN_DEF);
    m.hp -= r.dmg;
    H.floatText(this.pos(m, LUMIN_H + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    H.hitAt?.(this.pos(m, LUMIN_H * 0.55));
    if (m.hp <= 0) {
      this.set(m, 'dead'); m.hp = 0; m.respawnAt = Date.now() + LUMIN_RESPAWN * 1000;
      H.toast(`☠️ Lumin +${H.reward(LUMIN_GOLD)} 🪙`);
      H.killXp(LUMIN_LVL, LUMIN_HP);
      return { dmg: r.dmg, kill: true };
    }
    m.calm = 0;
    if (m.mode === 'wander' || m.mode === 'return') this.set(m, 'chase');
    // Олег 13.10: отдача удара — отшатнулся с раскрытой пастью; серия ударов ошеломляет (шатается, не бьёт)
    m.poise = (m.poise ?? 0) + (r.crit ? 2 : 1);
    const daze = m.poise >= 4, away = this.tangentTo(m.dir, H.heroDir());
    if (away) { const f = m.fwd.clone(); this.step(m, m.dir.clone().sub(away.mulScalar(8 / H.R)).normalize(), daze ? 1.2 : r.crit ? 0.8 : 0.4, 1); m.fwd.copy(f); }
    m.flinch = 0.26;
    if (daze) {
      m.poise = 0; m.stun = 1.1;
      if (m.mode === 'attack') this.set(m, 'chase');
      H.floatText(this.pos(m, LUMIN_H + 1.3), '💫', '#ffe9a0', false); H.dazed?.();
    }
    return { dmg: r.dmg, kill: false };
  }
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    const hp = this.host.heroPos();
    let best: Lumin | null = null, bd = 45;
    for (const m of this.near) {
      if (!this.fighting(m) || !this.shown(m)) continue;
      const d = this.pos(m).distance(hp);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.pos(m), alive: () => this.fighting(m) && this.shown(m), hit: (atk) => this.takeHit(m, atk) };
  }
  targets(): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    const out = [];
    for (const m of this.near) {
      if (m.mode === 'dead' || !this.shown(m)) continue;
      out.push({ pos: () => this.pos(m), at: () => this.pos(m), alive: () => m.mode !== 'dead' && this.shown(m), hit: (atk: number) => this.takeHit(m, atk), h: LUMIN_H, r: 1.1 });
    }
    return out;
  }
  heroLost(): void {
    for (const m of this.near) if (this.fighting(m)) { this.set(m, 'return'); m.calm = 10; }
  }
  /** Олег 12.10: шахта, чей Люмин убит и ещё не возродился, — через неё можно спуститься в пещеру. r — радиус поиска от лорда, м. */
  openMine(r: number): pc.Vec3 | null {
    const hd = this.host.heroDir(), now = Date.now();
    for (const m of this.list) if (m.mode === 'dead' && now < m.respawnAt && this.arc(m.mine, hd) < r) return m.mine;
    return null;
  }

  private makeSlot(): Slot | null {
    if (!this.res) return null;
    const model = this.res.instantiateRenderEntity({ castShadows: Q_LEVEL >= 2, receiveShadows: false });
    model.setLocalScale(LUMIN_SC, LUMIN_SC, LUMIN_SC);
    for (const c of model.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
      const mt = (mi.material as pc.StandardMaterial).clone();
      mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.7, 0.9, 1); mt.emissiveIntensity = 0.3;
      mt.useMetalness = false; mt.specular = new pc.Color(0, 0, 0); mt.gloss = 0;
      mt.update();
      mi.material = mt;
    }
    const holder = new pc.Entity('kw-lumin', this.host.app);
    holder.addChild(model);
    this.host.app.root.addChild(holder);
    // кости: исходный поворот + поворот родителя в осях модели (позы задаются в осях модели: +Z — морда, +Y — вверх)
    const bones = new Map<string, Bone>();
    const inv = model.getRotation().clone().invert();
    const walk = (e: pc.Entity): void => {
      for (const ch of e.children as pc.Entity[]) {
        if (/^(root|pelvis|sp|nk|head|jaw|snout|a[lr]|l[lr]|f[lr])\d/.test(ch.name) || ch.name === 'head') {
          const pw = new pc.Quat().mul2(inv, (ch.parent as pc.Entity).getRotation());
          bones.set(ch.name, { e: ch, bind: ch.getLocalRotation().clone(), pw, pwi: pw.clone().invert() });
        }
        walk(ch);
      }
    };
    walk(model);
    holder.enabled = false;
    return { holder, bones, owner: -1, ph: Math.random() * 6, open: 0, spread: 0, atk: 0, crawl: 0, tw: 0, twT: 0, twG: 0 };
  }
  /** Повернуть кость на угол (град) вокруг оси модели поверх исходной позы. */
  private rot(sl: Slot, name: string, ax: number, ay = 0, az = 0): void {
    const b = sl.bones.get(name);
    if (!b) return;
    qa.setFromAxisAngle(X, ax);
    if (ay) qa.mul2(qb.setFromAxisAngle(Y, ay), qa);
    if (az) qa.mul2(qb.setFromAxisAngle(Z, az), qa);
    qc.mul2(b.pwi, qa).mul(b.pw).mul(b.bind);
    b.e.setLocalRotation(qc);
  }
  private pose(sl: Slot, m: Lumin, dt: number): void {
    const k = Math.min(1, dt * 7);
    const scream = m.mode === 'scream' || m.mode === 'dead';
    // Олег 13.10: пасть живёт своей жизнью. В погоне — то сомкнута, то скалится; перед укусом распахнута во всю ширь
    // и щёлкает в момент удара; от попадания — раскрыта в вопле; ошеломлён — челюсть отвисла.
    const fl = Math.min(1, (m.flinch ?? 0) / 0.2), stun = (m.stun ?? 0) > 0 && m.mode !== 'dead';
    sl.snT = (sl.snT ?? 1) - dt;
    if (sl.snT <= 0) { sl.snT = 1.2 + Math.random() * 2.8; sl.sn = 0.45 + Math.random() * 0.5; }
    sl.sn = Math.max(0, (sl.sn ?? 0) - dt);
    const ph = m.mode === 'attack' ? Math.min(1, m.swingT / SWING) : 0;
    const want = scream ? 1 : fl > 0 ? 1 : stun ? 0.3 : m.mode === 'attack' ? (ph < 0.46 ? 1 : ph < 0.62 ? 0 : 0.45) : m.mode === 'chase' ? (sl.sn > 0 ? 0.85 : 0.12) : m.mode === 'wander' && sl.sn > 0.5 ? 0.3 : 0;
    sl.open += (want - sl.open) * Math.min(1, dt * (want < sl.open ? 22 : 11));
    sl.spread += ((scream ? 1 : m.mode === 'attack' ? 0.6 : 0) - sl.spread) * k;
    sl.atk += ((m.mode === 'attack' ? Math.sin(Math.min(1, m.swingT / SWING) * Math.PI) : 0) - sl.atk) * Math.min(1, dt * 14);
    sl.ph += dt * (1.6 + m.speed * 0.55);
    const s = Math.sin(sl.ph), c = Math.cos(sl.ph), amp = Math.min(1, m.speed / 3);
    const run = Math.min(1, m.speed / RUN);
    // Олег 12.10: временами несётся согнувшись пополам, загребая землю руками; голова рывком клонится набок; бьёт то одной, то двумя
    sl.crawl += ((m.crawl && (m.mode === 'chase' || m.mode === 'wander') ? 1 : 0) - sl.crawl) * Math.min(1, dt * 4);
    sl.twT -= dt;
    if (sl.twT <= 0) { sl.twT = 0.5 + Math.random() * 2.2; sl.twG = (Math.random() * 2 - 1) * 34; }
    sl.tw += (sl.twG - sl.tw) * Math.min(1, dt * 20);
    const cr = sl.crawl * (1 - sl.spread), st = m.style ?? 0;
    const hitL = st === 2 ? 0 : 1, hitR = st === 1 ? 0 : 1, twist = (st === 1 ? 1 : st === 2 ? -1 : 0) * 30 * sl.atk;
    // туловище: покачивание, на бегу сильнее наклон вперёд; при крике — выпрямляется, голова вверх
    // отшатнулся — корпус и голова откинуты назад; ошеломлён — обмяк, голова мотается
    const wob = stun ? Math.sin(sl.ph * 6) : 0, sag = stun ? 1 : 0;
    this.rot(sl, 'sp0', 6 * run - 14 * sl.spread + 2 * Math.sin(sl.ph * 0.5) + 38 * cr - 20 * fl + 16 * sag, twist + 10 * wob, 4 * s * amp + 7 * wob);
    this.rot(sl, 'sp1', 4 * run - 8 * sl.spread + 30 * cr - 12 * fl + 10 * sag, 8 * s * amp * cr);
    this.rot(sl, 'nk0', -18 * sl.open - 30 * cr + 14 * sag, 0, sl.tw * 0.4 + 12 * wob);
    this.rot(sl, 'head', -16 * sl.open + 3 * Math.sin(sl.ph * 0.7) - 28 * cr - 14 * fl + 12 * sag, 5 * s * amp * (1 - sl.open) - twist + 18 * wob, sl.tw * 0.6);
    this.rot(sl, 'jaw0', 38 * sl.open + (sl.open > 0.5 ? 3 * Math.sin(sl.ph * 9) : 0));
    this.rot(sl, 'snout0', -10 * sl.open);
    // ноги
    this.rot(sl, 'll0', 26 * s * amp); this.rot(sl, 'll1', -18 * Math.max(0, -c) * amp);
    this.rot(sl, 'lr0', -26 * s * amp); this.rot(sl, 'lr1', -18 * Math.max(0, c) * amp);
    // руки: волочатся (едва качаются); при крике разведены в стороны и вперёд; удар — мах вперёд
    const up = -55 * sl.spread, paw = -60 * cr;      // согнувшись — руки отвесно к земле и шагают как лапы
    this.rot(sl, 'al1', up - 70 * sl.atk * hitL - 5 * s * amp + paw - 22 * s * amp * cr, 0, -28 * sl.spread);
    this.rot(sl, 'ar1', up - 70 * sl.atk * hitR + 5 * s * amp + paw + 22 * s * amp * cr, 0, 28 * sl.spread);
    this.rot(sl, 'al2', -20 * sl.spread + 30 * sl.atk * hitL); this.rot(sl, 'ar2', -20 * sl.spread + 30 * sl.atk * hitR);
    // пальцы: веером
    for (const side of ['fl', 'fr']) for (let i = 0; i < 5; i++) {
      const fan = (i - 2) * 16 * sl.spread * (side === 'fl' ? -1 : 1);
      this.rot(sl, `${side}${i}_0`, -22 * sl.spread + 4 * Math.sin(sl.ph * 0.8 + i), 0, fan);
      this.rot(sl, `${side}${i}_1`, -12 * sl.spread);
    }
  }

  private scan(hd: pc.Vec3): void {
    const now = Date.now();
    this.near = [];
    for (const m of this.list) {
      const d = this.arc(m.dir, hd);
      if (d < ACT_R) this.near.push(m);
      else if (m.mode !== 'dead' || now > m.respawnAt) { if (m.slot >= 0) { this.pool[m.slot]!.owner = -1; this.pool[m.slot]!.holder.enabled = false; m.slot = -1; } m.dir = m.mine.clone(); m.mode = 'hidden'; m.emerge = 0; m.hp = LUMIN_HP; }
    }
    if (!this.near.length) return;
    if (!this.res) { if (!this.loading) { this.loading = true; void this.host.loadGlb(LUMIN_URL).then((r) => { if (r && !this.destroyed) this.res = r; }); } return; }
    this.near.sort((a, b) => this.arc(a.dir, hd) - this.arc(b.dir, hd));
    for (let i = 0; i < this.near.length; i++) {
      const m = this.near[i]!, li = this.list.indexOf(m);
      if (i >= POOL || m.mode === 'hidden') { if (m.slot >= 0) { this.pool[m.slot]!.owner = -1; this.pool[m.slot]!.holder.enabled = false; m.slot = -1; } continue; }
      if (m.slot >= 0) continue;
      let si = this.pool.findIndex((s) => s.owner < 0);
      if (si < 0 && this.pool.length < POOL) { const s = this.makeSlot(); if (s) { this.pool.push(s); si = this.pool.length - 1; } }
      if (si >= 0) { this.pool[si]!.owner = li; m.slot = si; }
    }
  }

  update(dt: number): void {
    if (this.destroyed || !this.list.length) return;
    try {
      const H = this.host, hd = H.heroDir(), hp = H.heroPos();
      this.scanT -= dt;
      if (this.scanT <= 0) { this.scanT = 0.5; this.scan(hd); }
      const night = H.isNight(), safe = H.heroSafe(), map = H.mapMode(), high = H.ground(hd) > HERO_HIGH;
      for (const m of this.near) {
        this.think(m, dt, hd, hp, night, safe || high);
        if (m.slot >= 0) this.draw(m, this.pool[m.slot]!, dt, map);
      }
    } catch (e) { console.warn('[lumin]', e); }
  }

  private think(m: Lumin, dt: number, hd: pc.Vec3, hp: pc.Vec3, night: boolean, safe: boolean): void {
    const H = this.host;
    m.t += dt; m.calm = Math.max(0, m.calm - dt);
    const d = this.arc(m.dir, hd);
    m.emerge = Math.max(0, Math.min(1, m.emerge + (m.mode === 'hidden' ? -dt : dt) / 1.6));
    m.flinch = Math.max(0, (m.flinch ?? 0) - dt); m.poise = Math.max(0, (m.poise ?? 0) - dt * 0.3);
    if ((m.stun ?? 0) > 0) {
      if (m.mode !== 'chase' && m.mode !== 'attack') m.stun = 0;
      else {
        m.stun! -= dt; m.speed = 0;
        if (m.stun! <= 0) this.set(m, 'scream');   // очнулся — вопит на лорда, раскинув лапы, и снова бросается
        return;
      }
    }
    switch (m.mode) {
      case 'hidden':
        // днём — под землёй; ночью выбирается из шахты
        if (night && m.calm <= 0) { this.set(m, 'wander'); m.goal = null; m.waitT = 2; }
        break;
      case 'wander': {
        if (!night) { this.set(m, 'return'); break; }
        if (!safe && m.calm <= 0 && d < TRIGGER * (H.sightMul?.() ?? 1) && m.emerge >= 1) { this.set(m, 'scream'); break; }
        if (m.waitT > 0) { m.waitT -= dt; m.speed = 0; break; }
        if (!m.goal) {
          const a = Math.random() * 6.283, r = 8 + Math.random() * WANDER_R, t1 = this.anyTangent(m.mine), t2 = new pc.Vec3().cross(m.mine, t1);
          m.goal = m.mine.clone().add(t1.mulScalar(Math.cos(a) * r / H.R)).add(t2.mulScalar(Math.sin(a) * r / H.R)).normalize();
        }
        m.speed = WALK;
        if (this.arc(m.dir, m.goal) < 1.5 || !this.step(m, m.goal, WALK, dt)) { m.goal = null; m.waitT = 1.5 + Math.random() * 4; m.speed = 0; }
        break;
      }
      case 'scream':
        this.face(m, hp, dt);
        if (m.t > 1.5) this.set(m, 'chase');
        break;
      case 'chase': {
        if (!night || safe || this.arc(m.dir, m.mine) > LEASH || d > TRIGGER * 2.5) { this.set(m, 'return'); m.calm = 8; break; }
        m.gaitT = (m.gaitT ?? 0) - dt;
        if (m.gaitT <= 0) { m.gaitT = 2 + Math.random() * 4; m.crawl = Math.random() < 0.5; }
        if (d < REACH) { this.set(m, 'attack'); m.swingT = 0; m.hitDone = false; m.style = Math.floor(Math.random() * 3); break; }
        m.speed = RUN;
        if (!this.step(m, hd, RUN, dt)) { m.speed = 0; this.face(m, hp, dt); if (m.t > 5) { this.set(m, 'return'); m.calm = 8; } } else m.t = 0;
        break;
      }
      case 'attack':
        this.face(m, hp, dt);
        m.swingT += dt;
        if (!m.hitDone && m.swingT > SWING * 0.5) {
          m.hitDone = true;
          if (d < REACH + 1 && !safe && !H.heroJumping()) { H.hurtHero(H.dmg(LUMIN_ATK, H.heroDef()).dmg, 'Lumin'); H.thorns?.((a) => this.takeHit(m, a)); }
        }
        if (m.swingT > SWING) this.set(m, 'chase');
        break;
      case 'return':
        m.speed = night ? WALK * 2 : RUN * 0.5;
        if (this.arc(m.dir, m.mine) < 2 || !this.step(m, m.mine, m.speed, dt)) { m.dir = m.mine.clone(); if (night) { this.set(m, 'wander'); m.goal = null; m.waitT = 3; } else this.set(m, 'hidden'); }
        m.hp = Math.min(LUMIN_HP, m.hp + 40 * dt);
        break;
      case 'dead':
        if (Date.now() > m.respawnAt) { m.dir = m.mine.clone(); m.hp = LUMIN_HP; m.emerge = 0; m.calm = 5; this.set(m, 'hidden'); }
        break;
    }
  }

  private draw(m: Lumin, sl: Slot, dt: number, map: boolean): void {
    const H = this.host, h = sl.holder;
    const on = !map && m.mode !== 'hidden' || (!map && m.emerge > 0);
    const vis = on && !(m.mode === 'dead' && m.t > 25) && this.arc(m.dir, H.heroDir()) < SHOW_R + 20;
    if (h.enabled !== vis) h.enabled = vis;
    if (!vis) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.8) : 0;
    h.setPosition(this.pos(m, 0.2 * fall));
    H.orient(h, m.dir, 0, m.fwd);
    if (fall > 0) h.rotateLocal(-86 * fall * fall * (3 - 2 * fall), 0, 0);
    this.pose(sl, m, dt);
    if (m.mode !== 'dead' && m.emerge >= 1) {
      H.tag('lumin' + m.slot, this.pos(m, LUMIN_H + 0.8),
        `<div style="font:900 14px system-ui,sans-serif;color:#cfe9ff;text-align:center;text-shadow:0 1px 3px #000,0 0 8px #0b2a44">🕯 Lumin · ${t('k.lvl')} ${LUMIN_LVL}</div>`
        + (m.hp < LUMIN_HP || this.fighting(m) ? H.hpBar(m.hp, LUMIN_HP, 'linear-gradient(90deg,#16324a,#8fd0ff)') : ''));
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    this.pool = [];
  }
}

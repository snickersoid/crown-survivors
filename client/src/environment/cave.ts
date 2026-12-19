import * as pc from 'playcanvas';
import { DK_SCONCE } from './dungeon-kit';
import { HumanoidRig } from '../entities/humanoid-rig';
import { BeastRig } from '../entities/beast-rig';
import { MorakRig } from '../entities/morak-rig';
import { Q_LEVEL } from './quality';
import { t } from '../i18n';

// ══ Пещера (Дрон 05.10) ══
// Три подземных этажа-лабиринта: 1 — скелеты ур. 15–20, 2 — волки ур. 25–30, 3 — Мораки ур. 40.
// Чем дальше от входа, тем выше уровень. В конце этажа портал на следующий, с третьего — на свою землю.
// Лут — только золото (сразу при убийстве): 5–10 / 20–30 / 50–100.
// Дёшево для телефона: этаж — один запечённый меш (свет факелов в цветах вершин, без источников света),
// собран только текущий этаж; моделей мобов — маленький пул ближайших.

const WOLF_URL = 'assets/models/planet_wolf_rig.glb';
const MORAK_URL = 'assets/models/planet_morak.glb';
const CELL = 7;                    // м — клетка лабиринта (ширина коридора)
const WALL_H = 6.5;
const SUB = 4;                     // делений на клетку — для запечённого света и неровностей камня
// Олег 12.10 «как настоящая пещера»: ходы трёх видов, как в известняковых пещерах, — низкая округлая труба,
// высокий узкий каньон и зал; стены и свод неровные, со свода висят сталактиты, у стен — сталагмиты и колонны,
// в тупиках светятся кристаллы. Сетка проходов и столкновения прежние — меняется только камень.
const ROUGH = 0.75;                // м — насколько стены гуляют от ровной плоскости
const CHAMBERS = 3;                // залов на этаж (3×3 клетки)

function h3(i: number, j: number, k: number): number {
  let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
/** Плавный шум −1..1. */
function vnoise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number): number => a + (b - a) * t;
  return L(L(L(h3(i, j, k), h3(i + 1, j, k), u), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v),
    L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w) * 2 - 1;
}
const sm = (t: number): number => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c); };
const POOL = [4, 5, 6, 8][Q_LEVEL] ?? 5;
const SHOW_R = 48;                 // дальше моб без модели (всё равно в темноте)
const RESPAWN = 5 * 60;            // с
const CORPSE_T = 10 * 60;          // с лежит необысканное тело (Дрон 10.10)
const CORPSE_LOOTED = 5;           // с лежит тело после обыска
const FLINCH = 0.28;               // с моб отшатывается от удара
const LEASH = 10;                  // клеток пути до лорда — дальше моб возвращается на пост
const PORTAL_R = 2.2;

type Kind = 'skel' | 'wolf' | 'morak';
interface FloorDef {
  kind: Kind; n: number; seed: number; mobs: number;
  lvl: [number, number]; hp: [number, number]; atk: [number, number]; def: [number, number]; gold: [number, number];
  sight: number; speed: number; reach: number; swing: number; h: number; sc: [number, number];
  tint: [number, number, number];
}
// Статы — по образцу мобов поверхности (скелет 5 ур. 320/10/20, волк 20 ур. 1500/40/100, Морак 40 ур. 2200/110/80).
const FLOORS: FloorDef[] = [
  { kind: 'skel', n: 7, seed: 0xca7e01, mobs: 16, lvl: [15, 20], hp: [850, 930], atk: [31, 34], def: [30, 40], gold: [5, 10],
    sight: 3, speed: 5.2, reach: 2.3, swing: 1.1, h: 2.5, sc: [1.15, 1.35], tint: [1.0, 0.92, 0.8] },
  { kind: 'wolf', n: 7, seed: 0xca7e02, mobs: 13, lvl: [25, 30], hp: [1500, 1650], atk: [52, 57], def: [100, 110], gold: [20, 30],
    sight: 4, speed: 9.5, reach: 2.6, swing: 0.9, h: 2.0, sc: [1.05, 1.25], tint: [0.72, 0.86, 1.0] },
  { kind: 'morak', n: 6, seed: 0xca7e03, mobs: 9, lvl: [40, 40], hp: [2450, 2450], atk: [94, 94], def: [80, 80], gold: [50, 100],
    sight: 4, speed: 9, reach: 4.4, swing: 1.5, h: 2.9, sc: [1.3, 1.3], tint: [0.78, 1.0, 0.82] },
];

export interface CaveSkel { entity: pc.Entity; play(): void; update(dt: number): void; reset(): void }
export interface CaveHost {
  app: pc.AppBase;
  R: number;
  heroDir(): pc.Vec3;
  heroPos(): pc.Vec3;
  /** Камера за спиной лорда (null — вид от первого лица): моб, вставший между ней и лордом, не рисуется. */
  camPos?(): pc.Vec3 | null;
  /** Олег 13.10: куда пришёлся удар по мобу — там вспышка и брызги. */
  hitAt?(p: pc.Vec3, kind?: 'flesh' | 'bone' | 'oil'): void;
  dazed?(): void;
  heroDef(): number;
  heroJumping(): boolean;
  hurtHero(dmg: number, why: string): void;
  thorns?(hit: (atk: number) => unknown): void;
  /** Лошадь хозяина как цель (null — её нет / под седлом / ранена) и удар по ней. */
  horsePos(): pc.Vec3 | null;
  hurtHorse(atk: number): void;
  dmg(atk: number, def: number): { dmg: number; crit: boolean };
  floatText(p: pc.Vec3, txt: string, color: string, big: boolean): void;
  tag(key: string, p: pc.Vec3, html: string): void;
  hpBar(hp: number, max: number, color: string): string;
  toast(msg: string): void;
  /** Дрон 10.10: монстр убит лордом — опыт облику и питомцам. */
  killXp(lvl: number, hp: number): void;
  /** Звук попадания по монстру (нет звука — ничего). */
  hitSnd?(kill: boolean): void;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  inst(res: pc.ContainerResource): pc.Entity;
  /** Meshy-скелет со своим клипом ходьбы (нет модели — null). */
  skel(): CaveSkel | null;
  mapMode(): boolean;
  reward(gold: number): number;
  /** Поставить лорда в точку пещеры лицом вдоль fwd. */
  place(dir: pc.Vec3, fwd: pc.Vec3): void;
  /** Лорд прошёл портал третьего этажа — на свою землю. */
  home(): void;
}

type Mode = 'idle' | 'chase' | 'attack' | 'return' | 'dead';
interface Mob {
  i: number; px: number; pz: number;          // пост
  x: number; z: number; fx: number; fz: number;
  lvl: number; maxHp: number; hp: number; atk: number; def: number; sc: number;
  mode: Mode; t: number; speed: number; swingT: number; hitDone: boolean; recT: number;
  home: Int16Array;                           // поле путей до поста
  slot: number; hitAt: number;
  foe: boolean;                               // true — переагрился на лошадь (она его ударила)
  loot: number;                               // золото в теле (0 — пусто / обыскано)
  goneAt: number;                             // когда тело исчезнет (мс)
  flinch: number; kx: number; kz: number;     // отшатнулся от удара: таймер и скорость отброса
  // Олег 12.10 «живые и страшные»: 0 обычный удар, 1 прыжок издалека, 2 ложный выпад, 3 двойной
  style?: number; swK?: number; hit2?: boolean; quick?: boolean;
  gaitT?: number; pauseT?: number; burstT?: number; leapCd?: number;
  poise?: number; daze?: number;              // Олег 13.10: стойкость (копится от ударов) и сколько ещё ошеломлён
}
interface DeadRec { until: number; goneAt: number; gold: number; x: number; z: number }
interface Slot { holder: pc.Entity; owner: number; skel?: CaveSkel; hrig?: HumanoidRig | null; body?: pc.Entity; beast?: BeastRig | null; mrig?: MorakRig }

export class Cave {
  active = false;
  floor = 0;
  private t1: pc.Vec3; private t2: pc.Vec3;
  private root: pc.Entity | null = null;
  private portal: pc.Entity | null = null;
  private flameMat: pc.StandardMaterial | null = null;
  private tex: pc.Texture | null = null;
  private G = 0;
  private open = new Uint8Array(0);
  private dist: Int16Array = new Int16Array(0);          // пути от входа
  private hf: Int16Array = new Int16Array(0);            // пути от клетки лорда
  private hCell = -1;
  private startC = 0; private endC = 0;
  private mobs: Mob[] = [];
  private pool: Slot[] = [];
  private res: pc.ContainerResource | null = null;
  private dead = new Map<string, DeadRec>();  // «этаж:моб» → когда воскреснет, тело и золото в нём
  private sparks: { e: pc.Entity; v: pc.Vec3; t: number }[] = [];
  private sparkMat: pc.StandardMaterial | null = null;
  private scanT = 0; private T = 0; private gen = 0;
  private destroyed = false;

  constructor(private host: CaveHost, readonly center: pc.Vec3) {
    this.center = center.clone().normalize();
    let a = new pc.Vec3(0, 1, 0).sub(this.center.clone().mulScalar(this.center.y));
    if (a.lengthSq() < 1e-4) a = new pc.Vec3(1, 0, 0).sub(this.center.clone().mulScalar(this.center.x));
    this.t1 = a.normalize();
    this.t2 = new pc.Vec3().cross(this.center, this.t1).normalize();
    host.app.assets.loadFromUrl('assets/textures/rock/color.jpg', 'texture', (err, asset) => {
      if (err || !asset?.resource || this.destroyed) return;
      const tex = asset.resource as pc.Texture;
      tex.addressU = pc.ADDRESS_REPEAT; tex.addressV = pc.ADDRESS_REPEAT;
      this.tex = tex;
      this.applyTex();
    });
  }

  // ——— геометрия: локальные метры (x вдоль t1, z вдоль t2) ↔ направление на шаре ———
  private dirOf(x: number, z: number): pc.Vec3 {
    const R = this.host.R, c = this.center, a = this.t1, b = this.t2;
    return new pc.Vec3(c.x + (a.x * x + b.x * z) / R, c.y + (a.y * x + b.y * z) / R, c.z + (a.z * x + b.z * z) / R).normalize();
  }
  private localOf(d: pc.Vec3): [number, number] {
    const k = this.host.R / Math.max(1e-6, d.dot(this.center));
    return [d.dot(this.t1) * k, d.dot(this.t2) * k];
  }
  private pos(x: number, z: number, lift = 0): pc.Vec3 { return this.dirOf(x, z).mulScalar(this.host.R + lift); }
  private fwdOf(fx: number, fz: number): pc.Vec3 { return new pc.Vec3(this.t1.x * fx + this.t2.x * fz, this.t1.y * fx + this.t2.y * fz, this.t1.z * fx + this.t2.z * fz); }
  private cx(i: number): number { return (i - (this.G - 1) / 2) * CELL; }
  private cellAt(x: number, z: number): number {
    const i = Math.floor(x / CELL + this.G / 2), j = Math.floor(z / CELL + this.G / 2);
    return i < 0 || j < 0 || i >= this.G || j >= this.G ? -1 : j * this.G + i;
  }
  private isOpen(x: number, z: number): boolean { const c = this.cellAt(x, z); return c >= 0 && this.open[c] === 1; }
  private mobPos(m: Mob, lift = 0): pc.Vec3 { return this.pos(m.x, m.z, lift); }

  /** Стена пещеры: лорду в точку d нельзя. */
  blocked(d: pc.Vec3): boolean {
    if (!this.active) return false;
    const [x, z] = this.localOf(d), m = 0.7;
    return !(this.isOpen(x - m, z - m) && this.isOpen(x + m, z - m) && this.isOpen(x - m, z + m) && this.isOpen(x + m, z + m));
  }
  /** Точка внутри камня (стрела воткнулась). */
  solid(p: pc.Vec3): boolean {
    if (!this.active) return false;
    const [x, z] = this.localOf(p.clone().normalize());
    return !this.isOpen(x, z) || p.length() > this.host.R + WALL_H;
  }

  // ——— спутник лорда (лошадь): ходит по тем же коридорам ———
  /** Точка в открытой клетке (не в камне). */
  openAt(d: pc.Vec3): boolean { const [x, z] = this.localOf(d); return this.isOpen(x, z); }
  /** Сколько клеток пути от точки до лорда (−1 — пути нет / точка в камне). */
  pathLen(d: pc.Vec3): number {
    const [x, z] = this.localOf(d), c = this.cellAt(x, z);
    return c >= 0 && this.open[c] && this.hf.length ? this.hf[c]! : -1;
  }
  /** Куда шагнуть из точки, чтобы прийти к лорду коридором: центр соседней клетки; null — лорд рядом, идти напрямик. */
  wayToHero(d: pc.Vec3): pc.Vec3 | null {
    const G = this.G, [x, z] = this.localOf(d), c = this.cellAt(x, z);
    if (c < 0 || !this.hf.length || this.hf[c]! <= 1) return null;
    let best = -1, bd = this.hf[c]!;
    for (const n of [c - 1, c + 1, c - G, c + G]) if (n >= 0 && n < G * G && this.open[n] && this.hf[n]! >= 0 && this.hf[n]! < bd) { bd = this.hf[n]!; best = n; }
    return best < 0 ? null : this.dirOf(this.cx(best % G), this.cx(Math.floor(best / G)));
  }

  private bfs(from: number): Int16Array {
    const G = this.G, out = new Int16Array(G * G).fill(-1), q = [from];
    out[from] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h]!, d = out[c]! + 1, i = c % G;
      for (const n of [i > 0 ? c - 1 : -1, i < G - 1 ? c + 1 : -1, c - G, c + G]) {
        if (n < 0 || n >= G * G || !this.open[n] || out[n]! >= 0) continue;
        out[n] = d; q.push(n);
      }
    }
    return out;
  }

  /** Лабиринт этажа: извилистый ход с ответвлениями и несколькими обходными проходами. Один и тот же у всех. */
  private carve(def: FloorDef): void {
    let s = def.seed;
    const R = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const N = def.n, G = (this.G = N * 2 + 1);
    this.open = new Uint8Array(G * G);
    const cell = (a: number, b: number): number => (b * 2 + 1) * G + a * 2 + 1;
    const seen = new Uint8Array(N * N), st: [number, number][] = [[0, 0]];
    seen[0] = 1; this.open[cell(0, 0)] = 1;
    while (st.length) {
      const [a, b] = st[st.length - 1]!;
      const nb = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([da, db]) => {
        const x = a + da, y = b + db;
        return x >= 0 && y >= 0 && x < N && y < N && !seen[y * N + x];
      });
      if (!nb.length) { st.pop(); continue; }
      const [da, db] = nb[Math.floor(R() * nb.length)]!;
      seen[(b + db) * N + a + da] = 1;
      this.open[cell(a, b) + da + db * G] = 1;
      this.open[cell(a + da, b + db)] = 1;
      st.push([a + da, b + db]);
    }
    // обходные проходы — «разные проходы», не один коридор
    for (let k = 0, made = 0; k < 200 && made < N; k++) {
      const a = Math.floor(R() * N), b = Math.floor(R() * N), hor = R() < 0.5;
      if (hor ? a >= N - 1 : b >= N - 1) continue;
      const w = cell(a, b) + (hor ? 1 : G);
      if (this.open[w]) continue;
      this.open[w] = 1; made++;
    }
    // залы: вокруг нескольких узлов в глубине камень вынут целиком (3×3 клетки) — свод там высокий
    for (let k = 0, made = 0; k < 40 && made < CHAMBERS && N >= 5; k++) {
      const a = 1 + Math.floor(R() * (N - 2)), b = 1 + Math.floor(R() * (N - 2));
      if (a + b < 3) continue;   // не у самого входа
      const c = cell(a, b);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) this.open[c + di + dj * G] = 1;
      made++;
    }
    this.startC = cell(0, 0);
    this.dist = this.bfs(this.startC);
    let far = this.startC;
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const c = cell(a, b); if (this.dist[c]! > this.dist[far]!) far = c; }
    this.endC = far;
    // мобы — на узлах, по мере удаления от входа уровень растёт; двое последних — у портала
    const maxD = Math.max(1, this.dist[far]!);
    const nodes: number[] = [];
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const c = cell(a, b); if (this.dist[c]! >= 4 && c !== far) nodes.push(c); }
    nodes.sort((p, q) => this.dist[p]! - this.dist[q]! || p - q);
    const picks: number[] = [];
    const cnt = Math.min(def.mobs, nodes.length);
    for (let k = 0; k < cnt; k++) picks.push(nodes[Math.min(nodes.length - 1, Math.round((k + 0.5) * nodes.length / cnt - 0.5))]!);
    const lerp = (r: [number, number], f: number): number => r[0] + (r[1] - r[0]) * f;
    const minD = picks.length ? this.dist[picks[0]!]! : 0;
    this.mobs = [...new Set(picks)].map((c, i) => {
      const f = Math.max(0, Math.min(1, (this.dist[c]! - minD) / Math.max(1, maxD - minD)));   // ближние ко входу — младший уровень, у портала — старший
      const lvl = Math.round(lerp(def.lvl, f)), lf = def.lvl[1] > def.lvl[0] ? (lvl - def.lvl[0]) / (def.lvl[1] - def.lvl[0]) : 1;
      const x = this.cx(c % G) + (R() - 0.5) * 2, z = this.cx(Math.floor(c / G)) + (R() - 0.5) * 2, a = R() * Math.PI * 2;
      const hp = Math.round(lerp(def.hp, lf));
      return { i, px: x, pz: z, x, z, fx: Math.cos(a), fz: Math.sin(a), lvl, maxHp: hp, hp, atk: Math.round(lerp(def.atk, lf)), def: Math.round(lerp(def.def, lf)),
        sc: lerp(def.sc, lf), mode: 'idle' as Mode, t: 0, speed: 0, swingT: 0, hitDone: false, recT: 0, home: this.bfs(c), slot: -1, hitAt: 0, foe: false, loot: 0, goneAt: 0, flinch: 0, kx: 0, kz: 0 };
    });
    const now = Date.now();
    for (const m of this.mobs) {
      const r = this.dead.get(this.floor + ':' + m.i);
      if (!r || Math.max(r.until, r.goneAt) <= now) continue;
      m.mode = 'dead'; m.hp = 0; m.t = 99; m.x = r.x; m.z = r.z; m.loot = r.gold; m.goneAt = r.goneAt;   // тело лежит там, где пал
    }
  }

  private applyTex(): void {
    if (!this.root || !this.tex) return;
    for (const c of this.root.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
      const mt = mi.material as pc.StandardMaterial;
      if (mt.name !== 'kw-cave-rock') continue;
      mt.emissiveMap = this.tex; mt.update();
    }
  }

  /** Один меш этажа: пол, стены и свод лицом внутрь коридоров: камера за стеной или над сводом видит коридор «в разрезе». Свет факелов — в цветах вершин. */
  private build(def: FloorDef): void {
    const app = this.host.app, G = this.G, R = this.host.R;
    const root = new pc.Entity('kw-cave', app);
    const origin = this.center.clone().mulScalar(R);
    root.setPosition(origin);
    // факелы — на каждом втором узле, у стены
    const torches: [number, number, number, number][] = [];   // x, z, nx, nz (от стены)
    for (let j = 1; j < G; j += 2) for (let i = 1; i < G; i += 2) {
      const c = j * G + i;
      if (!this.open[c] || ((i + j) / 2) % 2 !== 0 && c !== this.startC && c !== this.endC) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (this.open[c + di + dj * G]) continue;
        torches.push([this.cx(i) + di * (CELL / 2 - 0.25), this.cx(j) + dj * (CELL / 2 - 0.25), -di, -dj]);
        break;
      }
    }
    const P: number[] = [], C: number[] = [], U: number[] = [], I: number[] = [];
    const sd = (def.seed & 255) * 0.37;
    // расстояние от точки до ближайшего камня (0 — у стены, до 6 м — середина зала): по нему свод выгибается аркой
    const dw = (x: number, z: number): number => {
      const ci = Math.floor(x / CELL + G / 2), cj = Math.floor(z / CELL + G / 2);
      let best = 6;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj;
        if (i >= 0 && j >= 0 && i < G && j < G && this.open[j * G + i]) continue;
        const x0 = (i - G / 2) * CELL, z0 = (j - G / 2) * CELL;
        const ex = x < x0 ? x0 - x : x > x0 + CELL ? x - x0 - CELL : 0, ez = z < z0 ? z0 - z : z > z0 + CELL ? z - z0 - CELL : 0;
        const d = Math.hypot(ex, ez);
        if (d < best) best = d;
      }
      return best;
    };
    // вид хода: 0 — низкая округлая труба, 1 — высокий каньон; плавно меняется по пещере
    const kind = (x: number, z: number): number => sm(0.5 + 0.9 * vnoise(x * 0.04 + sd, 3.1, z * 0.04));
    const floorY = (x: number, z: number, d: number): number => 0.24 * (1 - sm(d / 1.3)) + 0.05 * Math.abs(vnoise(x * 0.6, 9.3 + sd, z * 0.6));
    const ceilY = (x: number, z: number, d: number): number => {
      const k = kind(x, z), low = 3.3 + 0.5 * vnoise(x * 0.21, 5.5 + sd, z * 0.21);
      const high = 4.1 + 5.4 * k * k + 0.13 * d * d;
      return low + (high - low) * sm(d / 3.2) + 0.45 * vnoise(x * 0.55, 7.7 + sd, z * 0.55);
    };
    /** Ровная коробка коридора → неровный камень: высота по своду/полу, стены гуляют в стороны. Одна функция для всех граней — швов нет. */
    const warp = (x: number, y: number, z: number): [number, number, number] => {
      const d = dw(x, z), f = floorY(x, z, d), c = ceilY(x, z, d), yy = f + (c - f) * (y / WALL_H);
      const a = ROUGH * (0.55 + 0.45 * kind(x, z));
      return [x + a * vnoise(x * 0.33, yy * 0.42 + sd, z * 0.33), yy, z + a * vnoise(x * 0.33 + 41.3, yy * 0.42 + sd, z * 0.33 + 17.9)];
    };
    const torches0 = torches.map((tc) => { const w = warp(tc[0] - tc[2] * 0.25, WALL_H * 0.42, tc[1] - tc[3] * 0.25); return [w[0] + tc[2] * 0.22, w[2] + tc[3] * 0.22, tc[2], tc[3]] as [number, number, number, number]; });
    torches.length = 0; torches.push(...torches0);   // факел стоит у неровной стены, а не у бывшей плоскости
    // кристаллы — в тупиках: холодный свет издалека манит заглянуть
    const crystals: [number, number][] = [];
    for (let j = 1; j < G; j += 2) for (let i = 1; i < G; i += 2) {
      const c = j * G + i;
      if (!this.open[c] || c === this.startC || c === this.endC) continue;
      let n = 0, wi = 0, wj = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { if (this.open[c + di + dj * G]) n++; else { wi = di; wj = dj; } }
      if (n === 1) crystals.push([this.cx(i) + wi * (CELL / 2 - 1.1), this.cx(j) + wj * (CELL / 2 - 1.1)]);
    }
    const light = (x: number, y: number, z: number): [number, number, number] => {
      let w = 0, q = 0;
      for (const tc of torches) {
        const dx = x - tc[0], dz = z - tc[1], dy = y - 2.6, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 500) w += 1.7 / (1 + d2 / 22);
      }
      for (const cr of crystals) {
        const dx = x - cr[0], dz = z - cr[1], dy = y - 0.8, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 260) q += 1.1 / (1 + d2 / 9);
      }
      w = Math.min(1.5, w); q = Math.min(1.2, q);
      // камень неоднороден: тёмные и светлые пласты, потёки
      const b = 0.2, n = (0.92 + 0.16 * Math.abs(Math.sin(x * 12.9898 + z * 78.233 + y * 37.7))) * (0.82 + 0.26 * vnoise(x * 0.16, y * 0.9 + sd, z * 0.16));
      return [(b * def.tint[0] + w * 1.0 + q * 0.2) * n, (b * def.tint[1] + w * 0.62 + q * 0.75) * n, (b * def.tint[2] + w * 0.34 + q * 0.95) * n];
    };
    /** Вершина в готовых координатах (после warp). k — множитель яркости; glow — светится сама (кристалл). */
    const vertW = (x: number, y: number, z: number, u: number, v: number, k = 1, glow: [number, number, number] | null = null): number => {
      const p = this.pos(x, z, y).sub(origin);
      P.push(p.x, p.y, p.z); U.push(u, v);
      const l = glow ?? light(x, y, z);
      C.push(Math.min(255, l[0] * k * 255) | 0, Math.min(255, l[1] * k * 255) | 0, Math.min(255, l[2] * k * 255) | 0, 255);
      return P.length / 3 - 1;
    };
    const vert = (x: number, y: number, z: number, u: number, v: number): number => { const w = warp(x, y, z); return vertW(w[0], w[1], w[2], u, v); };
    /** Конус (сталактит, сталагмит, кристалл): основание в (bx,by,bz) радиуса r, остриё в (tx,ty,tz). Видно с обеих сторон. */
    const cone = (bx: number, by: number, bz: number, tx: number, ty: number, tz: number, r: number, k: number, glow: [number, number, number] | null = null): void => {
      const S = 6, base = P.length / 3, len = Math.hypot(tx - bx, ty - by, tz - bz);
      for (let s = 0; s < S; s++) { const a = s / S * Math.PI * 2; vertW(bx + Math.cos(a) * r, by, bz + Math.sin(a) * r * 0.85, s * 0.35, by * 0.22, k, glow); }
      const tip = vertW(tx, ty, tz, 1, by * 0.22 + len * 0.22, k * 1.15, glow);
      for (let s = 0; s < S; s++) { const a = base + s, b = base + (s + 1) % S; I.push(a, b, tip, b, a, tip); }
    };
    /** Сетка SUB×SUB: точка = o + a·u + b·v; порядок вершин задаёт лицевую сторону. */
    const grid = (o: number[], a: number[], b: number[], uv: (x: number, y: number, z: number) => [number, number], k = 1): void => {
      const base = P.length / 3;
      for (let q = 0; q <= SUB; q++) for (let r = 0; r <= SUB; r++) {
        const x = o[0]! + a[0]! * r / SUB + b[0]! * q / SUB, y = o[1]! + a[1]! * r / SUB + b[1]! * q / SUB, z = o[2]! + a[2]! * r / SUB + b[2]! * q / SUB;
        const [u, v] = uv(x, y, z);
        const id = vert(x, y, z, u, v);
        if (k !== 1) { C[id * 4] = C[id * 4]! * k; C[id * 4 + 1] = C[id * 4 + 1]! * k; C[id * 4 + 2] = C[id * 4 + 2]! * k; }
      }
      for (let q = 0; q < SUB; q++) for (let r = 0; r < SUB; r++) {
        const i0 = base + q * (SUB + 1) + r, i1 = i0 + 1, i2 = i0 + SUB + 1, i3 = i2 + 1;
        I.push(i0, i2, i1, i1, i2, i3);   // базис (t1, центр, t2) левый — обход обратный
      }
    };
    const TS = 0.22;   // плитка текстуры на метр
    const h = CELL / 2;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const c = j * G + i, x = this.cx(i), z = this.cx(j);
      if (!this.open[c]) continue;
      // пол (лицом вверх) и свод (лицом вниз)
      grid([x - h, 0, z - h], [0, 0, CELL], [CELL, 0, 0], (X, _Y, Z) => [X * TS, Z * TS], 0.8);
      grid([x - h, WALL_H, z - h], [CELL, 0, 0], [0, 0, CELL], (X, _Y, Z) => [X * TS, Z * TS], 0.55);
      // стены — там, где сосед камень; лицом в коридор
      if (i === 0 || !this.open[c - 1]) grid([x - h, 0, z - h], [0, WALL_H, 0], [0, 0, CELL], (_X, Y, Z) => [Z * TS, Y * TS]);
      if (i === G - 1 || !this.open[c + 1]) grid([x + h, 0, z - h], [0, 0, CELL], [0, WALL_H, 0], (_X, Y, Z) => [Z * TS, Y * TS]);
      if (j === 0 || !this.open[c - G]) grid([x - h, 0, z - h], [CELL, 0, 0], [0, WALL_H, 0], (X, Y) => [X * TS, Y * TS]);
      if (j === G - 1 || !this.open[c + G]) grid([x - h, 0, z + h], [0, WALL_H, 0], [CELL, 0, 0], (X, Y) => [X * TS, Y * TS]);
    }
    // натёки: сталактиты со свода (над проходом — короткие, у стен — длинные), сталагмиты и колонны только у стен, чтобы не мешать идти
    let ds = def.seed ^ 0x57a1ac;
    const Rn = (): number => { ds = (ds * 1103515245 + 12345) & 0x7fffffff; return ds / 0x7fffffff; };
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      if (!this.open[j * G + i]) continue;
      const cxm = this.cx(i), czm = this.cx(j);
      for (let n = 0; n < 7; n++) {
        const rx = cxm + (Rn() - 0.5) * CELL, rz = czm + (Rn() - 0.5) * CELL, r1 = Rn(), r2 = Rn(), r3 = Rn();
        const d = dw(rx, rz);
        const top = warp(rx, WALL_H, rz), bot = warp(rx, 0, rz), room = top[1] - bot[1];
        const wet = 1.05 + 0.25 * r3;   // натёки светлее камня
        if (d < 1.15 && r1 < 0.22 && room < 6.5) {
          // колонна: сталактит и сталагмит срослись
          const mid = bot[1] + room * (0.4 + 0.2 * r2), rr = 0.22 + 0.2 * r3;
          cone(top[0], top[1] + 0.2, top[2], top[0], mid - 0.5, top[2], rr, wet);
          cone(bot[0], bot[1] - 0.1, bot[2], bot[0], mid + 0.5, bot[2], rr * 1.25, wet);
        } else if (r1 < 0.72) {
          const maxL = d < 0.9 ? room - 1.2 : room - 3.0;   // над проходом — не ниже трёх метров от пола
          const len = Math.min(maxL, 0.35 + r2 * r2 * 2.6);
          if (len > 0.3) cone(top[0], top[1] + 0.2, top[2], top[0] + (r3 - 0.5) * 0.12, top[1] - len, top[2], 0.07 + len * 0.11, wet);
        } else if (d < 0.85 && d > 0.1) {
          const len = 0.3 + r2 * 1.3;
          cone(bot[0], bot[1] - 0.1, bot[2], bot[0], bot[1] + len, bot[2], 0.12 + len * 0.16, wet);
        }
      }
    }
    // кристаллы в тупиках: гроздь светящихся игл у стены
    for (const cr of crystals) {
      const g0 = warp(cr[0], 0, cr[1]);
      for (let n = 0; n < 6; n++) {
        const a = Rn() * Math.PI * 2, rr = Rn() * 0.7, len = 0.5 + Rn() * 1.1, lean = 0.5 * Rn();
        const bx = g0[0] + Math.cos(a) * rr, bz = g0[2] + Math.sin(a) * rr;
        cone(bx, g0[1] - 0.05, bz, bx + Math.cos(a) * len * lean, g0[1] + len, bz + Math.sin(a) * len * lean, 0.09 + len * 0.07, 1, [0.35, 0.95, 1.0]);
      }
    }
    const dev = app.graphicsDevice;
    const rock = new pc.StandardMaterial();
    rock.name = 'kw-cave-rock';
    rock.useLighting = false; rock.diffuse = new pc.Color(0, 0, 0);
    rock.emissive = new pc.Color(1, 1, 1); rock.emissiveVertexColor = true;
    if (this.tex) rock.emissiveMap = this.tex;
    rock.update();
    const mesh = new pc.Mesh(dev);
    mesh.setPositions(P); mesh.setUvs(0, U); mesh.setColors32(C); mesh.setIndices(I);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const e = new pc.Entity('kw-cave-mesh', app);
    e.addComponent('render', { castShadows: false, receiveShadows: false });
    e.render!.meshInstances = [new pc.MeshInstance(mesh, rock)];
    root.addChild(e);
    const black = new pc.StandardMaterial();
    black.useLighting = false; black.useFog = false; black.diffuse = new pc.Color(0, 0, 0); black.emissive = new pc.Color(0, 0, 0);
    black.cull = pc.CULLFACE_NONE;
    black.update();
    // чёрная оболочка вокруг: снаружи пещеры ничего не видно (небо, облака, океан)
    const shell = new pc.Entity('kw-cave-shell', app);
    shell.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false });
    shell.render!.meshInstances.forEach((mi) => { mi.material = black; });
    const sr = G * CELL * 0.75 + 45;
    shell.setLocalScale(sr * 2, sr * 2, sr * 2);
    root.addChild(shell);
    // факелы: рукоять + пламя (светится само; настоящий свет запечён в стены)
    const flame = (this.flameMat = new pc.StandardMaterial());
    flame.useLighting = false; flame.useFog = false; flame.diffuse = new pc.Color(0, 0, 0); flame.emissive = new pc.Color(1, 0.62, 0.2); flame.emissiveIntensity = 1.6;
    flame.update();
    const wood = new pc.StandardMaterial();
    wood.useLighting = false; wood.diffuse = new pc.Color(0, 0, 0); wood.emissive = new pc.Color(0.16, 0.1, 0.06); wood.update();
    const sconces: pc.Entity[] = [];
    for (const tc of torches) {
      const hld = new pc.Entity('kw-cave-torch', app);
      root.addChild(hld);
      hld.setPosition(this.pos(tc[0], tc[1], 1.9));
      this.host.orient(hld, this.dirOf(tc[0], tc[1]), 0, this.fwdOf(tc[2], tc[3]));
      const stick = new pc.Entity('s', app);
      stick.addComponent('render', { type: 'box', castShadows: false, receiveShadows: false });
      stick.render!.meshInstances.forEach((mi) => { mi.material = wood; });
      stick.setLocalScale(0.09, 0.7, 0.09); stick.setLocalPosition(0, 0, 0);
      hld.addChild(stick);
      const fl = new pc.Entity('f', app);
      fl.addComponent('render', { type: 'cone', castShadows: false, receiveShadows: false });
      fl.render!.meshInstances.forEach((mi) => { mi.material = flame; });
      fl.setLocalScale(0.24, 0.5, 0.24); fl.setLocalPosition(0, 0.6, 0);
      hld.addChild(fl);
      sconces.push(hld);
    }
    // Олег 12.10: факел на стенной скобе из набора подземелья (Meshy HpoA2z) вместо бруска с конусом. Лицо модели (+Z) — от стены.
    void this.host.loadGlb(DK_SCONCE).then((res) => {
      if (!res || !root.parent) return;
      for (const hld of sconces) {
        if (!hld.parent) continue;
        const e = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        e.findComponents('render').forEach((c) => { for (const mi of (c as pc.RenderComponent).meshInstances) { const m = mi.material as pc.StandardMaterial; if (m.useFog) { m.useFog = false; m.update(); } } });
        for (const ch of hld.children.slice()) (ch as pc.Entity).destroy();
        e.setLocalPosition(0, -0.75, 0.1);
        hld.addChild(e);
      }
    });
    // портал в конце этажа
    const last = this.floor === FLOORS.length - 1;
    const col = last ? new pc.Color(1, 0.8, 0.25) : new pc.Color(0.45, 0.6, 1);
    const pm = new pc.StandardMaterial();
    pm.useLighting = false; pm.useFog = false; pm.diffuse = new pc.Color(0, 0, 0); pm.emissive = col; pm.emissiveIntensity = 1.8; pm.update();
    const pm2 = new pc.StandardMaterial();
    pm2.useLighting = false; pm2.useFog = false; pm2.diffuse = new pc.Color(0, 0, 0); pm2.emissive = col; pm2.emissiveIntensity = 0.9;
    pm2.opacity = 0.4; pm2.blendType = pc.BLEND_ADDITIVEALPHA; pm2.depthWrite = false; pm2.cull = pc.CULLFACE_NONE; pm2.update();
    const [ex, ez] = [this.cx(this.endC % G), this.cx(Math.floor(this.endC / G))];
    const portal = (this.portal = new pc.Entity('kw-cave-portal', app));
    root.addChild(portal);
    portal.setPosition(this.pos(ex, ez, 0));
    let pfx = 1, pfz = 0;
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) if (this.open[this.endC + di + dj * G]) { pfx = di; pfz = dj; break; }
    this.host.orient(portal, this.dirOf(ex, ez), 0, this.fwdOf(pfx, pfz));   // кольцо поперёк прохода
    // кольцо из светящихся камней (у готового тора дырка слишком мала)
    const ring = new pc.Entity('ring', app);
    ring.setLocalPosition(0, 2.1, 0);
    portal.addChild(ring);
    for (let k = 0; k < 14; k++) {
      const a = k / 14 * Math.PI * 2, st = new pc.Entity('s', app);
      st.addComponent('render', { type: 'box', castShadows: false, receiveShadows: false });
      st.render!.meshInstances.forEach((mi) => { mi.material = pm; });
      st.setLocalScale(0.5, 0.34, 0.34); st.setLocalPosition(Math.cos(a) * 1.75, Math.sin(a) * 1.75, 0); st.setLocalEulerAngles(0, 0, a * 180 / Math.PI + 90);
      ring.addChild(st);
    }
    const disc = new pc.Entity('disc', app);
    disc.addComponent('render', { type: 'cylinder', castShadows: false, receiveShadows: false });
    disc.render!.meshInstances.forEach((mi) => { mi.material = pm2; });
    disc.setLocalScale(2.9, 0.02, 2.9); disc.setLocalPosition(0, 2.1, 0); disc.setLocalEulerAngles(90, 0, 0);
    portal.addChild(disc);
    app.root.addChild(root);
    this.root = root;
  }

  private clear(): void {
    this.gen++;
    for (const s of this.pool) { try { s.holder.destroy(); } catch { /* */ } }
    this.pool = []; this.res = null; this.sparks = []; this.sparkMat = null;
    for (const m of this.mobs) m.slot = -1;
    if (this.root) {
      for (const c of this.root.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
        if (mi.mesh && /^kw-cave-mesh$/.test(mi.node?.name ?? '')) { try { mi.mesh.destroy(); } catch { /* */ } }
      }
      try { this.root.destroy(); } catch { /* */ }
    }
    this.root = null; this.portal = null; this.flameMat = null;
  }

  private goFloor(f: number): void {
    this.clear();
    this.floor = f;
    const def = FLOORS[f]!;
    this.carve(def);
    this.build(def);
    this.hCell = -1; this.scanT = 0;
    if (def.kind !== 'skel') {
      const gen = this.gen;
      void this.host.loadGlb(def.kind === 'wolf' ? WOLF_URL : MORAK_URL).then((res) => { if (res && !this.destroyed && gen === this.gen) this.res = res; });
    }
    // вход: лицом в первый открытый проход
    const G = this.G, c = this.startC;
    let fx = 1, fz = 0;
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) if (this.open[c + di + dj * G]) { fx = di; fz = dj; break; }
    const x = this.cx(c % G), z = this.cx(Math.floor(c / G));
    this.host.place(this.dirOf(x, z), this.fwdOf(fx, fz));
    const key = def.kind === 'skel' ? 'k.cave_f1' : def.kind === 'wolf' ? 'k.cave_f2' : 'k.cave_f3';
    this.host.toast('🕳️ ' + t('k.cave_floor', { n: String(f + 1) }) + ' — ' + t(key));
  }

  enter(): void {
    if (this.destroyed) return;
    this.active = true;
    this.goFloor(0);
  }
  /** Выйти из пещеры (кнопка, гибель, портал домой): этаж разбирается, память освобождается. */
  leave(): void {
    if (!this.active) return;
    this.active = false;
    this.clear();
    this.mobs = [];
  }

  // ——— бой: попадания героя ———
  private live(m: Mob): boolean { return m.mode !== 'dead'; }
  private shown(m: Mob): boolean { return m.slot >= 0; }
  aimPoint(from: pc.Vec3, maxSq: number): pc.Vec3 | null {
    if (!this.active) return null;
    const h = FLOORS[this.floor]!.h;
    let best: pc.Vec3 | null = null, bd = maxSq;
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      // через стену не целимся: только те, до кого есть короткий путь
      const c = this.cellAt(m.x, m.z);
      if (c < 0 || this.hf[c] === undefined || this.hf[c]! < 0 || this.hf[c]! > 5) continue;
      const p = this.mobPos(m, h * 0.5), d = p.clone().sub(from).lengthSq();
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  engaged(): boolean {
    if (!this.active) return false;
    for (const m of this.mobs) if ((m.mode === 'chase' || m.mode === 'attack') && this.shown(m)) return true;
    return false;
  }
  meleeHit(hp: pc.Vec3, f: pc.Vec3, atk: number, reach: number): void {
    if (!this.active) return;
    const [hx, hz] = this.localOf(hp.clone().normalize());
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      const d = this.mobPos(m).sub(hp), dl = d.length();
      if (dl > reach + (FLOORS[this.floor]!.kind === 'morak' ? 1.2 : 0.4)) continue;
      if (dl > 1.6 && d.mulScalar(1 / dl).dot(f) < 0.1) continue;
      this.takeHit(m, atk, false, hx, hz);
    }
  }
  arrowHit(p: pc.Vec3, atk: number): boolean {
    if (!this.active) return false;
    const H = FLOORS[this.floor]!.h, R = this.host.R;
    const [x, z] = this.localOf(p.clone().normalize()), y = p.length() - R;
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      if (y < -0.5 || y > H + 0.6) continue;
      const dx = x - m.x, dz = z - m.z;
      if (dx * dx + dz * dz > 1.5 * 1.5) continue;
      this.takeHit(m, atk, false, m.x + m.fx, m.z + m.fz, 0.5);
      return true;
    }
    return this.solid(p);
  }
  private takeHit(m: Mob, atk: number, horse = false, ax?: number, az?: number, push = 1): { dmg: number; kill: boolean } {
    const H = this.host, def = FLOORS[this.floor]!, r = H.dmg(atk, m.def);
    m.hp -= r.dmg; m.hitAt = Date.now();
    // Дрон 10.10 «не ясно, по скелету бью или по воздуху»: моб отшатывается и отлетает от удара, искры, звук
    if (ax !== undefined && az !== undefined) {
      const dx = m.x - ax, dz = m.z - az, l = Math.hypot(dx, dz);
      if (l > 1e-3) { const k = (r.crit ? 6.5 : 4.5) * push; m.kx = dx / l * k; m.kz = dz / l * k; }
      m.flinch = FLINCH;
      // Олег 13.10: вспышка и брызги в точке удара; серия ударов ошеломляет — моб шатается и не бьёт
      H.hitAt?.(this.mobPos(m, def.h * 0.55), def.kind === 'skel' ? 'bone' : 'flesh');
      m.poise = (m.poise ?? 0) + (r.crit ? 2 : 1);
      if (m.hp > 0 && m.poise >= (def.kind === 'morak' ? 4 : 3)) {
        m.poise = 0; m.daze = 1.0; m.pauseT = 0;
        if (m.mode === 'attack') { m.mode = 'chase'; m.t = 0; }
        H.floatText(this.mobPos(m, def.h + 1.3), '💫', '#ffe9a0', false); H.dazed?.();
      }
      this.spark(this.mobPos(m, def.h * 0.55), r.crit ? 7 : 4);
      H.hitSnd?.(m.hp <= 0);
    }
    H.floatText(this.mobPos(m, def.h + 0.6), `${r.dmg}${r.crit ? '!' : ''}`, r.crit ? '#ffd24a' : '#ffffff', r.crit);
    if (m.hp <= 0) {
      m.hp = 0; m.mode = 'dead'; m.t = 0; m.speed = 0;
      // Дрон 10.10: золото лежит в теле, пока не обыщут (лорд или питомец); необысканное тело — 10 минут
      m.loot = def.gold[0] + Math.floor(Math.random() * (def.gold[1] - def.gold[0] + 1));
      m.goneAt = Date.now() + CORPSE_T * 1000;
      this.dead.set(this.floor + ':' + m.i, { until: Date.now() + RESPAWN * 1000, goneAt: m.goneAt, gold: m.loot, x: m.x, z: m.z });
      H.killXp(m.lvl, m.maxHp);
      return { dmg: r.dmg, kill: true };
    }
    if (horse && H.horsePos()) m.foe = true;   // правило Дрона 04.10: кого ударила лошадь — бьёт её
    if (m.mode === 'idle' || m.mode === 'return') { m.mode = 'chase'; m.t = 0; }
    return { dmg: r.dmg, kill: false };
  }
  // ——— тела с добычей ———
  private corpse(m: Mob, now = Date.now()): boolean { return m.mode === 'dead' && m.goneAt > now; }
  private bodies(): Mob[] { const now = Date.now(); return this.mobs.filter((m) => m.loot > 0 && this.corpse(m, now)); }
  /** Тела с добычей на этаже (для тапа по телу). */
  lootables(): pc.Vec3[] { return this.active ? this.bodies().map((m) => this.mobPos(m, 0.5)) : []; }
  /** Обыскать ближайшее тело не дальше r метров от точки d: золото лорду, тело исчезнет через 5 с. null — тела рядом нет. */
  lootNear(d: pc.Vec3, r: number): number | null {
    if (!this.active) return null;
    const [x, z] = this.localOf(d);
    let best: Mob | null = null, bd = r;
    for (const m of this.bodies()) { const l = Math.hypot(m.x - x, m.z - z); if (l <= bd) { bd = l; best = m; } }
    if (!best) return null;
    const g = this.host.reward(best.loot);
    best.loot = 0; best.goneAt = Date.now() + CORPSE_LOOTED * 1000;
    const rec = this.dead.get(this.floor + ':' + best.i);
    if (rec) { rec.gold = 0; rec.goneAt = best.goneAt; }
    this.host.floatText(this.mobPos(best, 1.6), `+${g} 🪙`, '#ffd24a', true);
    return g;
  }
  /** Ближайшее к точке d тело с добычей, до которого от лорда коридором рукой подать, — цель питомца-сборщика. */
  lootSpot(d: pc.Vec3): pc.Vec3 | null {
    if (!this.active || !this.hf.length) return null;
    const [x, z] = this.localOf(d);
    let best: Mob | null = null, bd = Infinity;
    for (const m of this.bodies()) {
      const c = this.cellAt(m.x, m.z);
      if (c < 0 || this.hf[c]! < 0 || this.hf[c]! > 3) continue;
      const l = Math.hypot(m.x - x, m.z - z);
      if (l < bd) { bd = l; best = m; }
    }
    return best ? this.dirOf(best.x, best.z) : null;
  }
  /** Искры из точки удара: несколько светящихся крошек, без света и прозрачности. */
  private spark(p: pc.Vec3, n: number): void {
    if (!this.root) return;
    if (!this.sparkMat) {
      const mt = (this.sparkMat = new pc.StandardMaterial());
      mt.useLighting = false; mt.useFog = false; mt.diffuse = new pc.Color(0, 0, 0); mt.emissive = new pc.Color(1, 0.85, 0.5); mt.emissiveIntensity = 2; mt.update();
    }
    const up = p.clone().normalize();
    for (let k = 0; k < n; k++) {
      let s = this.sparks.find((q) => q.t <= 0);
      if (!s) {
        if (this.sparks.length >= 14) break;
        const e = new pc.Entity('kw-cave-spark', this.host.app);
        e.addComponent('render', { type: 'box', castShadows: false, receiveShadows: false });
        e.render!.meshInstances.forEach((mi) => { mi.material = this.sparkMat!; });
        this.root.addChild(e);
        this.sparks.push(s = { e, v: new pc.Vec3(), t: 0 });
      }
      s.t = 0.22 + Math.random() * 0.14;
      s.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().mulScalar(3 + Math.random() * 3).add(up.clone().mulScalar(2.5));
      s.e.setPosition(p); s.e.enabled = true;
    }
  }

  /** Мобы рядом — выбор тапом; reach — только те, до кого коридором рукой подать (цель лошади по команде «Атаковать»). */
  targets(reach = false): { pos(): pc.Vec3; at(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean }; h: number; r: number }[] {
    if (!this.active) return [];
    const h = FLOORS[this.floor]!.h, out = [];
    for (const m of this.mobs) {
      if (!this.live(m) || !this.shown(m)) continue;
      if (reach) { const c = this.cellAt(m.x, m.z); if (c < 0 || !this.hf.length || this.hf[c]! < 0 || this.hf[c]! > 5) continue; }
      out.push({ pos: () => this.mobPos(m), at: () => this.mobPos(m), alive: () => this.active && this.live(m) && this.shown(m), hit: (atk: number, horse?: boolean) => this.takeHit(m, atk, horse), h, r: 1.1 });
    }
    return out;
  }
  /** Ближайший моб, напавший на лорда (или на лошадь), — цель для лошади-защитницы. */
  threat(): { pos(): pc.Vec3; alive(): boolean; hit(atk: number, horse?: boolean): { dmg: number; kill: boolean } } | null {
    if (!this.active) return null;
    const [hx, hz] = this.localOf(this.host.heroDir());
    const on = (m: Mob): boolean => this.active && (m.mode === 'chase' || m.mode === 'attack') && this.shown(m);
    let best: Mob | null = null, bd = 45;
    for (const m of this.mobs) {
      if (!on(m)) continue;
      const d = Math.hypot(m.x - hx, m.z - hz);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return null;
    const m = best;
    return { pos: () => this.mobPos(m), alive: () => on(m), hit: (atk, horse) => this.takeHit(m, atk, horse) };
  }

  // ——— модели ———
  private makeSlot(def: FloorDef): Slot | null {
    const app = this.host.app;
    const holder = new pc.Entity('kw-cave-mob', app);
    let sl: Slot | null = null;
    if (def.kind === 'skel') {
      const sk = this.host.skel();
      if (!sk) return null;
      holder.addChild(sk.entity);
      sk.play();
      const rig = new HumanoidRig(sk.entity);
      sl = { holder, owner: -1, skel: sk, hrig: rig.valid ? rig : null, body: sk.entity };
    } else {
      if (!this.res) return null;
      if (def.kind === 'wolf') {
        const body = this.host.inst(this.res);
        holder.addChild(body);
        const br = new BeastRig(body, 'wolf');
        sl = { holder, owner: -1, body, beast: br.valid ? br : null };
      } else {
        const body = this.res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
        for (const c of body.findComponents('render')) for (const mi of (c as pc.RenderComponent).meshInstances || []) {
          const mt = (mi.material as pc.StandardMaterial).clone();
          mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(0.75, 0.85, 0.8); mt.emissiveIntensity = 0.28;
          mt.useMetalness = false; mt.specular = new pc.Color(0, 0, 0); mt.gloss = 0;
          mt.update();
          mi.material = mt;
        }
        holder.addChild(body);
        sl = { holder, owner: -1, body, mrig: new MorakRig(body) };
      }
    }
    app.root.addChild(holder);
    holder.enabled = false;
    return sl;
  }
  private scan(hx: number, hz: number): void {
    const def = FLOORS[this.floor]!;
    const now = Date.now();
    for (const m of this.mobs) {
      if (m.mode !== 'dead' || m.goneAt > now) continue;
      if ((this.dead.get(this.floor + ':' + m.i)?.until ?? 0) > now) continue;
      // воскресает на посту, когда лорда рядом нет
      if (Math.hypot(m.px - hx, m.pz - hz) < 25) continue;
      m.mode = 'idle'; m.t = 0; m.hp = m.maxHp; m.x = m.px; m.z = m.pz; m.loot = 0; m.kx = 0; m.kz = 0;
    }
    // тела лежат долго — модель им достаётся в последнюю очередь (сперва живые рядом)
    const d = (m: Mob): number => Math.hypot(m.x - hx, m.z - hz) - (m.mode === 'chase' || m.mode === 'attack' ? 200 : 0) + (m.mode === 'dead' && m.t > 2 ? 25 : 0);
    const want = this.mobs.filter((m) => !(m.mode === 'dead' && m.goneAt <= now) && Math.hypot(m.x - hx, m.z - hz) < SHOW_R).sort((a, b) => d(a) - d(b)).slice(0, POOL);
    for (const m of this.mobs) if (m.slot >= 0 && !want.includes(m)) { const s = this.pool[m.slot]!; s.owner = -1; s.holder.enabled = false; m.slot = -1; }
    for (const m of want) {
      if (m.slot >= 0) continue;
      let k = this.pool.findIndex((s) => s.owner < 0);
      if (k < 0 && this.pool.length < POOL) { const s = this.makeSlot(def); if (s) { this.pool.push(s); k = this.pool.length - 1; } }
      if (k < 0) continue;
      const s = this.pool[k]!;
      s.owner = m.i; m.slot = k;
      // у ригнутого волка свой масштаб корня модели — масштабируем держатель
      if (def.kind === 'wolf') s.holder.setLocalScale(m.sc, m.sc, m.sc); else s.body?.setLocalScale(m.sc, m.sc, m.sc);
    }
  }

  /** Шаг моба к точке (в пределах открытых клеток). */
  private stepTo(m: Mob, tx: number, tz: number, sp: number, dt: number): void {
    const dx = tx - m.x, dz = tz - m.z, l = Math.hypot(dx, dz);
    if (l < 1e-3) { m.speed = 0; return; }
    const st = Math.min(l, sp * dt), nx = m.x + dx / l * st, nz = m.z + dz / l * st;
    if (this.isOpen(nx, nz)) { m.x = nx; m.z = nz; m.speed = sp; } else m.speed = 0;
    this.face(m, dx / l, dz / l, dt);
  }
  private face(m: Mob, fx: number, fz: number, dt: number): void {
    const k = Math.min(1, dt * 8);
    m.fx += (fx - m.fx) * k; m.fz += (fz - m.fz) * k;
    const l = Math.hypot(m.fx, m.fz);
    if (l > 1e-4) { m.fx /= l; m.fz /= l; } else { m.fx = fx; m.fz = fz; }
  }
  /** Идти по полю путей к его нулю (лорд или пост); рядом — напрямик к точке. */
  private follow(m: Mob, field: Int16Array, tx: number, tz: number, sp: number, dt: number): void {
    const G = this.G, c = this.cellAt(m.x, m.z);
    if (c < 0) return;
    const d = field[c]!;
    if (d <= 1) { this.stepTo(m, tx, tz, sp, dt); return; }
    let best = -1, bd = d;
    for (const n of [c - 1, c + 1, c - G, c + G]) if (n >= 0 && n < G * G && this.open[n] && field[n]! >= 0 && field[n]! < bd) { bd = field[n]!; best = n; }
    if (best < 0) { m.speed = 0; return; }
    this.stepTo(m, this.cx(best % G), this.cx(Math.floor(best / G)), sp, dt);
  }

  update(dt: number): void {
    if (!this.active || this.destroyed || !this.root) return;
    const H = this.host, def = FLOORS[this.floor]!;
    this.T += dt;
    const [hx, hz] = this.localOf(H.heroDir());
    const hc = this.cellAt(hx, hz);
    if (hc >= 0 && this.open[hc] && hc !== this.hCell) { this.hCell = hc; this.hf = this.bfs(hc); }
    // портал
    const G = this.G, ex = this.cx(this.endC % G), ez = this.cx(Math.floor(this.endC / G));
    if (Math.hypot(hx - ex, hz - ez) < PORTAL_R) {
      if (this.floor < FLOORS.length - 1) { this.goFloor(this.floor + 1); return; }
      H.home();
      return;
    }
    if (this.portal) {
      const last = this.floor === FLOORS.length - 1;
      const dsc = 2.9 + 0.12 * Math.sin(this.T * 3);
      this.portal.findByName('disc')?.setLocalScale(dsc, 0.02, dsc);
      H.tag('cave-portal', this.pos(ex, ez, 4.6),
        `<div style="font:900 14px system-ui,sans-serif;color:${last ? '#ffe7a0' : '#bcd0ff'};text-align:center;text-shadow:0 1px 3px #000,0 0 8px #000">${last ? '🏰 ' + t('k.cave_home') : '🌀 ' + t('k.cave_floor', { n: String(this.floor + 2) })}</div>`);
    }
    if (this.flameMat) { this.flameMat.emissiveIntensity = 1.45 + 0.3 * Math.sin(this.T * 11) * Math.sin(this.T * 4.3); this.flameMat.update(); }
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.4; this.scan(hx, hz); }
    for (const s of this.sparks) {
      if (s.t <= 0) continue;
      s.t -= dt;
      if (s.t <= 0) { s.e.enabled = false; continue; }
      const p = s.e.getPosition();
      s.v.sub(p.clone().normalize().mulScalar(14 * dt));
      s.e.setPosition(p.clone().add(s.v.clone().mulScalar(dt)));
      const k = 0.05 + 0.3 * s.t;
      s.e.setLocalScale(k, k, k);
    }
    const map = H.mapMode();
    this.biters = 0;
    for (const m of this.mobs) if (m.mode === 'attack' && !m.foe) this.biters++;
    for (const m of this.mobs) {
      if (!this.active) break;   // лорд пал — пещера уже разобрана
      this.think(m, def, dt, hx, hz);
      if (m.slot >= 0) this.draw(m, this.pool[m.slot]!, def, dt, map);
    }
  }

  private biters = 0;   // сколько мобов сейчас бьют лорда: разом — не больше двух, остальные ждут в шаге
  private think(m: Mob, def: FloorDef, dt: number, hx: number, hz: number): void {
    const H = this.host;
    m.t += dt; m.recT = Math.max(0, m.recT - dt);
    m.burstT = Math.max(0, (m.burstT ?? 0) - dt); m.leapCd = Math.max(0, (m.leapCd ?? 0) - dt);
    if (m.kx || m.kz) {   // отброс от удара (в камень не уходит)
      const nx = m.x + m.kx * dt, nz = m.z + m.kz * dt, k = Math.exp(-dt * 9);
      if (this.isOpen(nx, nz) && (m.mode !== 'dead' || m.t < 0.5)) { m.x = nx; m.z = nz; }
      m.kx *= k; m.kz *= k;
      if (Math.abs(m.kx) + Math.abs(m.kz) < 0.2) { m.kx = 0; m.kz = 0; }
    }
    if (m.mode === 'dead') return;
    m.poise = Math.max(0, (m.poise ?? 0) - dt * 0.3);
    if ((m.daze ?? 0) > 0) { m.daze! -= dt; m.flinch = Math.max(0, m.flinch - dt); m.speed = 0; return; }   // ошеломлён — стоит и шатается
    if (m.flinch > 0) { m.flinch -= dt; if (m.mode === 'chase' || m.mode === 'return') { m.speed = 0; return; } }   // пошатнулся — на миг встал
    // переагрился на лошадь — гонится за ней и бьёт её; лошади нет (оседлана/ранена) — снова лорд
    let onHorse = false;
    if (m.foe) {
      const p = m.mode === 'chase' || m.mode === 'attack' ? H.horsePos() : null;
      if (p) { [hx, hz] = this.localOf(p.normalize()); onHorse = true; } else m.foe = false;
    }
    const c = this.cellAt(m.x, m.z), path = c >= 0 && this.hf.length ? this.hf[c]! : -1;
    const d = Math.hypot(hx - m.x, hz - m.z);
    switch (m.mode) {
      case 'idle': {
        m.speed = 0;
        if (m.hp < m.maxHp && Date.now() - m.hitAt > 5000) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * dt);
        if (path >= 0 && path <= def.sight && d < (def.sight + 1) * CELL) { m.mode = 'chase'; m.t = 0; }
        break;
      }
      case 'chase': {
        if (path < 0 || path > LEASH) { m.mode = 'return'; m.t = 0; break; }
        // повадка меняется каждые несколько секунд: зверь и Морак временами замирают в темноте и срываются рывком
        m.gaitT = (m.gaitT ?? 0) - dt;
        if (m.gaitT <= 0) {
          m.gaitT = 1.5 + Math.random() * 3.5;
          if (def.kind !== 'skel' && !onHorse && d > 7 && d < 22 && path <= 3 && Math.random() < 0.3) m.pauseT = 0.35 + Math.random() * 0.8;
        }
        const busy = !onHorse && this.biters >= 2;
        const leap = def.kind !== 'skel' && !onHorse && !busy && path <= 1 && d > def.reach + 1.5 && d < def.reach + 5 && m.leapCd <= 0 && Math.random() < dt * 1.5;
        if ((d < def.reach || leap) && (path <= 1 || onHorse) && m.recT <= 0 && !busy) {
          m.mode = 'attack'; m.swingT = 0; m.hitDone = false; m.hit2 = false; m.speed = 0; m.pauseT = 0;
          if (!onHorse) this.biters++;
          const r = Math.random();
          if (leap) { m.style = 1; m.swK = 0.75; m.leapCd = 5 + Math.random() * 4; }
          else if (m.quick) { m.quick = false; m.style = 0; m.swK = 0.6; }
          else { m.style = r < 0.2 ? 2 : r < 0.42 ? 3 : 0; m.swK = 0.85 + Math.random() * 0.4; }
          break;
        }
        if ((m.pauseT ?? 0) > 0) {
          m.pauseT! -= dt; m.speed = 0;
          if (d > 1e-3) this.face(m, (hx - m.x) / d, (hz - m.z) / d, dt);
          if (m.pauseT! <= 0) m.burstT = 1.4;
          break;
        }
        const sp = def.speed * (m.burstT > 0 ? 1.35 : 1);
        if (d > def.reach - 0.9 && !(busy && d < def.reach + 3.5)) {
          if (onHorse && d < CELL * 1.5) this.stepTo(m, hx, hz, m.recT > 0 ? def.speed * 0.4 : sp, dt);
          else this.follow(m, this.hf, hx, hz, m.recT > 0 ? def.speed * 0.4 : sp, dt);
          // не слипаться в одну точку
          for (const o of this.mobs) {
            if (o === m || o.mode === 'dead' || o.slot < 0) continue;
            const ox = m.x - o.x, oz = m.z - o.z, ol = Math.hypot(ox, oz);
            if (ol > 1e-3 && ol < 1.5) { const nx = m.x + ox / ol * (1.5 - ol) * 0.5, nz = m.z + oz / ol * (1.5 - ol) * 0.5; if (this.isOpen(nx, nz)) { m.x = nx; m.z = nz; } }
          }
        } else { m.speed = 0; if (d > 1e-3) this.face(m, (hx - m.x) / d, (hz - m.z) / d, dt); }
        break;
      }
      case 'attack': {
        m.swingT += dt;
        if (d > 1e-3) this.face(m, (hx - m.x) / d, (hz - m.z) / d, dt);
        const sw = def.swing * (m.swK ?? 1), st = m.style ?? 0;
        const ph = m.swingT / sw;
        // прыжок: летит к лорду, пока не ударит
        if (st === 1 && ph < 0.6 && d > def.reach * 0.7) this.stepTo(m, hx, hz, Math.min(22, Math.max(def.speed, (d - 1.2) / Math.max(0.08, (0.6 - ph) * sw))), dt);
        // ложный выпад: замах обрывается — и сразу настоящий быстрый удар
        if (st === 2 && ph >= 0.45) { m.mode = 'chase'; m.t = 0; m.recT = 0.12; m.quick = true; break; }
        const second = st === 3 && m.hitDone && !m.hit2 && ph >= 0.82;
        if ((!m.hitDone && ph >= (st === 3 ? 0.4 : 0.55)) || second) {
          if (second) m.hit2 = true; else m.hitDone = true;
          const atk = Math.round(m.atk * (st === 1 ? 1.3 : st === 3 ? 0.62 : 1));
          if (onHorse) { if (d < def.reach + 1.2) H.hurtHorse(atk); }
          else if (d < def.reach + 1.2) {
            const tp = H.heroPos().clone().add(H.heroDir().clone().mulScalar(2.4));
            if ((def.kind === 'morak' && H.heroJumping()) || Math.random() < 0.08) H.floatText(tp, t('k.miss'), '#cfd8e6', false);
            else {
              const r = H.dmg(atk, H.heroDef());
              H.floatText(tp, `-${r.dmg}`, '#ff5a4a', true);
              H.hurtHero(r.dmg, t('k.cave_won'));
              H.thorns?.((a) => this.takeHit(m, a));
            }
          }
        }
        if (ph >= 1) { m.mode = 'chase'; m.t = 0; m.recT = 0.5; }
        break;
      }
      case 'return': {
        if (path >= 0 && path <= def.sight - 1 && d < def.sight * CELL) { m.mode = 'chase'; m.t = 0; break; }
        if (Math.hypot(m.px - m.x, m.pz - m.z) < 0.4 || m.t > 40) { m.x = m.px; m.z = m.pz; m.mode = 'idle'; m.t = 0; m.speed = 0; break; }
        this.follow(m, m.home, m.px, m.pz, def.speed * 0.6, dt);
        break;
      }
    }
  }

  private draw(m: Mob, sl: Slot, def: FloorDef, dt: number, map: boolean): void {
    const H = this.host, h = sl.holder;
    const on = !map && !(m.mode === 'dead' && m.goneAt <= Date.now());   // Олег 13.10: правило «прятать моба у камеры» убрано — оно прятало дерущихся скелетов
    if (h.enabled !== on) h.enabled = on;
    if (!on) return;
    const fall = m.mode === 'dead' ? Math.min(1, m.t / 0.7) : 0, fe = fall * fall * (3 - 2 * fall);
    h.setPosition(this.mobPos(m, 0.2 * fe));
    H.orient(h, this.dirOf(m.x, m.z), 0, this.fwdOf(m.fx, m.fz));
    if (fe > 0) { if (def.kind === 'wolf') h.rotateLocal(0, 0, 88 * fe); else h.rotateLocal(-86 * fe, 0, 0); }
    else if ((m.daze ?? 0) > 0) { const k = Math.min(1, m.daze! / 0.25); h.rotateLocal((-8 + Math.sin(this.T * 9) * 5) * k, Math.sin(this.T * 13 + m.i) * 16 * k, Math.sin(this.T * 7.3) * 11 * k); }   // ошеломлён: шатается
    else if (m.flinch > 0) h.rotateLocal(-(def.kind === 'skel' ? 26 : 18) * Math.sin(Math.PI * Math.min(1, m.flinch / FLINCH)), 0, 0);   // отшатнулся назад
    if (m.mode === 'dead' && m.loot > 0 && m.t > 0.7) {
      H.tag('cave' + m.slot, this.mobPos(m, 1.3), '<div style="font:900 20px system-ui,sans-serif;text-align:center;text-shadow:0 0 8px #ffc83c,0 0 3px #000">🎒</div>');
    }
    const ph = m.mode === 'attack' ? Math.min(1, m.swingT / (def.swing * (m.swK ?? 1))) : 0;
    if (def.kind === 'skel' && sl.skel) {
      if (m.mode === 'dead') sl.skel.reset();
      else {
        if (m.speed > 0.2) sl.skel.update(dt * Math.max(0.7, Math.min(2.2, m.speed / 2.4))); else sl.skel.reset();
        if (m.mode === 'attack' && sl.hrig) { sl.hrig.setUp(h.up); sl.hrig.swingSword(ph); }
      }
    } else if (def.kind === 'wolf' && sl.body) {
      const bite = m.mode === 'attack' ? Math.sin(Math.PI * ph) : 0, k = m.mode === 'dead' ? 0 : Math.min(1, m.speed / 5);
      const g = this.T * 10 + m.i * 1.7, amp = sl.beast ? 0.3 : 1;
      sl.body.setLocalPosition(0, Math.abs(Math.sin(g)) * 0.16 * k * amp + bite * 0.25, bite * 0.9);
      sl.body.setLocalEulerAngles(Math.sin(g * 2 + 0.6) * 7 * k * amp - bite * 14 * (sl.beast ? 0.4 : 1), 0, 0);
      if (sl.beast && m.mode !== 'dead') sl.beast.update(dt, m.speed, bite, false, 0);
    } else if (sl.mrig) {
      sl.mrig.update(dt, m.mode === 'chase' || m.mode === 'return' ? m.speed : 0, { perch: false, spread: m.mode === 'dead', air: m.mode === 'dead', atk: ph, sniff: false });
    }
    const mc = this.cellAt(m.x, m.z), mp = mc >= 0 && this.hf.length ? this.hf[mc]! : -1;
    if (m.mode !== 'dead' && mp >= 0 && mp <= 6) {   // метка — только у тех, до кого рукой подать (не через полпещеры)
      const name = def.kind === 'skel' ? '💀 ' + t('k.cave_skel') : def.kind === 'wolf' ? '🐺 ' + t('k.wolf') : '👁 ' + t('k.morak');
      H.tag('cave' + m.slot, this.mobPos(m, def.h * (def.kind === 'skel' ? m.sc / 1.15 : 1) + 0.7),
        `<div style="font:900 13px system-ui,sans-serif;color:#ffe3c0;text-align:center;text-shadow:0 1px 3px #000,0 0 6px #000">${name} · ${t('k.lvl')} ${m.lvl}</div>`
        + (m.hp < m.maxHp || m.mode === 'chase' || m.mode === 'attack' ? H.hpBar(m.hp, m.maxHp, 'linear-gradient(90deg,#7a1d1d,#ff7a5a)') : ''));
    }
  }

  /** Герой пал — мобы расходятся по постам. */
  heroLost(): void {
    for (const m of this.mobs) if (m.mode === 'chase' || m.mode === 'attack') { m.mode = 'return'; m.t = 0; }
  }

  destroy(): void {
    this.destroyed = true;
    this.active = false;
    this.clear();
    this.mobs = [];
  }
}

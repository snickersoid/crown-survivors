import * as pc from 'playcanvas';
import { terrainMask, terrainForest } from './planet-terrain';

// ══ «Детали мира» (владелец 13.10.2026, только стейдж): природа вокруг лорда — деревья многих пород, кусты, трава, цветы,
// грибы, камни и скалы разных форм, брёвна, пни, пятна земли/песка/щебня и лужи. Как в Crownville Survivors. ══
// Владелец 13.10 (вторая правка): «одни и те же предметы» → берём весь набор природы проекта (около 60 моделей)
// и расставляем его биомами: густой лес с подлеском, луг, каменистые места, сухостой.
// Дёшево для телефона:
//  • расстановка считается из номера клетки на шаре (у всех игроков одинаково, на сервере ничего не хранится);
//  • все мелкие модели из боя (Kenney, KayKit) клетка ЗАПЕКАЕТ в одну сетку с цветами в вершинах: один вызов отрисовки на клетку
//    вместо вызова на каждую модель; клетки вне кадра отсекаются;
//  • ёлки и дерево открытого мира, пятна и лужи — инстансингом, по вызову на вид;
//  • трава, цветы, грибы и галька — отдельной сеткой клетки, она рисуется только вблизи;
//  • модели грузятся в фоне после входа в мир, клетки строятся порциями; ничего не анимируется.
// Высоту, по которой ходит лорд, модуль не меняет. Убрать целиком: удалить этот файл, footprints.ts и вставки с меткой WDETAIL.

const PREF_KEY = 'kw_wdetail';          // '0' — игрок выключил
const GUARD_KEY = 'kw_wdetail_boot';    // стоит, пока детали запускаются; остался после прошлого входа — запуск не удался
const NOTE_KEY = 'kw_wdetail_note';     // один раз показать сообщение «выключено после сбоя»

export function worldDetailPref(): boolean {
  try { return localStorage.getItem(PREF_KEY) !== '0'; } catch { return true; }
}
export function setWorldDetailPref(on: boolean): void {
  try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch { /* */ }
}
/** Начало запуска. false — прошлый запуск не дошёл до конца: детали выключаем и просим показать сообщение. */
export function wdGuardBegin(): boolean {
  try {
    if (localStorage.getItem(GUARD_KEY) === '1') {
      localStorage.removeItem(GUARD_KEY);
      localStorage.setItem(PREF_KEY, '0');
      localStorage.setItem(NOTE_KEY, '1');
      return false;
    }
    localStorage.setItem(GUARD_KEY, '1');
  } catch { /* */ }
  return true;
}
export function wdGuardOk(): void {
  try { localStorage.removeItem(GUARD_KEY); } catch { /* */ }
}
export function wdGuardPending(): boolean {
  try { return localStorage.getItem(GUARD_KEY) === '1'; } catch { return false; }
}
export function wdTakeNote(): boolean {
  try { if (localStorage.getItem(NOTE_KEY) !== '1') return false; localStorage.removeItem(NOTE_KEY); return true; } catch { return false; }
}

/** Высота видимой поверхности шара в направлении d (шар — сетка bands×bands, грани прогибаются ниже радиуса до ~0.2 ед.)
 *  и нормаль грани. Повторяет разбиение pc.SphereGeometry. */
export function globeSurface(dx: number, dy: number, dz: number, R: number, bands: number, outN?: pc.Vec3): number {
  const theta = Math.acos(Math.max(-1, Math.min(1, dy)));
  let lonF = ((Math.atan2(dz, dx) + Math.PI / 2) / (Math.PI * 2)) * bands;
  lonF = ((lonF % bands) + bands) % bands;
  const latF = Math.min(bands - 1e-6, (theta / Math.PI) * bands);
  const lat = Math.floor(latF), lon = Math.floor(lonF);
  const fl = latF - lat, fo = lonF - lon;
  const t0 = (lat * Math.PI) / bands, t1 = ((lat + 1) * Math.PI) / bands;
  const p0 = (lon * 2 * Math.PI) / bands - Math.PI / 2, p1 = ((lon + 1) * 2 * Math.PI) / bands - Math.PI / 2;
  const s0 = Math.sin(t0), c0 = Math.cos(t0), s1 = Math.sin(t1), c1 = Math.cos(t1);
  // вершины клетки: a(lat,lon) b(lat,lon+1) c(lat+1,lon) d(lat+1,lon+1); треугольники (b,c,a) и (b,d,c)
  const bx = Math.cos(p1) * s0, by = c0, bz = Math.sin(p1) * s0;
  const cx = Math.cos(p0) * s1, cy = c1, cz = Math.sin(p0) * s1;
  let ex: number, ey: number, ez: number;
  if (fl + fo < 1) { ex = Math.cos(p0) * s0; ey = c0; ez = Math.sin(p0) * s0; }
  else { ex = Math.cos(p1) * s1; ey = c1; ez = Math.sin(p1) * s1; }
  const ux = cx - bx, uy = cy - by, uz = cz - bz, vx = ex - bx, vy = ey - by, vz = ez - bz;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz);
  if (nl < 1e-12) { if (outN) outN.set(dx, dy, dz); return R; }   // у самого полюса грань вырождена
  nx /= nl; ny /= nl; nz /= nl;
  let den = nx * dx + ny * dy + nz * dz;
  if (den < 0) { nx = -nx; ny = -ny; nz = -nz; den = -den; }
  if (den < 0.5) { if (outN) outN.set(dx, dy, dz); return R; }
  if (outN) outN.set(nx, ny, nz);
  return (R * (nx * bx + ny * by + nz * bz)) / den;
}

export interface DecorHost {
  app: pc.AppBase;
  root: pc.Entity;
  R: number;
  bands: number;                                   // разбиение шара (для точной высоты поверхности)
  quality: number;                                 // 0..3
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  ocean(d: pc.Vec3): number;                       // расстояние до воды, ед. (< 0 — вода)
  dark(d: pc.Vec3): number;                        // Тёмные земли 0..1
  leafMat?(src: pc.Material): pc.Material;         // сезонный материал листвы
  leavesOn?(): boolean;                            // зимой листвы нет
  season?(): number;                               // 0 и 3 — зелёные, 1 — осень, 2 — зима
  lite?(d: pc.Vec3): boolean;                      // только мелочь без упоров (Остров Нубов: деревья и валуны там — добыча)
}

// ——— инстансинг: модели открытого мира (с текстурой) и плоские пятна ———
const K_PINE = 0, K_TREE = 1, K_DIRT = 2, K_GRAVEL = 3, K_SAND = 4, K_PUDDLE = 5, K_N = 6;
const KIND_URL: (string | null)[] = ['assets/models/planet_pine.glb', 'assets/models/planet_tree2.glb', null, null, null, null];
const KIND_CAP = [120, 12, 60, 36, 26, 36];
const KIND_TRIS = [212, 883, 2, 2, 2, 2];
const STRIDE = 17;        // вид + матрица 4×4
const CELL = 60;          // сторона клетки, ед.
const AREA = (CELL * CELL) / 576;   // во сколько раз клетка больше прежней (24 ед.) — для счёта пятен
const SMALL_R = 58;       // мелочь (трава, цветы, грибы, галька) — только ближе этого
const GROW_T = 0.7;       // секунд на «вырастание» инстансов новой клетки

// ——— запекаемые модели (без текстур или с палитрой): Kenney Nature Kit (assets/scenery) и KayKit Forest (assets/kaykit/nature) ———
// роль: t дерево, c хвойное, b куст, g трава, r камень, w дерево-древесина (бревно, пень), m гриб, f цветок, x сухое дерево
// [файл, набор, роль, масштаб от, до, упор (доля масштаба; 0 — проходимо), мелочь]
type MDef = [string, 's' | 'n', string, number, number, number, number];
const MODELS: MDef[] = [
  ['tree_oak', 's', 't', 4.6, 6.8, 0.085, 0], ['tree_oak_dark', 's', 't', 4.6, 6.8, 0.085, 0], ['tree_oak_fall', 's', 't', 4.6, 6.6, 0.085, 0],
  ['tree_detailed', 's', 't', 4.4, 6.4, 0.09, 0], ['tree_detailed_dark', 's', 't', 4.4, 6.4, 0.09, 0], ['tree_fat', 's', 't', 4.2, 6, 0.11, 0],
  ['tree_simple', 's', 't', 4, 6, 0.06, 0],
  ['tree_pineDefaultA', 's', 'c', 4.5, 7, 0.06, 0], ['tree_pineRoundC', 's', 'c', 4.5, 7, 0.06, 0], ['tree_pineTallA_detailed', 's', 'c', 5, 8, 0.05, 0],
  ['tree_pineSmallB', 's', 'c', 3.5, 6, 0.05, 0], ['tree_pineGroundA', 's', 'c', 2.2, 4.2, 0, 0],
  ['nat_bare1', 'n', 'x', 1.5, 2.4, 0.16, 0], ['nat_bare2', 'n', 'x', 1.3, 2.1, 0.16, 0],
  ['plant_bush', 's', 'b', 2.6, 4.2, 0, 0], ['plant_bushDetailed', 's', 'b', 2.2, 3.6, 0, 0], ['plant_bushLarge', 's', 'b', 3, 4.8, 0, 0],
  ['plant_bushSmall', 's', 'b', 2.2, 3.4, 0, 0], ['plant_bushTriangle', 's', 'b', 2.6, 4.2, 0, 0],
  ['nat_bush1', 'n', 'b', 3, 4.6, 0, 0], ['nat_bush2', 'n', 'b', 1.5, 2.4, 0, 0], ['nat_bush4', 'n', 'b', 1.5, 2.4, 0, 0], ['nat_bush3', 'n', 'b', 1, 1.7, 0, 0],
  ['grass_large', 's', 'g', 2.2, 3.4, 0, 1], ['grass_leafs', 's', 'g', 3, 4.6, 0, 1], ['grass_leafsLarge', 's', 'g', 2.2, 3.4, 0, 1],
  ['rock_smallA', 's', 'r', 1.4, 2.8, 0, 1], ['rock_smallE', 's', 'r', 1.4, 2.8, 0, 1], ['nat_rock5', 'n', 'r', 1.5, 3.6, 0, 1], ['nat_rock6', 'n', 'r', 1.2, 2.6, 0, 1],
  ['nat_rock1', 'n', 'r', 1.2, 2.8, 0.26, 0], ['rock_largeA', 's', 'r', 2, 4.2, 0.3, 0], ['rock_largeC', 's', 'r', 1.8, 3.6, 0.34, 0],
  ['nat_rock3', 'n', 'r', 1.8, 4.6, 0.36, 0],
  ['log_large', 's', 'w', 2.2, 3.4, 0, 0], ['log_stack', 's', 'w', 2.2, 3, 0, 0], ['log_stackLarge', 's', 'w', 2, 2.8, 0, 0],
  ['stump_old', 's', 'w', 2.4, 3.4, 0, 0], ['stump_oldTall', 's', 'w', 2.2, 3.2, 0, 0], ['stump_round', 's', 'w', 2.4, 3.4, 0, 0], ['stump_squareDetailed', 's', 'w', 2, 2.8, 0, 0],
  ['mushroom_red', 's', 'm', 1.6, 2.6, 0, 1], ['mushroom_redGroup', 's', 'm', 1.5, 2.3, 0, 1], ['mushroom_tan', 's', 'm', 1.6, 2.6, 0, 1], ['mushroom_tanGroup', 's', 'm', 1.5, 2.3, 0, 1],
  ['flower_purpleA', 's', 'f', 2.2, 3.2, 0, 1], ['flower_purpleB', 's', 'f', 2.2, 3.2, 0, 1], ['flower_redA', 's', 'f', 2.2, 3.2, 0, 1],
  ['flower_redB', 's', 'f', 2.2, 3.2, 0, 1], ['flower_yellowA', 's', 'f', 2.4, 3.4, 0, 1],
];
const mi = (...names: string[]): number[] => names.map((n) => MODELS.findIndex((m) => m[0] === n));
const G_DECID = mi('tree_oak', 'tree_oak_dark', 'tree_detailed', 'tree_detailed_dark', 'tree_fat', 'tree_simple');
const G_FALL = mi('tree_oak_fall')[0]!;
const G_CONIF = mi('tree_pineDefaultA', 'tree_pineRoundC', 'tree_pineTallA_detailed', 'tree_pineSmallB');
const G_FIRLOW = mi('tree_pineGroundA')[0]!;
const G_BARE = mi('nat_bare1', 'nat_bare2');
const G_BUSH = mi('plant_bush', 'plant_bushDetailed', 'plant_bushLarge', 'plant_bushSmall', 'plant_bushTriangle', 'nat_bush1', 'nat_bush2', 'nat_bush4', 'nat_bush3');
const G_GRASS = mi('grass_leafs', 'grass_leafs', 'grass_leafs', 'grass_leafs', 'grass_leafsLarge', 'grass_large');
const G_ROCK_S = mi('rock_smallA', 'rock_smallE', 'nat_rock5', 'nat_rock6');
const G_ROCK_M = mi('nat_rock1', 'rock_largeA', 'rock_largeC');
const G_ROCK_L = mi('nat_rock3', 'nat_rock3', 'rock_largeA');
const G_LOG = mi('log_large', 'log_large', 'log_stack', 'log_stackLarge');
const G_STUMP = mi('stump_old', 'stump_oldTall', 'stump_round', 'stump_squareDetailed');
const G_SHROOM = mi('mushroom_red', 'mushroom_redGroup', 'mushroom_tan', 'mushroom_tanGroup');
const G_FLOWER = mi('flower_purpleA', 'flower_purpleB', 'flower_redA', 'flower_redB', 'flower_yellowA');
const BSTRIDE = 18;       // модель + матрица 4×4 + число для оттенка

// классы вершин для перекраски по сезону
const C_KEEP = 0, C_GRASS = 1, C_LEAF = 2, C_LEAF_FALL = 3, C_LEAF_DARK = 4, C_ROCK = 5, C_MOSS = 6, C_BARK = 7, C_BARK_DARK = 8,
  C_BIRCH = 9, C_WOOD_IN = 10, C_WOOD_DARK = 11, C_WHITE = 12, C_STEM = 13, C_BUSH = 14, C_LEAF2 = 15;

interface Baked {
  pos: Float32Array; nrm: Float32Array; raw: Uint8Array; cls: Uint8Array; col: Uint8Array;   // raw/col — по 3 байта на вершину
  sh: Float32Array;        // светлее к верху модели — живее, чем ровная заливка
  idx: Uint32Array; nv: number;
}

function h32(a: number): number {
  a |= 0;
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d);
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b);
  return (a ^ (a >>> 16)) >>> 0;
}

interface Cell {
  key: number; f: number; iu: number; iv: number;
  cx: number; cy: number; cz: number;
  items: Float32Array | null; n: number;          // инстансы (ёлки, дерево, пятна, лужи)
  big: Float32Array | null; small: Float32Array | null;   // что запечь: крупное и мелочь
  eBig: pc.Entity | null; eSmall: pc.Entity | null; meshes: pc.Mesh[];
  tris: number; baked: boolean;
  obs: number[];           // упоры: x,y,z,cosR
  g: number;               // рост инстансов 0..1
  ksig: number;            // отпечаток запретных кругов, задевающих клетку
  season: number;
  dot: number;             // близость к лорду на последнем обходе
}

interface KindDraw { mis: pc.MeshInstance[]; vbs: pc.VertexBuffer[]; pres: (pc.Mat4 | null)[]; ent: pc.Entity; }

export class WorldDecor {
  private h: DecorHost;
  private N: number;                       // клеток на ребро грани куба
  private cells = new Map<number, Cell>();
  private queue: Cell[] = [];
  private order: Cell[] = [];
  private kinds: (KindDraw | null)[] = [];
  private cap: number[] = [];
  private buf: Float32Array[] = [];
  private cnt: number[] = [];
  private prev: number[] = [];
  private obs = new Float32Array(4 * 320);
  private obsN = 0;
  private keep: Float32Array = new Float32Array(0);
  private keepN = 0;
  private scanT = 0; private tickT = 0;
  private lastX = 9; private lastY = 9; private lastZ = 9; private lastR = 0;
  private dirty = true;
  private growing = false;
  private viewR = 70;
  private shown = true;
  private dead = false;
  private tex: pc.Texture[] = [];
  private mats: pc.StandardMaterial[] = [];
  private puddleMat: pc.StandardMaterial | null = null;
  private bakeMat: pc.StandardMaterial;
  private models: (Baked | null)[] = [];
  private modelsLeft = MODELS.length;
  private ready = false;                   // все модели пришли (или не пришли) — можно запекать
  private season = -9;
  private sky = new Float32Array(3);
  private dens: number;
  private m = new pc.Mat4(); private m2 = new pc.Mat4();
  private vN = new pc.Vec3(); private vD = new pc.Vec3();

  constructor(host: DecorHost) {
    this.h = host;
    this.N = Math.max(8, Math.round((Math.PI * 0.5 * host.R) / CELL));
    this.dens = [0.45, 0.7, 1, 1][host.quality] ?? 0.45;
    for (let k = 0; k < K_N; k++) {
      const c = Math.max(6, Math.round(KIND_CAP[k]! * this.dens));
      this.cap[k] = c; this.buf[k] = new Float32Array(c * 16); this.cnt[k] = 0; this.prev[k] = 0; this.kinds[k] = null;
    }
    // материал запечённых сеток: цвет — из вершин; чуть собственного света, чтобы ночью и в тумане зелень не чернела пятнами
    const bm = new pc.StandardMaterial();
    bm.diffuse.set(1, 1, 1); bm.diffuseVertexColor = true;
    (bm as pc.StandardMaterial & { vertexColorGamma?: boolean }).vertexColorGamma = true;
    bm.useMetalness = false; bm.specular.set(0, 0, 0); bm.gloss = 0;
    bm.emissive.set(0.16, 0.16, 0.16); bm.emissiveVertexColor = true;
    bm.cull = pc.CULLFACE_NONE;
    bm.update();
    this.bakeMat = bm; this.mats.push(bm);
    this.buildFlat();
    for (let k = 0; k < K_N; k++) {
      const url = KIND_URL[k];
      if (!url) continue;
      void host.loadGlb(url).then((res) => { if (res && !this.dead) { try { this.addModel(k, res); } catch (e) { console.warn('[wdetail] model', url, e); } } });
    }
    // мелкие модели — в фоне, по четыре за раз; мир уже показан
    for (let i = 0; i < MODELS.length; i++) this.models[i] = null;
    let next = 0;
    const pump = (): void => {
      if (this.dead || next >= MODELS.length) return;
      const i = next++, d = MODELS[i]!;
      const url = (d[1] === 's' ? 'assets/scenery/' : 'assets/kaykit/nature/') + d[0] + '.glb';
      void host.loadGlb(url).then((res) => {
        if (this.dead) return;
        if (res) { try { this.models[i] = this.prepModel(res, d[2]); } catch (e) { console.warn('[wdetail] model', url, e); } }
        if (--this.modelsLeft <= 0) this.ready = true;
        pump();
      });
    };
    for (let k = 0; k < 4; k++) pump();
    setTimeout(() => { this.ready = true; }, 20000);   // сеть подвела — строим из того, что успело прийти
  }

  // ——— подготовка модели к запеканию: позиции, нормали, цвет вершины и её класс ———
  private prepModel(res: pc.ContainerResource, role: string): Baked {
    const tmp = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
    const P: number[] = [], Nn: number[] = [], RAW: number[] = [], CLS: number[] = [], IDX: number[] = [];
    const v = new pc.Vec3();
    for (const rc of tmp.findComponents('render') as pc.RenderComponent[]) {
      for (const src of rc.meshInstances || []) {
        const mesh = src.mesh, mat = src.material as pc.StandardMaterial, w = src.node.getWorldTransform();
        const p: number[] = [], n: number[] = [], ix: number[] = [];
        const nv = mesh.getPositions(p); mesh.getNormals(n); mesh.getIndices(ix);
        const name = mat.name || '';
        let cls = C_KEEP;
        // модели KayKit красятся палитрой-текстурой; в запечённой сетке текстуры нет — цвет даём по роли модели
        if (mat.diffuseMap) cls = role === 'r' ? C_ROCK : role === 'x' ? C_BARK_DARK : C_BUSH;
        else if (name === 'grass') cls = role === 'r' ? C_MOSS : role === 'f' || role === 'm' ? C_STEM : role === 'b' ? C_BUSH : C_GRASS;
        else if (name === 'leafsGreen') cls = C_LEAF;
        else if (name === 'leafsFall') cls = C_LEAF_FALL;
        else if (name === 'leafsDark') cls = role === 't' ? C_LEAF2 : C_LEAF_DARK;
        else if (name === 'dirt') cls = C_ROCK;
        else if (name === 'woodBark') cls = C_BARK;
        else if (name === 'woodBarkDark') cls = C_BARK_DARK;
        else if (name === 'woodBirch') cls = C_BIRCH;
        else if (name === 'woodInner') cls = C_WOOD_IN;
        else if (name === 'woodDark') cls = C_WOOD_DARK;
        else if (name === '_defaultMat') cls = role === 'r' ? C_ROCK : C_WHITE;
        const dr = Math.round(Math.min(1, mat.diffuse.r) * 255), dg = Math.round(Math.min(1, mat.diffuse.g) * 255), db = Math.round(Math.min(1, mat.diffuse.b) * 255);
        const base = P.length / 3;
        for (let i = 0; i < nv; i++) {
          v.set(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!); w.transformPoint(v, v); P.push(v.x, v.y, v.z);
          v.set(n[i * 3] ?? 0, n[i * 3 + 1] ?? 1, n[i * 3 + 2] ?? 0); w.transformVector(v, v); v.normalize(); Nn.push(v.x, v.y, v.z);
          RAW.push(dr, dg, db);
          CLS.push(cls);
        }
        for (let i = 0; i < ix.length; i++) IDX.push(base + ix[i]!);
      }
    }
    tmp.destroy();
    const nv = P.length / 3;
    let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < nv; i++) { const y = P[i * 3 + 1]!; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const sh = new Float32Array(nv);
    for (let i = 0; i < nv; i++) sh[i] = 0.8 + 0.28 * ((P[i * 3 + 1]! - y0) / Math.max(1e-4, y1 - y0));
    return { sh, pos: new Float32Array(P), nrm: new Float32Array(Nn), raw: new Uint8Array(RAW), cls: new Uint8Array(CLS), col: new Uint8Array(nv * 3), idx: new Uint32Array(IDX), nv };
  }
  /** Цвета вершин модели под сезон: 0 и 3 — зелень, 1 — осень, 2 — зима (иней на кронах, снег на камнях, сухая трава). */
  private recolor(b: Baked, sn: number): void {
    const au = sn === 1, wi = sn === 2;
    for (let i = 0; i < b.nv; i++) {
      let r = b.raw[i * 3]! / 255, g = b.raw[i * 3 + 1]! / 255, bl = b.raw[i * 3 + 2]! / 255;
      switch (b.cls[i]) {
        case C_GRASS: if (wi) { r = 0.7; g = 0.62; bl = 0.38; } else if (au) { r = 0.62; g = 0.54; bl = 0.22; } else { r = 0.5; g = 0.6; bl = 0.22; } break;
        case C_STEM: r = 0.27; g = 0.42; bl = 0.2; break;
        case C_LEAF: if (wi) { r = 0.9; g = 0.93; bl = 0.96; } else if (au) { r = 0.72; g = 0.48; bl = 0.14; } else { r = 0.28; g = 0.46; bl = 0.2; } break;
        case C_LEAF_FALL: if (wi) { r = 0.9; g = 0.92; bl = 0.95; } else { r = 0.76; g = 0.42; bl = 0.12; } break;
        case C_LEAF_DARK: if (wi) { r = 0.24; g = 0.38; bl = 0.3; } else { r = 0.17; g = 0.33; bl = 0.2; } break;
        case C_ROCK: r = 0.47; g = 0.47; bl = 0.46; break;
        case C_MOSS: if (wi) { r = 0.86; g = 0.89; bl = 0.93; } else if (au) { r = 0.46; g = 0.43; bl = 0.24; } else { r = 0.36; g = 0.43; bl = 0.24; } break;
        case C_BARK: r = 0.42; g = 0.3; bl = 0.2; break;
        case C_BARK_DARK: r = 0.3; g = 0.23; bl = 0.17; break;
        case C_BIRCH: r = 0.78; g = 0.76; bl = 0.7; break;
        case C_WOOD_IN: r = 0.7; g = 0.56; bl = 0.38; break;
        case C_WOOD_DARK: r = 0.24; g = 0.18; bl = 0.13; break;
        case C_WHITE: r = 0.86; g = 0.83; bl = 0.76; break;
        case C_BUSH: if (wi) { r = 0.4; g = 0.45; bl = 0.34; } else if (au) { r = 0.6; g = 0.46; bl = 0.18; } else { r = 0.3; g = 0.47; bl = 0.21; } break;
        case C_LEAF2: if (wi) { r = 0.86; g = 0.9; bl = 0.94; } else if (au) { r = 0.56; g = 0.34; bl = 0.12; } else { r = 0.2; g = 0.37; bl = 0.17; } break;
        default: break;
      }
      const k = b.sh[i]! * 255;
      b.col[i * 3] = Math.min(255, Math.round(r * k)); b.col[i * 3 + 1] = Math.min(255, Math.round(g * k)); b.col[i * 3 + 2] = Math.min(255, Math.round(bl * k));
    }
  }

  // ——— отрисовка инстансов ———
  private instBuffer(k: number): pc.VertexBuffer {
    const dev = this.h.app.graphicsDevice;
    return new pc.VertexBuffer(dev, pc.VertexFormat.getDefaultInstancingFormat(dev), this.cap[k]!, { usage: pc.BUFFER_DYNAMIC });
  }
  private addModel(k: number, res: pc.ContainerResource): void {
    const tmp = res.instantiateRenderEntity({ castShadows: false, receiveShadows: true });
    const ent = new pc.Entity('kw-wdetail-' + k, this.h.app);
    const mis: pc.MeshInstance[] = [], vbs: pc.VertexBuffer[] = [], pres: (pc.Mat4 | null)[] = [];
    for (const rc of tmp.findComponents('render') as pc.RenderComponent[]) {
      for (const src of rc.meshInstances || []) {
        if (k === K_TREE && rc.entity.name === 'tree_leaves' && this.h.leavesOn && !this.h.leavesOn()) continue;
        let mat = src.material;
        if (k === K_TREE && rc.entity.name === 'tree_leaves' && this.h.leafMat) mat = this.h.leafMat(mat);
        else if (k === K_PINE) {
          const pm = mat.clone() as pc.StandardMaterial;
          pm.alphaTest = 0.4; pm.cull = pc.CULLFACE_NONE; pm.useMetalness = false; pm.specular.set(0, 0, 0); pm.gloss = 0;
          pm.emissiveMap = pm.diffuseMap; pm.emissive.set(0.06, 0.06, 0.06);
          pm.update(); this.mats.push(pm); mat = pm;
        }
        const inst = new pc.MeshInstance(src.mesh, mat, ent);
        const vb = this.instBuffer(k);
        inst.setInstancing(vb);
        inst.instancingCount = 0;
        const w = src.node.getWorldTransform();
        pres.push(w.isIdentity() ? null : w.clone());
        mis.push(inst); vbs.push(vb);
      }
    }
    tmp.destroy();
    if (!mis.length) return;
    ent.addComponent('render', { castShadows: false, receiveShadows: true });
    if (ent.render) ent.render.meshInstances = mis;
    for (const inst of mis) { inst.cull = false; inst.castShadow = false; inst.visible = false; }
    this.h.root.addChild(ent);
    this.kinds[k] = { mis, vbs, pres, ent };
    this.dirty = true;
  }

  /** Пятна земли, песка, щебня и лужи: плоские квадраты с рваной кромкой по текстуре-маске. */
  private buildFlat(): void {
    const app = this.h.app, dev = app.graphicsDevice;
    const mesh = new pc.Mesh(dev);
    mesh.setPositions([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]);
    mesh.setNormals([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
    mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1]);
    mesh.setIndices([0, 2, 1, 0, 3, 2]);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const blob = this.canvasTex('kwWdBlob', 128, (px, S) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = (x / S) * 2 - 1, v = (y / S) * 2 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u);
        const wob = 0.74 + 0.1 * Math.sin(a * 3 + 1.3) + 0.07 * Math.sin(a * 5 + 4.1) + 0.05 * Math.sin(a * 9 + 0.6);
        const n = (h32(x * 131 + y * 7919) & 255) / 255;
        const n2 = (h32((x >> 2) * 53 + (y >> 2) * 977) & 255) / 255;
        let al = (wob - r) / 0.3 + (n2 - 0.5) * 0.5 + (n - 0.5) * 0.25;
        al = Math.max(0, Math.min(1, al));
        const c = Math.round(al * al * (3 - 2 * al) * 255), i = (y * S + x) * 4;
        px[i] = c; px[i + 1] = c; px[i + 2] = c; px[i + 3] = 255;
      }
    });
    // лужа: R — прозрачность (грязь по краю + вода), G — где вода (отражение неба)
    const pud = this.canvasTex('kwWdPuddle', 128, (px, S) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = (x / S) * 2 - 1, v = (y / S) * 2 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u);
        const wob = 0.7 + 0.11 * Math.sin(a * 2 + 0.7) + 0.08 * Math.sin(a * 3 + 2.9) + 0.05 * Math.sin(a * 7 + 5.1);
        const n2 = (h32((x >> 1) * 53 + (y >> 1) * 977) & 255) / 255;
        const mud = Math.max(0, Math.min(1, (wob + 0.2 - r) / 0.22 + (n2 - 0.5) * 0.35));
        const wat = Math.max(0, Math.min(1, (wob - r) / 0.07));
        const i = (y * S + x) * 4;
        px[i] = Math.round(Math.max(mud * 0.6, wat * 0.88) * 255); px[i + 1] = Math.round(wat * 255); px[i + 2] = 0; px[i + 3] = 255;
      }
    });
    const mk = (k: number, tint: pc.Color, url: string | null, order: number): void => {
      const mat = new pc.StandardMaterial();
      mat.diffuse = tint; mat.useMetalness = false; mat.specular.set(0, 0, 0); mat.gloss = 0;
      mat.opacityMap = blob; mat.opacityMapChannel = 'r'; mat.opacity = 0.72;
      mat.blendType = pc.BLEND_NORMAL; mat.depthWrite = false; mat.cull = pc.CULLFACE_BACK;
      mat.depthBias = -1; mat.slopeDepthBias = -1;
      mat.update();
      this.mats.push(mat);
      if (url) app.assets.loadFromUrl(url, 'texture', (err, asset) => {
        if (this.dead || err || !asset?.resource) return;
        const t = asset.resource as pc.Texture;
        t.addressU = pc.ADDRESS_REPEAT; t.addressV = pc.ADDRESS_REPEAT;
        mat.diffuseMap = t; mat.emissiveMap = t; mat.emissive.set(0.2, 0.2, 0.2); mat.update();   // чуть своего света: ночью пятно не выглядит чёрной кляксой
      });
      this.addFlat(k, mesh, mat, order);
    };
    mk(K_DIRT, new pc.Color(0.8, 0.74, 0.76), 'assets/textures/ground/color.jpg', 4);
    mk(K_GRAVEL, new pc.Color(0.92, 0.9, 0.88), 'assets/textures/rock/color.jpg', 3);
    mk(K_SAND, new pc.Color(1.12, 1.04, 0.88), 'assets/textures/ground/color.jpg', 2);
    const pm = new pc.StandardMaterial();
    pm.diffuse = new pc.Color(0.075, 0.065, 0.055); pm.useMetalness = false;
    pm.specular.set(0.55, 0.55, 0.55); pm.gloss = 0.92;
    pm.opacityMap = pud; pm.opacityMapChannel = 'r';
    pm.emissiveMap = pud; pm.emissiveMapChannel = 'g'; pm.emissive = new pc.Color(0.2, 0.26, 0.34);
    pm.blendType = pc.BLEND_NORMAL; pm.depthWrite = false; pm.cull = pc.CULLFACE_BACK;
    pm.depthBias = -2; pm.slopeDepthBias = -2;
    pm.update();
    this.mats.push(pm); this.puddleMat = pm;
    this.addFlat(K_PUDDLE, mesh, pm, 1);
  }
  private addFlat(k: number, mesh: pc.Mesh, mat: pc.StandardMaterial, order: number): void {
    const ent = new pc.Entity('kw-wdetail-' + k, this.h.app);
    const inst = new pc.MeshInstance(mesh, mat, ent);
    const vb = this.instBuffer(k);
    inst.setInstancing(vb);
    inst.instancingCount = 0;
    ent.addComponent('render', { castShadows: false, receiveShadows: true });
    if (ent.render) ent.render.meshInstances = [inst];
    inst.cull = false; inst.castShadow = false; inst.visible = false;
    inst.calculateSortDistance = () => 1e9 + order;   // среди прозрачного — сразу после неба, до воды и эффектов
    this.h.root.addChild(ent);
    this.kinds[k] = { mis: [inst], vbs: [vb], pres: [null], ent };
  }
  private canvasTex(name: string, S: number, fill: (px: Uint8Array, S: number) => void): pc.Texture {
    const px = new Uint8Array(S * S * 4);
    fill(px, S);
    const tex = new pc.Texture(this.h.app.graphicsDevice, { width: S, height: S, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, name, levels: [px] });
    tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE; tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
    tex.minFilter = pc.FILTER_LINEAR_MIPMAP_LINEAR; tex.magFilter = pc.FILTER_LINEAR;
    this.tex.push(tex);
    return tex;
  }

  // ——— клетки на шаре (грани куба, выровненные арктангенсом — клетки почти одного размера) ———
  private cellKey(x: number, y: number, z: number): number {
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
    let f: number, a: number, b: number;
    if (ax >= ay && ax >= az) { f = x > 0 ? 0 : 1; a = y / ax; b = z / ax; }
    else if (ay >= az) { f = y > 0 ? 2 : 3; a = x / ay; b = z / ay; }
    else { f = z > 0 ? 4 : 5; a = x / az; b = y / az; }
    const N = this.N, q = 4 / Math.PI;
    const iu = Math.max(0, Math.min(N - 1, Math.floor(((Math.atan(a) * q + 1) / 2) * N)));
    const iv = Math.max(0, Math.min(N - 1, Math.floor(((Math.atan(b) * q + 1) / 2) * N)));
    return (f * N + iu) * N + iv;
  }
  private cellDir(f: number, u: number, v: number, out: pc.Vec3): pc.Vec3 {
    const N = this.N, q = Math.PI / 4;
    const a = Math.tan(((u / N) * 2 - 1) * q), b = Math.tan(((v / N) * 2 - 1) * q), s = f % 2 === 0 ? 1 : -1;
    if (f < 2) out.set(s, a, b); else if (f < 4) out.set(a, s, b); else out.set(a, b, s);
    return out.normalize();
  }

  /** Запретные круги рядом с лордом (площадки, постройки, шахты, уже стоящие деревья и скалы): x,y,z,радиус по четыре числа.
   *  Пересобираются только клетки, которых задел изменившийся круг. */
  setKeepOut(arr: Float32Array, n: number, _sig?: number): void {
    this.keep = arr; this.keepN = n;
    for (const c of this.cells.values()) if (c.items && this.localSig(c) !== c.ksig && this.queue.indexOf(c) < 0) this.queue.push(c);
  }
  private localSig(c: Cell): number {
    const k = this.keep, R = this.h.R;
    let s = 0;
    for (let i = 0, e = this.keepN * 4; i < e; i += 4) {
      const ex = k[i]! - c.cx, ey = k[i + 1]! - c.cy, ez = k[i + 2]! - c.cz, rr = (k[i + 3]! + CELL) / R;
      if (ex * ex + ey * ey + ez * ez < rr * rr) s = (s + h32(Math.round(k[i]! * 2e5) + Math.round(k[i + 2]! * 2e5) * 7 + Math.round(k[i + 3]! * 10))) | 0;
    }
    return s;
  }
  private free(x: number, y: number, z: number, r: number): boolean {
    const k = this.keep, R = this.h.R;
    for (let i = 0, e = this.keepN * 4; i < e; i += 4) {
      const ex = k[i]! - x, ey = k[i + 1]! - y, ez = k[i + 2]! - z, rr = (k[i + 3]! + r) / R;
      if (ex * ex + ey * ey + ez * ez < rr * rr) return false;
    }
    return true;
  }

  private dropMeshes(c: Cell): void {
    try { c.eBig?.destroy(); c.eSmall?.destroy(); } catch { /* */ }
    for (const m of c.meshes) { try { m.destroy(); } catch { /* */ } }
    c.eBig = null; c.eSmall = null; c.meshes.length = 0; c.tris = 0; c.baked = false;
  }

  private genCell(c: Cell): void {
    const R = this.h.R, d = this.vD, nrm = this.vN, m = this.m;
    let seed = h32(c.key * 2654435761 + 0x5ca77e2);
    const rnd = (): number => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    d.set(c.cx, c.cy, c.cz);
    const oc = this.h.ocean(d);
    const sn = this.h.season ? this.h.season() : 0;
    c.ksig = this.localSig(c); c.season = sn; c.obs.length = 0; c.n = 0; c.big = null; c.small = null;
    if (oc < -CELL) { this.dropMeshes(c); c.items = new Float32Array(0); c.baked = true; return; }   // открытая вода
    const shore = oc < CELL * 2;                                   // рядом берег — воду проверяем у каждого предмета
    const dark = this.h.dark(d);
    const lite = !!this.h.lite?.(d);
    const winter = sn === 2, autumn = sn === 1;
    const inst: number[] = [], big: number[] = [], small: number[] = [];
    const D = this.dens;
    let budBig = Math.round(4800 * D), budSmall = Math.round(3000 * D);   // потолок треугольников клетки
    const cnt = (x: number): number => Math.floor(x * D + rnd());
    const pick = (g: number[]): number => g[Math.floor(rnd() * g.length)]!;
    // матрица предмета в точке (u,v) клетки; false — место занято или вода
    const place = (u: number, v: number, sx: number, sy: number, sink: number, rad: number, wmin: number, flat: boolean, yaw: number): boolean => {
      this.cellDir(c.f, c.iu + u, c.iv + v, d);
      if (shore && this.h.ocean(d) < wmin) return false;
      if (!this.free(d.x, d.y, d.z, rad)) return false;
      const gr = globeSurface(d.x, d.y, d.z, R, this.h.bands, nrm);
      const ux = flat ? nrm.x : d.x, uy = flat ? nrm.y : d.y, uz = flat ? nrm.z : d.z;
      let tx = -uz, ty = 0, tz = ux;                       // верх × (0,1,0); у полюсов вырождается
      if (tx * tx + tz * tz < 1e-4) { tx = 0; ty = uz; tz = -uy; }
      const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      const bx = uy * tz - uz * ty, by = uz * tx - ux * tz, bz = ux * ty - uy * tx;
      const cs = Math.cos(yaw), sn2 = Math.sin(yaw);
      const xx = tx * cs + bx * sn2, xy = ty * cs + by * sn2, xz = tz * cs + bz * sn2;
      const zx = xy * uz - xz * uy, zy = xz * ux - xx * uz, zz = xx * uy - xy * ux;   // z = x × верх (правая тройка)
      const pr = gr - sink;
      const e = m.data;
      e[0] = xx * sx; e[1] = xy * sx; e[2] = xz * sx; e[3] = 0;
      e[4] = ux * sy; e[5] = uy * sy; e[6] = uz * sy; e[7] = 0;
      e[8] = zx * sx; e[9] = zy * sx; e[10] = zz * sx; e[11] = 0;
      e[12] = d.x * pr; e[13] = d.y * pr; e[14] = d.z * pr; e[15] = 1;
      return true;
    };
    // инстанс (ёлка, дерево открытого мира, пятно, лужа)
    const putI = (k: number, u: number, v: number, sx: number, sy: number, sink: number, rad: number, block: number, wmin: number, flat: boolean): void => {
      const yaw = rnd() * Math.PI * 2;
      if (!place(u, v, sx, sy, sink, rad, wmin, flat, yaw)) return;
      inst.push(k);
      for (let i = 0; i < 16; i++) inst.push(m.data[i]!);
      if (block > 0) c.obs.push(d.x, d.y, d.z, Math.cos((block + 0.45) / R));
    };
    // запекаемая модель; sm — множитель размера (детёныши, великаны)
    const putB = (mdl: number, u: number, v: number, sm = 1): void => {
      const def = MODELS[mdl]!, yaw = rnd() * Math.PI * 2, k = rnd(), tint = rnd(), hk = rnd();
      const b = this.models[mdl];
      const s = (def[3] + (def[4] - def[3]) * k * (0.5 + 0.5 * k)) * sm;      // чаще средние, изредка крупные
      const role = def[2], isSmall = def[6] === 1;
      const tris = b ? b.idx.length / 3 : 0;
      if (isSmall ? budSmall < tris : budBig < tris) return;
      const blockR = lite ? 0 : def[5] * s;
      const rad = role === 't' || role === 'c' || role === 'x' ? 1.6 : isSmall ? 0.25 : 0.22 * s;
      const sink = role === 'r' ? 0.05 * s : role === 't' || role === 'c' || role === 'x' ? 0.02 * s : 0.01 * s;
      if (!place(u, v, s, s * (0.88 + hk * 0.3), sink, rad, role === 't' || role === 'c' ? 12 : isSmall ? 4 : 7, false, yaw)) return;
      const out = isSmall ? small : big;
      out.push(mdl);
      for (let i = 0; i < 16; i++) out.push(m.data[i]!);
      out.push(tint);
      if (isSmall) budSmall -= tris; else budBig -= tris;
      if (blockR > 0.3) c.obs.push(d.x, d.y, d.z, Math.cos((blockR + 0.45) / R));
    };
    const off = (r: number): number => ((rnd() + rnd() - 1) * r) / CELL;   // разброс вокруг центра группы, гуще к середине
    // ——— группы: место каждой группы само определяет биом (шум низкой частоты), поэтому границы не идут по сетке клеток ———
    const NG = Math.max(4, Math.round(13 * D));
    const decid = (): number => (winter && rnd() < 0.75 ? pick(G_BARE) : pick(G_DECID));   // зимой лиственные большей частью голые
    for (let gi = 0; gi < NG; gi++) {
      const gu = rnd(), gv = rnd(), sel = rnd(), sel2 = rnd();
      this.cellDir(c.f, c.iu + gu, c.iv + gv, d);
      const gx = d.x, gy = d.y, gz = d.z;
      const mk = terrainMask(gx, gy, gz, oc, 0);
      const rock = mk[0], dirt = mk[1], sand = mk[2];
      const forest = terrainForest(gx, gy, gz);
      const dry = terrainForest(gz, gx, gy);          // независимое поле: сухие места
      const kindF = terrainForest(gy, gz, gx);        // независимое поле: порода леса
      const grass = (n: number, r: number): void => { for (let i = cnt(n * (winter ? 0.85 : 1) * (1 - dirt * 0.5)); i > 0; i--) putB(pick(G_GRASS), gu + off(r), gv + off(r)); };
      const stones = (n: number, r: number): void => { for (let i = cnt(n); i > 0; i--) putB(pick(G_ROCK_S), gu + off(r), gv + off(r)); };
      if (dark > 0.4) {                               // Тёмные земли: мёртвая земля
        if (!lite && sel < 0.45) putB(pick(G_BARE), gu, gv);
        if (!lite && sel2 < 0.4) putB(pick(G_ROCK_M), gu + off(6), gv + off(6));
        stones(3, 8);
        if (sel > 0.8) putB(pick(G_STUMP), gu + off(5), gv + off(5));
        continue;
      }
      if (sand > 0.5) {                               // берег: галька, плавник, редкая трава
        stones(2.5, 7);
        if (sel < 0.25) putB(G_LOG[0]!, gu + off(4), gv + off(4));
        if (sel2 < 0.4) grass(2, 5);
        continue;
      }
      if (lite) {                                     // Остров Нубов: только мелочь без упоров
        if (sel < 0.5) { grass(6, 7); if (!winter && sel2 < 0.5) { const fl = pick(G_FLOWER); for (let i = 3 + Math.floor(rnd() * 5); i > 0; i--) putB(fl, gu + off(3), gv + off(3)); } }
        else if (sel < 0.72) { const b1 = pick(G_BUSH); for (let i = cnt(2.2); i > 0; i--) putB(rnd() < 0.7 ? b1 : pick(G_BUSH), gu + off(5), gv + off(5)); grass(2, 6); }
        else { stones(4, 6); grass(1.5, 6); }
        continue;
      }
      if (rock > 0.5) {                               // каменистое место: скала, вокруг глыбы и россыпь
        if (sel < 0.45) putB(pick(G_ROCK_L), gu, gv, 0.8 + sel2 * 0.7);
        for (let i = cnt(2.2); i > 0; i--) putB(pick(G_ROCK_M), gu + off(8), gv + off(8), 0.7 + rnd() * 0.6);
        stones(6, 10);
        grass(1.5, 8);
        if (sel2 > 0.88) putB(pick(G_CONIF), gu + off(9), gv + off(9), 0.8);
        if (sel2 < 0.15) putB(pick(G_BARE), gu + off(9), gv + off(9));
        continue;
      }
      if (forest > 0.4) {                             // лес: стоянка одной-двух пород и подлесок
        const conif = kindF > 0.5 ? sel < 0.82 : sel < 0.16;
        const a = conif ? pick(G_CONIF) : decid(), b = conif ? pick(G_CONIF) : rnd() < (autumn ? 0.6 : winter ? 0 : 0.12) ? G_FALL : decid();
        const world = conif ? rnd() < 0.5 : rnd() < 0.2;   // стоянка из деревьев открытого мира (ёлка, лиственное)
        for (let i = cnt(2 + forest * 2.2); i > 0; i--) {
          const u = gu + off(15), v = gv + off(15);
          if (world && conif) { const s = 8 + rnd() * rnd() * 8; putI(K_PINE, u, v, s, s, 0.012 * s, 1.6, 0.045 * s, 12, false); }
          else if (world && rnd() < 0.4) { const s = 6.5 + rnd() * 3.5; putI(K_TREE, u, v, s, s, 0.015 * s, 2.2, 0.09 * s, 12, false); }
          else putB(rnd() < 0.72 ? a : b, u, v);
        }
        if (conif) { for (let i = cnt(1.2); i > 0; i--) { if (rnd() < 0.5) putB(G_FIRLOW, gu + off(14), gv + off(14)); else { const s = 1.6 + rnd() * 2.6; putI(K_PINE, gu + off(14), gv + off(14), s, s * (0.9 + rnd() * 0.3), 0.02 * s, 0.4, 0, 8, false); } } }
        const b1 = pick(G_BUSH);
        for (let i = cnt(1.8); i > 0; i--) putB(rnd() < 0.65 ? b1 : pick(G_BUSH), gu + off(13), gv + off(13));
        grass(3, 12);
        if (!winter && sel2 < 0.55) { const sh = pick(G_SHROOM), su = gu + off(10), sv = gv + off(10); for (let i = 1 + Math.floor(rnd() * 4); i > 0; i--) putB(rnd() < 0.7 ? sh : pick(G_SHROOM), su + off(1.6), sv + off(1.6)); }
        if (sel2 > 0.62) putB(pick(G_LOG), gu + off(10), gv + off(10));
        if (sel > 0.6) putB(pick(G_STUMP), gu + off(10), gv + off(10));
        continue;
      }
      if (dry > 0.55) {                               // сухое редколесье: сухостой, пни, сухая трава
        if (sel < 0.6) putB(pick(G_BARE), gu, gv);
        if (sel < 0.2) putB(pick(G_BARE), gu + off(7), gv + off(7), 0.8);
        grass(3, 8);
        stones(2, 8);
        if (sel2 < 0.3) putB(pick(G_STUMP), gu + off(6), gv + off(6));
        else if (sel2 < 0.52) putB(pick(G_LOG), gu + off(6), gv + off(6));
        else if (sel2 > 0.8) putB(pick(G_BUSH), gu + off(6), gv + off(6));
        continue;
      }
      // луг: травяные поляны с цветами, группы кустов, одиночные деревья, камни
      if (sel < 0.5) {
        grass(11, 9);
        if (sel2 > 0.55) stones(1.5, 8);
        if (!winter && sel2 < 0.45) { const fl = pick(G_FLOWER), fu = gu + off(4), fv = gv + off(4); for (let i = 4 + Math.floor(rnd() * 7); i > 0; i--) putB(rnd() < 0.85 ? fl : pick(G_FLOWER), fu + off(2.6), fv + off(2.6)); }
        if (sel2 > 0.85) putB(pick(G_BUSH), gu + off(5), gv + off(5));
      } else if (sel < 0.72) {
        const b1 = pick(G_BUSH), b2 = pick(G_BUSH);
        for (let i = cnt(3.4); i > 0; i--) putB(rnd() < 0.6 ? b1 : b2, gu + off(7), gv + off(7));
        grass(5, 8);
        if (sel2 < 0.2) putB(G_FIRLOW, gu + off(5), gv + off(5));
      } else if (sel < 0.84) {
        const tr = sel2 < 0.2 ? pick(G_CONIF) : autumn && sel2 > 0.75 ? G_FALL : decid();
        putB(tr, gu, gv, 1.05);
        if (sel2 > 0.6) putB(tr, gu + off(9), gv + off(9), 0.8);
        grass(3, 6);
        if (!winter && sel2 > 0.35 && sel2 < 0.6) { const sh = pick(G_SHROOM); for (let i = 2 + Math.floor(rnd() * 3); i > 0; i--) putB(sh, gu + off(2.5), gv + off(2.5)); }
        if (sel2 < 0.12) putB(pick(G_STUMP), gu + off(6), gv + off(6));
      } else {
        if (sel2 < 0.55) putB(pick(G_ROCK_M), gu, gv);
        stones(3.5, 6);
        grass(2, 6);
        if (sel2 > 0.9) putB(pick(G_LOG), gu + off(5), gv + off(5));
      }
    }
    // пятна земли, щебня и песка; лужи — по клетке в целом
    const mk0 = terrainMask(c.cx, c.cy, c.cz, oc, 0), rock0 = mk0[0], dirt0 = mk0[1], sand0 = mk0[2];
    const fl = (k: number, n: number, s0: number, s1: number, lift: number, wmin: number): void => {
      for (let i = n; i > 0; i--) { const s = s0 + rnd() * (s1 - s0); putI(k, rnd(), rnd(), s, 1, -lift, s * 0.32, 0, wmin, true); }
    };
    fl(K_DIRT, Math.floor(((0.9 + dirt0 * 1.4) * (1 - sand0) * (1 - dark) * AREA * 0.5 + rnd()) * Math.max(0.6, D)), 6, 13, 0.035, 10);
    fl(K_GRAVEL, Math.floor(((0.35 + rock0 * 1.2 + dark * 0.6) * AREA * 0.75 + rnd() * 0.9) * Math.max(0.6, D)), 5, 11, 0.045, 8);
    fl(K_SAND, Math.floor((0.25 + sand0 * 0.8) * (1 - dark) * AREA * 0.6 + rnd() * 0.8), 5, 10, 0.055, 6);
    if (dark < 0.5 && sand0 < 0.6) {
      for (let g = Math.floor((0.3 + dirt0 * 0.5) * AREA * 0.6 + rnd() * 0.8); g > 0; g--) {
        const gu = 0.1 + rnd() * 0.8, gv = 0.1 + rnd() * 0.8;
        for (let i = 1 + (rnd() < 0.4 ? 1 : 0); i > 0; i--) { const s = 1.8 + rnd() * 3.2; putI(K_PUDDLE, gu + off(3), gv + off(3), s, 1, -0.065, s * 0.3, 0, 10, true); }
      }
    }
    c.items = new Float32Array(inst); c.n = inst.length / STRIDE;
    c.big = big.length ? new Float32Array(big) : null;
    c.small = small.length ? new Float32Array(small) : null;
    c.baked = false;
    if (!c.big && !c.small) { this.dropMeshes(c); c.baked = true; }
  }

  /** Запечь список моделей клетки в одну сетку (позиции — от центра клетки, цвета — в вершинах с лёгким разбросом оттенка). */
  private bake(c: Cell, list: Float32Array, name: string): pc.Entity | null {
    const n = list.length / BSTRIDE, R = this.h.R;
    let nv = 0, ni = 0;
    for (let i = 0; i < n; i++) { const b = this.models[list[i * BSTRIDE]!]; if (b) { nv += b.nv; ni += b.idx.length; } }
    if (!nv) return null;
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), col = new Uint8Array(nv * 4);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const ox = c.cx * R, oy = c.cy * R, oz = c.cz * R;
    let vo = 0, io = 0;
    for (let i = 0; i < n; i++) {
      const o = i * BSTRIDE, b = this.models[list[o]!];
      if (!b) continue;
      const m0 = list[o + 1]!, m1 = list[o + 2]!, m2 = list[o + 3]!, m4 = list[o + 5]!, m5 = list[o + 6]!, m6 = list[o + 7]!, m8 = list[o + 9]!, m9 = list[o + 10]!, m10 = list[o + 11]!;
      const tx = list[o + 13]! - ox, ty = list[o + 14]! - oy, tz = list[o + 15]! - oz;
      const sx = 1 / Math.hypot(m0, m1, m2), sy = 1 / Math.hypot(m4, m5, m6);
      const t = list[o + 17]!, br = 0.84 + t * 0.3, hr = 1 + (((t * 7.31) % 1) - 0.5) * 0.14, hg = 1 + (((t * 13.7) % 1) - 0.5) * 0.1;
      const P = b.pos, Nm = b.nrm, C = b.col;
      for (let v = 0; v < b.nv; v++) {
        const x = P[v * 3]!, y = P[v * 3 + 1]!, z = P[v * 3 + 2]!, q = (vo + v) * 3;
        pos[q] = m0 * x + m4 * y + m8 * z + tx; pos[q + 1] = m1 * x + m5 * y + m9 * z + ty; pos[q + 2] = m2 * x + m6 * y + m10 * z + tz;
        const nx = Nm[v * 3]! * sx, ny = (Nm[v * 3 + 1]! * sy * sy) / sx, nz = Nm[v * 3 + 2]! * sx;   // обратный масштаб; длину поправит шейдер
        nrm[q] = m0 * nx + m4 * ny + m8 * nz; nrm[q + 1] = m1 * nx + m5 * ny + m9 * nz; nrm[q + 2] = m2 * nx + m6 * ny + m10 * nz;
        const k = (vo + v) * 4;
        col[k] = Math.min(255, C[v * 3]! * br * hr); col[k + 1] = Math.min(255, C[v * 3 + 1]! * br * hg); col[k + 2] = Math.min(255, C[v * 3 + 2]! * br); col[k + 3] = 255;
      }
      const I = b.idx;
      for (let j = 0; j < I.length; j++) idx[io + j] = I[j]! + vo;
      vo += b.nv; io += I.length;
    }
    const mesh = new pc.Mesh(this.h.app.graphicsDevice);
    mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setColors32(col); mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES, true);
    const ent = new pc.Entity(name, this.h.app);
    const inst = new pc.MeshInstance(mesh, this.bakeMat, ent);
    ent.addComponent('render', { castShadows: false, receiveShadows: true });
    if (ent.render) ent.render.meshInstances = [inst];
    inst.castShadow = false;
    ent.setPosition(ox, oy, oz);
    this.h.root.addChild(ent);
    c.meshes.push(mesh); c.tris += ni / 3;
    return ent;
  }
  private bakeCell(c: Cell): void {
    const sn = this.h.season ? this.h.season() : 0;
    if (sn !== this.season) { this.season = sn; for (const b of this.models) if (b) this.recolor(b, sn); }
    const oe = [c.eBig, c.eSmall], om = c.meshes;
    c.eBig = null; c.eSmall = null; c.meshes = []; c.tris = 0;
    if (c.big) c.eBig = this.bake(c, c.big, 'kw-wd-cell');
    if (c.small) { c.eSmall = this.bake(c, c.small, 'kw-wd-cell-s'); if (c.eSmall) c.eSmall.enabled = c.dot > Math.cos((SMALL_R + CELL * 0.5) / this.h.R); }
    c.big = null; c.small = null; c.baked = true;
    for (const e of oe) { try { e?.destroy(); } catch { /* */ } }
    for (const m of om) { try { m.destroy(); } catch { /* */ } }
  }

  /** Раз в кадр. hero — единичное направление лорда; viewR — радиус, в котором видно мир; show=false — карта, пещера, вид из космоса. */
  update(dt: number, hero: pc.Vec3, viewR: number, show: boolean): void {
    if (this.dead) return;
    if (show !== this.shown) {
      this.shown = show;
      for (const kd of this.kinds) if (kd) kd.ent.enabled = show;
      for (const c of this.cells.values()) { if (c.eBig) c.eBig.enabled = show; if (c.eSmall && !show) c.eSmall.enabled = false; }
      if (show) this.lastX = 9;
    }
    if (!show) return;
    this.viewR = viewR;
    const R = this.h.R;
    this.scanT -= dt;
    const mvx = hero.x - this.lastX, mvy = hero.y - this.lastY, mvz = hero.z - this.lastZ;
    if (this.scanT <= 0 && ((mvx * mvx + mvy * mvy + mvz * mvz) * R * R > 16 || Math.abs(viewR - this.lastR) > 4)) {
      this.scanT = 0.25; this.lastX = hero.x; this.lastY = hero.y; this.lastZ = hero.z; this.lastR = viewR;
      this.scan(hero);
    }
    this.tickT -= dt;
    if (this.tickT > 0) return;
    const step = 0.1 - this.tickT; this.tickT = 0.1;
    // сезон сменился — все клетки пересобираются
    const sn = this.h.season ? this.h.season() : 0;
    for (const c of this.cells.values()) if (c.items && c.season !== sn && this.queue.indexOf(c) < 0) this.queue.push(c);
    // новые клетки — порциями, ближние первыми; запекание — по одной клетке за раз
    if (this.queue.length) {
      const q = this.queue;
      for (let n = 0; n < (q.length > 12 ? 2 : 1) && q.length; n++) {
        let bi = 0, bd = -9;
        for (let i = 0; i < q.length; i++) { const c = q[i]!; const dd = c.cx * hero.x + c.cy * hero.y + c.cz * hero.z - (c.items ? 1 : 0); if (dd > bd) { bd = dd; bi = i; } }
        const c = q[bi]!; q[bi] = q[q.length - 1]!; q.pop();
        if (!this.cells.has(c.key)) continue;
        try { this.genCell(c); } catch (e) { console.warn('[wdetail] cell', e); c.items = new Float32Array(0); c.n = 0; c.big = null; c.small = null; c.baked = true; }
        this.dirty = true;
      }
    }
    if (this.ready) {
      let best: Cell | null = null;
      for (const c of this.order) if (!c.baked && c.items && (c.big || c.small)) { best = c; break; }
      if (best) { try { this.bakeCell(best); } catch (e) { console.warn('[wdetail] bake', e); best.big = null; best.small = null; best.baked = true; } }
    }
    // рост инстансов новых клеток
    let grow = false;
    const dg = step / GROW_T;
    for (const c of this.cells.values()) if (c.items && c.g < 1) { c.g = Math.min(1, c.g + dg); grow = true; }
    if (grow || this.dirty || this.growing) { this.growing = grow; this.dirty = false; this.rebuild(); }
  }

  private scan(hero: pc.Vec3): void {
    const R = this.h.R, rIn = this.viewR + CELL * 0.5, rOut = this.viewR + CELL * 0.95;
    const cosOut = Math.cos(rOut / R), cosIn = Math.cos(rIn / R);
    for (const c of this.cells.values()) {
      if (c.cx * hero.x + c.cy * hero.y + c.cz * hero.z < cosOut) { this.dropMeshes(c); this.cells.delete(c.key); this.dirty = true; }
    }
    if (this.queue.length) this.queue = this.queue.filter((c) => this.cells.has(c.key));
    // касательный базис у лорда; шаг выборки — полклетки, так ни одна клетка не пропускается
    const up = Math.abs(hero.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT;
    const t1 = this.vN.cross(hero, up).normalize(), t1x = t1.x, t1y = t1.y, t1z = t1.z;
    const t2x = hero.y * t1z - hero.z * t1y, t2y = hero.z * t1x - hero.x * t1z, t2z = hero.x * t1y - hero.y * t1x;
    const st = CELL * 0.5, n = Math.ceil(rIn / st), N = this.N, d = this.vD;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      if (i * i + j * j > (n + 1) * (n + 1)) continue;
      const a = (i * st) / R, b = (j * st) / R;
      const key = this.cellKey(hero.x + t1x * a + t2x * b, hero.y + t1y * a + t2y * b, hero.z + t1z * a + t2z * b);
      if (this.cells.has(key)) continue;
      const iv = key % N, iu = ((key - iv) / N) % N, f = Math.floor(key / (N * N));
      this.cellDir(f, iu + 0.5, iv + 0.5, d);
      if (d.x * hero.x + d.y * hero.y + d.z * hero.z < cosIn) continue;
      const c: Cell = { key, f, iu, iv, cx: d.x, cy: d.y, cz: d.z, items: null, n: 0, big: null, small: null, eBig: null, eSmall: null, meshes: [], tris: 0, baked: false, obs: [], g: 0, ksig: 0, season: -9, dot: 0 };
      this.cells.set(key, c); this.queue.push(c);
    }
    const o = this.order; o.length = 0;
    const cosS = Math.cos((SMALL_R + CELL * 0.5) / R);
    for (const c of this.cells.values()) {
      c.dot = c.cx * hero.x + c.cy * hero.y + c.cz * hero.z; o.push(c);
      if (c.eSmall) c.eSmall.enabled = c.dot > cosS;   // мелочь — только у ближних клеток
    }
    o.sort(WorldDecor.byDot);
  }
  private static byDot = (a: Cell, b: Cell): number => b.dot - a.dot;

  private rebuild(): void {
    const cnt = this.cnt, cap = this.cap, buf = this.buf;
    for (let k = 0; k < K_N; k++) cnt[k] = 0;
    let on = 0;
    const omax = this.obs.length / 4;
    for (const c of this.order) {
      const it = c.items;
      if (!it) continue;
      const s = c.g * c.g * (3 - 2 * c.g);
      if (s > 0.001) for (let i = 0, e = c.n * STRIDE; i < e; i += STRIDE) {
        const k = it[i]!, n = cnt[k]!;
        if (n >= cap[k]!) continue;
        const b = buf[k]!, o = n * 16;
        if (k >= K_DIRT) {   // плоские пятна не «растут» по высоте — только расползаются
          for (let j = 0; j < 16; j++) b[o + j] = it[i + 1 + j]!;
          b[o] *= s; b[o + 1] *= s; b[o + 2] *= s; b[o + 8] *= s; b[o + 9] *= s; b[o + 10] *= s;
        } else {
          for (let j = 0; j < 12; j++) b[o + j] = it[i + 1 + j]! * s;
          b[o + 12] = it[i + 13]!; b[o + 13] = it[i + 14]!; b[o + 14] = it[i + 15]!; b[o + 15] = 1;
        }
        cnt[k] = n + 1;
      }
      for (let i = 0; i < c.obs.length && on < omax; i += 4, on++) {
        this.obs[on * 4] = c.obs[i]!; this.obs[on * 4 + 1] = c.obs[i + 1]!; this.obs[on * 4 + 2] = c.obs[i + 2]!; this.obs[on * 4 + 3] = c.obs[i + 3]!;
      }
    }
    this.obsN = on;
    for (let k = 0; k < K_N; k++) {
      const kd = this.kinds[k];
      if (!kd) continue;
      const n = cnt[k]!;
      if (n === 0 && this.prev[k] === 0) { for (const inst of kd.mis) inst.visible = false; continue; }
      this.prev[k] = n;
      for (let p = 0; p < kd.mis.length; p++) {
        const inst = kd.mis[p]!, vb = kd.vbs[p]!, pre = kd.pres[p];
        const dst = new Float32Array(vb.lock()), src = buf[k]!;
        if (pre) {   // у модели свой сдвиг узла — домножаем матрицы
          const m = this.m, m2 = this.m2;
          for (let i = 0; i < n; i++) {
            for (let j = 0; j < 16; j++) m.data[j] = src[i * 16 + j]!;
            m2.mul2(m, pre);
            for (let j = 0; j < 16; j++) dst[i * 16 + j] = m2.data[j]!;
          }
        } else dst.set(n * 16 === src.length ? src : src.subarray(0, n * 16));
        vb.unlock();
        inst.instancingCount = n;
        inst.visible = n > 0;
      }
    }
  }

  /** Упёрся ли шаг лорда из cur в cand в дерево или валун (выйти из упора можно всегда). */
  blocks(cand: pc.Vec3, cur: pc.Vec3): boolean {
    const o = this.obs;
    for (let i = 0, e = this.obsN * 4; i < e; i += 4) {
      const dc = cand.x * o[i]! + cand.y * o[i + 1]! + cand.z * o[i + 2]!;
      if (dc > o[i + 3]! && dc > cur.x * o[i]! + cur.y * o[i + 1]! + cur.z * o[i + 2]!) return true;
    }
    return false;
  }

  /** Цвет неба — лужи его отражают (днём светлые, ночью тёмные). */
  setSky(r: number, g: number, b: number): void {
    if (!this.puddleMat) return;
    this.sky[0] = r * 0.3; this.sky[1] = g * 0.32; this.sky[2] = b * 0.36;
    this.puddleMat.setParameter('material_emissive', this.sky);
  }

  /** Счётчики для проверки: предметы, вызовы отрисовки и треугольники (всего построено и попало в кадр). */
  stats(): Record<string, number | boolean> {
    let inst = 0, draws = 0, tris = 0, items = 0, cellDraws = 0, cellTris = 0, seenTris = 0, pending = 0;
    for (let k = 0; k < K_N; k++) {
      const kd = this.kinds[k];
      if (!kd || !this.cnt[k]) continue;
      inst += this.cnt[k]!; draws += kd.mis.length; tris += this.cnt[k]! * KIND_TRIS[k]!;
    }
    for (const c of this.cells.values()) {
      if (!c.baked) pending++;
      for (const e of [c.eBig, c.eSmall]) {
        const m = e && e.enabled ? e.render?.meshInstances[0] : null;
        if (!m) continue;
        const t = m.mesh.primitive[0]!.count / 3;
        cellTris += t; items++;
        if (m.visibleThisFrame) { cellDraws++; seenTris += t; }
      }
    }
    let models = 0;
    for (const b of this.models) if (b) models++;
    return { cells: this.cells.size, queue: this.queue.length, pending, ready: this.ready, models, inst, instDraws: draws, instTris: tris, cellMeshes: items, cellTris, cellDrawsInView: cellDraws, cellTrisInView: seenTris, drawsInView: draws + cellDraws, trisInView: tris + seenTris, obs: this.obsN };
  }

  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    for (const c of this.cells.values()) this.dropMeshes(c);
    for (const kd of this.kinds) {
      if (!kd) continue;
      try { kd.ent.destroy(); } catch { /* */ }
      for (const vb of kd.vbs) { try { vb.destroy(); } catch { /* */ } }
    }
    for (const m of this.mats) { try { m.destroy(); } catch { /* */ } }
    for (const t of this.tex) { try { t.destroy(); } catch { /* */ } }
    this.kinds = []; this.cells.clear(); this.queue = []; this.order = []; this.obsN = 0; this.models = [];
  }
}

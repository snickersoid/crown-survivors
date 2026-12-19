import * as pc from 'playcanvas';
import { emojiImg } from '../emoji-icons';
['🏠', '🏝', '⛵', '🏰'].forEach(emojiImg);   // Олег 13.10 (15): значки меток карты грузим заранее

// ══ Карта мира (Олег 07.10: «переделай карту мира, хочу как в ролике — рисованную, красивую») ══
// Было: круглая голограмма 30.09. Стало: рисованная карта во весь экран — четыре материка своими красками
// (Лабия, Солярия, Понтолас, Кагун), чернильные берега, владения с названиями и ценами,
// тап по владению — карточка с ценой, лордом и оброком.
// Дёшево для телефона, как и раньше:
//  • подложка ВСЕЙ планеты запекается один раз в фоне (равнопромежуточная 512×256, по 8 строк за тик);
//  • на экране — ПЛОСКАЯ развёртка (Олег 07.10 (2): «карта искажается, когда отдаляешь, сделай плоской»):
//    север всегда вверху, сдвиг пальцем — простой сдвиг листа, по долготе карта бесконечная, у полюсов упор;
//    рисуется в небольшой холст, перерисовывается только при сдвиге и зуме (во время движения пальца — в сниженном разрешении, если телефон не успевает);
//  • подписи и метки — отдельный лёгкий слой ~15 раз/с;
//  • пока карта открыта, 3D-сцена не рисуется (см. KingdomWorld.setMapMode) — это ЭКОНОМИЯ, а не нагрузка.

export interface HoloTerrain { ocean: number; rock: number; dirt: number; sand: number; forest: number; dark?: number }
export type HoloMarkerKind = 'home' | 'castle' | 'player' | 'isle' | 'ruin' | 'morak' | 'pin' | 'boat';
export interface HoloMarker { kind: HoloMarkerKind; dir: pc.Vec3; label: string }
/** География: материк и владение каждого гектара (land-geo.ts). */
export interface HoloGeo {
  region: string[]; dom: number[];
  domains: { id: number; region: string; dep?: boolean; tier: number; n: number; c: number[]; coast: boolean; name: string }[];
  centers: Record<string, number[]>;
}
/** Живые данные владения с сервера экономики. */
export interface HoloDomInfo { id: number; name: string; regionName: string; tierName: string; n: number; price: number; owner: string | null; ownerName: string | null; tax: number; settlers: number; coast: boolean }
export interface HoloSource {
  R: number;
  terrain(d: pc.Vec3): HoloTerrain;
  basis(c: pc.Vec3): { e: pc.Vec3; n: pc.Vec3 };        // восток/север в точке (как у компаса)
  north?: pc.Vec3;                                      // северный полюс компаса — ось плоской карты (по умолчанию +Y)
  hero(): { dir: pc.Vec3; fwd: pc.Vec3 };
  markers(): HoloMarker[];
  // Олег 30.09: гектары на карте — границы, заливка владельцев, номера
  parcels?: { n: number; at(d: pc.Vec3): number; own(i: number): 0 | 1 | 2; ocean(i: number): boolean; center(i: number): pc.Vec3 };
  /** Олег 04.10: зажали и подержали точку карты — поставить шпильку (по самой шпильке — снять). */
  onHold?(d: pc.Vec3, onPin: boolean): void;
  // Олег 07.10: материки и владения
  geo?: HoloGeo;
  domainInfo?(id: number): HoloDomInfo | null;
  onDomain?(id: number): void;
}

const BW = 512, BH = 256;       // подложка
const RES_W = 280, RES_W_LOW = 190, RES_H_MAX = 620;   // ширина холста карты: обычная и на время движения
const MIN_R = 140;                                     // радиус обзора (ед. мира от центра до бокового края)
const SLOW_MS = 26;                                    // кадр подложки дольше этого — телефон не успевает

// ——— палитра рисованной карты ———
const C_DEEP = [34, 82, 116], C_SHALLOW = [112, 180, 196], C_SAND = [226, 205, 150];
const C_GRASS = [104, 150, 72], C_FOREST = [52, 104, 52], C_DIRT = [150, 116, 78];
const C_ROCK = [134, 130, 128], C_SNOW = [240, 242, 244];
const C_DARK = [78, 70, 84];    // Тёмные земли
const C_INK = [58, 38, 20], C_FOAM = [232, 244, 240], C_GOLD = [255, 205, 70], C_RED = [226, 78, 56], C_VOID = [22, 17, 12];
// краска материка поверх местности
export const REG_TINT: Record<string, { c: number[]; a: number; name: string; sub: string; chip: string }> = {
  bor: { c: [40, 110, 56], a: 0.5, name: 'ЛАБИЯ', sub: 'дерево', chip: '#3f8f4c' },
  niva: { c: [222, 188, 84], a: 0.6, name: 'СОЛЯРИЯ', sub: 'еда', chip: '#d8b855' },
  kryazh: { c: [164, 118, 92], a: 0.66, name: 'ПОНТОЛАС', sub: 'железо', chip: '#a17a63' },
  kagun: { c: [70, 50, 90], a: 0.74, name: 'КАГУН', sub: 'земли Сормага', chip: '#6a5184' },
};

function mix3(a: number[], b: number[], t: number): number[] { return [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, a[2]! + (b[2]! - a[2]!) * t]; }
function sstep(a: number, b: number, x: number): number { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function bigNum(n: number): string { return n >= 1e9 ? `${+(n / 1e9).toFixed(2)} млрд` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)} млн` : String(Math.round(n)); }
function escHtml(s: string): string { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }

let baked: Uint8ClampedArray | null = null;
let bakedPid: Int16Array | null = null;     // номер гектара в каждом текселе подложки (-1 — нет данных)
let bakedSea: Uint8Array | null = null;     // 1 — океан
let bakedGeo = false;                       // подложка запечена с красками материков
let baking = false;
const bakeWaiters: (() => void)[] = [];

/** Запечь подложку в фоне (можно вызвать заранее — к открытию карты будет готово). */
export function prewarmHoloMap(src: HoloSource, onDone?: () => void): void {
  if (baked && (bakedGeo || !src.geo)) { onDone?.(); return; }
  if (onDone) bakeWaiters.push(onDone);
  if (baking) return;
  baking = true;
  const buf = new Uint8ClampedArray(BW * BH * 3);
  const pid = new Int16Array(BW * BH).fill(-1), sea = new Uint8Array(BW * BH);
  const par = src.parcels, geo = src.geo;
  const d = new pc.Vec3();
  let row = 0;
  const step = (): void => {
    const end = Math.min(BH, row + 8);
    for (; row < end; row++) {
      const lat = Math.PI / 2 - (row + 0.5) / BH * Math.PI;
      const cl = Math.cos(lat), sl = Math.sin(lat);
      for (let x = 0; x < BW; x++) {
        const lon = (x + 0.5) / BW * Math.PI * 2 - Math.PI;
        d.set(Math.cos(lon) * cl, sl, Math.sin(lon) * cl);
        const t = src.terrain(d);
        const id = par ? par.at(d) : -1;
        let c: number[];
        if (t.ocean < 0) {
          c = mix3(C_SHALLOW, C_DEEP, sstep(0, 200, -t.ocean));
        } else {
          c = mix3(C_GRASS, C_FOREST, sstep(0.35, 0.7, t.forest));
          c = mix3(c, C_DIRT, sstep(0.4, 0.6, t.dirt));
          const reg = geo && id >= 0 ? REG_TINT[geo.region[id] || ''] : undefined;
          if (reg) c = mix3(c, reg.c, reg.a * (0.85 + 0.15 * t.forest));
          c = mix3(c, C_ROCK, sstep(0.4, 0.65, t.rock) * 0.8);
          c = mix3(c, C_SNOW, sstep(0.82, 0.95, t.rock));
          c = mix3(c, C_SAND, sstep(0.3, 0.7, t.sand) * (1 - sstep(0.4, 0.6, t.rock)));
          if (t.dark) c = mix3(c, C_DARK, Math.min(1, t.dark * 1.25));
        }
        // зерно бумаги: карта не выглядит «пластиковой»
        const g = ((Math.sin(x * 12.9898 + row * 78.233) * 43758.5453) % 1) * 4;
        pid[row * BW + x] = id;
        if (t.ocean < 0) sea[row * BW + x] = 1;
        const i = (row * BW + x) * 3;
        buf[i] = c[0]! + g; buf[i + 1] = c[1]! + g; buf[i + 2] = c[2]! + g;
      }
    }
    if (row < BH) { setTimeout(step, 0); return; }
    baked = buf; bakedPid = par ? pid : null; bakedSea = sea; bakedGeo = !!geo; baking = false;
    for (const w of bakeWaiters.splice(0)) { try { w(); } catch { /* */ } }
  };
  setTimeout(step, 0);
}

export class HoloMap {
  private wrap: HTMLDivElement;
  private base: HTMLCanvasElement;        // карта (проекция), растянута на весь экран
  private over: HTMLCanvasElement;        // подписи и метки
  private tip: HTMLDivElement;
  private card: HTMLDivElement;
  private img: ImageData | null = null;
  private rw = 0; private rh = 0;         // размер холста карты в текселях
  private pixPid = new Int16Array(0);
  private pixSea = new Uint8Array(0);
  private center = new pc.Vec3(0, 1, 0);
  // плоская развёртка: ось севера и два поперечных орта; lon0/lat0 — центр экрана
  private aN = new pc.Vec3(0, 1, 0); private aX = new pc.Vec3(1, 0, 0); private aY = new pc.Vec3(0, 0, 1);
  private lon0 = 0; private lat0 = 0;
  private radius = 1300;                  // ед. мира от центра до бокового края экрана
  private follow = true;
  private dirty = true;
  private overT = 0;
  private w = 300; private h = 600;       // размер карты в CSS-пикселях
  private downX = 0; private downY = 0; private moved = 0;
  private lastMarkers: { m: HoloMarker; x: number; y: number }[] = [];
  private askFns: (() => void)[] = [];    // кнопки карточки-вопроса (ask)
  private holdT = 0;                      // таймер зажатия (шпилька)
  private fingers = 0;
  private selDom = -1;                    // выбранное владение
  private slow = false;                   // телефон не успевает — на время движения рисуем грубее
  private lastMove = 0;
  private sharpT = 0;

  constructor(private host: HTMLElement, private src: HoloSource) {
    const wrap = document.createElement('div');
    wrap.className = 'kw-holo';
    const legend = src.geo ? Object.values(REG_TINT).map((r) => `<span><i style="background:${r.chip}"></i>${r.name.charAt(0) + r.name.slice(1).toLowerCase()}</span>`).join('') : '';
    wrap.innerHTML = `
      <div class="kw-holo-frame"></div>
      <div class="kw-holo-load">Рисую карту…</div>
      <div class="kw-holo-legend">${legend}</div>
      <button class="kw-holo-me" type="button">◎ Ко мне</button>`;
    const st = document.createElement('style');
    st.textContent = `
      .kw-holo{position:absolute;inset:0;z-index:0;pointer-events:none;background:#16110c;overflow:hidden;animation:kw-holo-in .35s ease both}
      @keyframes kw-holo-in{from{opacity:0;transform:scale(1.04)}to{opacity:1;transform:none}}
      .kw-holo canvas{position:absolute;left:0;top:0;width:100%;height:100%}
      .kw-holo-frame{position:absolute;inset:0;box-shadow:inset 0 0 0 3px #caa85a,inset 0 0 0 7px #2c1f0f,inset 0 0 0 8px #8a6d34,inset 0 0 70px 26px rgba(28,16,4,.72);pointer-events:none}
      .kw-holo-load{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#f1dfb4;font:italic 15px Georgia,'Times New Roman',serif}
      .kw-holo-legend{position:absolute;left:14px;right:120px;bottom:calc(env(safe-area-inset-bottom,0px) + 68px);display:flex;flex-wrap:wrap;gap:4px 10px;color:#f6ead0;font:700 11px/1.2 system-ui,sans-serif;text-shadow:0 1px 2px #000}
      .kw-holo-legend span{display:flex;align-items:center;gap:4px}
      .kw-holo-legend i{width:10px;height:10px;border-radius:50%;border:1px solid rgba(255,255,255,.7)}
      .kw-holo-me{position:absolute;right:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 64px);pointer-events:auto;padding:8px 12px;border-radius:12px;border:1px solid #caa85a;background:rgba(44,31,15,.88);color:#f6ead0;font:700 13px system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.5)}
      .kw-holo-tip{position:absolute;pointer-events:none;transform:translate(-50%,-130%);padding:5px 9px;border-radius:9px;background:rgba(44,31,15,.94);border:1px solid #caa85a;color:#f6ead0;font:12px/1.25 system-ui,sans-serif;white-space:nowrap;display:none}
      .kw-holo-card{position:absolute;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 108px);max-width:420px;margin:0 auto;pointer-events:auto;padding:12px 14px;border-radius:14px;border:1px solid #caa85a;
        background:linear-gradient(180deg,rgba(58,42,20,.97),rgba(34,24,11,.97));color:#f6ead0;font:13px/1.35 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.55);display:none}
      .kw-holo-card.open{display:block;animation:kw-holo-card .24s cubic-bezier(.2,.9,.3,1.1) both}
      @keyframes kw-holo-card{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
      .kw-holo-card h4{margin:0 26px 4px 0;font:700 17px/1.2 Georgia,'Times New Roman',serif;color:#ffd98a}
      .kw-holo-card p{margin:2px 0;opacity:.92}
      .kw-holo-card .x{position:absolute;right:8px;top:6px;width:28px;height:28px;border:0;background:none;color:#f6ead0;font-size:16px;cursor:pointer}
      .kw-holo-card .go{margin-top:8px;width:100%;padding:9px 10px;border-radius:10px;border:1px solid #ffd166;background:linear-gradient(180deg,#e0a93c,#b67c1c);color:#2a1a05;font:800 13px system-ui,sans-serif;cursor:pointer}`;
    wrap.appendChild(st);
    this.base = document.createElement('canvas');
    this.over = document.createElement('canvas');
    this.tip = document.createElement('div'); this.tip.className = 'kw-holo-tip';
    this.card = document.createElement('div'); this.card.className = 'kw-holo-card';
    const frame = wrap.querySelector('.kw-holo-frame');
    wrap.insertBefore(this.base, frame);
    wrap.insertBefore(this.over, frame);
    wrap.appendChild(this.tip);
    wrap.appendChild(this.card);
    host.insertBefore(wrap, host.firstChild);
    this.wrap = wrap;
    wrap.querySelector('.kw-holo-me')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.follow = true; this.dirty = true; });
    this.card.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      e.preventDefault();
      const id = this.selDom;
      const ask = b.dataset.a ? this.askFns[+b.dataset.a] : undefined;
      this.askFns = [];
      this.select(-1);
      if (ask) { ask(); this.dirty = true; return; }
      if (b.classList.contains('go') && id >= 0) this.src.onDomain?.(id);
    });
    // тап по метке или владению (без сдвига пальца) — подпись или карточка
    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointerup', this.onUp);
    host.addEventListener('pointercancel', this.onEnd);
    if (src.north) this.aN.copy(src.north).normalize();
    this.aX.cross(this.aN, Math.abs(this.aN.x) < 0.9 ? pc.Vec3.RIGHT : pc.Vec3.UP).normalize();
    this.aY.cross(this.aN, this.aX).normalize();   // долгота растёт на восток (как basis().e)
    this.resize();
    const h = src.hero();
    this.setCenter(h.dir);
    this.radius = Math.min(this.maxR(), src.R * 1.05);   // открываемся с обзором материка целиком
    this.clampLat();
    prewarmHoloMap(src, () => { this.dirty = true; const l = wrap.querySelector('.kw-holo-load') as HTMLElement | null; if (l) l.style.display = 'none'; });
  }

  // дальше всего — когда по высоте видно от полюса до полюса (и не шире одного оборота по долготе)
  private maxR(): number { return this.src.R * Math.PI * Math.min(1, 0.5 * this.w / Math.max(1, this.h)); }
  /** Центр экрана не уходит за полюса: пустоты над и под картой не видно. */
  private clampLat(): void {
    const lim = Math.max(0, Math.PI / 2 - this.radius * this.h / Math.max(1, this.w) / this.src.R);
    this.lat0 = Math.max(-lim, Math.min(lim, this.lat0));
    const cl = Math.cos(this.lat0), cx = Math.cos(this.lon0) * cl, cy = Math.sin(this.lon0) * cl, cz = Math.sin(this.lat0);
    this.center.set(this.aX.x * cx + this.aY.x * cy + this.aN.x * cz, this.aX.y * cx + this.aY.y * cy + this.aN.y * cz, this.aX.z * cx + this.aY.z * cy + this.aN.z * cz);
  }
  private setCenter(d: pc.Vec3): void {
    this.lat0 = Math.asin(Math.max(-1, Math.min(1, d.dot(this.aN))));
    this.lon0 = Math.atan2(d.dot(this.aY), d.dot(this.aX));
    this.clampLat();
  }
  private holdOff(): void { if (this.holdT) { clearTimeout(this.holdT); this.holdT = 0; } }
  private onDown = (e: PointerEvent): void => {
    this.downX = e.clientX; this.downY = e.clientY; this.moved = 0;
    this.holdOff();
    if (++this.fingers > 1 || !this.src.onHold || (e.target as HTMLElement | null)?.closest?.('button,.kw-holo-card')) return;   // щипок — не зажатие
    this.holdT = window.setTimeout(() => {
      this.holdT = 0;
      if (this.moved > 8 || this.fingers !== 1) return;
      const r = this.over.getBoundingClientRect();
      const x = this.downX - r.left, y = this.downY - r.top;
      const pin = this.lastMarkers.find((p) => p.m.kind === 'pin' && Math.hypot(p.x - x, p.y - y) < 26);
      const d = pin ? pin.m.dir : this.unproject(x, y);
      if (!d) return;
      this.moved = 99;   // отпускание после зажатия — не тап
      try { navigator.vibrate?.(30); } catch { /* */ }
      this.src.onHold!(d, !!pin);
      this.tip.style.display = 'none';
      this.overT = 0;
    }, 550);
  };
  private onEnd = (): void => { this.fingers = Math.max(0, this.fingers - 1); this.holdOff(); };
  /** Точка карты (CSS-пиксели) → направление на шаре; null — за краем мира. */
  private unproject(px: number, py: number): pc.Vec3 | null {
    const k = this.radius / (this.w / 2);
    const x = (px - this.w / 2) * k, y = (this.h / 2 - py) * k;
    const lon = this.lon0 + x / this.src.R, lat = this.lat0 + y / this.src.R;
    if (Math.abs(lat) > Math.PI / 2) return null;
    const cl = Math.cos(lat);
    return this.aX.clone().mulScalar(Math.cos(lon) * cl).add(this.aY.clone().mulScalar(Math.sin(lon) * cl)).add(this.aN.clone().mulScalar(Math.sin(lat))).normalize();
  }
  private onUp = (e: PointerEvent): void => {
    this.onEnd();
    if ((e.target as HTMLElement | null)?.closest?.('button,.kw-holo-card')) return;
    if (Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > 8 || this.moved > 8) return;
    const r = this.over.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best: { m: HoloMarker; x: number; y: number } | null = null, bd = 28;
    for (const p of this.lastMarkers) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
    if (best) {
      const dist = this.arc(this.src.hero().dir, best.m.dir);
      this.tip.textContent = best.m.label + ' · ' + (dist < 1000 ? Math.round(dist) + ' м' : (dist / 1000).toFixed(1) + ' км');
      this.tip.style.left = best.x + 'px'; this.tip.style.top = best.y + 'px';
      this.tip.style.display = 'block';
      return;
    }
    this.tip.style.display = 'none';
    // тап по земле — карточка владения
    const geo = this.src.geo;
    if (!geo || !this.rw) { this.select(-1); return; }
    const tx = Math.max(0, Math.min(this.rw - 1, Math.floor(x / this.w * this.rw))), ty = Math.max(0, Math.min(this.rh - 1, Math.floor(y / this.h * this.rh)));
    const k = ty * this.rw + tx, id = this.pixSea[k] ? -1 : this.pixPid[k]!;
    this.select(id >= 0 ? (geo.dom[id] ?? -1) : -1, id >= 0 ? geo.region[id] : '');
  };

  /** Выбрать владение: подсветка на карте и карточка снизу. */
  private select(dom: number, region = ''): void {
    const geo = this.src.geo;
    if (dom === this.selDom && dom >= 0) return;
    this.selDom = dom; this.dirty = true;
    if (!geo || (dom < 0 && region !== 'kagun')) { this.card.classList.remove('open'); return; }
    let html: string;
    if (dom < 0) {
      html = `<h4>☠ Кагун</h4><p>Четвёртый материк, земли Сормага. Здесь ничего не продаётся: сюда плывут за редкими ресурсами и заданиями.</p>`;
    } else {
      const g = geo.domains[dom]!, d = this.src.domainInfo?.(dom) || null, reg = REG_TINT[g.region];
      if (g.dep) {
        this.card.innerHTML = `<button class="x" type="button">✕</button><h4>👑 ${escHtml(g.name)}</h4>
          <p>Королевское месторождение в центре материка «${reg ? reg.name.charAt(0) + reg.name.slice(1).toLowerCase() : ''}». Здесь всё сырьё края: ${reg ? reg.sub : ''}.</p>
          <p>Не продаётся и никому не принадлежит. Придите сюда героем и встаньте в светящееся кольцо или отправьте носильщиков. Чем ближе владение к месторождению, тем быстрее носят.</p>`;
        this.card.classList.remove('open'); void this.card.offsetWidth; this.card.classList.add('open');
        return;
      }
      const price = d ? d.price : [0, 1e9, 5e8, 2e8][g.tier] || 0;
      const who = d && d.owner ? `👑 Лорд: ${escHtml(d.ownerName || 'Лорд')} · оброк ${d.tax}%` : `Земля короля · цена ${bigNum(price)} G`;
      html = `<h4>${escHtml(g.name)}</h4>
        <p>${reg ? reg.name.charAt(0) + reg.name.slice(1).toLowerCase() : ''} · ${['', 'у месторождения', 'срединные земли', 'окраина'][g.tier] || ''} · дворов: ${g.n}${g.coast ? ' · выход к морю' : ''}</p>
        <p>${who}${d ? ` · поселенцев: ${d.settlers}` : ''}</p>
        <button class="go" type="button">Открыть в разделе «Земля»</button>`;
    }
    this.card.innerHTML = `<button class="x" type="button">✕</button>${html}`;
    this.card.classList.remove('open'); void this.card.offsetWidth; this.card.classList.add('open');
  }

  /** Карточка-вопрос с кнопками (Дрон 08.10: перенос разработчика в точку карты). */
  ask(title: string, opts: { label: string; fn: () => void }[]): void {
    this.selDom = -1; this.dirty = true;
    this.askFns = opts.map((o) => o.fn);
    this.card.innerHTML = `<button class="x" type="button">✕</button><h4>${escHtml(title)}</h4>`
      + opts.map((o, i) => `<button class="go" type="button" data-a="${i}">${escHtml(o.label)}</button>`).join('');
    this.card.classList.remove('open'); void this.card.offsetWidth; this.card.classList.add('open');
  }

  private resize(): void {
    this.w = this.host.clientWidth || window.innerWidth; this.h = this.host.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.over.width = Math.round(this.w * dpr); this.over.height = Math.round(this.h * dpr);
    this.radius = Math.min(this.radius, this.maxR());
    this.clampLat();
    this.dirty = true;
  }

  /** Сдвиг карты пальцем (пиксели экрана). */
  pan(dx: number, dy: number): void {
    this.moved += Math.hypot(dx, dy);
    if (this.moved < 8) return;
    this.holdOff();
    this.follow = false;
    const k = this.radius / (this.w / 2);
    const R = this.src.R;
    // сдвиг листа: тянем карту — центр уходит в противоположную сторону
    this.lon0 -= dx * k / R; this.lat0 += dy * k / R;
    if (this.lon0 > Math.PI) this.lon0 -= Math.PI * 2; else if (this.lon0 < -Math.PI) this.lon0 += Math.PI * 2;
    this.clampLat();
    this.dirty = true; this.lastMove = performance.now();
    this.tip.style.display = 'none';
  }

  /** Сменились владельцы гектаров — перерисовать подложку. */
  refresh(): void { this.dirty = true; }

  /** Зум: f>1 — отдалить, f<1 — приблизить. */
  zoom(f: number): void {
    this.radius = Math.max(MIN_R, Math.min(this.maxR(), this.radius * f));
    this.clampLat();
    this.holdOff();
    this.dirty = true; this.lastMove = performance.now();
    this.tip.style.display = 'none';
  }

  update(dt: number): void {
    const hw = this.host.clientWidth, hh = this.host.clientHeight;
    if (hw && (Math.abs(hw - this.w) > 2 || Math.abs(hh - this.h) > 2)) this.resize();
    if (this.follow) {
      const h = this.src.hero().dir, a = Math.min(1, dt * 6);
      const hLat = Math.asin(Math.max(-1, Math.min(1, h.dot(this.aN))));
      let dl = Math.atan2(h.dot(this.aY), h.dot(this.aX)) - this.lon0;
      if (dl > Math.PI) dl -= Math.PI * 2; else if (dl < -Math.PI) dl += Math.PI * 2;
      const pl = this.lon0, pt = this.lat0;
      this.lon0 += dl * a; this.lat0 += (hLat - this.lat0) * a;
      this.clampLat();
      if (Math.abs(this.lon0 - pl) + Math.abs(this.lat0 - pt) > 1e-5) this.dirty = true;
    }
    const moving = performance.now() - this.lastMove < 220;
    if (this.dirty && baked) {
      this.dirty = false;
      const low = this.slow && moving;
      const t0 = performance.now();
      this.renderBase(low ? RES_W_LOW : RES_W);
      if (!low && performance.now() - t0 > SLOW_MS) this.slow = true;
      this.sharpT = low ? 0.25 : 0;
      this.overT = 0;
    }
    if (this.sharpT > 0 && !moving) { this.sharpT -= dt; if (this.sharpT <= 0) this.dirty = true; }   // палец отпущен — дорисовать чётко
    this.overT -= dt;
    if (this.overT <= 0) { this.overT = 1 / 15; this.renderOver(); }
  }

  destroy(): void {
    this.host.removeEventListener('pointerdown', this.onDown);
    this.host.removeEventListener('pointerup', this.onUp);
    this.host.removeEventListener('pointercancel', this.onEnd);
    this.holdOff();
    try { this.wrap.remove(); } catch { /* */ }
  }

  private arc(a: pc.Vec3, b: pc.Vec3): number {
    return Math.acos(Math.max(-1, Math.min(1, a.clone().normalize().dot(b.clone().normalize())))) * this.src.R;
  }

  /** Направление → точка карты (в пикселях слоя шириной W, высотой Hh) или null, если за краем. */
  private project(d: pc.Vec3, W: number, Hh: number, pad = 0): [number, number] | null {
    const l = d.length() || 1;
    const lat = Math.asin(Math.max(-1, Math.min(1, d.dot(this.aN) / l)));
    let dl = Math.atan2(d.dot(this.aY), d.dot(this.aX)) - this.lon0;
    if (dl > Math.PI) dl -= Math.PI * 2; else if (dl < -Math.PI) dl += Math.PI * 2;
    const s = W / 2 / this.radius * this.src.R;
    const px = W / 2 + dl * s, py = Hh / 2 - (lat - this.lat0) * s;
    if (px < -pad || py < -pad || px > W + pad || py > Hh + pad) return null;
    return [px, py];
  }

  private renderBase(rw: number): void {
    const bk = baked!, bp = bakedPid, bs = bakedSea!;
    const rh = Math.max(40, Math.min(RES_H_MAX, Math.round(rw * this.h / Math.max(1, this.w))));
    if (rw !== this.rw || rh !== this.rh || !this.img) {
      this.rw = rw; this.rh = rh;
      this.base.width = rw; this.base.height = rh;
      this.img = this.base.getContext('2d')!.createImageData(rw, rh);
      this.pixPid = new Int16Array(rw * rh); this.pixSea = new Uint8Array(rw * rh);
    }
    const data = this.img.data, pp = this.pixPid, ps = this.pixSea;
    const R = this.src.R, X = this.aX, Y = this.aY, N = this.aN;
    const k = this.radius / (rw / 2);      // ед. мира на тексель
    // плоская развёртка: столбец — долгота, строка — широта; орт столбца считаем один раз
    const qx = new Float32Array(rw), qy = new Float32Array(rw), qz = new Float32Array(rw);
    for (let px = 0; px < rw; px++) {
      const lon = this.lon0 + (px + 0.5 - rw / 2) * k / R, c = Math.cos(lon), sn = Math.sin(lon);
      qx[px] = X.x * c + Y.x * sn; qy[px] = X.y * c + Y.y * sn; qz[px] = X.z * c + Y.z * sn;
    }
    for (let py = 0; py < rh; py++) {
      const lat = this.lat0 + (rh / 2 - py - 0.5) * k / R;
      const out = Math.abs(lat) > Math.PI / 2, cl = Math.cos(lat), sl = Math.sin(lat);
      for (let px = 0; px < rw; px++) {
        const idx = py * rw + px, i = idx * 4;
        data[i + 3] = 255;
        if (out) { data[i] = C_VOID[0]!; data[i + 1] = C_VOID[1]!; data[i + 2] = C_VOID[2]!; pp[idx] = -1; ps[idx] = 2; continue; }
        const dx = qx[px]! * cl + N.x * sl, dy = qy[px]! * cl + N.y * sl, dz = qz[px]! * cl + N.z * sl;
        // равнопромежуточная подложка: билинейная выборка
        const lon = Math.atan2(dz, dx), lat = Math.asin(Math.max(-1, Math.min(1, dy)));
        const fu = (lon + Math.PI) / (Math.PI * 2) * BW - 0.5, fv = (Math.PI / 2 - lat) / Math.PI * BH - 0.5;
        const u0 = Math.floor(fu), v0 = Math.max(0, Math.min(BH - 2, Math.floor(fv)));
        const tu = fu - u0, tv = Math.max(0, Math.min(1, fv - v0));
        const ua = ((u0 % BW) + BW) % BW, ub = (ua + 1) % BW;
        const a = (v0 * BW + ua) * 3, b = (v0 * BW + ub) * 3, c2 = ((v0 + 1) * BW + ua) * 3, d2 = ((v0 + 1) * BW + ub) * 3;
        const ni = Math.max(0, Math.min(BH - 1, Math.round(fv))) * BW + ((Math.round(fu) % BW) + BW) % BW;
        pp[idx] = bp ? bp[ni]! : -1; ps[idx] = bs[ni]!;
        for (let q = 0; q < 3; q++) {
          const top = bk[a + q]! + (bk[b + q]! - bk[a + q]!) * tu;
          const bot = bk[c2 + q]! + (bk[d2 + q]! - bk[c2 + q]!) * tu;
          data[i + q] = top + (bot - top) * tv;
        }
      }
    }
    this.paintInk(data, rw, rh);
    this.base.getContext('2d')!.putImageData(this.img, 0, 0);
  }

  /** Чернила поверх красок: берега, границы владений и гектаров, заливка своих и чужих земель, выбранное владение. */
  private paintInk(data: Uint8ClampedArray, rw: number, rh: number): void {
    const P = this.src.parcels, geo = this.src.geo, pp = this.pixPid, ps = this.pixSea;
    const N = P ? P.n : 0;
    const own = new Int8Array(N); for (let i = 0; i < N; i++) own[i] = P!.own(i);
    const dom = geo ? geo.dom : null, sel = this.selDom;
    const deps = new Set<number>(); if (geo) for (const g of geo.domains) if (g.dep) deps.add(g.id);
    const tint = (i: number, c: number[], a: number): void => {
      data[i] = data[i]! + (c[0]! - data[i]!) * a; data[i + 1] = data[i + 1]! + (c[1]! - data[i + 1]!) * a; data[i + 2] = data[i + 2]! + (c[2]! - data[i + 2]!) * a;
    };
    for (let py = 0; py < rh; py++) for (let px = 0; px < rw; px++) {
      const k = py * rw + px, i = k * 4, s = ps[k]!;
      if (s === 2) continue;
      const nb = [px + 1 < rw ? k + 1 : -1, py + 1 < rh ? k + rw : -1, px > 0 ? k - 1 : -1, py > 0 ? k - rw : -1];
      if (s === 1) {   // вода: светлая кромка прибоя у берега
        for (const q of nb) if (q >= 0 && ps[q] === 0) { tint(i, C_FOAM, 0.45); break; }
        continue;
      }
      const id = pp[k]!;
      let coast = false, dEdge = false, eOwn = 0;
      for (const q of nb) {
        if (q < 0) continue;
        if (ps[q] === 1) { coast = true; continue; }
        const w = pp[q]!;
        if (w === id || w < 0 || id < 0) continue;
        if (!dom || dom[w] === dom[id]) continue;   // гектаров на карте нет — только границы владений
        dEdge = true; eOwn = Math.max(eOwn, own[w] === 1 ? 2 : own[w] ? 1 : 0);
      }
      const o = id >= 0 && id < N ? own[id]! : 0;
      if (o) tint(i, o === 1 ? C_GOLD : C_RED, 0.24);
      if (sel >= 0 && dom && id >= 0 && dom[id] === sel) tint(i, [255, 244, 200], 0.3);
      if (dom && id >= 0 && deps.has(dom[id]!) && (px + py) % 5 < 2) tint(i, [255, 232, 150], 0.42);   // королевское месторождение — золотая штриховка
      if (coast) { tint(i, C_INK, 0.62); continue; }
      const mineEdge = o === 1 || eOwn === 2, anyOwn = o > 0 || eOwn > 0;
      if (dEdge) tint(i, mineEdge ? C_GOLD : anyOwn ? C_RED : C_INK, mineEdge || anyOwn ? 0.9 : 0.7);
    }
  }

  private renderOver(): void {
    const ctx = this.over.getContext('2d')!;
    const W = this.over.width, Hh = this.over.height;
    ctx.clearRect(0, 0, W, Hh);
    const k = W / this.w;
    this.lastMarkers = [];
    const hero = this.src.hero();
    const geo = this.src.geo, R = this.src.R;
    const label = (txt: string, x: number, y: number, font: string, fill: string, lw: number, spacing = 0): void => {
      ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      try { (ctx as any).letterSpacing = spacing ? `${spacing}px` : '0px'; } catch { /* */ }
      ctx.lineJoin = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(30,18,6,.82)';
      ctx.strokeText(txt, x, y); ctx.fillStyle = fill; ctx.fillText(txt, x, y);
    };
    if (geo && baked) {
      // владения: название и цена или лорд — когда карта достаточно приближена
      {
        const near = this.radius < R * 0.62;
        for (const g of geo.domains) {
          if (!near && !g.dep) continue;
          const p = this.project(new pc.Vec3(g.c[0], g.c[1], g.c[2]), W, Hh);
          if (!p) continue;
          if (g.dep) {   // королевское месторождение в центре материка — видно на любом удалении
            const col = REG_TINT[g.region]?.chip || '#caa85a';
            ctx.beginPath(); ctx.arc(p[0], p[1], 11 * k, 0, Math.PI * 2);
            ctx.fillStyle = col; ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.4 * k; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6 * k; ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
            ctx.beginPath(); ctx.moveTo(p[0] - 6 * k, p[1] + 3 * k); ctx.lineTo(p[0] - 6 * k, p[1] - 4 * k); ctx.lineTo(p[0] - 3 * k, p[1] - 1 * k); ctx.lineTo(p[0], p[1] - 5 * k); ctx.lineTo(p[0] + 3 * k, p[1] - 1 * k); ctx.lineTo(p[0] + 6 * k, p[1] - 4 * k); ctx.lineTo(p[0] + 6 * k, p[1] + 3 * k); ctx.closePath();
            ctx.fillStyle = '#fff3c4'; ctx.fill();   // корона
            label(g.name, p[0], p[1] + 21 * k, `italic 700 ${Math.round(12 * k)}px Georgia,'Times New Roman',serif`, '#ffe9a8', 3 * k);
            if (near) label('сырьё края · общее', p[0], p[1] + 34 * k, `700 ${Math.round(9.5 * k)}px system-ui,sans-serif`, '#f0e2bd', 2.6 * k);
            continue;
          }
          const d = this.src.domainInfo?.(g.id) || null;
          label(g.name, p[0], p[1], `italic 700 ${Math.round(11.5 * k)}px Georgia,'Times New Roman',serif`, g.id === this.selDom ? '#fff3c4' : '#fbf1d8', 3 * k);
          const sub = d && d.owner ? '👑 ' + (d.ownerName || 'Лорд') : bigNum(d ? d.price : [0, 1e9, 5e8, 2e8][g.tier] || 0) + ' G';
          label(sub, p[0], p[1] + 13 * k, `700 ${Math.round(9.5 * k)}px system-ui,sans-serif`, d && d.owner ? '#ffd166' : '#e9dcbc', 2.6 * k);
        }
      }
      // материки: крупные названия; чем дальше карта, тем они заметнее
      const far = Math.max(0, Math.min(1, (this.radius - R * 0.25) / (R * 0.5)));
      if (far > 0.05) {
        for (const key in geo.centers) {
          const reg = REG_TINT[key], c = geo.centers[key]!;
          if (!reg) continue;
          const p = this.project(new pc.Vec3(c[0], c[1], c[2]), W, Hh, 150 * k);
          if (!p) continue;
          // название не обрезается краем экрана и встаёт выше значка месторождения
          const half = (reg.name.length * 13 + 16) * k / 2;
          p[0] = Math.max(half + 12 * k, Math.min(W - half - 12 * k, p[0]));
          p[1] = Math.max(70 * k, Math.min(Hh - 130 * k, p[1] - 34 * k));
          ctx.globalAlpha = 0.35 + 0.65 * far;
          label(reg.name, p[0], p[1] - 9 * k,`700 ${Math.round(17 * k)}px Georgia,'Times New Roman',serif`, key === 'kagun' ? '#e6d2ff' : '#fff6dc', 4 * k, 2.5 * k);
          label(reg.sub, p[0], p[1] + 11 * k, `italic ${Math.round(11.5 * k)}px Georgia,'Times New Roman',serif`, '#f0e2bd', 3 * k);
          ctx.globalAlpha = 1;
        }
      }
      try { (ctx as any).letterSpacing = '0px'; } catch { /* */ }
    }
    ctx.textBaseline = 'alphabetic';
    const markers = this.src.markers();
    for (const m of markers) {
      const p = this.project(m.dir, W, Hh);
      if (!p) continue;
      this.lastMarkers.push({ m, x: p[0] / k, y: p[1] / k });
      this.drawPin(ctx, p[0], p[1], m.kind, k);
      if (m.kind === 'home' || m.kind === 'pin' || m.kind === 'boat') {
        const dist = this.arc(hero.dir, m.dir);
        ctx.font = `${Math.round(11 * k)}px system-ui,sans-serif`;
        ctx.textAlign = 'center'; ctx.fillStyle = '#ffe2a8'; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3 * k;
        const txt = dist < 1000 ? Math.round(dist) + ' м' : (dist / 1000).toFixed(1) + ' км';
        ctx.strokeText(txt, p[0], p[1] + 14 * k); ctx.fillText(txt, p[0], p[1] + 14 * k);
      }
    }
    // герой: золотая стрелка по направлению взгляда в пульсирующем кольце
    const hp = this.project(hero.dir, W, Hh);
    if (hp) {
      const hn = hero.dir.clone().normalize();
      const f = hero.fwd.clone().sub(hn.clone().mulScalar(hero.fwd.dot(hn)));
      const { e: he, n: hnn } = this.src.basis(hn);
      const ang = Math.atan2(f.dot(he), f.dot(hnn));
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 320);
      ctx.save(); ctx.translate(hp[0], hp[1]);
      ctx.beginPath(); ctx.arc(0, 0, (15 + 5 * pulse) * k, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,214,102,${0.85 - 0.5 * pulse})`; ctx.lineWidth = 2.2 * k; ctx.stroke();
      ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(0, -11 * k); ctx.lineTo(8 * k, 8 * k); ctx.lineTo(0, 4 * k); ctx.lineTo(-8 * k, 8 * k); ctx.closePath();
      ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#2c1f0f'; ctx.lineWidth = 1.6 * k; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6 * k; ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
      ctx.restore();
    }
  }

  private drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, kind: HoloMarkerKind, k: number): void {
    if (kind === 'ruin') {   // руины Кагуна — чёрная точка
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, 6 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#000'; ctx.shadowColor = 'rgba(255,255,255,.55)'; ctx.shadowBlur = 3 * k; ctx.fill();
      ctx.shadowBlur = 0; ctx.lineWidth = 1.2 * k; ctx.strokeStyle = 'rgba(210,210,215,.9)'; ctx.stroke();
      ctx.restore();
      return;
    }
    if (kind === 'morak') {   // обнаруженное дерево Морака — сухое деревце (Олег 04.10)
      ctx.save();
      ctx.translate(x, y);
      ctx.lineCap = 'round';
      // без размытой тени (деревьев на карте может быть сотни) — тёмная обводка тем же контуром
      for (const [col, lw] of [['rgba(0,0,0,.75)', 3.6], ['#e8e2d2', 1.8]] as const) {
        ctx.strokeStyle = col; ctx.lineWidth = lw * k;
        ctx.beginPath();
        ctx.moveTo(0, 5 * k); ctx.lineTo(0, -3 * k);
        ctx.moveTo(0, -1 * k); ctx.lineTo(-4.5 * k, -6 * k);
        ctx.moveTo(0, -3 * k); ctx.lineTo(4 * k, -7.5 * k);
        ctx.moveTo(0, -3 * k); ctx.lineTo(-1 * k, -8 * k);
        ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 5 * k, 1.6 * k, 0, Math.PI * 2); ctx.fillStyle = '#9be8b4'; ctx.fill();
      ctx.restore();
      return;
    }
    if (kind === 'pin') {   // шпилька лорда: красная головка на игле, остриё — в точке
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = '#f4f4f4'; ctx.lineWidth = 2 * k; ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4 * k;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -15 * k); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -19 * k, 6.5 * k, 0, Math.PI * 2); ctx.fillStyle = '#ff3b4e'; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(-2 * k, -21 * k, 2 * k, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fill();
      ctx.restore();
      return;
    }
    const col = kind === 'home' ? '#ff9f1c' : kind === 'player' ? '#3fd0e8' : kind === 'isle' ? '#9b7bff' : kind === 'boat' ? '#4aa3ff' : '#f2f2f2';
    const icon = kind === 'home' ? '🏠' : kind === 'player' ? '' : kind === 'isle' ? '🏝' : kind === 'boat' ? '⛵' : '🏰';
    const r = (kind === 'player' ? 7 : 10) * k;
    ctx.save();
    ctx.translate(x, y - r * 1.7);
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.8, Math.PI * 0.2);
    ctx.lineTo(0, r * 1.7);
    ctx.closePath();
    ctx.fillStyle = col; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 4 * k; ctx.fill();
    ctx.shadowBlur = 0;
    const im = icon ? emojiImg(icon) : null;
    if (im) { ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(im, -r * 0.78, -r * 0.78, r * 1.56, r * 1.56); }
    else if (icon) { ctx.font = `${Math.round(r * 1.1)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(icon, 0, 0); }
    else { ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.fillStyle = '#0b3a4a'; ctx.fill(); }
    ctx.restore();
  }
}

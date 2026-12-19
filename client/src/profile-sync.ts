// Один аккаунт на всех устройствах (Дрон 03.10, пока только стейдж).
// Прогресс игрока исторически лежит в localStorage устройства. Этот слой держит его копию на
// mp-сервере по Telegram ID (/profile/sync, подпись Telegram): при входе подтягивает профиль в
// localStorage ДО запуска игры, а любые изменения отслеживает (перехват setItem/removeItem) и
// отправляет на сервер. По каждому ключу побеждает более поздняя запись. Настройки устройства
// (графика, звук, язык, управление) не синхронизируются.

const MP_PATH = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '/mp/';
const ENABLED = MP_PATH === '/mps/';
const META_KEY = 'surv:sync-meta';
const BOOT_TIMEOUT = 5000;
const PUSH_DELAY = 4000;       // пауза после изменения перед отправкой
const PUSH_MIN_GAP = 10000;    // не чаще (позиция на планете пишется каждые 1.5 с)
const PULL_AFTER_HIDDEN = 30000;

const SYNC_KEYS = new Set([
  'surv:owned', 'surv:skillinv', 'surv:mainHero', 'surv:body', 'surv:archerSex', 'surv:mageSex', 'surv:relic',
  'surv:kw-noob-v1', 'surv:kw-noob-reset', 'surv:kw-lvl-reset', 'surv:kw-noob-hint', 'surv:kw-build-reset', 'surv:kw-prod-fold', 'surv:kw-sq-fold', 'surv:kw-newbie-v1', 'surv:kw-inv', 'surv:kw-gear', 'surv:kw-bots',
  'surv:kw-horse', 'surv:kw-horse-stats', 'surv:kw-skin-lvl', 'surv:kw-wpn-pass', 'surv:kw-basil-stats', 'surv:kw-dragon', 'surv:kw-estate-v1',
  'kw_sites_stage_v1', 'kw_planet_pos_stage_v1', 'kw_homes_stage_v1', 'kw_halls_stage_v1', 'kw_energy_stage_v1', 'kw_domes_stage_v2',
]);
const SYNC_PREFIXES = ['surv:equip:', 'surv:skillload:', 'surv:herotune:', 'surv:herobuild:'];
const isSynced = (k: string): boolean => SYNC_KEYS.has(k) || SYNC_PREFIXES.some((p) => k.startsWith(p));
/** Ключи Открытого мира: при первом слиянии двух устройств берутся целиком с того, где прогресс больше. */
const isWorldKey = (k: string): boolean => k.startsWith('surv:kw-') || k.startsWith('kw_');

type Entry = { v: string | null; t: number };
type Meta = { t: Record<string, number>; d: string[] };

let meta: Meta = { t: {}, d: [] };
let applying = false;
let rawSet: (k: string, v: string) => void = () => { /* */ };
let rawRemove: (k: string) => void = () => { /* */ };
let pushTimer = 0;
let lastPush = 0;
let pushing = false;
let loaded = false;

const initData = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || ''); } catch { return ''; } };
const saveMeta = (): void => { try { rawSet(META_KEY, JSON.stringify(meta)); } catch { /* */ } };

function markDirty(k: string, t: number): void {
  meta.t[k] = t;
  const fresh = !meta.d.includes(k);
  if (fresh) { meta.d.push(k); saveMeta(); }
  schedulePush();
}

function install(): void {
  const proto = Storage.prototype;
  const set0 = proto.setItem, rem0 = proto.removeItem;
  rawSet = (k, v) => set0.call(localStorage, k, v);
  rawRemove = (k) => rem0.call(localStorage, k);
  proto.setItem = function (this: Storage, k: string, v: string): void {
    const track = !applying && this === localStorage && isSynced(String(k));
    const before = track ? this.getItem(k) : null;
    set0.call(this, k, v);
    if (track && before !== String(v)) markDirty(String(k), Date.now());
  };
  proto.removeItem = function (this: Storage, k: string): void {
    const track = !applying && this === localStorage && isSynced(String(k));
    const had = track && (this.getItem(k) !== null);
    rem0.call(this, k);
    if (had) markDirty(String(k), Date.now());
  };
}

async function call(set: Record<string, Entry>, wantKeys: boolean, timeout: number, keepalive = false): Promise<{ ok?: boolean; keys?: Record<string, Entry> } | null> {
  const ctl = new AbortController();
  const tm = window.setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(`${location.origin}${MP_PATH}profile/sync`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal, keepalive,
      body: JSON.stringify({ initData: initData(), set, ret: wantKeys ? 1 : 0 }),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(tm); }
}

function dirtySet(): Record<string, Entry> {
  const set: Record<string, Entry> = {};
  for (const k of meta.d) set[k] = { v: localStorage.getItem(k), t: meta.t[k] || Date.now() };
  return set;
}

async function push(keepalive = false): Promise<void> {
  if (!loaded || pushing || !meta.d.length) return;
  pushing = true; lastPush = Date.now();
  const set = dirtySet();
  const r = await call(set, false, 15000, keepalive);
  pushing = false;
  if (r?.ok) {
    meta.d = meta.d.filter((k) => !(k in set) || meta.t[k] !== set[k]!.t);   // изменённое за время запроса остаётся в очереди
    saveMeta();
  }
  if (meta.d.length) schedulePush();
}

function schedulePush(): void {
  if (pushTimer || !loaded) return;
  const wait = Math.max(PUSH_DELAY, lastPush + PUSH_MIN_GAP - Date.now());
  pushTimer = window.setTimeout(() => { pushTimer = 0; void push(); }, wait);
}

// ── слияние при первом входе устройства (у локальных ключей ещё нет отметок времени) ──
function noobScore(raw: string | null): number[] {
  try {
    const o = JSON.parse(raw || 'null');
    if (!o || typeof o !== 'object') return [-1];
    const n = (v: unknown): number => Math.max(0, Number(v) || 0);
    return [o.ticket ? 1 : 0, o.weapon ? 1 : 0, o.cls ? 1 : 0, o.scroll ? 1 : 0, n(o.lvl), n(o.xp), n(o.store?.wood) + n(o.store?.stone) + n(o.store?.food), n(o.rabbits), o.plot ? 1 : 0];
  } catch { return [-1]; }
}
function better(a: number[], b: number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d !== 0) return d > 0; }
  return false;
}
/** Возвращает итоговое значение при расхождении «устройство ↔ сервер». */
function mergeFirst(k: string, local: string, remote: string, localWorldWins: boolean): string {
  try {
    if (k === 'surv:owned') {
      const a = JSON.parse(remote), b = JSON.parse(local);
      if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify([...new Set([...a, ...b])]);
    }
    if (k === 'surv:skillinv') {
      const a = JSON.parse(remote) as Record<string, number>, b = JSON.parse(local) as Record<string, number>;
      const o: Record<string, number> = { ...a };
      for (const [id, c] of Object.entries(b)) o[id] = Math.max(Number(o[id]) || 0, Number(c) || 0);
      return JSON.stringify(o);
    }
  } catch { /* */ }
  if (isWorldKey(k)) return localWorldWins ? local : remote;
  return remote;
}

/** Применяет профиль с сервера к localStorage. Возвращает true, если локальные данные изменились. */
function applyRemote(keys: Record<string, Entry>): boolean {
  let changed = false;
  const now = Date.now();
  const remoteNoob = keys['surv:kw-noob-v1'];
  const localWorldWins = meta.t['surv:kw-noob-v1'] === undefined
    && better(noobScore(localStorage.getItem('surv:kw-noob-v1')), noobScore(remoteNoob ? remoteNoob.v : null));
  const put = (k: string, v: string | null): void => {
    applying = true;
    try { if (v === null) rawRemove(k); else rawSet(k, v); } catch { /* */ } finally { applying = false; }
  };
  const undirty = (k: string): void => { meta.d = meta.d.filter((x) => x !== k); };
  const dirty = (k: string, t: number): void => { meta.t[k] = t; if (!meta.d.includes(k)) meta.d.push(k); };
  for (const [k, e] of Object.entries(keys)) {
    if (!isSynced(k) || !e) continue;
    const lt = meta.t[k];
    const lv = localStorage.getItem(k);
    if (lt === undefined) {
      if (lv === null) { if (e.v !== null) { put(k, e.v); changed = true; } meta.t[k] = e.t; }
      else if (e.v === null) dirty(k, now);                       // на сервере удалено, а тут ещё не синкалось — оставляем своё
      else if (lv === e.v) meta.t[k] = e.t;
      else {
        const m = mergeFirst(k, lv, e.v, localWorldWins);
        if (m !== lv) { put(k, m); changed = true; }
        if (m === e.v) meta.t[k] = e.t; else dirty(k, now);
      }
    } else if (e.t > lt) {
      if (lv !== e.v) { put(k, e.v); changed = true; }
      meta.t[k] = e.t; undirty(k);
    }
  }
  // чего на сервере нет вовсе — выгружаем с устройства
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && isSynced(k) && !(k in keys) && !meta.d.includes(k)) dirty(k, meta.t[k] ?? now);
  }
  saveMeta();
  return changed;
}

async function pull(reloadOnChange: boolean): Promise<boolean> {
  const r = await call(loaded ? dirtySet() : {}, true, loaded ? 15000 : BOOT_TIMEOUT);
  if (!r?.ok || !r.keys) return false;
  const changed = applyRemote(r.keys);
  loaded = true;
  if (changed && reloadOnChange) { location.reload(); return true; }
  if (meta.d.length) schedulePush();
  return true;
}

/** Вызывается до загрузки игры: подтягивает профиль аккаунта в localStorage. Никогда не бросает. */
export async function initProfileSync(): Promise<void> {
  try {
    if (!ENABLED || !initData()) return;
    try { const m = JSON.parse(localStorage.getItem(META_KEY) || 'null') as Meta | null; if (m && m.t && Array.isArray(m.d)) meta = m; } catch { /* */ }
    install();
    const ok = await pull(false);
    // Сервер не ответил вовремя — играем с локальными данными, профиль дотянем фоном.
    if (!ok) { const again = window.setInterval(() => { void pull(true).then((done) => { if (done) clearInterval(again); }); }, 20000); }
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); void push(true); }
      else if (loaded && hiddenAt && Date.now() - hiddenAt > PULL_AFTER_HIDDEN) { hiddenAt = 0; void pull(true); }   // играли на другом устройстве → обновляемся
    });
    window.addEventListener('pagehide', () => { void push(true); });
  } catch (e) { console.warn('[profile-sync]', e); }
}

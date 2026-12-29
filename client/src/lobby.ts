/**
 * Витрина Crownville (HUB-2912, 29.12.2026): сетка проектов, вкладки, поиск, карточка с кадрами. Страница уже нарисована статическим HTML (index.html из make_index.py).
 * Здесь только данные и клики: имя и фото TG, кошелёк, «Мои NFT», ссылки с рефкой пригласителя (buildGameLink).
 * Карточки перерисовываются, только если apps.json отличается от вшитого в HTML (сравнение по data-sig) — без мигания и сдвигов.
 */
import { buildGameLink, botLink, refCode, syncInviter, myTgId } from './refs';
import { openGameLink } from './open-link';
import { appsData, loadApps, type AppItem } from './apps';
import { initProfileSkin } from './profile-skin';
import { initMyNft } from './my-nft';
import { initWalletLite } from './wallet-lite';
import { initInvite } from './invite';
import { initPeople, openMe, peoplePlay, peopleKnows, paintCounts } from './people';
import { t, localizeApps } from './l10n';

type TgUser = { id?: number; username?: string; first_name?: string; last_name?: string; photo_url?: string };
type TgWA = { colorScheme?: string; onEvent?: (e: string, cb: () => void) => void; BackButton?: { show?: () => void; hide?: () => void; onClick?: (cb: () => void) => void }; initDataUnsafe?: { user?: TgUser }; ready?: () => void; expand?: () => void; setHeaderColor?: (c: string) => void; setBackgroundColor?: (c: string) => void; setBottomBarColor?: (c: string) => void; disableVerticalSwipes?: () => void; HapticFeedback?: { impactOccurred?: (s: string) => void } };
const wa = (): TgWA | undefined => { try { return (window as unknown as { Telegram?: { WebApp?: TgWA } }).Telegram?.WebApp; } catch { return undefined; } };

/** Пользователь из адреса (#tgWebAppData=…user=…) — Telegram кладёт его туда сразу, до загрузки telegram-web-app.js. */
function userFromHash(): TgUser {
  try {
    const d = new URLSearchParams((location.hash || '').replace(/^#/, '')).get('tgWebAppData') || '';
    const u = new URLSearchParams(d).get('user');
    return u ? JSON.parse(u) as TgUser : {};
  } catch { return {}; }
}

export function renderHeader(): void {
  const fromTg = wa()?.initDataUnsafe?.user;
  const u: TgUser = fromTg && fromTg.id ? fromTg : userFromHash();
  if (!u.id && !u.username && !u.first_name) return;   // данных ещё нет — оставляем «…»
  const name = String(u.first_name ? `${u.first_name}${u.last_name ? ' ' + u.last_name : ''}` : (u.username || t('player'))).slice(0, 32);
  const nm = document.getElementById('pc-name'); if (nm && nm.textContent !== name) nm.textContent = name;
  { const fb = document.getElementById('pc-avatar-fb'); if (fb) fb.textContent = name.trim().charAt(0).toUpperCase(); }
  const img = document.getElementById('pc-avatar') as HTMLImageElement | null;
  if (img && u.photo_url && img.dataset.src !== u.photo_url) {
    img.dataset.src = u.photo_url;
    img.onload = () => { img.style.display = 'block'; const fb = document.getElementById('pc-avatar-fb'); if (fb) fb.style.display = 'none'; };
    img.onerror = () => { img.style.display = 'none'; };
    img.src = String(u.photo_url);
  }
}

const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/* Разметка — та же, что в make_index.py */
function pic(a: AppItem, big: boolean): string {
  const s = a.cover || a.shots?.[0];
  const lz = big ? ' fetchpriority="high"' : ' loading="lazy"';
  if (!s) return `<img src="${esc(a.icon)}" alt=""${lz} decoding="async" />`;
  return `<img src="${esc(s)}-480.webp" srcset="${esc(s)}-480.webp 480w, ${esc(s)}-800.webp 800w" sizes="${big ? '(max-width: 759px) 100vw, 620px' : '(max-width: 759px) 50vw, 300px'}" width="480" height="270" alt=""${lz} decoding="async" />`;
}
const cardHtml = (a: AppItem, big: boolean): string => `<button type="button" class="c${big ? ' big' : ''}" data-game="${esc(a.id)}" data-card aria-haspopup="dialog"><span class="p">${pic(a, big)}<span class="ttl" aria-hidden="true">${esc(a.name)}</span>${a.isNew ? `<span class="t">${esc(t('badge_new'))}</span>` : ''}</span>`
  + `<span class="n">${esc(a.name)}</span><span class="d">${esc(a.desc || '')}</span></button>`;
const appsSig = (l: AppItem[]): string => l.map((a) => `${a.id}:${a.name}:${a.desc || ''}:${a.cover || a.shots?.[0] || ''}:${a.isNew ? 1 : 0}`).join('|');

const visibleApps = (): AppItem[] => localizeApps(appsData()).apps.filter((a) => !a.hidden).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** Перерисовать карточки, только если данные отличаются от вшитых в HTML. */
export function renderApps(): void {
  const host = document.getElementById('games-grid');
  if (!host) return;
  const apps = visibleApps();
  const sig = appsSig(apps);
  if (host.dataset.sig !== sig) { host.dataset.sig = sig; host.innerHTML = apps.map((a, i) => cardHtml(a, i === 0)).join(''); }
  paintCounts();
  applyFilter();
}

/* Вкладки и поиск: карточки не перерисовываем, лишние прячем; первая видимая без поиска — большая. */
let tab = 'all';
function applyFilter(): void {
  const q = ((document.getElementById('find') as HTMLInputElement | null)?.value || '').trim().toLowerCase();
  const by = new Map(visibleApps().map((a) => [a.id, a]));
  let shown = 0;
  document.querySelectorAll<HTMLElement>('#games-grid > [data-card]').forEach((el) => {
    const a = by.get(el.dataset.game || '');
    const ok = !!a && (tab === 'all' || (a.group || 'serv') === tab) && (!q || `${a.name} ${a.id} ${a.kind || ''} ${a.desc || ''} ${a.long || ''}`.toLowerCase().includes(q));
    el.hidden = !ok;
    el.classList.toggle('big', ok && !q && shown === 0);
    if (ok) shown++;
  });
  const none = document.getElementById('none'); if (none) none.hidden = shown > 0;
  document.querySelectorAll<HTMLElement>('#tabs [data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
}

/* Карточка проекта: кадры, описание, кнопка запуска. */
let sheetFocus: HTMLElement | null = null;
/** Показать готовую разметку в том же окне, что и карточка проекта. */
function showSheet(html: string): void {
  const el = document.getElementById('sheet'); const box = document.getElementById('sheet-in');
  if (!el || !box) return;
  const was = el.classList.contains('open');
  box.innerHTML = html;
  if (!was) sheetFocus = document.activeElement as HTMLElement | null;
  el.hidden = false; el.setAttribute('aria-hidden', 'false');
  (el.firstElementChild as HTMLElement).scrollTop = 0;
  requestAnimationFrame(() => { el.classList.add('open'); el.querySelector<HTMLElement>('[data-sheet-close]')?.focus({ preventScroll: true }); });
  try { wa()?.BackButton?.show?.(); } catch { /* */ }
}
function closeSheet(): void {
  const el = document.getElementById('sheet');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open'); el.setAttribute('aria-hidden', 'true');
  window.setTimeout(() => { if (!el.classList.contains('open')) el.hidden = true; }, 220);
  try { wa()?.BackButton?.hide?.(); } catch { /* */ }
  sheetFocus?.focus?.({ preventScroll: true });
}
function openSheet(id: string): void {
  const a = visibleApps().find((x) => x.id === id);
  const el = document.getElementById('sheet'); const box = document.getElementById('sheet-in');
  if (!a || !el || !box) { openProject(id); return; }
  const shots = a.shots || [];
  box.innerHTML = (shots.length ? `<div class="shots${shots.length > 1 ? ' many' : ''}">${shots.map((s) => `<img src="${esc(s)}-800.webp" width="800" height="450" alt="" decoding="async" />`).join('')}</div>` : '')
    + `<div class="in"><h2 id="sheet-h">${esc(a.name)}</h2>${a.kind ? `<p class="k">${esc(a.kind)}</p>` : ''}<p>${esc(a.long || a.desc || '')}</p><button type="button" class="btn btn-gold go" data-game="${esc(a.id)}">${esc(t(a.group === 'games' ? 'act_play' : 'act_open'))}</button></div>`;
  sheetFocus = document.activeElement as HTMLElement | null;
  el.hidden = false; el.setAttribute('aria-hidden', 'false');
  (el.firstElementChild as HTMLElement).scrollTop = 0;
  requestAnimationFrame(() => { el.classList.add('open'); box.querySelector<HTMLElement>('.go')?.focus({ preventScroll: true }); });
  try { wa()?.BackButton?.show?.(); } catch { /* */ }
}

/** Цвета как в Telegram: светлая или тёмная тема, шапка приложения того же цвета. */
function applyTheme(): void {
  const tg = wa(); const cl = document.documentElement.classList;
  if ((tg as { initData?: string } | undefined)?.initData && tg?.colorScheme) cl.toggle('dk', tg.colorScheme === 'dark');
  const c = cl.contains('dk') ? '#15171a' : '#ffffff';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c);
  try { tg?.setHeaderColor?.(c); tg?.setBackgroundColor?.(c); tg?.setBottomBarColor?.(c); } catch { /* */ }
}

/**
 * DIRECT-0412 (Олег 04.12.2026): первый вход в проект — через бота (?start=ref…, чтобы засчитался реферал),
 * следующие — сразу в Mini App (поле direct в apps.json, обычно t.me/<бот>?startapp=…), минуя чат бота.
 * Отметка «уже заходил»: сервер друзей (peopleKnows) или localStorage по аккаунту Telegram и проекту.
 */
/** OPENS-0412: отметка для утренней сводки Олегу (кто в какой проект зашёл из витрины). Тихо, не мешает переходу. */
function markOpen(game: string): void {
  try {
    const initData = String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || '');
    if (!initData || !game) return;
    void fetch('https://memberrewards.pro/api/survivors/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData, game }), keepalive: true }).catch(() => { /* */ });
  } catch { /* */ }
}

const openedKey = (id: string): string => `surv:opened:${id}:${myTgId() || 'anon'}`;
/** Человек в этом проекте уже был. */
function been(id: string): boolean { if (peopleKnows(id)) return true; try { return !!localStorage.getItem(openedKey(id)); } catch { return false; } }
/** Был и есть прямой вход: обложка открывает игру сразу, без карточки с описанием. */
function straight(id: string): boolean { const a = appsData().apps.find((x) => x.id === id); return !!a && (!!a.direct || a.link.includes('startapp=')) && been(id); }

let ready = false;
let pending: (() => void) | null = null;
function openProject(id: string, bot = false): void {
  if (!ready) { pending = () => openProject(id, bot); return; }
  const was = been(id);
  markOpen(id); peoplePlay(id, bot);
  const ref = refCode();
  if (bot) { openGameLink(botLink(id, ref)); return; }   // долгое нажатие: чат бота; отметку «заходил» не ставим — обычное нажатие работает как раньше
  const app = appsData().apps.find((a) => a.id === id);
  if (app?.direct && was) { openGameLink(app.direct.split('{ref}').join(/^\d{3,}$/.test(ref) ? ref : '<ADMIN_TG_ID>')); return; }
  openGameLink(buildGameLink(id, ref));
  try { localStorage.setItem(openedKey(id), String(Date.now())); } catch { /* */ }
}

function haptic(kind = 'light'): void { try { wa()?.HapticFeedback?.impactOccurred?.(kind); } catch { /* */ } }

/* LONGPRESS-1208 (Дрон 08.12.2026): долгое нажатие на карточку (иконку) проекта — открыть бота (чат), а не приложение.
   Палец сдвинули или отпустили раньше времени — отмена. Клики гасятся у самого документа (фаза перехвата):
   после сработавшего нажатия отпущенный палец даёт клик, и без этого открылось бы ещё и приложение. */
const LP_MS = 480;       // чуть меньше системного долгого нажатия (500 мс), чтобы сработать раньше его меню
const LP_MOVE = 10;      // px: сдвиг больше — это прокрутка
const LP_CLICK = 900;    // мс: клик после сработавшего нажатия гасим только в этом окне
const lp = { tm: 0, ptr: -1, x: 0, y: 0, firedAt: 0, game: '' };
const lpStop = (): void => { window.clearTimeout(lp.tm); lp.tm = 0; };
let lpInited = false;
function initLongPress(): void {
  if (lpInited) return;
  lpInited = true;
  document.addEventListener('pointerdown', (e) => {
    lp.firedAt = 0;                                   // новое касание — прошлое нажатие больше не гасит клики
    lpStop();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const g = (e.target as HTMLElement | null)?.closest?.('[data-game]') as HTMLElement | null;
    if (!g || g.closest('#my-nft')) return;
    lp.ptr = e.pointerId; lp.x = e.clientX; lp.y = e.clientY; lp.game = g.dataset.game || '';
    lp.tm = window.setTimeout(() => { lp.tm = 0; lp.firedAt = Date.now(); haptic('medium'); openProject(lp.game, true); }, LP_MS);
  });
  document.addEventListener('pointermove', (e) => {
    if (lp.tm && e.pointerId === lp.ptr && (Math.abs(e.clientX - lp.x) > LP_MOVE || Math.abs(e.clientY - lp.y) > LP_MOVE)) lpStop();
  });
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, (e) => { if ((e as PointerEvent).pointerId === lp.ptr) lpStop(); });
  document.addEventListener('click', (e) => {
    if (!lp.firedAt || Date.now() - lp.firedAt > LP_CLICK) return;
    lp.firedAt = 0; e.preventDefault(); e.stopPropagation();
  }, true);
  document.addEventListener('contextmenu', (e) => {   // системное меню картинки/ссылки при долгом нажатии не нужно
    if ((e.target as HTMLElement | null)?.closest?.('[data-game]')) e.preventDefault();
  });
}

/** Нажатия, вкладки и поиск работают сразу, не дожидаясь telegram-web-app.js. */
export function initUi(): void {
  applyTheme();
  initLongPress();
  document.getElementById('find')?.addEventListener('input', applyFilter);
  document.getElementById('tabs')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-tab]') as HTMLElement | null;
    if (b) { tab = b.dataset.tab || 'all'; haptic(); applyFilter(); }
  });
  document.getElementById('sheet')?.addEventListener('click', (e) => { const x = e.target as HTMLElement; if (x.id === 'sheet' || x.closest('[data-sheet-close]')) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  // один обработчик на всю страницу: карточки (data-card), запуск проекта (data-game) и ссылки сообщества (data-url)
  document.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    if (el.closest('#my-nft')) return;   // у «Мои NFT» свой обработчик
    const g = el.closest('[data-game]') as HTMLElement | null;
    if (g) { e.preventDefault(); haptic(); if (g.hasAttribute('data-card') && !straight(g.dataset.game || '')) openSheet(g.dataset.game || ''); else openProject(g.dataset.game || ''); return; }
    const u = el.closest('[data-url]') as HTMLElement | null;
    if (u && u.dataset.url) { e.preventDefault(); haptic(); openGameLink(u.dataset.url); }
  });
}

export function startLobby(): void {
  const tg = wa();
  try { tg?.ready?.(); tg?.expand?.(); tg?.disableVerticalSwipes?.(); } catch { /* */ }
  applyTheme();
  try { tg?.onEvent?.('themeChanged', applyTheme); tg?.BackButton?.onClick?.(closeSheet); } catch { /* */ }
  renderHeader();
  { const nm = document.getElementById('pc-name'); if (nm && nm.textContent === '…') nm.textContent = t('guest'); }
  renderApps();
  ready = true;
  if (pending) { const p = pending; pending = null; p(); }
  void loadApps().then(() => { renderApps(); });
  void syncInviter().catch(() => { /* */ });
  window.setTimeout(() => markOpen('_lobby'), 1500);   // OPENS-0412: вход в витрину (после загрузки telegram-web-app.js)
  try { initWalletLite(); } catch { /* */ }
  try { initProfileSkin(); } catch { /* */ }
  try { initMyNft(); } catch { /* */ }
  try { initInvite(); } catch { /* */ }
  document.getElementById('me-btn')?.addEventListener('click', openMe);
  try { initPeople({ show: showSheet, haptic }); } catch { /* */ }
}

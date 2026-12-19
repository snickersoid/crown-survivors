/**
 * Витрина Crownville Corp (entry5, 03.12.2026). Страница уже нарисована статическим HTML (index.html из make_index.py).
 * Здесь только данные и клики: имя и фото TG, кошелёк, «Мои NFT», ссылки с рефкой пригласителя (buildGameLink), появление блоков.
 * Карточки перерисовываются, только если apps.json отличается от вшитого в HTML (сравнение по data-sig) — без мигания и сдвигов.
 */
import { buildGameLink, botLink, refCode, syncInviter, myTgId } from './refs';
import { openGameLink } from './open-link';
import { appsData, loadApps, type AppItem } from './apps';
import { initProfileSkin } from './profile-skin';
import { initMyNft } from './my-nft';
import { initWalletLite } from './wallet-lite';
import { initInvite } from './invite';
import { t, localizeApps } from './l10n';

type TgUser = { id?: number; username?: string; first_name?: string; last_name?: string; photo_url?: string };
type TgWA = { initDataUnsafe?: { user?: TgUser }; ready?: () => void; expand?: () => void; setHeaderColor?: (c: string) => void; setBackgroundColor?: (c: string) => void; setBottomBarColor?: (c: string) => void; disableVerticalSwipes?: () => void; HapticFeedback?: { impactOccurred?: (s: string) => void } };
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
const ARROW = '<svg aria-hidden="true"><use href="#i-arrow"/></svg>';

/* Разметка — та же, что в make_index.py */
function pic(a: AppItem, sizes: string, w: number, h: number): string {
  const p = a.poster;
  if (!p) return `<img src="${esc(a.icon)}" width="${w}" height="${h}" alt="" loading="lazy" decoding="async" />`;
  return `<img src="${esc(p)}-640.webp" srcset="${esc(p)}-640.webp 640w, ${esc(p)}-1280.webp 1280w" sizes="${sizes}" width="${w}" height="${h}" alt="" loading="lazy" decoding="async" />`;
}
const featHtml = (a: AppItem): string => `<article class="feat rv in" data-game="${esc(a.id)}" tabindex="0" role="link" aria-label="${esc(t('open_x', { name: a.name }))}"><span class="go" aria-hidden="true">${ARROW}</span>${pic(a, '(max-width: 640px) 100vw, 1240px', 1280, 720)}`
  + `<div class="feat-in"><span class="tag">${esc(a.tag || t('tag_start'))}</span><h3>${esc(a.name)}</h3><p>${esc(a.desc || '')}</p>`
  + (a.points && a.points.length ? `<ul>${a.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '')
  + '</div></article>';
const cardHtml = (a: AppItem, cls = ''): string => `<button type="button" class="card rv in${cls}" data-game="${esc(a.id)}"><span class="go" aria-hidden="true">${ARROW}</span>${a.kind ? `<span class="kind">${esc(a.kind)}</span>` : ''}<span class="ph">${pic(a, '(max-width: 960px) 50vw, 420px', 640, 360)}</span>`
  + `<span class="cap"><b>${esc(a.name)}</b><small>${esc(a.desc || '')}</small></span></button>`;
const appsSig = (l: AppItem[]): string => l.map((a) => `${a.id}:${a.name}:${a.desc || ''}:${a.poster || ''}:${a.tag || ''}:${(a.points || []).join(',')}:${a.kind || ''}`).join('|');

/** Перерисовать карточки, только если данные отличаются от вшитых в HTML. */
export function renderApps(): void {
  const d = localizeApps(appsData());
  const apps = d.apps.filter((a) => !a.hidden).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const feat = apps.find((a) => a.featured);
  const start = document.getElementById('start');
  if (start) {
    const s = feat ? appsSig([feat]) : '';
    if (start.dataset.sig !== s) { start.dataset.sig = s; start.innerHTML = feat ? featHtml(feat) : ''; }
    start.hidden = !feat;
  }
  const host = document.getElementById('games-grid');
  if (!host) return;
  const rest = apps.filter((a) => a !== feat);
  const sig = appsSig(rest) + '#' + d.sections.map((s) => `${s.id}:${s.title}`).join('|');
  if (host.dataset.sig === sig) return;
  host.dataset.sig = sig;
  host.innerHTML = d.sections.map((sec) => {
    const list = rest.filter((a) => (a.category || 'ours') === sec.id);
    if (!list.length) return '';
    const dup = feat && sec.id === 'ours' ? cardHtml({ ...feat, kind: feat.tag || t('tag_start'), desc: t('dup_desc') }, ' feat-dup') : '';   // FEAT-DUP 04.12
    return `<div class="grp">${sec.id === 'ours' ? '' : `<h3 class="grp-h">${esc(sec.title)}</h3>`}<div class="grid">${dup}${list.map((x) => cardHtml(x)).join('')}</div></div>`;
  }).join('');
}

/** Плавное появление блоков ниже первого экрана (без reduced-motion). */
function initReveal(): void {
  (window as unknown as { __rvOk?: boolean }).__rvOk = true;
  const els = Array.from(document.querySelectorAll('.rv:not(.in)'));
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });
  els.forEach((e) => io.observe(e));
  // запасной путь: что уже на экране — показать сразу
  requestAnimationFrame(() => els.forEach((e) => { const r = e.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) e.classList.add('in'); }));
}

/**
 * DIRECT-0412 (Олег 04.12.2026): первый вход в проект — через бота (?start=ref…, чтобы засчитался реферал),
 * следующие — сразу в Mini App (поле direct в apps.json, обычно t.me/<бот>?startapp=…), минуя чат бота.
 * Отметка «уже заходил» — localStorage по аккаунту Telegram и проекту.
 */
/** OPENS-0412: отметка для утренней сводки Олегу (кто в какой проект зашёл из витрины). Тихо, не мешает переходу. */
function markOpen(game: string): void {
  try {
    const initData = String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || '');
    if (!initData || !game) return;
    void fetch('https://memberrewards.pro/api/survivors/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData, game }), keepalive: true }).catch(() => { /* */ });
  } catch { /* */ }
}

function openProject(id: string, bot = false): void {
  markOpen(id);
  const ref = refCode();
  if (bot) { openGameLink(botLink(id, ref)); return; }   // долгое нажатие: чат бота; отметку «заходил» не ставим — обычное нажатие работает как раньше
  const app = appsData().apps.find((a) => a.id === id);
  const me = myTgId();
  const key = `surv:opened:${id}:${me || 'anon'}`;
  let was = false; try { was = !!localStorage.getItem(key); } catch { /* */ }
  if (app?.direct && was) { openGameLink(app.direct.split('{ref}').join(/^\d{3,}$/.test(ref) ? ref : '<ADMIN_TG_ID>')); return; }
  openGameLink(buildGameLink(id, ref));
  try { localStorage.setItem(key, String(Date.now())); } catch { /* */ }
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

export function startLobby(): void {
  const tg = wa();
  try { tg?.ready?.(); tg?.expand?.(); tg?.disableVerticalSwipes?.(); tg?.setHeaderColor?.('#060912'); tg?.setBackgroundColor?.('#060912'); tg?.setBottomBarColor?.('#060912'); } catch { /* */ }
  renderHeader();
  { const nm = document.getElementById('pc-name'); if (nm && nm.textContent === '…') nm.textContent = t('guest'); }
  renderApps();
  initReveal();
  initLongPress();
  // один обработчик на всю страницу: карточки проектов (data-game) и ссылки сообщества (data-url)
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('#my-nft')) return;   // у «Мои NFT» свой обработчик
    const g = t.closest('[data-game]') as HTMLElement | null;
    if (g) { e.preventDefault(); haptic(); openProject(g.dataset.game || ''); return; }
    const u = t.closest('[data-url]') as HTMLElement | null;
    if (u && u.dataset.url) { e.preventDefault(); haptic(); openGameLink(u.dataset.url); }
  });
  document.addEventListener('keydown', (e) => { const g = (e.target as HTMLElement).closest?.('article[data-game]') as HTMLElement | null; if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openProject(g.dataset.game || ''); } });
  void loadApps().then(() => { renderApps(); initReveal(); });
  void syncInviter().catch(() => { /* */ });
  window.setTimeout(() => markOpen('_lobby'), 1500);   // OPENS-0412: вход в витрину (после загрузки telegram-web-app.js)
  try { initWalletLite(); } catch { /* */ }
  try { initProfileSkin(); } catch { /* */ }
  try { initMyNft(); } catch { /* */ }
  try { initInvite(); } catch { /* */ }
}

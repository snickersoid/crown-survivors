/**
 * PEOPLE-2912 (Олег 29.12.2026): ряд «Друзья» под шапкой, как в Roblox: друзья, кто сейчас здесь и кто был недавно.
 * Плюсик отправляет заявку, вторая сторона принимает. Сервер: people-server/server.mjs (вход по подписи Telegram initData).
 * Вне Telegram ряда нет: без подписи неизвестно, кто пришёл.
 */
import { t, lang, localizeApps } from './l10n';
import { appsData } from './apps';
import { inviterId } from './refs';
import { openGameLink } from './open-link';

type Man = { p: string; n: string; ph: string; h?: string; on: boolean; g: string; ago: number; s: '' | 'f' | 'in' | 'out'; un?: string; inv?: number };
type State = { ok: boolean; me: { h: string; own: string[]; op?: string[] }; cnt?: Record<string, number>; hide: boolean; friends: Man[]; req: Man[]; people: Man[]; error?: string };
type Deps = { show: (html: string) => void; haptic: () => void };

const API = 'api/people';
const EVERY = 30000;
const initData = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || ''); } catch { return ''; } };
const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let st: State | null = null;
let deps: Deps;
let view: '' | 'all' | string = '';   // что открыто в окне: список или код человека
let seq = 0;

async function call(act: string, extra: Record<string, unknown> = {}): Promise<boolean> {
  const n = ++seq;
  const ctl = new AbortController(); const tm = window.setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ initData: initData(), act, ref: inviterId(), ...extra }) });
    const d = await r.json() as State;
    if (!r.ok || !d.ok) return false;
    if (n === seq) { st = d; render(); }   // ответ старше последнего нажатия не показываем
    return true;
  } catch { return false; } finally { clearTimeout(tm); }
}

/** Ушёл с витрины в игру: друзья увидят её название. */
export function peoplePlay(game: string, bot = false): void {
  const d = initData(); if (!d) return;
  if (st && !bot) st.me.op = [...(st.me.op || []), game];
  try { void fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ initData: d, act: 'play', game, ...(bot ? { bot: 1 } : {}) }) }).catch(() => { /* */ }); } catch { /* */ }
}

/** Сервер помнит, что человек в этой игре уже был: ведём сразу в неё, без бота. */
export const peopleKnows = (game: string): boolean => !!st?.me.op?.includes(game);

const gameName = (id: string): string => localizeApps(appsData()).apps.find((a) => a.id === id && !a.hidden)?.name || '';
function when(m: Man): string {
  if (m.g && gameName(m.g)) return gameName(m.g);
  if (m.on) return t('ppl_online');
  const f = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto', style: 'short' });
  const a = Math.max(1, m.ago);
  return a < 60 ? f.format(-a, 'minute') : a < 1440 ? f.format(-Math.floor(a / 60), 'hour') : f.format(-Math.floor(a / 1440), 'day');
}
const HERO = 'assets/heroes/';
/** Облики, которые есть в игре у всех (личные и событийные видны только у владельца). */
const LOOKS = ['skin-king', 'skin-warrior', 'skin-rider', 'skin-body-commander', 'skin-body-crownguard', 'skin-body-regent', 'skin-body-witch', 'skin-arch-forest', 'skin-arch-beregina'];
const KNOWN = [...LOOKS, 'skin-snow', 'skin-cosmic', 'skin-warlord', 'skin-spirit', 'body-m', 'body-f'];
const hero = (h?: string): string => (h && KNOWN.includes(h) ? h : '');
const full = (h: string): string => `<div class="hf"><img src="${HERO}${h}-full.webp" width="480" height="640" alt="" decoding="async" /></div>`;
const face = (m: Man): string => hero(m.h) ? `<span class="pa hh${m.on ? ' on' : ''}"><img src="${HERO}${m.h}-face.webp" alt="" loading="lazy" decoding="async" /></span>` : `<span class="pa${m.on ? ' on' : ''}"><i>${esc([...m.n][0] || '?').toUpperCase()}</i>${m.ph ? `<img src="${esc(m.ph)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : ''}</span>`;
const everyone = (): Man[] => (st ? [...st.req, ...st.friends, ...st.people] : []);

function tile(m: Man): string {
  const act = m.s === '' ? `<button type="button" class="pp" data-ppl-act="add" data-p="${m.p}" aria-label="${esc(`${t('fr_add')}: ${m.n}`)}"><span aria-hidden="true">+</span></button>` : '';
  return `<div class="pt"><button type="button" class="pm" data-ppl="${m.p}" aria-haspopup="dialog">${face(m)}<b><bdi>${esc(m.n)}</bdi></b><small class="${m.on ? 'on' : ''}">${esc(m.s === 'in' ? t('ppl_wants') : when(m))}</small></button>${act}</div>`;
}
const btn = (act: string, p: string, key: string, gold = false): string => `<button type="button" class="btn ${gold ? 'btn-gold' : 'btn-line'}" data-ppl-act="${act}" data-p="${p}">${esc(t(key))}</button>`;

/** На обложке: сколько людей сейчас в этой игре. Никого: значка нет. */
export function paintCounts(): void {
  if (!st) return;
  document.querySelectorAll<HTMLElement>('#games-grid > [data-card]').forEach((c) => {
    const n = st?.cnt?.[c.dataset.game || ''] || 0; let b = c.querySelector<HTMLElement>('.onl');
    if (!n) { b?.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'onl'; b.setAttribute('role', 'img'); c.querySelector('.p')?.append(b); }
    const v = new Intl.NumberFormat(lang()).format(n);
    if (b.textContent !== v) { b.textContent = v; b.setAttribute('aria-label', `${t('ppl_online')}: ${v}`); }
  });
}

function render(): void {
  paintCounts();
  const host = document.getElementById('people'); if (!host || !st) return;
  const row = document.getElementById('ppl-row') as HTMLElement;
  const html = `<div class="pt"><button type="button" class="pm" data-ppl-live aria-haspopup="dialog"><span class="pa pl" aria-hidden="true">+</span><b>${esc(t('fr_add_short'))}</b></button></div>` + [...st.req, ...st.friends, ...st.people.slice(0, 30)].map(tile).join('');
  // перерисовка раз в 30 с не должна мигать и терять фокус
  if (row.dataset.h !== html) {
    const f = document.activeElement?.closest?.('#ppl-row [data-ppl]') as HTMLElement | null;
    const x = row.scrollLeft; row.dataset.h = html; row.innerHTML = html; row.scrollLeft = x;
    if (f) row.querySelector<HTMLElement>(`[data-ppl="${f.dataset.ppl}"]`)?.focus({ preventScroll: true });
  }
  const c = document.getElementById('ppl-cnt'); if (c) { c.textContent = String(st.friends.length || ''); }
  const r = document.getElementById('ppl-req'); if (r) { r.textContent = String(st.req.length); r.hidden = !st.req.length; }
  host.classList.add('ok');
  const mb = document.getElementById('me-btn');   // вход есть: аватар в шапке открывает героя, а не приглашение
  if (mb && !mb.classList.contains('my')) { mb.classList.add('my'); mb.removeAttribute('aria-controls'); mb.setAttribute('aria-label', t('me_h')); const i = mb.querySelector('.who i'); if (i) i.textContent = t('me_h'); }
  if (hero(st.me.h)) {   // в шапке свой герой вместо фото
    const a = document.getElementById('pc-avatar') as HTMLImageElement | null, src = `${HERO}${st.me.h}-face.webp`;
    if (a && a.getAttribute('src') !== src) { a.src = src; a.style.display = ''; }
    document.getElementById('me-btn')?.classList.add('hh');
  }
  const box = document.getElementById('sheet');
  if (view && box?.classList.contains('open') && box.querySelector('[data-ppl-box]')) { const el = box.querySelector('[data-ppl-box]') as HTMLElement; const h = body(view); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }
}

function manHtml(p: string): string {
  const m = everyone().find((x) => x.p === p); if (!m) return `<h2 id="sheet-h">${esc(t('ppl_gone'))}</h2>`;
  let b = '';
  if (m.s === '') b = btn('add', p, 'fr_add', true);
  if (m.s === 'in') b = btn('add', p, 'fr_accept', true) + btn('decline', p, 'fr_decline');
  if (m.s === 'out') b = `<p class="k">${esc(t('fr_sent'))}</p>` + btn('cancel', p, 'fr_cancel');
  if (m.s === 'f') b = (m.un ? `<button type="button" class="btn btn-gold" data-ppl-write="${esc(m.un)}">${esc(t('fr_write'))}</button>` : '') + btn('remove', p, 'fr_remove');
  const g = m.g && gameName(m.g) ? `<button type="button" class="btn btn-line" data-game="${esc(m.g)}">${esc(gameName(m.g))}: ${esc(t(appsData().apps.find((a) => a.id === m.g)?.group === 'games' ? 'act_play' : 'act_open'))}</button>` : '';
  const top = hero(m.h) ? full(m.h as string) : '';
  return `${top}<div class="ph">${top ? '' : face(m)}<div><h2 id="sheet-h"><bdi>${esc(m.n)}</bdi></h2><p class="k">${esc(when(m))}</p></div></div><div class="pb">${b}${g}</div><p class="pe" role="alert" hidden></p>`;
}
let look = '';   // облик, который игрок рассматривает
function meHtml(): string {
  if (!st) return '';
  const mine = hero(st.me.h), own = [...new Set([mine, ...st.me.own])].filter((x) => hero(x));
  const show = hero(look) || mine || 'body-m';
  const cell = (h: string): string => `<button type="button" class="lk" data-look="${h}" aria-pressed="${h === show}" aria-label="${esc(t('me_look'))}"><img src="${HERO}${h}-face.webp" width="96" height="96" alt="" loading="lazy" decoding="async" /></button>`;
  const sec = (k: string, l: string[]): string => (l.length ? `<h3>${esc(t(k))}</h3><div class="lks">${l.map(cell).join('')}</div>` : '');
  const nm = document.getElementById('pc-name')?.textContent || '';
  return `<h2 id="sheet-h">${esc(t('me_h'))}</h2>${full(show)}<p class="hn"><bdi>${esc(nm)}</bdi></p>`
    + `<div class="pb"><button type="button" class="btn btn-gold" data-game="lands">${esc(t(mine ? 'me_change' : 'me_make'))}</button><button type="button" class="btn btn-line" data-ppl-invite>${esc(t('invite_short'))}</button></div>`
    + `<p class="k">${esc(t('me_p', { g: gameName('lands') }))}</p>` + sec('me_own', own) + sec('me_more', LOOKS.filter((x) => !own.includes(x)));
}
const body = (v: string): string => (v === 'all' ? listHtml() : v === 'live' ? liveHtml() : v === 'me' ? meHtml() : manHtml(v));
const line = (m: Man): string => `<div class="pr"><button type="button" class="pm" data-ppl="${m.p}">${face(m)}<span><b><bdi>${esc(m.n)}</bdi></b><small class="${m.on ? 'on' : ''}">${esc(when(m))}</small></span></button>${m.s === '' ? btn('add', m.p, 'fr_add_short') : m.s === 'in' ? btn('add', m.p, 'fr_accept', true) : m.s === 'out' ? `<small class="sent">${esc(t('fr_sent'))}</small>` : ''}</div>`;
let only = '';   // фильтр по игре в списке «Сейчас в сети»
/** Плюсик: все, кто сейчас в сети в любой нашей игре; отсюда сразу в друзья. */
function liveHtml(): string {
  if (!st) return '';
  const on = [...st.req, ...st.people, ...st.friends].filter((m) => m.on);
  const cnt = new Map<string, number>(); for (const m of on) if (m.g && gameName(m.g)) cnt.set(m.g, (cnt.get(m.g) || 0) + 1);
  if (only && !cnt.has(only)) only = '';
  const chip = (g: string, name: string, n: number): string => `<button type="button" class="chip" data-ppl-only="${esc(g)}" aria-pressed="${g === only}">${esc(name)} <span>${n}</span></button>`;
  const chips = cnt.size > 1 ? `<div class="lch">${chip('', t('tab_all'), on.length)}${[...cnt].sort((a, b) => b[1] - a[1]).map(([g, n]) => chip(g, gameName(g), n)).join('')}</div>` : '';
  return `<h2 id="sheet-h">${esc(t('on_h'))} <span class="lc">${on.length || ''}</span></h2><p class="k">${esc(t(on.length ? 'on_p' : 'on_empty'))}</p>${chips}`
    + `<p class="pe" role="alert" hidden></p>` + on.filter((m) => !only || m.g === only).map(line).join('')
    + `<div class="pb"><button type="button" class="btn btn-line" data-ppl-invite>${esc(t('on_link'))}</button></div>`;
}
function listHtml(): string {
  if (!st) return '';
  const sec = (k: string, l: Man[]): string => (l.length ? `<h3>${esc(t(k))}</h3>${l.map(line).join('')}` : '');
  return `<h2 id="sheet-h">${esc(t('ppl_h'))}</h2>`
    + sec('ppl_reqs', st.req) + sec('ppl_mine', st.friends) + sec('ppl_near', st.people)
    + (everyone().length ? '' : `<p class="k">${esc(t('ppl_empty'))}</p>`)
    + `<p class="pe" role="alert" hidden></p><label class="ps"><input type="checkbox" id="ppl-hide"${st.hide ? ' checked' : ''} /><span>${esc(t('ppl_hide'))}</span></label>`;
}
function open(what: string): void {
  view = what;
  const h = body(what);
  deps.show(`<div class="in pw" data-ppl-box>${h}</div>`);
  const el = document.querySelector('[data-ppl-box]') as HTMLElement | null; if (el) el.dataset.h = h;
}
function fail(): void {
  const e = document.querySelector('#sheet.open .pe') as HTMLElement | null;
  if (e) { e.textContent = t('ppl_err'); e.hidden = false; } else { open('all'); const x = document.querySelector('#sheet .pe') as HTMLElement | null; if (x) { x.textContent = t('ppl_err'); x.hidden = false; } }
}

/** Аватар в шапке: свой герой; вне Telegram (или без связи) по-прежнему приглашение. */
export function openMe(): void { if (st) { look = ''; deps.haptic(); open('me'); } else document.getElementById('inv-open')?.click(); }

let started = false;
export function initPeople(d: Deps): void {
  const host = document.getElementById('people');
  if (started || !host) return;
  if (!initData()) { document.documentElement.classList.remove('tg'); return; }
  started = true; deps = d;
  document.documentElement.classList.add('tg');
  // картинка не загрузилась: под ней уже стоит первая буква имени
  document.addEventListener('error', (e) => { const i = e.target as HTMLElement; if (i?.tagName === 'IMG' && i.closest('.pa')) i.remove(); }, true);
  document.addEventListener('click', (e) => {
    const x = e.target as HTMLElement;
    const lk = x.closest('[data-look]') as HTMLElement | null;
    if (lk) { d.haptic(); look = lk.dataset.look || ''; render(); document.querySelector<HTMLElement>(`[data-look="${look}"]`)?.focus({ preventScroll: true }); return; }
    const a = x.closest('[data-ppl-act]') as HTMLButtonElement | null;
    if (a) { d.haptic(); a.disabled = true; void call(a.dataset.pplAct || '', { p: a.dataset.p }).then((ok) => { a.disabled = false; if (!ok) fail(); }); return; }
    const w = x.closest('[data-ppl-write]') as HTMLElement | null;
    if (w) { d.haptic(); openGameLink(`https://t.me/${w.dataset.pplWrite}`); return; }
    if (x.closest('[data-ppl-invite]')) { document.querySelector<HTMLElement>('#sheet.open [data-sheet-close]')?.click(); document.getElementById('inv-open')?.click(); return; }
    if (x.closest('[data-ppl-live]')) { d.haptic(); only = ''; open('live'); void call('sync'); return; }
    const lo = x.closest('[data-ppl-only]') as HTMLElement | null;
    if (lo) { d.haptic(); const sx = lo.parentElement?.scrollLeft || 0; only = lo.dataset.pplOnly || ''; render(); const c = document.querySelector<HTMLElement>(`[data-ppl-only="${only}"]`); if (c) { if (c.parentElement) c.parentElement.scrollLeft = sx; c.focus({ preventScroll: true }); } return; }
    if (x.closest('[data-ppl-all]')) { d.haptic(); open('all'); return; }
    const m = x.closest('[data-ppl]') as HTMLElement | null;
    if (m) { d.haptic(); open(m.dataset.ppl || ''); }
  });
  document.addEventListener('change', (e) => {
    const i = e.target as HTMLInputElement;
    if (i.id === 'ppl-hide') { const on = i.checked; void call('hide', { on }).then((ok) => { if (!ok) { i.checked = !on; fail(); } }); }
  });
  const sync = (): void => { if (!document.hidden) void call('sync').then((ok) => { if (!ok && !st) document.documentElement.classList.remove('tg'); else if (ok) document.documentElement.classList.add('tg'); }); };
  sync();
  window.setInterval(sync, EVERY);
  document.addEventListener('visibilitychange', sync);
}

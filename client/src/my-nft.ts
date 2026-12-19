/**
 * «Мои NFT» (Олег 03.12.2026): NFT игрока из НАШИХ коллекций по кошельку TON Connect.
 * Данные: tonapi.io /v2/accounts/{a}/nfts через наш nginx (test.crownville.online/survivors-nft/, кеш 10 мин).
 * Ссылки — на наш NFT-маркет NoobGems (там есть только Crown Cards; для остальных — главная NoobGems).
 * Этот же список даёт честный слот реликта в шапке профиля: показывается, только если NFT реально в кошельке.
 */
import { openGameLink } from './open-link';
import { t } from './l10n';

/** Адрес TON → raw «wc:hex» без @ton/core (входной чанк должен быть лёгким). Понимает raw и user-friendly (EQ/UQ…). */
function toRaw(a: string): string {
  const s = String(a || '').trim();
  if (/^-?\d+:[0-9a-fA-F]{64}$/.test(s)) return s.toLowerCase();
  try {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    if (b.length !== 36) return s.toLowerCase();
    const wc = b.charCodeAt(1) === 0xff ? -1 : b.charCodeAt(1);
    let hex = ''; for (let i = 2; i < 34; i++) hex += b.charCodeAt(i).toString(16).padStart(2, '0');
    return `${wc}:${hex}`;
  } catch { return s.toLowerCase(); }
}
/** Адрес из сохранённой сессии TON Connect (localStorage), без загрузки TON Connect UI. */
function savedTonConnectAddr(): string {
  try {
    const raw = localStorage.getItem('ton-connect-storage_bridge-connection');
    if (!raw) return '';
    const items = (JSON.parse(raw) as { connectEvent?: { payload?: { items?: Array<{ name?: string; address?: string }> } } })?.connectEvent?.payload?.items || [];
    return String(items.find((x) => x.name === 'ton_addr')?.address || '');
  } catch { return ''; }
}

type Col = { key: string; name: string; addr: string; ngSlug?: string };
// Адреса коллекций — из графа (Component:lib:hydra-nft-check, Episode:2026-12-02-adec124624), проверены tonapi 03.12.2026.
const COLS: Col[] = [
  { key: 'hydra', name: 'HydraNFT', addr: 'EQBANB_ReZ0yim_7Otwio7Ut6s-3tP9GBG6SadLpC9j1QHGZ' },
  { key: 'genesis', name: 'Genesis', addr: 'EQDSoIlm50Hrl3m18FtBQRMESf4Gt3DT5aD4SYf7pwSUjZwU' },
  { key: 'cards', name: 'Crown Cards', addr: 'EQByud3CLoyyXWC_BfKwHW69TJ2udmDSd80CdF1dTKtDh08Y', ngSlug: 'crown-cards-hydra-deck-km03x' },
];
const NOOBGEMS = 'https://noobgems.com/';
const NOOBGEMS_BOT = 'https://t.me/noobgems_bot';
const IS_STAGE = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/mps/';

const raw = (a: string): string => toRaw(a);
const RAW2COL = new Map(COLS.map((c) => [raw(c.addr), c]));

type Nft = { col: Col; index: number; name: string; img: string };

/** Ссылка на NFT/коллекцию — одна функция: страница на NoobGems, если коллекция там есть, иначе главная NoobGems. */
export function nftLink(col: Col, index?: number): string {
  if (!col.ngSlug) return NOOBGEMS;
  return index != null && index >= 0
    ? `https://t.me/noobgems_bot?start=nft_ton_${col.addr}_${index}`
    : `https://t.me/noobgems_bot?start=collection_${col.ngSlug}`;
}

function openAny(url: string): void {
  if (url.startsWith('https://t.me/')) { openGameLink(url); return; }
  const wa = (window as unknown as { Telegram?: { WebApp?: { openLink?: (u: string) => void; initData?: string } } }).Telegram?.WebApp;
  try { if (wa?.openLink && wa.initData) { wa.openLink(url); return; } } catch { /* */ }
  try { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } catch { /* */ }
}

type SurvWallet = { address(): string; connect(): void };
const wallet = (): SurvWallet | undefined => (window as unknown as { __survWallet?: SurvWallet }).__survWallet;
function walletAddr(): string {
  let a = '';
  try { a = wallet()?.address() || ''; } catch { /* */ }
  if (!a) a = savedTonConnectAddr();
  // Стейдж: тестовый кошелёк для проверки (без TON Connect), только публичный адрес.
  if (!a && IS_STAGE) { try { a = localStorage.getItem('surv:nft-test-wallet') || ''; } catch { /* */ } }
  return a;
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const cache = new Map<string, Promise<Nft[]>>();

function load(addr: string): Promise<Nft[]> {
  let p = cache.get(addr);
  if (p) return p;
  p = (async () => {
    const r = await fetch(`${location.origin}/survivors-nft/accounts/${encodeURIComponent(addr)}/nfts?limit=500&indirect_ownership=false`);
    if (!r.ok) throw new Error('nft ' + r.status);
    const d = await r.json() as { nft_items?: Array<{ index?: number; collection?: { address?: string }; metadata?: { name?: string }; previews?: Array<{ resolution: string; url: string }> }> };
    const out: Nft[] = [];
    for (const it of d.nft_items || []) {
      const col = RAW2COL.get(raw(it.collection?.address || ''));
      if (!col) continue;
      const pv = it.previews || [];
      const img = (pv.find((x) => x.resolution === '500x500') || pv.find((x) => x.resolution === '100x100') || pv[0])?.url || '';
      out.push({ col, index: Number(it.index ?? -1), name: String(it.metadata?.name || col.name), img });
    }
    out.sort((a, b) => COLS.indexOf(a.col) - COLS.indexOf(b.col) || a.index - b.index);
    return out;
  })();
  cache.set(addr, p);
  p.catch(() => cache.delete(addr));
  return p;
}

/** Слот реликта в шапке: первая NFT по старшинству коллекций (Hydra → Genesis → Crown Cards), иначе слот скрыт. */
function paintRelic(list: Nft[]): void {
  const el = document.getElementById('pc-relic');
  if (!el) return;
  const top = list[0];
  if (!top || !top.img) { el.style.display = 'none'; el.innerHTML = ''; el.classList.remove('pc-relic-on'); return; }
  el.innerHTML = '';
  const im = document.createElement('img'); im.src = top.img; im.alt = top.name; el.appendChild(im);
  el.title = `${top.col.name}: ${top.name}`;
  el.classList.remove('pc-relic-empty'); el.classList.add('pc-relic-on');
  el.style.display = '';
}

let lastAddr = '';
/** «Мои NFT»: без кошелька блок скрыт (кнопка подключения одна — в шапке); с кошельком — строка состояния или лента. */
async function render(): Promise<void> {
  const host = document.getElementById('my-nft');
  if (!host) return;
  const addr = walletAddr();
  if (addr === lastAddr && host.dataset.ready) return;
  lastAddr = addr; host.dataset.ready = '1';
  const row = (d: string, extra = ''): string => `<div class="frame nft-row"><span class="t">${t('my_nft')}</span><span class="d">${d}</span>${extra}</div>`;
  if (!addr) { paintRelic([]); host.hidden = true; host.innerHTML = ''; return; }
  host.hidden = false;
  host.innerHTML = row(t('nft_loading'));
  try {
    const list = await load(addr);
    if (addr !== lastAddr) return;
    paintRelic(list);
    if (!list.length) {
      host.innerHTML = row(t('nft_none'), '<span class="links">' + COLS.map((c) => `<a data-url="${esc(nftLink(c))}">${esc(c.name)}</a>`).join('') + '</span>');
      return;
    }
    host.innerHTML = `<div class="sec-h"><div><p class="kicker">${t('nft_collection')}</p><h2 class="h2">${t('my_nft')}<span class="cnt">${list.length}</span></h2></div><button type="button" class="more" data-url="${esc(NOOBGEMS_BOT)}">${t('nft_market')}<svg aria-hidden="true"><use href="#i-arrow"/></svg></button></div><div class="nft-strip">` + list.map((n) =>
      `<div class="frame nft-card" data-url="${esc(nftLink(n.col, n.index))}"><img src="${esc(n.img)}" alt="" loading="lazy" decoding="async"><b>${esc(n.name)}</b><i>${esc(n.col.name)}</i></div>`).join('') + (list.length > 5 ? `<button type="button" class="frame nft-card nft-more"><b>+${list.length - 5}</b><span>${t('nft_all')}</span></button>` : '') + '</div>';
  } catch {
    host.dataset.ready = '';
    host.innerHTML = row(t('nft_fail'));
  }
}

export function initMyNft(): void {
  const host = document.getElementById('my-nft');
  if (!host || host.dataset.bound) return;
  host.dataset.bound = '1';
  host.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.nft-more')) { e.preventDefault(); host.classList.add('all'); return; }
    const u = ((e.target as HTMLElement).closest('[data-url]') as HTMLElement | null)?.dataset.url;
    if (u) { e.preventDefault(); openAny(u); }
  });
  window.addEventListener('surv-wallet', () => { void render(); });
  void render();
  // кошелёк TON Connect восстанавливается асинхронно — перепроверим
  setTimeout(() => { void render(); }, 2500);
}

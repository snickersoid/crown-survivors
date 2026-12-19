/**
 * Кошелёк для витрины (Олег 03.12.2026): TON Connect UI грузится ТОЛЬКО по нажатию «Подключить кошелёк».
 * Если кошелёк уже подключён раньше — адрес берём из сохранённой сессии TON Connect (localStorage), UI не грузим.
 * Наружу: window.__survWallet = { address(), connect() } и событие 'surv-wallet' (их слушает my-nft.ts).
 */
import { t, lang } from './l10n';

type TcUi = { account?: { address?: string } | null; openModal(): Promise<void> | void; disconnect(): Promise<void>; onStatusChange(cb: (w: unknown) => void): void; connected?: boolean };

const KEY = 'ton-connect-storage_bridge-connection';
const IS_STAGE = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/mps/';
function savedRaw(): string {
  try {
    const s = localStorage.getItem(KEY); if (!s) return '';
    const items = (JSON.parse(s) as { connectEvent?: { payload?: { items?: Array<{ name?: string; address?: string }> } } })?.connectEvent?.payload?.items || [];
    return String(items.find((x) => x.name === 'ton_addr')?.address || '');
  } catch { return ''; }
}

/** raw «wc:hex» → user-friendly non-bounceable (UQ…), url-safe. */
export function friendly(raw: string): string {
  const m = /^(-?\d+):([0-9a-fA-F]{64})$/.exec(String(raw || ''));
  if (!m) return String(raw || '');
  const b = new Uint8Array(36);
  b[0] = 0x51; b[1] = Number(m[1]) & 0xff;
  for (let i = 0; i < 32; i++) b[2 + i] = parseInt(m[2]!.substr(i * 2, 2), 16);
  let crc = 0;
  for (let i = 0; i < 34; i++) { crc ^= b[i]! << 8; for (let k = 0; k < 8; k++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff; }
  b[34] = crc >> 8; b[35] = crc & 0xff;
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_');
}
export const shortAddr = (a: string): string => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

let tc: TcUi | null = null;
let tcP: Promise<TcUi> | null = null;
function loadUi(): Promise<TcUi> {
  if (tcP) return tcP;
  tcP = import('@tonconnect/ui').then(({ TonConnectUI }) => {
    const manifestUrl = new URL('tonconnect-manifest.json', document.baseURI).href;
    tc = new TonConnectUI({ manifestUrl, language: lang() === 'ru' ? 'ru' : 'en' }) as unknown as TcUi;
    tc.onStatusChange(() => { try { window.dispatchEvent(new Event('surv-wallet')); } catch { /* */ } });
    return tc;
  });
  tcP.catch(() => { tcP = null; });
  return tcP;
}

const api = {
  address(): string {
    const r = tc?.account?.address || savedRaw();
    if (r) return friendly(r);
    // стейдж: тестовый публичный кошелёк для проверки (тот же, что видит «Мои NFT»)
    if (IS_STAGE) { try { return localStorage.getItem('surv:nft-test-wallet') || ''; } catch { /* */ } }
    return '';
  },
  connect(): void { void loadUi().then((u) => u.openModal()).catch(() => { /* */ }); },
  async disconnect(): Promise<void> { try { const u = await loadUi(); await u.disconnect(); } catch { /* */ } try { localStorage.removeItem(KEY); } catch { /* */ } window.dispatchEvent(new Event('surv-wallet')); },
};

export function initWalletLite(): void {
  const w = window as unknown as { __survWallet?: unknown };
  if (!w.__survWallet) w.__survWallet = api;
  const btn = document.getElementById('pc-wallet-btn');
  const txt = document.getElementById('pc-wallet-txt');
  const paint = (): void => {
    const a = api.address();
    if (txt) txt.textContent = a ? shortAddr(a) : t('wallet_connect');
    btn?.classList.toggle('on', !!a);
    if (btn) { btn.title = a || (lang() === 'ru' ? 'Подключить кошелёк TON' : t('wallet_connect')); btn.dataset.short = a ? shortAddr(a) : t('wallet_short'); }
  };
  btn?.addEventListener('click', (e) => {
    e.preventDefault();
    if (!api.address()) { api.connect(); return; }
    const wa = (window as unknown as { Telegram?: { WebApp?: { showConfirm?: (m: string, cb: (ok: boolean) => void) => void; initData?: string } } }).Telegram?.WebApp;
    const ask = (cb: (ok: boolean) => void): void => { if (wa?.showConfirm && wa.initData) wa.showConfirm(t('disconnect_q', { addr: shortAddr(api.address()) }), cb); else cb(confirm(t('disconnect_q0'))); };
    ask((ok) => { if (ok) void api.disconnect(); });
  });
  window.addEventListener('surv-wallet', paint);
  paint();
}

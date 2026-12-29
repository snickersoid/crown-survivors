/**
 * Открыть ссылку из мини-аппа: t.me — через Telegram.WebApp.openTelegramLink, иначе openLink / обычная ссылка.
 *
 * TGLINK-1206 (Олег 06.12.2026): если витрину открыли в обычном браузере (не в Telegram), страница t.me
 * сама приложение не открывает — её автозапуск tg:// браузеры блокируют без нажатия. Поэтому t.me-ссылку
 * превращаем в tg://resolve и запускаем прямо из нажатия на карточку: браузер сразу открывает Telegram
 * или спрашивает «Открыть в Telegram?». Не открылось (Telegram не установлен, окно никуда не делось) —
 * через 2,5 с открываем прежнюю страницу t.me (там «Start Bot» и скачивание).
 */
type TgWa = { openTelegramLink?: (u: string) => void; openLink?: (u: string) => void; initData?: string };
const wa = (): TgWa | undefined => { try { return (window as unknown as { Telegram?: { WebApp?: TgWa } }).Telegram?.WebApp; } catch { return undefined; } };

/** https://t.me/<имя>[?start=… | ?startapp=…] → tg://resolve?domain=<имя>&… ; иначе null (share, joinchat, чужие сайты). */
export function tgDeepLink(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !/^(www\.)?(t\.me|telegram\.me)$/.test(u.hostname)) return null;
    const m = /^\/([A-Za-z0-9_]{4,32})(?:\/([A-Za-z0-9_]{3,30}))?$/.exec(u.pathname);
    if (!m || (m[2] && /^(share|joinchat|addstickers|addemoji|proxy|nft)$/i.test(m[1]))) return null;
    const q = new URLSearchParams({ domain: m[1], ...(m[2] ? { appname: m[2] } : {}) });
    for (const k of ['start', 'startapp']) { const v = u.searchParams.get(k); if (v) q.set(k, v); }
    return 'tg://resolve?' + q.toString();
  } catch { return null; }
}

const TGPLUS_MS = 2500;

function plainOpen(url: string): void {
  try {
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  } catch { /* */ }
}

/** Страница t.me, если приложение не открылось: в новой вкладке, не пустил блокировщик — в этой же. */
function fallbackOpen(url: string): void {
  try { const w = window.open(url, '_blank'); if (w) { w.opener = null; return; } } catch { /* */ }
  try { window.location.assign(url); } catch { plainOpen(url); }
}

/** Вне Telegram: t.me-ссылку сначала пробуем открыть как приложение — из клика браузер это разрешает. */
function openExternal(url: string): void {
  const deep = tgDeepLink(url);
  if (!deep) { plainOpen(url); return; }
  let done = false;
  let tm = 0;
  const stop = (): void => {
    if (done) return;
    done = true;
    window.clearTimeout(tm);
    window.removeEventListener('pagehide', stop);
    window.removeEventListener('blur', stop);
    document.removeEventListener('visibilitychange', onVis);
  };
  const onVis = (): void => { if (document.visibilityState === 'hidden') stop(); };
  window.addEventListener('pagehide', stop);     // приложение открылось и вкладка ушла
  window.addEventListener('blur', stop);          // или браузер показал вопрос «Открыть в Telegram?»
  document.addEventListener('visibilitychange', onVis);
  tm = window.setTimeout(() => { stop(); fallbackOpen(url); }, TGPLUS_MS);
  window.location.href = deep;
}

export function openGameLink(url: string): void {
  try {
    const w = wa();
    if (w?.initData) {
      if (url.startsWith('https://t.me/') && w.openTelegramLink) { w.openTelegramLink(url); return; }
      if (w.openLink) { w.openLink(url); return; }
    }
  } catch { /* фолбэк ниже */ }
  openExternal(url);
}

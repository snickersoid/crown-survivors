// Точка входа Survivors-витрины (Олег 03.12.2026): только витрина наших приложений.
// Статическая витрина уже в index.html; ждём telegram-web-app.js (async, максимум 3 с) и подставляем данные.
// Игра боя (main.ts/game.ts, playcanvas) и синхронизация её профиля (profile-sync.ts) отключены и не собираются —
// как вернуть: HANDOFF.md, раздел 03.12.2026 (boot.ts.bak-entry2-20261203, index.html.bak-entry3-20261203).
import { startLobby, initUi, renderHeader, renderApps } from './lobby';
import { initL10n, revealL10n } from './l10n';

// Имя и фото — сразу из адреса (#tgWebAppData), не дожидаясь telegram-web-app.js.
try { renderHeader(); } catch { /* */ }
initUi();

function tgReady(ms = 3000): Promise<void> {
  if ((window as unknown as { Telegram?: { WebApp?: unknown } }).Telegram?.WebApp) return Promise.resolve();
  return new Promise((res) => {
    const s = document.getElementById('tg-js');
    const done = (): void => res();
    s?.addEventListener('load', done, { once: true });
    s?.addEventListener('error', done, { once: true });
    setTimeout(done, ms);
  });
}

// L10N-0412: словарь языка игрока; ждём не дольше 3 с, чтобы клики и рефералка не зависели от сети.
async function l10n(): Promise<void> {
  const job = initL10n().then((changed) => { if (changed) { renderHeader(); renderApps(); } }).catch(() => { /* */ });
  await Promise.race([job, new Promise<void>((res) => setTimeout(res, 3000))]);
}
const early = l10n().then(() => { revealL10n(); });

// после telegram-web-app.js язык уточняется (если в адресе не было #tgWebAppData)
void Promise.all([early, tgReady()]).then(l10n).finally(() => { revealL10n(); startLobby(); });

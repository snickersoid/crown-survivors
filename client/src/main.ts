import './polyfill'; // MUST be first — defines Buffer before @ton/core is evaluated.
import { Game } from './game';
import { initComingSoon } from './comingsoon';
import { buildGameLink, refCode, syncInviter, type GameKey } from './refs';
import { initProfileSkin } from './profile-skin';
import { initMyNft } from './my-nft';
import { showClosed } from './welcome';
// Олег 03.12.2026: встроенный Открытый мир отключён и не собирается в бандл (заглушки в kw-off.ts).
import { isKingdomAllowed, loadAccess, openKingdoms } from './kw-off';
import { constructorEnabled, openConstructor } from './hero-constructor';
import { applyFullscreenPref, setFullscreen } from './systems/fullscreen';
import { t , applyDom } from './i18n';

// Coming-soon phase: the game is closed. It boots as a self-playing background behind the splash.
// Must be set before `new Game()` (game.ts reads it in the constructor).
(window as unknown as { COMING_SOON?: boolean }).COMING_SOON = (((import.meta as any).env?.VITE_COMING_SOON) ?? 'true') !== 'false';

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  requestFullscreen?: () => void;
}

async function bootstrap(): Promise<void> {
  const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#0a1228');
      tg.setBackgroundColor?.('#0a1228');
      tg.enableClosingConfirmation?.();
      // Полноэкранный режим: на iPad — по умолчанию (сохраняем как предпочтение),
      // на остальных устройствах — по сохранённому выбору игрока (тумблер в настройках ⚙️).
      const _isIPad = /iPad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
      // Дрон 11.10: на всех телефонах (iPhone и Android, прод и стейдж) приложение открывается на весь экран —
      // один раз включаем за игрока (ключ surv:fs-phone-v1), дальше действует его выбор в настройках ⚙️.
      const _plat = String((tg as unknown as { platform?: string }).platform || '');
      const _isPhone = _plat === 'ios' || _plat === 'android' || /iPhone|iPod|Android/i.test(navigator.userAgent);
      const _iPhoneFs = _isPhone && (() => { try { return localStorage.getItem('surv:fs-phone-v1') === null; } catch { return false; } })();
      if (_iPhoneFs) { try { localStorage.setItem('surv:fs-phone-v1', '1'); } catch (e) { /* */ } }
      try { if (_iPhoneFs || (_isIPad && localStorage.getItem('surv:fullscreen') === null)) { setFullscreen(true); } else { applyFullscreenPref(); } } catch (e) { /* */ }
    } catch (err) {
      console.warn('[telegram] init partial:', err);
    }
  }

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('Canvas #game-canvas not found');

  // Ограничение доступа (стейдж): только разрешённые Telegram-id.
  const _allow = String(((import.meta as any).env?.VITE_ALLOWED_IDS) || '').split(',').map((x: string) => x.trim()).filter(Boolean);
  const _uid = String((tg as unknown as { initDataUnsafe?: { user?: { id?: number } } })?.initDataUnsafe?.user?.id || '');
  // ЗБТ: кроме разработчиков (список сборки) пускаем покупателей паков из списка на сервере.
  const _role = await loadAccess(_uid);
  if (_allow.length && !_allow.includes(_uid) && !_role.allowed) { try { showClosed(); } catch (e) { /* */ } return; }

  // Королевства — закрытый прототип: карточку-вход показываем allowlist (Олег + Заря) СРАЗУ,
  // до загрузки движка, чтобы медленный/падающий game.start() не прятал её. Сервер гейтит доступ.
  const revealKingdoms = (): void => {
    try {
      if (!isKingdomAllowed(_uid)) return;
      const kc = document.getElementById('mode-kingdoms');
      if (kc && kc.style.display === 'none') {
        kc.style.display = '';
        kc.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); openKingdoms(); });
      }
    } catch (e) { /* */ }
  };
  revealKingdoms();

  // Служебный вход в мир королевств для автопроверки со стороны сервера:
  // безголовый браузер не может кликнуть по карточке лобби (её DOM пересоздаётся),
  // а проверять сцену глазами надо. Только на стейдже, для allowlist.
  try {
    if (isKingdomAllowed(_uid)) (window as unknown as { __openKingdoms?: () => void }).__openKingdoms = () => openKingdoms();
  } catch (e) { /* */ }

  // Конструктор героя — карточка только на стейдже (задача Олега 2026-09-24).
  const revealConstructor = (): void => {
    try {
      if (!constructorEnabled()) return;
      const cc = document.getElementById('mode-constructor');
      if (cc && cc.style.display === 'none') {
        cc.style.display = '';
        cc.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); openConstructor(); });
      }
    } catch (e) { /* */ }
  };
  revealConstructor();

  // Олег 03.12.2026: наши игры и проекты — плитки #games-grid (index.html). Ссылки строит buildGameLink
  // с рефкой пригласителя игрока (иначе Олега) в момент нажатия. Прежние слоты mode-proj-* и ряд «Наши игры» убраны.
  // Открываем ЧУЖОГО бота из мини-аппа: openTelegramLink, иначе синтетический клик по ссылке
  // (window.open в webview Telegram блокируется и «ничего не происходит»).
  const openTgLink = (url: string): void => {
    const wa = (window as unknown as { Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } } }).Telegram?.WebApp;
    try {
      if (wa?.openTelegramLink) { wa.openTelegramLink(url); return; }
    } catch { /* падаем в фолбэк ниже */ }
    try {
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    } catch { /* */ }
  };
  const paintGameTiles = (): void => {
    const code = refCode();
    document.querySelectorAll<HTMLElement>('#games-grid .gg-tile[data-game]').forEach((el) => { el.dataset.gameUrl = buildGameLink(el.dataset.game as GameKey, code); });
  };
  const wireGameTiles = (): void => {
    try {
      document.querySelectorAll<HTMLElement>('#games-grid .gg-tile[data-game]').forEach((el) => {
        if (el.dataset.wired) return;
        el.dataset.wired = '1';
        el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openTgLink(buildGameLink(el.dataset.game as GameKey, refCode())); });
      });
      paintGameTiles();
    } catch (e) { /* */ }
  };
  wireGameTiles();
  void syncInviter().then(paintGameTiles).catch(() => { /* */ });
  try { initProfileSkin(); } catch (e) { console.warn('[profile-skin]', e); }
  try { initMyNft(); } catch (e) { console.warn('[my-nft]', e); }
  const game = new Game(canvas);
  // Дрон 03.10: ссылка нужна сразу — Открытый мир/конструктор из лобби ставят app игры на паузу через window.game,
  // а раньше она появлялась только после game.start() (т.е. после входа в бой) и пауза из лобби не срабатывала.
  (window as unknown as { game: Game }).game = game;
  // Приветственное окно убрано по задаче Олега: сразу показываем лобби с данными игрока и его балансом голды.
  await game.start();

  // Прячем прелоадер, когда мир загружен и игра стартовала.
  const pre = document.getElementById('preloader');
  if (pre) {
    pre.classList.add('hidden');
    setTimeout(() => pre.remove(), 600);
  }

  (window as unknown as { game: Game }).game = game;

  // Королевства — на случай если DOM лобби перерисовался за время загрузки движка: повторяем показ.
  revealKingdoms();
  revealConstructor();
  wireGameTiles();

  // Splash over the running game: logo, multilingual "coming soon", countdown, TON presale, referral.
  if ((window as unknown as { COMING_SOON?: boolean }).COMING_SOON) {
    try { const _bt = document.getElementById('build-tag'); if (_bt) _bt.style.display = 'none'; } catch { /* */ }
    try { initComingSoon(); } catch (err) { console.warn('[comingsoon] init failed:', err); }
  }
}

bootstrap().catch((err) => {
  console.error('[bootstrap] failed:', err);
  const pre = document.getElementById('preloader');
  const txt = pre?.querySelector('.pl-text');
  if (txt) txt.textContent = t('m.load-error');
  document.body.insertAdjacentHTML(
    'beforeend',
    `<pre style="position:fixed;top:50px;left:12px;right:12px;color:#f88;white-space:pre-wrap;z-index:99">${String(err?.stack ?? err)}</pre>`,
  );
});

// Перевод статической разметки лобби (см. data-i18n в index.html).
try { applyDom(); document.addEventListener('DOMContentLoaded', () => applyDom()); } catch { /* ignore */ }

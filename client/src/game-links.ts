/**
 * «Наши игры» на входном экране (Олег 20.11 → 03.12.2026): плитки всех игровых мини-приложений CROWN
 * в Telegram. Ссылки строит buildGameLink (refs.ts) с рефкой ПРИГЛАСИТЕЛЯ игрока, иначе — Олега.
 * Картинки public/assets/games/gl-*.jpg. Внутри Telegram — openTelegramLink, иначе обычная ссылка.
 */
import { currentLang } from './i18n';
import { buildGameLink, refCode, syncInviter, type GameKey } from './refs';

const GAMES: Array<[key: GameKey, name: string, img: string]> = [
  ['crownville', 'Crownville', 'gl-crownville.jpg'],
  ['lands', 'Новые Земли', 'gl-lands.jpg'],
  ['miner', 'Crown Miner', 'gl-miner.jpg'],
  ['basilisk', 'Basilisk', 'gl-basilisk.jpg'],
  ['cards', 'Crown Cards', 'gl-cards.jpg'],
  ['heart', 'Touch My Heart', 'gl-heart.jpg'],
];
const NAME_EN: Partial<Record<GameKey, string>> = { lands: 'New Lands' };

const OUR_GAMES: Record<string, string> = { en: 'Our games', ru: 'Наши игры', es: 'Nuestros juegos', pt: 'Nossos jogos', zh: '我们的游戏', ja: '私たちのゲーム', ko: '우리 게임', hi: 'हमारे गेम', id: 'Game kami', vi: 'Trò chơi của chúng tôi', ar: 'ألعابنا', tr: 'Oyunlarımız' };

const CSS = `.gl-row{display:flex;flex-direction:column;align-items:center;gap:6px;width:min(440px,94vw);margin:6px auto 4px;padding:8px 8px 9px;box-sizing:border-box;border-radius:14px;font-family:Philosopher,Georgia,serif;
background:linear-gradient(180deg,rgba(40,30,14,.72),rgba(16,12,6,.82));border:1px solid rgba(255,209,102,.45);box-shadow:0 8px 22px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,236,180,.12)}
.gl-row .gl-h{display:flex;align-items:center;gap:8px;font-family:Forum,Georgia,serif;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#ffd77a;text-shadow:0 1px 4px rgba(0,0,0,.8)}
.gl-row .gl-h::before,.gl-row .gl-h::after{content:'';width:34px;height:1px;background:linear-gradient(90deg,transparent,rgba(255,209,102,.8),transparent)}
.gl-row .gl-list{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;width:100%}
.gl-row .gl-it{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:5px 2px 6px;border-radius:11px;border:1px solid rgba(255,209,102,.28);background:radial-gradient(circle at 50% 30%,rgba(255,209,102,.14),rgba(0,0,0,.25));color:#f4e6c0;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.gl-row .gl-it img{width:46px;height:46px;border-radius:12px;object-fit:cover;border:2px solid rgba(255,209,102,.8);box-shadow:0 3px 10px rgba(0,0,0,.55);box-sizing:border-box;background:#1a1408}
.gl-row .gl-it:active{transform:scale(.95)}
.gl-row .gl-it span{font-size:10px;line-height:1.1;text-align:center;text-shadow:0 1px 3px rgba(0,0,0,.9);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:360px){.gl-row .gl-list{grid-template-columns:repeat(3,1fr)}}`;

// Чужого бота из мини-аппа открываем через openTelegramLink; вне Telegram — синтетический клик по ссылке
// (window.open в webview Telegram блокируется — см. openTgLink в main.ts).
export function openGameLink(url: string): void {
  const wa = (window as unknown as { Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void; initData?: string } } }).Telegram?.WebApp;
  try {
    if (wa?.openTelegramLink && wa.initData) { wa.openTelegramLink(url); return; }
  } catch { /* фолбэк ниже */ }
  try {
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  } catch { /* */ }
}

/** Вставляет раздел «Наши игры» в контейнер (один раз; повторный вызов только обновляет ссылки). */
export function mountGameLinks(host: HTMLElement | null): void {
  if (!host) return;
  const paint = (): void => {
    const code = refCode();
    document.querySelectorAll<HTMLElement>('.gl-row .gl-it').forEach((b) => { b.dataset.gameUrl = buildGameLink(b.dataset.game as GameKey, code); });
  };
  if (document.querySelector('.gl-row')) { paint(); return; }
  if (!document.getElementById('gl-row-css')) {
    const st = document.createElement('style'); st.id = 'gl-row-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  let lang = 'en';
  try { lang = String(currentLang() || 'en'); } catch { /* */ }
  const row = document.createElement('div');
  row.className = 'gl-row';
  const h = document.createElement('div'); h.className = 'gl-h'; h.textContent = OUR_GAMES[lang] || OUR_GAMES.en;
  const list = document.createElement('div'); list.className = 'gl-list';
  for (const [key, name, img] of GAMES) {
    const label = lang === 'ru' ? name : (NAME_EN[key] || name);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gl-it'; b.dataset.game = key; b.title = label;
    const im = document.createElement('img'); im.src = 'assets/games/' + img; im.alt = label; im.decoding = 'async';
    const s = document.createElement('span'); s.textContent = label;
    b.append(im, s);
    // Ссылку берём в момент нажатия: к этому времени сервер мог вернуть пригласителя.
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openGameLink(buildGameLink(key, refCode())); });
    list.appendChild(b);
  }
  row.append(h, list);
  host.appendChild(row);
  paint();
  void syncInviter().then(paint).catch(() => { /* */ });
}

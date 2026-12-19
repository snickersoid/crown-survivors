/**
 * Сквозная рефералка (Олег 03.12.2026): кто пригласил игрока в Survivors и ссылки на наши игры
 * с рефкой этого пригласителя. Пригласителя нет (или это сам игрок) — рефка Олега <ADMIN_TG_ID>.
 *
 * Где хранится пригласитель:
 *  - сервер: MemberRewards, таблица survivors_ref_overrides (tgid → ref_id). Пишет бот Survivors на /start ref<id>
 *    (bindRef → /api/survivors/ref-bind). Читаем эндпоинтом /api/survivors/ref/me (initData) — пока его нет,
 *    запрос молча падает и работает клиентская часть ниже;
 *  - клиент: start_param (ref<id> / ref_<id>), ?tgref=<id> из кнопки бота, затем localStorage
 *    'surv:ref:<мой id>' (по аккаунту: на одном телефоне бывает несколько Telegram-аккаунтов) и старый 'surv:ref'.
 */
import { appsData } from './apps';

export const OLEG_REF = '<ADMIN_TG_ID>';
/** Бот Survivors для своей реф-ссылки игрока и приглашений в комнату (оба бота отвечают на /start). */
export const SURV_BOT = 'CrownvilleSurvivorsBot';
const MR_API = 'https://memberrewards.pro';

export type GameKey = 'crownville' | 'lands' | 'miner' | 'basilisk' | 'cards' | 'heart' | 'survivors' | 'noobgems' | string;

/** Ссылка на приложение с реф-кодом: сначала шаблон из витрины (apps.json, {ref}), иначе встроенные форматы (сверены 03.12.2026). */
export function buildGameLink(game: GameKey, refCode: string): string {
  const id = /^\d{3,}$/.test(String(refCode || '')) ? String(refCode) : OLEG_REF;
  const app = appsData().apps.find((a) => a.id === game);
  if (app) return app.link.split('{ref}').join(id);
  switch (game) {
    case 'crownville': return `https://t.me/Crownvillebot?start=ref_${id}`;
    case 'lands': return `https://t.me/NewCrownLandsBot?start=ref_${id}`;
    case 'miner': return `https://t.me/CrownMinerBot?start=ref${id}`;
    case 'basilisk': return `https://t.me/BasiliskCrownvilleBot?start=ref_${id}`;
    case 'cards': return `https://t.me/CrownCards_game?startapp=r${id}`;
    case 'heart': return `https://t.me/touchmyheart_app?start=ref_${id}`;
    case 'survivors': return `https://t.me/${SURV_BOT}?start=ref${id}`;
    // NoobGems (наш NFT-маркет): ref_<код> бот только кладёт в localStorage и никуда не передаёт — рефки нет, просто ссылка.
    case 'noobgems': return 'https://t.me/noobgems_bot';
  }
  return `https://t.me/Crownvillebot?start=ref_${id}`;
}

/**
 * LONGPRESS-1208 (Дрон 08.12.2026): ссылка «открыть бота» для долгого нажатия на карточку — чат бота вместо приложения.
 * Явное поле bot в apps.json → оно; иначе link с ?start= (бот, засчитывается рефка); если link сразу в Mini App
 * (?startapp=, у Crown Cards) — тот же бот без параметров.
 */
export function botLink(game: GameKey, refCode: string): string {
  const link = buildGameLink(game, refCode);
  const app = appsData().apps.find((a) => a.id === game);
  if (app?.bot && /^https:\/\//.test(app.bot)) return app.bot.split('{ref}').join(/^\d{3,}$/.test(String(refCode || '')) ? String(refCode) : OLEG_REF);
  if (!app || !app.link.includes('startapp=')) return link;
  try { const u = new URL(link); u.search = ''; return u.toString(); } catch { return link; }
}

type TgWA = { initData?: string; initDataUnsafe?: { user?: { id?: number }; start_param?: string } };
const wa = (): TgWA | undefined => { try { return (window as unknown as { Telegram?: { WebApp?: TgWA } }).Telegram?.WebApp; } catch { return undefined; } };
export const myTgId = (): string => String(wa()?.initDataUnsafe?.user?.id || '');

const lsGet = (k: string): string => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* */ } };

/** Пригласитель из текущего входа: start_param ref<id> / ref_<id> или ?tgref=<id> (кнопка бота). */
function refFromLaunch(): string {
  const sp = String(wa()?.initDataUnsafe?.start_param || '');
  const m = /^ref_?(\d{3,})$/.exec(sp);
  if (m) return m[1];
  try { const q = new URLSearchParams(location.search).get('tgref') || ''; if (/^\d{3,}$/.test(q)) return q; } catch { /* */ }
  return '';
}

let cached: string | null = null;
/** Пригласитель игрока (TG id) или '' — синхронно, из входа и памяти устройства. */
export function inviterId(): string {
  if (cached !== null) return cached;
  const me = myTgId();
  const key = me ? `surv:ref:${me}` : '';
  let r = key ? lsGet(key) : '';            // первый пригласитель не перезаписывается
  const launch = refFromLaunch();
  if (!r && launch && launch !== me) { r = launch; if (key) lsSet(key, r); }
  if (!r) { const legacy = lsGet('surv:ref'); if (legacy && legacy !== me && /^\d{3,}$/.test(legacy)) r = legacy; }
  cached = r && r !== me ? r : '';
  return cached;
}

/** Реф-код для ссылок «Наших игр»: пригласитель игрока, иначе Олег. */
export function refCode(): string { return inviterId() || OLEG_REF; }

let serverAsk: Promise<string> | null = null;
/**
 * Спросить сервер (MemberRewards), кто пригласил игрока; заодно передать рефку из текущего входа
 * (если игрок пришёл по startapp-ссылке мимо бота). Сервер отвечает { ref } — он главнее памяти устройства.
 */
export function syncInviter(): Promise<string> {
  if (serverAsk) return serverAsk;
  serverAsk = (async () => {
    const initData = String(wa()?.initData || '');
    const me = myTgId();
    if (!initData || !me) return inviterId();
    const ctl = new AbortController();
    const tm = window.setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(`${MR_API}/api/survivors/ref/me`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ initData, ref: refFromLaunch() || inviterId() || '' }),
      });
      if (!r.ok) return inviterId();
      const d = await r.json() as { ref?: string | null };
      const srv = String(d?.ref || '');
      if (/^\d{3,}$/.test(srv) && srv !== me) { cached = srv; lsSet(`surv:ref:${me}`, srv); }
    } catch { /* эндпоинта ещё нет / сеть — остаёмся на клиентской рефке */ } finally { clearTimeout(tm); }
    return inviterId();
  })();
  return serverAsk;
}

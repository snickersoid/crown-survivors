/**
 * Витрина приложений Survivors (Олег 03.12.2026): список плиток — ДАННЫЕ, а не код.
 * Источник: public/apps.json (рядом с index.html; статические плитки в index.html собирает make_index.py).
 * Если файл не загрузился — запасной список ниже (тот же состав).
 * Поля: id, name, desc (подпись в одну строку), icon, link — шаблон, {ref} = TG id пригласителя (иначе <ADMIN_TG_ID>),
 * category — 'ours' | 'partners', featured — большая карточка «Начни здесь» (tag — надпись на ней), order, hidden.
 * bot — необязательно: ссылка «открыть бота» для долгого нажатия на карточку (Дрон 08.12.2026); нет — её строит botLink (refs.ts).
 */
export type AppItem = { id: string; name: string; desc?: string; icon: string; poster?: string; kind?: string; link: string; direct?: string; bot?: string; category: 'ours' | 'partners' | string; featured?: boolean; tag?: string; points?: string[]; order?: number; hidden?: boolean };
export type AppsData = { sections: Array<{ id: string; title: string }>; apps: AppItem[] };

export const DEFAULT_APPS: AppsData = {
  sections: [{ id: 'ours', title: 'Наши проекты' }, { id: 'partners', title: 'Партнёры' }],
  apps: [
    { id: 'basilisk', name: 'Basilisk', desc: 'Выращивай василисков, собирай драгоценные яйца и забирай награды в CROWN.', icon: 'assets/apps/basilisk.webp', poster: 'assets/v5/p-basilisk', link: 'https://t.me/BasiliskCrownvilleBot?start=ref_{ref}', category: 'ours', featured: true, tag: 'Начни здесь', points: ['Играй прямо в Telegram', 'Яйца, дробилка и рынок', 'Награды в токене CROWN'] },
    { id: 'crownville', name: 'Crownville', desc: 'Строй королевство и веди армию', icon: 'assets/apps/crownville.webp', poster: 'assets/v5/p-crownville', kind: 'Игра', link: 'https://t.me/Crownvillebot?start=ref_{ref}', category: 'ours' },
    { id: 'lands', name: 'Новые Земли', desc: 'Открытый мир для исследований', icon: 'assets/apps/lands.webp', poster: 'assets/v5/p-lands', kind: 'Игра', link: 'https://t.me/NewCrownLandsBot?start=ref_{ref}', category: 'ours' },
    { id: 'vidik', name: 'CROWN Видик', desc: 'ИИ‑кино в Telegram: фильмы и сериалы', icon: 'assets/v5/p-vidik-640.webp', poster: 'assets/v5/p-vidik', kind: 'Скоро', link: 'https://t.me/CrownVideoAI_Bot?start=r{ref}', category: 'ours' },
    { id: 'miner', name: 'Crown Miner', desc: 'Майнинг токена CROWN', icon: 'assets/apps/miner.webp', poster: 'assets/v5/p-miner', kind: 'Майнинг', link: 'https://t.me/CrownMinerBot?start=ref{ref}', category: 'ours' },
    { id: 'cards', name: 'Crown Cards', desc: 'Карточные дуэли и NFT‑колода', icon: 'assets/apps/cards.webp', poster: 'assets/v5/p-cards', kind: 'Игра', link: 'https://t.me/CrownCards_game?startapp=r{ref}', category: 'ours' },
    { id: 'heart', name: 'Touch My Heart', desc: 'Открытки и подарки близким', icon: 'assets/apps/heart.webp', poster: 'assets/v5/p-heart', kind: 'Сервис', link: 'https://t.me/touchmyheart_app?start=ref_{ref}', category: 'ours' },
    { id: 'noobgems', name: 'NoobGems', desc: 'NFT‑маркет экосистемы', icon: 'assets/apps/noobgems.webp', poster: 'assets/v5/p-noobgems', kind: 'Маркет', link: 'https://t.me/noobgems_bot', category: 'ours' },
    { id: 'memberrewards', name: 'MemberRewards', desc: 'Задания в Telegram с наградами в TON', icon: 'assets/v5/p-memberrewards-640.webp', poster: 'assets/v5/p-memberrewards', kind: 'Сервис', link: 'https://t.me/MemberRewardsBot?start=ref_6ic581_mr0jup38', category: 'ours' },
  ],
};

let current: AppsData = DEFAULT_APPS;
export const appsData = (): AppsData => current;

/** Подтянуть public/apps.json (без кеша, таймаут 3 с). Битый/пустой файл — остаётся запасной список. */
export async function loadApps(): Promise<AppsData> {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 3000);
  try {
    const r = await fetch(new URL('apps.json', document.baseURI).href, { cache: 'no-cache', signal: ac.signal });
    if (r.ok) {
      const d = await r.json() as Partial<AppsData>;
      const apps = Array.isArray(d.apps) ? d.apps.filter((a) => a && a.id && a.name && a.link && /^https:\/\//.test(String(a.link))) : [];
      if (apps.length) current = { sections: Array.isArray(d.sections) && d.sections.length ? d.sections : DEFAULT_APPS.sections, apps };
    }
  } catch { /* остаёмся на запасном списке */ } finally { clearTimeout(tm); }
  return current;
}

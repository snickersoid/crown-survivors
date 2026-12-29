/**
 * Витрина приложений Survivors (Олег 03.12.2026): список плиток — ДАННЫЕ, а не код.
 * Источник: public/apps.json (рядом с index.html; статические плитки в index.html собирает make_index.py).
 * Если файл не загрузился — запасной список ниже (тот же состав).
 * Поля: id, name, desc (подпись в одну строку), icon, link — шаблон, {ref} = TG id пригласителя (иначе <ADMIN_TG_ID>),
 * category — 'ours' | 'partners', featured — большая карточка «Начни здесь» (tag — надпись на ней), order, hidden.
 * bot — необязательно: ссылка «открыть бота» для долгого нажатия на карточку (Дрон 08.12.2026); нет — её строит botLink (refs.ts).
 */
export type AppItem = { id: string; name: string; desc?: string; icon: string; poster?: string; kind?: string; group?: 'games' | 'video' | 'serv' | string; long?: string; shots?: string[]; cover?: string; isNew?: boolean; link: string; direct?: string; bot?: string; category: 'ours' | 'partners' | string; featured?: boolean; tag?: string; points?: string[]; order?: number; hidden?: boolean };
export type AppsData = { sections: Array<{ id: string; title: string }>; apps: AppItem[] };

export const DEFAULT_APPS: AppsData = {
  sections: [{ id: 'ours', title: 'Наши проекты' }, { id: 'partners', title: 'Партнёры' }],
  apps: [
    {"id":"rubezh","group":"games","kind":"Игра","name":"Рубеж","desc":"Строй заставу и держи оборону","long":"Веди лорда одним пальцем, собирай монеты и ставь башни: каждый вечер на заставу идут враги. Зима открыта всем, другие миры открывает NFT-скин из Кроунвиля.","icon":"assets/hub/rubezh-1-480.webp","shots":["assets/hub/rubezh-1","assets/hub/rubezh-2","assets/hub/rubezh-3"],"link":"https://t.me/CrownRubezhBot?start=r_{ref}","category":"ours","cover":"assets/hub/cv-rubezh","isNew":true,"direct":"https://t.me/CrownRubezhBot?startapp=r_{ref}"},
    {"id":"obradovali","group":"video","kind":"Видео","name":"Обрадовали","desc":"Видеопоздравления для близких","long":"Напишите, кого поздравить и что сказать. Дед Мороз, кот или снеговик произнесёт это на видео. Кадр и слова можно посмотреть бесплатно.","icon":"assets/hub/obradovali-1-480.webp","shots":["assets/hub/obradovali-1","assets/hub/obradovali-2"],"link":"https://t.me/ObradovaliBot","category":"ours","isNew":true},
    {"id":"crownville","group":"games","kind":"Игра","name":"Crownville","desc":"Строй королевство и веди армию","long":"Развивай город, торгуй на рынке, собирай армию и сражайся за долину. Облик города меняют скины.","icon":"assets/hub/crownville-1-480.webp","shots":["assets/hub/crownville-1","assets/hub/crownville-2"],"link":"https://t.me/Crownvillebot?start=ref_{ref}","category":"ours","cover":"assets/hub/cv-crownville","direct":"https://t.me/Crownvillebot?startapp=ref_{ref}"},
    {"id":"lands","group":"games","kind":"Игра","name":"Новые Земли","desc":"Открытый мир для исследований","long":"Открытый 3D-мир прямо в Telegram: исследуй материки, строй дом на своей земле, охоться и сражайся с боссами.","icon":"assets/hub/lands-1-480.webp","shots":["assets/hub/lands-1","assets/hub/lands-2","assets/hub/lands-3"],"link":"https://t.me/NewCrownLandsBot?start=ref_{ref}","category":"ours","cover":"assets/hub/cv-lands","direct":"https://t.me/NewCrownLandsBot?startapp=ref_{ref}"},
    {"id":"vidik","group":"video","kind":"Видео","name":"CROWN Видик","desc":"ИИ‑кино в Telegram: фильмы и сериалы","long":"Смотри ИИ-фильмы и сериалы, слушай «Радиолу» и выкладывай свои ролики.","icon":"assets/hub/vidik-1-480.webp","shots":["assets/hub/vidik-1","assets/hub/vidik-2"],"link":"https://t.me/CrownVideoAI_Bot?start=r{ref}","category":"ours","cover":"assets/hub/cv-vidik","direct":"https://t.me/CrownVideoAI_Bot/vidik"},
    {"id":"basilisk","group":"games","kind":"Игра","name":"Basilisk","desc":"Расти василисков и собирай яйца","long":"Корми василисков, собирай яйца в гнезде, играй в дробилку и торгуй на рынке.","icon":"assets/hub/basilisk-1-480.webp","shots":["assets/hub/basilisk-1","assets/hub/basilisk-2"],"link":"https://t.me/BasiliskCrownvilleBot?start=ref_{ref}","category":"ours","cover":"assets/hub/cv-basilisk","direct":"https://t.me/BasiliskCrownvilleBot?startapp=ref_{ref}"},
    {"id":"cards","group":"games","kind":"Игра","name":"Crown Cards","desc":"Карточные дуэли и NFT‑колода","long":"Герои Кроунвиля против Орды Сурмага. Собери колоду и выиграй два раунда из трёх.","icon":"assets/hub/cards-1-480.webp","shots":["assets/hub/cards-1","assets/hub/cards-2","assets/hub/cards-3"],"link":"https://t.me/CrownCards_game?startapp=r{ref}","category":"ours","cover":"assets/hub/cv-cards"},
    {"id":"heart","group":"serv","kind":"Сервис","name":"Touch My Heart","desc":"Открытки и подарки близким","long":"Рисуй пальцем на экране, и близкий человек сразу увидит это у себя. Ещё есть чат, открытки и сердцебиение.","icon":"assets/hub/heart-1-480.webp","shots":["assets/hub/heart-1","assets/hub/heart-2"],"link":"https://t.me/touchmyheart_app?start=ref_{ref}","category":"ours","cover":"assets/hub/cv-heart","direct":"https://t.me/touchmyheart_app?startapp=ref_{ref}"},
    {"id":"noobgems","group":"serv","kind":"Маркет","name":"NoobGems","desc":"NFT‑маркет экосистемы","long":"Покупай и продавай NFT и подарки Telegram или собери свою коллекцию из одной идеи.","icon":"assets/hub/noobgems-1-480.webp","shots":["assets/hub/noobgems-1"],"link":"https://t.me/noobgems_bot","category":"ours","cover":"assets/hub/cv-noobgems","direct":"https://t.me/noobgems_bot?startapp"},
    {"id":"memberrewards","group":"serv","kind":"Сервис","name":"MemberRewards","desc":"Задания в Telegram с наградами в TON","long":"Выполняй простые задания в Telegram и получай награды в TON.","icon":"assets/hub/memberrewards-1-480.webp","shots":["assets/hub/memberrewards-1"],"link":"https://t.me/MemberRewardsBot?start=ref_6ic581_mr0jup38","category":"ours","cover":"assets/hub/cv-memberrewards","direct":"https://t.me/MemberRewardsBot?startapp"},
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

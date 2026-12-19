// Королевства — ОТКРЫТЫЙ 3D-МИР (задача Олега: «хочу открытый 3D мир, а не 2D-карту»).
// Ходишь рыцарем-лордом по земле от третьего лица, подходишь к территориям (замки,
// ничейные земли, чужие владения) и действуешь. Рендер — kingdom-world.ts (свой холст,
// движок игры game.ts не тронут). Состояние/действия — тот же mp-сервер (kingdoms).
// Валюта — «золото королевства», отдельная от реальной CS-голды/TON.

import { thumbUrl } from './build-thumb';
import { DK_ITEMS, dkLabel, isDk } from './environment/dungeon-kit';
import { KingdomWorld, DOME_PROJECTS, PET_CARRY_PER_LVL, petGatherBonus, setHydraCount, DOMES_FREE_TEST, type WorldState, type KwHero, type RemoteDome, type LordCtx, type HorseCmd, type PvpHitIn, type CorpseResp, type KwGearInfo, type EstRemoteRec, type NlBuildRec, type VesselType } from './kingdom-world';
import { PLACEABLE_MODEL_KEYS } from './assets/models';
import { SCENERY_KEYS } from './assets/scenery-store';
import { HEX_ITEMS, hexItem, type HexCat } from './assets/hex-store';
import type { Parcel, LandOwner, LandRes } from './environment/land-parcels';
import { t } from './i18n';
import { WEAPONS, ARMORS, SKINS, PET_SKINS, WPN_MOVED, noShieldWeapon, twoHandSwordWeapon, kingLocked, relicItems, zbtItems } from './weapons';
import { getQuality, setQuality, ULTRA_OK, type QualityLevel } from './environment/quality';
import { NewLands } from './new-lands';
import { SCROLL_IMG, scrollIco } from './scroll-icon';
import { SKILL_RANK_COLOR } from './skill-rank';

// Палитра «Модели» — только на СТЕЙДЖЕ (свой mp-путь /mps/). На проде скрыта.
const IS_STAGE = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/mps/';

// Build-маркер: меняет контент бандла → новый hash файла → Telegram-вебвью подтягивает
// свежий клиент (страховка от залипшего кэша со старой localStorage-версией куполов).
const KG_BUILD = '2026-09-24-hexagon-pack';
if (IS_STAGE) console.log('[kingdoms] build', KG_BUILD);

// Читаемые названия для части ключей; для остальных — сам ключ (песочница для владельцев).
const MODEL_LABELS: Record<string, string> = {
  'player': 'Игрок', 'enemy-regular': 'Враг', 'enemy-scout': 'Разведчик', 'enemy-brute': 'Громила',
  'knight': 'Рыцарь', 'hero-knight': 'Герой-рыцарь',
  'char-barbarian': 'Варвар', 'char-mage': 'Маг', 'char-rogue': 'Разбойник',
  'adv-knight': 'Рыцарь+', 'adv-barbarian': 'Варвар+', 'adv-rogue': 'Разбойник+', 'adv-mage': 'Маг+', 'adv-ranger': 'Лучник+',
  'skel-minion': 'Скелет-миньон', 'skel-warrior': 'Скелет-воин', 'skel-rogue': 'Скелет-вор', 'skel-mage': 'Скелет-маг', 'skel-golem': 'Скелет-голем',
  'skel2-warrior': 'Скелет-воин 2', 'skel2-mage': 'Скелет-маг 2', 'skel2-minion': 'Скелет-миньон 2', 'skel-bot': 'Скелет-боец (бот)', 'necromancer': 'Некромант',
  'boss-sovereign': 'Босс Суверен', 'boss-dragon': 'Дракон', 'cave-lair': 'Логово', 'frost-guardian': 'Ледяной страж',
  'forest-warden': 'Страж леса', 'forest-warden-anim': 'Страж леса (аним)', 'walker': 'Ходок',
  'chest-gold': 'Сундук золотой', 'chest-brown': 'Сундук', 'barrel-large': 'Бочка бол.', 'barrel-small': 'Бочка мал.',
  'crate-large': 'Ящик бол.', 'crate-small': 'Ящик мал.', 'crates-stacked': 'Ящики', 'pillar': 'Колонна', 'pillar-dec': 'Колонна декор',
  'rocks-dec': 'Камни', 'coin-stack-l': 'Монеты бол.', 'coin-stack-m': 'Монеты',
  'sword': 'Меч', 'bow': 'Лук', 'axe': 'Топор', 'staff': 'Посох', 'sword2h': 'Двуручный меч', 'sword-steel': 'Стальной меч', 'sword-1h': 'Одноручный меч', 'shield': 'Щит',
  'axe2h': 'Секира', 'crossbow': 'Арбалет', 'dagger': 'Кинжал', 'wand': 'Жезл', 'spellbook': 'Книга', 'staff2': 'Посох 2',
};
const SCENERY_LABELS: Record<string, string> = {
  'bld_castle': 'Замок', 'bld_tower': 'Башня', 'bld_barracks': 'Казарма', 'bld_house': 'Дом', 'bld_well': 'Колодец',
  'bld_wall': 'Стена', 'bld_market': 'Рынок', 'bld_mill': 'Мельница', 'bld_archery': 'Тир', 'bld_lumber': 'Кузня/лесопилка',
  'nat_tree1': 'Дерево 1', 'nat_tree2': 'Дерево 2', 'nat_tree3': 'Дерево 3', 'nat_tree5': 'Дерево 5', 'nat_tree6': 'Дерево 6', 'nat_tree7': 'Дерево 7',
  'nat_bare1': 'Сухое дерево 1', 'nat_bare2': 'Сухое дерево 2',
  'nat_rock1': 'Скала 1', 'nat_rock3': 'Скала 3', 'nat_rock5': 'Скала 5', 'nat_rock6': 'Скала 6',
  'nat_bush1': 'Куст 1', 'nat_bush2': 'Куст 2', 'nat_bush3': 'Куст 3', 'nat_bush4': 'Куст 4',
  'nat_grass1': 'Трава 1', 'nat_grass2': 'Трава 2',
};
function modelLabel(k: string): string { return MODEL_LABELS[k] || k; }
function sceneryLabel(k: string): string { return SCENERY_LABELS[k] || k; }

// Стимпанк-индустриальный набор (задача Олега): собирается из примитивов в kingdom-world.ts,
// GLB не нужен. Категории повторяют «Меню моделей» индустриально-революционного сеттинга.
const INDUSTRIAL: { title: string; items: { key: string; label: string }[] }[] = [
  { title: '⚙️ Паровые машины', items: [
    { key: 'ind_boiler', label: 'Паровой котёл' },
    { key: 'ind_engine', label: 'Паровая машина' },
  ] },
  { title: '🛞 Шестерённые механизмы', items: [
    { key: 'ind_gearbox', label: 'Шестерёнчатый короб' },
    { key: 'ind_geartower', label: 'Башня шестерён' },
  ] },
  { title: '🏭 Заводские блоки', items: [
    { key: 'ind_factory', label: 'Заводской цех' },
    { key: 'ind_chimney', label: 'Дымовая башня' },
  ] },
  { title: '🌉 Стальные конструкции', items: [
    { key: 'ind_bridge', label: 'Стальной мост' },
    { key: 'ind_pylon', label: 'Стальная опора' },
  ] },
  { title: '🎈 Дирижабельные модули', items: [
    { key: 'ind_airship', label: 'Дирижабль' },
    { key: 'ind_dock', label: 'Причальная станция' },
  ] },
  { title: '🔩 Индустриальный декор', items: [
    { key: 'ind_pipes', label: 'Медные трубы' },
    { key: 'ind_lantern', label: 'Газовый фонарь' },
    { key: 'ind_gauge', label: 'Манометр-стойка' },
    { key: 'ind_flag', label: 'Флаг' },
  ] },
];

// Оружие вынесено в отдельный раздел «Орудия» (задача Олега) — здесь только список ключей.
const WEAPON_KEYS = ['sword', 'bow', 'axe', 'staff', 'sword2h', 'sword-steel', 'sword-1h', 'shield', 'axe2h', 'crossbow', 'dagger', 'wand', 'spellbook', 'staff2'];
// Катапульты (осадные орудия) — собираются из примитивов в kingdom-world.ts (buildIndustrial), GLB не нужен.
const SIEGE_LABELS: Record<string, string> = { 'wpn_catapult': 'Катапульта', 'wpn_trebuchet': 'Тяжёлая катапульта' };

// Группировка каталога МОДЕЛЕЙ для палитры (оружие исключено — оно в разделе «Орудия»).
interface CatItem { kind: 'model' | 'scenery' | 'industrial' | 'hex'; key: string; label: string; }

// Библиотека KayKit Medieval Hexagon (загружена вместо старых декораций на стейдже).
const HEX_CATS: { cat: HexCat; title: string }[] = [
  { cat: 'tiles', title: '🗺️ Тайлы' },
  { cat: 'buildings', title: '🏰 Здания' },
  { cat: 'structures', title: '🧱 Стены и мосты' },
  { cat: 'nature', title: '🌳 Природа' },
  { cat: 'props', title: '📦 Предметы' },
];
function hexGroups(): { title: string; items: CatItem[] }[] {
  return HEX_CATS.map((g) => ({
    title: g.title,
    items: HEX_ITEMS.filter((it) => it.cat === g.cat).map((it): CatItem => ({ kind: 'hex', key: it.key, label: it.label })),
  })).filter((g) => g.items.length);
}

void hexGroups;   // пак KayKit Hexagon из раздела «Модели» убран (Олег 02.10), функция оставлена на случай возврата
const MESHY_CHARS = ['boss-sovereign', 'boss-dragon', 'frost-guardian', 'forest-warden', 'skel-bot'];
function buildCatalog(): { title: string; items: CatItem[] }[] {
  const isChar = (k: string) => /^(player|enemy|knight|hero-knight|char-|adv-|skel|necromancer|boss-|cave-lair|frost-guardian|forest-warden|walker)/.test(k);
  const isWeapon = (k: string) => WEAPON_KEYS.includes(k);
  const chars = PLACEABLE_MODEL_KEYS.filter(isChar).map((k): CatItem => ({ kind: 'model', key: k, label: modelLabel(k) }));
  const props = PLACEABLE_MODEL_KEYS.filter((k) => !isChar(k) && !isWeapon(k)).map((k): CatItem => ({ kind: 'model', key: k, label: modelLabel(k) }));
  const buildings = SCENERY_KEYS.filter((k) => k.startsWith('bld_')).map((k): CatItem => ({ kind: 'scenery', key: k, label: sceneryLabel(k) }));
  const nature = SCENERY_KEYS.filter((k) => k.startsWith('nat_')).map((k): CatItem => ({ kind: 'scenery', key: k, label: sceneryLabel(k) }));
  const accents = SCENERY_KEYS.filter((k) => !k.startsWith('bld_') && !k.startsWith('nat_')).map((k): CatItem => ({ kind: 'scenery', key: k, label: sceneryLabel(k) }));
  const industrial = INDUSTRIAL.map((g) => ({
    title: g.title,
    items: g.items.map((it): CatItem => ({ kind: 'industrial', key: it.key, label: it.label })),
  }));
  // Стейдж (задача Олега): раздел «Модели» = пак KayKit Medieval Hexagon вместо старых
  // декораций. Персонажи оставлены (в паке их нет), индустриальный набор — отдельный.
  if (IS_STAGE) {
    return [
      // Дом героя с кроватью — отдельная модель (Олег 28.09), больше не часть проектов замков.
      { title: t('k.home-group'), items: [{ kind: 'industrial', key: 'hero_home', label: t('k.home') } as CatItem,
        { kind: 'industrial', key: 'house_1', label: t('k.house-1') } as CatItem,
        { kind: 'industrial', key: 'house_2', label: t('k.house-2') } as CatItem,
        { kind: 'industrial', key: 'house_3', label: t('k.house-3') } as CatItem,
        // Олег 05.10: house_5 (Фахверковый) — на самом деле 4 ур. (опечатка при отправке); ключ прежний, чтобы не сломать уже стоящие.
        { kind: 'industrial', key: 'house_5', label: t('k.house-5') } as CatItem,
        { kind: 'industrial', key: 'house_5b', label: t('k.house-5b') } as CatItem] },
      // Ратуши 1-3 ур. (Олег 28.09): модели Meshy, дверь открывается при подходе, внутри средневековый зал.
      { title: t('k.townhall-group'), items: [1, 2, 3, 4, 5, 6].map((n) => ({ kind: 'industrial', key: 'townhall_' + n, label: t('k.townhall-' + n) } as CatItem)) },
      // Олег 07.10: Замок 3 ур. — Meshy «Blue Lion Keep», ворота открываются, внутри донжон в 3 этажа.
      { title: t('k.castle-group'), items: [{ kind: 'industrial', key: 'fort_1', label: t('k.fort-1') } as CatItem, { kind: 'industrial', key: 'castle_2', label: t('k.castle-2') } as CatItem, { kind: 'industrial', key: 'castle_3', label: t('k.castle-3') } as CatItem] },
      // Олег 30.09: мельница Meshy «Whisperwind Mill» (zmzgph) с вращающимися лопастями.
      // Олег 01.10: мельницы 1-6 ур. (1 = прежняя «Whisperwind Mill»).
      { title: t('k.mill-group'), items: [{ kind: 'industrial', key: 'meshy_mill', label: t('k.mill') } as CatItem,
        ...[2, 3, 4, 5, 6].map((n) => ({ kind: 'industrial', key: 'meshy_mill_' + n, label: t('k.mill-' + n) } as CatItem))] },
      // Олег 05.10: лесопилка 1 ур. — Meshy «Thatchbrook Mill» (piKGzZ).
      // Олег 05.10: лесопилка 2 ур. — Meshy «Whispering Timber Mill» (LEBTSJ), водяное колесо крутится.
      { title: t('k.sawmill-group'), items: [{ kind: 'industrial', key: 'sawmill_1', label: t('k.sawmill-1') } as CatItem,
        { kind: 'industrial', key: 'sawmill_2', label: t('k.sawmill-2') } as CatItem,
        { kind: 'industrial', key: 'sawmill_3', label: t('k.sawmill-3') } as CatItem,
        { kind: 'industrial', key: 'sawmill_4', label: t('k.sawmill-4') } as CatItem,
        { kind: 'industrial', key: 'sawmill_5', label: t('k.sawmill-5') } as CatItem,
        { kind: 'industrial', key: 'sawmill_6', label: t('k.sawmill-6') } as CatItem] },
      // Олег 05.10: шахта 1 ур. — Meshy «Timberforge Cottage» (FFdymS).
      { title: t('k.mine-group'), items: [{ kind: 'industrial', key: 'mine_1', label: t('k.mine-1') } as CatItem, { kind: 'industrial', key: 'mine_2', label: t('k.mine-2') } as CatItem, { kind: 'industrial', key: 'mine_3', label: t('k.mine-3') } as CatItem, { kind: 'industrial', key: 'mine_4', label: t('k.mine-4') } as CatItem, { kind: 'industrial', key: 'mine_5', label: t('k.mine-5') } as CatItem, { kind: 'industrial', key: 'mine_6', label: t('k.mine-6') } as CatItem] },
      // Олег 07.10: огород (диорама еды Острова Нубов), амбар (Meshy 34UWvt) и хлев (Meshy yfazTj «Storage Barn»).
      { title: t('k.farm-group'), items: [{ kind: 'industrial', key: 'garden_1', label: t('k.garden-1') } as CatItem, { kind: 'industrial', key: 'granary_1', label: t('k.granary-1') } as CatItem, { kind: 'industrial', key: 'barn_1', label: t('k.barn-1') } as CatItem] },
      { title: t('k.shipyard-group'), items: [{ kind: 'industrial', key: 'shipyard_1', label: t('k.shipyard-1') } as CatItem, { kind: 'industrial', key: 'shipyard_2', label: t('k.shipyard-2') } as CatItem, { kind: 'industrial', key: 'shipyard_3', label: t('k.shipyard-3') } as CatItem, { kind: 'industrial', key: 'shipyard_4', label: t('k.shipyard-4') } as CatItem, { kind: 'industrial', key: 'shipyard_5', label: t('k.shipyard-5') } as CatItem] },
      { title: t('k.vessel-group'), items: (['boat', 'longboat', 'cog', 'carrack', 'caravel'] as const).map((v) => ({ kind: 'industrial', key: 'vessel_' + v, label: t('k.vessel-' + v) } as CatItem)) },
      // Олег 12.10: набор подземелья Meshy HpoA2z, разобранный на отдельные предметы (факелы, бочки, стены, арки…).
      { title: t('k.dk-group'), items: DK_ITEMS.map((d) => ({ kind: 'industrial', key: d.key, label: dkLabel(d.key, t) } as CatItem)) },
      // Олег 02.10: всё из паков (KayKit Hexagon, пак-персонажи, примитивы) убрано — только модели Meshy.
      { title: '🧙 Персонажи', items: chars.filter((c) => MESHY_CHARS.includes(c.key)) },
    ].filter((g) => g.items.length);
  }
  return [
    ...industrial,
    { title: '🏰 Здания', items: buildings },
    { title: '🌳 Природа', items: nature },
    { title: '🌸 Декор', items: accents },
    { title: '🧙 Персонажи', items: chars },
    { title: '📦 Предметы', items: props },
  ].filter((g) => g.items.length);
}

// Каталог раздела «Орудия»: катапульты (из примитивов) + всё оружие (перенесено из «Моделей»).
function buildWeaponsCatalog(): { title: string; items: CatItem[] }[] {
  const catapults = Object.keys(SIEGE_LABELS).map((k): CatItem => ({ kind: 'industrial', key: k, label: SIEGE_LABELS[k]! }));
  const weapons = WEAPON_KEYS.map((k): CatItem => ({ kind: 'model', key: k, label: modelLabel(k) }));
  return [
    { title: '💥 Катапульты', items: catapults },
    { title: '⚔️ Оружие', items: weapons },
  ].filter((g) => g.items.length);
}

// Кому показываем вход (клиентский гейт-«витрина»; сервер гейтит авторитетно).
// Заря — добавить её Telegram-id вторым элементом, когда будет известен.
// Олег 13.10 (2): «хочу играть ровно как люди на ЗБТ, с таким же меню» — убран из разработчиков, входит как покупатель пака «Король»
// (zbt-players.json). Вернуть инструменты: снова добавить '<ADMIN_TG_ID>' сюда, в ISLE_TESTERS / ISLE_DECOR / DEV_TP (kingdom-world.ts),
// в constructorEnabled (hero-constructor.ts) и в KG_ALLOW (mp-server/server.mjs).
// Владелец 13.10: «хочу начать как все игроки» — тоже убран из разработчиков, входит как покупатель пака «Основатель».
// Вернуть инструменты: добавить '<ADMIN_TG_ID>' сюда, в ISLE_TESTERS / DEV_TP (kingdom-world.ts), constructorEnabled (hero-constructor.ts), KG_ALLOW (mp-server/server.mjs).
export const KINGDOM_IDS: string[] = ['446223925'];
// Олег 03.10: открытый мир / «Новые Земли» на проде скрыты полностью — видно только на стейдже.
// ЗБТ (Олег 13.10): разработчики — KINGDOM_IDS (им всё, как раньше). Игроки ЗБТ — покупатели паков, список на сервере
// (/kingdoms/access, файл mp-data/zbt-players.json): они только играют — без «Моделей», без бесплатной оружейной,
// без кнопок разработчика. Сервер гейтит сам. Оттуда же приходит купленный пак (старший, паки не складываются).
let zbtRole: { allowed: boolean; dev: boolean } = { allowed: false, dev: false };
export async function loadAccess(uid: string): Promise<{ allowed: boolean; dev: boolean }> {
  const dev = !!uid && KINGDOM_IDS.includes(String(uid));
  zbtRole = { allowed: dev, dev };
  if (!IS_STAGE || !uid) return zbtRole;
  try {
    const r = await fetch(`${apiHost()}/kingdoms/access?id=${encodeURIComponent(uid)}`, { cache: 'no-store' });
    const d = await r.json();
    zbtRole = { allowed: dev || !!(d && d.allowed), dev };
    (window as unknown as { __zbtPack?: string | null }).__zbtPack = d && typeof d.pack === 'string' ? d.pack : null;
    (window as unknown as { __zbtRelic?: string[] }).__zbtRelic = d && Array.isArray(d.relic) ? d.relic.map(String) : [];   // реликтовые NFT Crownville 1.0: 'sword' / 'shield'
  } catch { /* сервер недоступен — у игрока доступа нет, пак с сервера не приходит */ }
  return zbtRole;
}
/** Разработчик (владелец, Олег, Дрон): только им инструменты и бесплатное. */
export function isDevUser(): boolean { return IS_STAGE && KINGDOM_IDS.includes(tgUser().id); }
export function isKingdomAllowed(uid: string | number | undefined | null): boolean {
  return IS_STAGE && !!uid && (KINGDOM_IDS.includes(String(uid)) || (zbtRole.allowed && String(uid) === tgUser().id));
}

type State = WorldState & {
  costs: { claim: number; build: number; raid: number; upgradeBase: number };
};

// Отправить операцию с постройкой на сервер (add/update/remove/clear) — персист + общий мир.
async function postBuild(op: string, data: Record<string, unknown>): Promise<void> {
  const u = tgUser(); if (!u.id) return;
  try {
    await fetch(`${apiHost()}/kingdoms/build`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: u.id, name: u.name, op, build: data }),
    });
  } catch { /* сеть моргнула — постройка останется локально, доедет следующей операцией */ }
}

// Дрон 30.09: обнулить тестера — заходит на Остров Нубов как новый игрок (однократно на устройстве).
// Настройки управления/графики сохраняются. r2 (Дрон 30.09 17:28): снова — квадрат/остров + лошадь (уровень/василиск) с нуля.
// Олег 04.10: обнулить и его прогресс в Открытом мире (тот же сброс + экипировка питомца, боты, ящики).
// Дрон 08.10 (11): r3 — снова обнулить ресурсы и вернуть на остров (питомцы и экипировка остаются, см. NOOB_KEEP).
// Дрон 13.10: r4 — полное обнуление под ЗБТ: уровни питомца, оружия и облика, сумка, экипировка и покупки тоже с нуля;
// взамен выдаётся то, что положено по паку пресейла (NOOB_GRANT). После такого сброса страница перезагружается.
// Дрон 13.10 (2): r5 — ещё раз то же полное обнуление.
// Олег 13.10: «сбрось мне прогресс и выдай всё по паку Король» — то же полное обнуление r5 с выдачей набора короля.
// Олег 13.10 (2): r6 — обнуление «как у игрока ЗБТ»: без готового набора, вещи и транспорт выдаёт сам пак (applyPack), как покупателю.
const NOOB_RESET: Record<string, string> = { '446223925': 'r5-20261013', '<ADMIN_TG_ID>': 'r6-20261013', '<ADMIN_TG_ID>': 'r6-20261013' };   // владелец 13.10: начать как игрок ЗБТ
const NOOB_DROP_ZBT = ['surv:kw-wpn-pass', 'surv:kw-skin-lvl', 'surv:skillinv', 'surv:hydra-dev', 'surv:kw-alpha-kills'];
const NOOB_DROP_MORE: Record<string, string[]> = { 'r4-20261013': NOOB_DROP_ZBT, 'r5-20261013': NOOB_DROP_ZBT, 'r6-20261013': NOOB_DROP_ZBT };
// Пак «Король»: облик короля, конь короля, оружейная короля и двуручный NFT-меч (работники и HydraNFT считаются по id в kingdom-world.ts).
const NOOB_GRANT_KING = { owned: ['skin-king', 'petskin-king', 'room-king', 'sword2h'], equip: { skin: 'skin-king', weapon: 'sword2h' }, gear: { pet: 'horse', fx: null, cards: [], got: false, skin: 'king' } };
const NOOB_GRANT: Record<string, { owned: string[]; equip: Record<string, string>; gear: Record<string, unknown> }> = {
  'r4-20261013': NOOB_GRANT_KING, 'r5-20261013': NOOB_GRANT_KING,
  'r6-20261013': { owned: [], equip: {}, gear: {} },
};
// Дрон 13.10: подсказка новичку на Острове Нубов — сначала пульсирует корона, после нажатия на неё кнопка квестов (0 → 1 → 2).
const NOOB_HINT_KEY = 'surv:kw-noob-hint';
const noobHint = (): number => { try { return Number(localStorage.getItem(NOOB_HINT_KEY)) || 0; } catch { return 2; } };
const noobHintSet = (v: number): void => { try { if (world?.isNewbie() && noobHint() < v) localStorage.setItem(NOOB_HINT_KEY, String(v)); } catch { /* */ } };
const NOOB_KEEP: Record<string, string[]> = { 'r3-20261008': ['surv:kw-dragon', 'surv:kw-horse', 'surv:kw-horse-stats', 'surv:kw-basil-stats', 'surv:kw-gear', 'surv:kw-bots', 'surv:kw-crates'] };
function noobResetOnce(uid: string): void {
  const tag = NOOB_RESET[uid];
  if (!tag) return;
  try {
    // Дрон 13.10 (3): обнуление снимает и шпильку с карты (красная стрелка вела к старой метке); кто уже обнулён — снимаем однократно
    if (localStorage.getItem('surv:kw-pin-reset') !== tag) { localStorage.removeItem('surv:kw-mappin'); localStorage.setItem('surv:kw-pin-reset', tag); }
    // Олег 13.10 (7): обнуление сбрасывает и список открытых кнопок веера (иначе после сброса все разделы остаются открытыми); кто уже обнулён — снимаем однократно
    if (localStorage.getItem('surv:kw-unlock-reset') !== tag) { localStorage.removeItem('surv:kw-unlock-v1'); localStorage.setItem('surv:kw-unlock-reset', tag); }
    if (localStorage.getItem('surv:kw-noob-reset') === tag) return;
    const drop = ['kw_domes_stage_v2', 'kw_energy_stage_v1', 'kw_halls_stage_v1', 'kw_homes_stage_v1', 'kw_planet_pos_stage_v1',
      'kw_sites_stage_v1', 'surv:kw-dragon', 'surv:kw-horse', 'surv:kw-horse-stats', 'surv:kw-basil-stats', 'surv:kw-inv', 'surv:kw-newbie-v1', 'surv:kw-noob-v1',
      'surv:kw-gear', 'surv:kw-bots', 'surv:kw-crates', 'surv:kw-estate-v1', NOOB_HINT_KEY];
    const keep = NOOB_KEEP[tag] || [];
    for (const k of drop) if (!keep.includes(k)) localStorage.removeItem(k);
    const grant = NOOB_GRANT[tag];
    if (grant) {
      for (const k of NOOB_DROP_MORE[tag] || []) localStorage.removeItem(k);
      const old: string[] = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && (k.startsWith('surv:equip:') || k.startsWith('surv:skillload:'))) old.push(k); }
      for (const k of old) localStorage.removeItem(k);
      localStorage.setItem('surv:owned', JSON.stringify(grant.owned));
      localStorage.setItem('surv:equip:' + (localStorage.getItem('surv:mainHero') || 'knight'), JSON.stringify(grant.equip));
      localStorage.setItem('surv:kw-gear', JSON.stringify(grant.gear));
      if (tag === 'r6-20261013') for (const k of ['surv:kw-gear', 'surv:kw-pack-v1', 'surv:kw-packboat']) localStorage.removeItem(k);   // пак выдаётся заново, как новому покупателю
    }
    localStorage.setItem('surv:kw-noob-reset', tag);
    if (grant) location.reload();   // лобби уже собрало героя из прежней экипировки — входим заново с чистого листа
  } catch { /* */ }
}
// Дрон 13.10 (4): обнулить только уровни — вещей (оружие, облик) и питомца; остальное не трогается. Однократно на аккаунт.
// Дрон 13.10 (5): l2 — обнулить только лошадь и облики (оружие остаётся).
const LVL_RESET: Record<string, string> = { '446223925': 'l2-20261013' };
const LVL_RESET_KEYS: Record<string, string[]> = { 'l2-20261013': ['surv:kw-skin-lvl', 'surv:kw-horse-stats', 'surv:kw-basil-stats'] };
function lvlResetOnce(uid: string): void {
  const tag = LVL_RESET[uid];
  if (!tag) return;
  try {
    if (localStorage.getItem('surv:kw-lvl-reset') === tag) return;
    for (const k of LVL_RESET_KEYS[tag] || ['surv:kw-wpn-pass', 'surv:kw-skin-lvl', 'surv:kw-horse-stats', 'surv:kw-basil-stats']) localStorage.removeItem(k);
    localStorage.setItem('surv:kw-lvl-reset', tag);
  } catch { /* */ }
}
// Дрон 08.10 (6): «убрать все постройки Дрон» — однократно на аккаунт (метка синкается между устройствами):
// Ратуши, дома, стройки, купола и поместье. Квесты, сумка, питомцы и экипировка не трогаются.
const BUILD_RESET: Record<string, string> = { '446223925': 'b1-20261008' };
function buildResetOnce(uid: string): void {
  const tag = BUILD_RESET[uid];
  if (!tag) return;
  try {
    if (localStorage.getItem('surv:kw-build-reset') === tag) return;
    for (const k of ['kw_domes_stage_v2', 'kw_halls_stage_v1', 'kw_homes_stage_v1', 'kw_sites_stage_v1', 'surv:kw-estate-v1']) localStorage.removeItem(k);
    localStorage.setItem('surv:kw-build-reset', tag);
  } catch { /* */ }
}
// Дрон 08.10 (17): «свернуть шахту Дрона» — однократно: переработка снимается с участка и возвращается в сумку
// (ставится заново с выбором места и поворотом), сырьё с неё — в запас, готовое — на склад.
// Дрон 08.10 (20): свернуть ещё раз — шахта стояла с вылетом за участок (метка p2).
const PROD_FOLD: Record<string, string> = { '446223925': 'p2-20261008' };
function prodFoldOnce(uid: string): void {
  const tag = PROD_FOLD[uid];
  if (!tag) return;
  try {
    if (localStorage.getItem('surv:kw-prod-fold') === tag) return;
    const e = JSON.parse(localStorage.getItem('surv:kw-estate-v1') || 'null');
    if (e && e.prod) {
      const res = ({ mine: 'ore', saw: 'wood', mill: 'food' } as Record<string, string>)[e.prod.k];
      if (e.pin > 0 && res) {
        const inv = JSON.parse(localStorage.getItem('surv:kw-inv') || '{}');
        inv[res] = (inv[res] || 0) + e.pin;
        localStorage.setItem('surv:kw-inv', JSON.stringify(inv));
      }
      e.mat = (e.mat || 0) + (e.pout || 0);
      e.prod = null; e.pin = 0; e.pout = 0;
      localStorage.setItem('surv:kw-estate-v1', JSON.stringify(e));
    }
    localStorage.setItem('surv:kw-prod-fold', tag);
  } catch { /* */ }
}
function tgUser(): { id: string; name: string } {
  const u = (window as any).Telegram?.WebApp?.initDataUnsafe?.user || {};
  return { id: String(u.id || ''), name: String(u.username || u.first_name || t('k.lord')).slice(0, 24) };
}
function apiHost(): string {
  const host = (typeof location !== 'undefined' && location.host) ? location.host : 'test.crownville.online';
  const proto = (typeof location !== 'undefined' && location.protocol === 'http:') ? 'http://' : 'https://';
  // На стейдже VITE_MP_PATH='/mps/' (свой стейдж-mp 3082, изолированный мир); на проде — '/mp/'.
  const mpPath = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '/mp/';
  return `${proto}${host}${mpPath}`.replace(/\/$/, '');
}
function upgradeCost(l: number): number { return (l + 1) * 400; }

function errText(code: string): string {
  const KEYS: Record<string, string> = {
    forbidden: 'k.err_forbidden',
    no_square: 'k.err_no_square',
    no_gold: 'k.err_no_gold',
    not_adjacent: 'k.err_not_adjacent',
    occupied: 'k.err_occupied',
    already_yours: 'k.err_already_yours',
    not_yours: 'k.err_not_yours',
    has_castle: 'k.err_has_castle',
    no_castle: 'k.err_no_castle',
    max_level: 'k.err_max_level',
    own_tile: 'k.err_own_tile',
    empty: 'k.err_empty',
    cooldown: 'k.err_cooldown',
    bad_action: 'k.err_bad_action',
    bad_tile: 'k.err_bad_tile',
  };
  return KEYS[code] ? t(KEYS[code]) : code;
}

let overlay: HTMLDivElement | null = null;
let heroChoice: KwHero | null = null;   // выбранный на входе герой-лорд
let world: KingdomWorld | null = null;
let nlPanel: NewLands | null = null;   // «Новые Земли» — экономика (стейдж, Олег 03.10)
let state: State | null = null;
let poll: number | null = null;
let posePoll: number | null = null;   // частый канал присутствия (позиции лордов)
let busy = false;
let ready = false;
// Пауза основной игры, пока открыт 3D-мир (экономим GPU: не крутим два контекста зря).
let gamePaused: { autoRender: boolean; timeScale: number } | null = null;

// Олег 30.09: кнопки HUD Открытого мира — картинки (Build/Battle/World map/Settings/Inventory/Units).

/** Иконка кнопки атаки под героя/оружие (Олег 29.09): лук 🏹, магия 🔮, топор 🪓, кинжал 🗡️, меч ⚔️. */
function fireIcon(h: KwHero | null): string {
  const a = h?.attack ?? 'bow';
  if (a === 'bow') return '🏹';
  if (a === 'magic') return '🔮';
  const w = h?.weapon || '';
  return w.includes('axe') ? '🪓' : w === 'dagger' ? '🗡️' : '⚔️';
}

// Дрон 08.10: сменили облик в окне героя — игра пересобирает лорда и открывает мир заново.
let relookCb: (() => void) | null = null;
export function setKwRelook(fn: (() => void) | null): void { relookCb = fn; }

export function openKingdoms(hero?: KwHero): void {
  if (!IS_STAGE) return;   // на проде мир не открывается ни из лобби, ни из оружейной
  // Сменили героя/оружие — пересоздаём мир, иначе лорд остаётся прежним (с прежней кнопкой атаки).
  if (overlay && hero && JSON.stringify(hero) !== JSON.stringify(heroChoice)) closeKingdoms();
  if (overlay) { overlay.style.display = 'flex'; pauseGame(); void refresh(); ensurePoll(); ensurePosePoll(); return; }
  heroChoice = hero || null;
  injectStyle();
  overlay = document.createElement('div');
  overlay.id = 'kg-ov';
  overlay.innerHTML = `
    <canvas id="kg3d-canvas"></canvas>
    <div id="kg-tired"></div>
    ${IS_STAGE ? `<div class="kg-res" id="kg-res"><span>🪙<b data-r="gold">0</b></span><span id="kg-res-mat" style="display:none"><i style="font-style:normal"></i><b data-r="mat">0</b></span><span style="opacity:.75">📦</span><span style="opacity:.75">🪵<b data-r="wood">0</b></span><span style="opacity:.75">⛏️<b data-r="ore">0</b></span><span style="opacity:.75">🌾<b data-r="food">0</b></span></div>` : ''}
    <div class="kg-top">
      <div class="kg-bar"${IS_STAGE ? ' style="background:none;border:0;padding:0;backdrop-filter:none"' : ''}>
        <div class="kg-gold"${IS_STAGE ? ' style="display:none"' : ''}>🪙 <b id="kg-gold">—</b></div>
        <div class="kg-cd" id="kg-cd"></div>
      </div>
      <div class="kg-topbtns">
        ${IS_STAGE ? `<button id="kg-nl-btn" class="kg-x kg-imgbtn kg-nlbtn" type="button" title="Новые Земли">👑${gpk('crown')}</button>` : ''}
        ${IS_STAGE && isDevUser() ? `<button id="kg-models" class="kg-x kg-imgbtn" type="button" title="Модели">🏰</button>` : ''}
        ${IS_STAGE ? `<button id="kg-map-btn" class="kg-x kg-imgbtn" type="button" title="${t('k.worldmap')}">🌍</button>` : ''}
        ${IS_STAGE ? `<button id="kg-inv-btn" class="kg-x kg-imgbtn" type="button" title="${t('k.inv')}">🎒<b id="kg-inv-n"></b>${gpk('inv')}</button>` : ''}
        <div class="kg-gearwrap">
          <button id="kg-gear" class="kg-x${IS_STAGE ? ' kg-imgbtn' : ''}" type="button" title="${t('k.settings')}">⚙️</button>
          <div id="kg-gearmenu" class="kg-gearmenu${IS_STAGE ? ' kg-gm-center' : ''}">
            ${IS_STAGE ? `<button class="kg-gm-item" data-g="lobby" type="button">${t('g.to-lobby')}</button>` : ''}
            ${IS_STAGE ? `<button id="kg-set-btn" class="kg-gm-item" data-g="ctl" type="button">🎮 ${t('k.settings')}</button>` : ''}
            <div class="kg-gm-q"><span class="kg-gm-ql">🎚 ${t('k.gq_title')}:</span>
              ${(ULTRA_OK ? [0, 1, 2, 3] : [0, 1, 2]).map((q) => `<button class="kg-gm-item kg-gm-qb${getQuality() === q ? ' on' : ''}" data-g="q${q}" type="button">${t('k.gq' + q)}</button>`).join('')}
            </div>
            ${IS_STAGE ? `<div class="kg-gm-q"><span class="kg-gm-ql">🎥 ${t('k.cam_title')}:</span><button class="kg-gm-item kg-gm-qb" data-g="cam0" type="button">${t('k.cam_free')}</button><button class="kg-gm-item kg-gm-qb" data-g="cam1" type="button">${t('k.cam_follow')}</button></div>
            <div class="kg-gm-q"><span class="kg-gm-ql">🌫 ${t('k.fog_title')}:</span><button class="kg-gm-item kg-gm-qb" data-g="fog0" type="button">${t('k.fog_off')}</button><button class="kg-gm-item kg-gm-qb" data-g="fog1" type="button">${t('k.fog_on')}</button></div>
            <div class="kg-gm-q"><span class="kg-gm-ql">🌿 ${t('k.wd_title')}:</span><button class="kg-gm-item kg-gm-qb" data-g="wd0" type="button">${t('k.fog_off')}</button><button class="kg-gm-item kg-gm-qb" data-g="wd1" type="button">${t('k.fog_on')}</button></div>` : ''}
            ${IS_STAGE && isDevUser() ? `<button class="kg-gm-item" data-g="gate" type="button">${gateDevAll() ? '🔒 Кнопки как у игрока' : '🔓 Все кнопки'}</button>` : ''}
            <button class="kg-gm-item" data-g="min" type="button">↩️ Свернуть</button>
            <button class="kg-gm-item" data-g="close" type="button">✖ Закрыть</button>
          </div>
        </div>
      </div>
    </div>
    <div id="kg-load" class="kg-load"><div class="kg-load-t">CROWNVILLE<br><span>LANDS</span></div><div class="kg-mill"><img class="kg-mill-b" src="assets/icons/empire/mill-body.webp" alt=""><div class="kg-mill-w"><img src="assets/icons/empire/mill-blades.webp" alt=""></div></div><div>${t('k.loading')}</div></div>
    <div id="kg-palette" class="kg-palette"></div>
    <div id="kg-weapons" class="kg-palette"></div>
    <div id="kg-preview" class="kg-preview"></div>
    <div id="kg-panel" class="kg-panel"></div>
    <div id="kg-toast" class="kg-toast"></div>
    <div id="kg-land" class="kg-land"></div>
    ${IS_STAGE ? `<div id="kg-clock" class="kg-clock">--:--</div>
    <div id="kg-hp" class="kg-hp"><i id="kg-hp-fill"></i><span id="kg-hp-txt">100</span></div>
    <div id="kg-en" class="kg-hp kg-en" style="display:none"><i id="kg-en-fill"></i><span id="kg-en-txt">100</span></div>
    <div id="kg-lvs" class="kg-hp kg-lv kg-lvs" style="display:none"><i id="kg-lvs-fill"></i><span id="kg-lvs-txt"></span></div>
    <div id="kg-lvw" class="kg-hp kg-lv kg-lvw" style="display:none"><i id="kg-lvw-fill"></i><span id="kg-lvw-txt"></span></div>
    <div id="kg-xp" class="kg-hp kg-xp"><i id="kg-xp-fill"></i><span id="kg-xp-txt"></span></div>
    <div id="kg-compass" class="kg-compass" title="${t('k.compass')}">
      <div id="kg-cdial" class="kg-cdial">
        <svg viewBox="-50 -50 100 100" class="kg-crose" aria-hidden="true">
          <circle r="46" class="kg-cring"/>
          <circle r="38" class="kg-cring2"/>
          ${Array.from({ length: 36 }, (_, i) => `<line x1="0" y1="-46" x2="0" y2="${i % 9 === 0 ? -39 : i % 3 === 0 ? -41.5 : -43.5}" transform="rotate(${i * 10})" class="kg-ctick"/>`).join('')}
          <polygon points="0,-30 4,0 0,4 -4,0" class="kg-cn-red"/>
          <polygon points="0,30 4,0 0,-4 -4,0" class="kg-cn-white"/>
          <polygon points="-30,0 0,3 4,0 0,-3" class="kg-cn-dim"/>
          <polygon points="30,0 0,3 -4,0 0,-3" class="kg-cn-dim"/>
          <circle r="3" class="kg-chub"/>
        </svg>
        <span class="kg-cn kg-cnn" data-a="0">${t('k.cmp_n')}</span>
        <span class="kg-cn kg-ce" data-a="90">${t('k.cmp_e')}</span>
        <span class="kg-cn" data-a="180">${t('k.cmp_s')}</span>
        <span class="kg-cn" data-a="270">${t('k.cmp_w')}</span>
        <i id="kg-cneedle" class="kg-cneedle"></i>
        <span id="kg-chome" class="kg-chome" title="${t('k.home_mark')}">🏰</span>
      </div>
      <i class="kg-clubber"></i>
    </div>
    <div id="kg-chome-d" class="kg-chome-d"></div>
    <button id="kg-daynight" class="kg-daynight" type="button">🌗<b>${t('k.dn_auto')}</b></button>
    <div id="kg-map" class="kg-map">
      <div class="kg-map-top"><span>🌍 ${t('k.worldmap')}</span><button id="kg-map-x" class="kg-map-x" type="button">✕</button></div>
      <div class="kg-map-hint">📍 ${t('k.map_here')} · ${t('k.map_hint')}</div>
    </div>
    <div id="kg-ctx" class="kg-ctx"></div>
    <div id="kg-lord" class="kg-lord"></div>
    <div id="kg-foe" class="kg-foe"></div>
    <div id="kg-hwin" class="kg-hwin"></div>
    <div id="kg-bag" class="kg-hwin"></div>
    <div id="kg-inv" class="kg-hwin"></div>
    <div id="kg-hero" class="kg-hwin kg-herowin"></div>
    <div id="kg-horsewin" class="kg-hwin kg-herowin"></div>
    <div id="kg-hskins" class="kg-hwin kg-herowin"></div>
    <div id="kg-set" class="kg-hwin kg-set"></div>
    ${IS_STAGE ? `<button id="kg-hero-btn" class="kg-invbtn kg-herobtn" type="button" title="${t('k.hero_win')}">🛡</button>` : ''}
    <button id="kg-horse-btn" class="kg-invbtn kg-horsebtn" type="button" title="${t('k.horse_btn')}" style="display:none">🐎<b id="kg-horse-n"></b>${gpk('horse')}</button>
    <button id="kg-isle-btn" class="kg-invbtn kg-islebtn" type="button" title="${t('k.isle_name')}" style="display:none">🏝</button>
    <button id="kg-kagun-btn" class="kg-invbtn kg-kagunbtn" type="button" title="${t('k.kagun_ruins')}" style="display:none">☠️</button>
    <button id="kg-cave-btn" class="kg-invbtn kg-cavebtn" type="button" title="${t('k.cave')}" style="display:none">🕳️</button>
    <button id="kg-noob-btn" class="kg-invbtn kg-noobbtn" type="button" title="${t('k.noob_btn')}" style="display:none">${SCROLL_IMG}</button>
    <div id="kg-noob" class="kg-noob"></div>
    <button id="kg-drop-btn" type="button" style="display:none;position:fixed;left:0;top:0;transform:translate(-50%,-100%);z-index:30;padding:6px 11px;border-radius:10px;border:1px solid #ff8a5a;background:rgba(48,14,6,.9);color:#ffd0b8;font:800 12px system-ui,sans-serif;white-space:nowrap"></button>
    <button id="kg-chest-btn" type="button" style="display:none;position:fixed;left:50%;bottom:36%;transform:translateX(-50%);z-index:30;padding:10px 16px;border-radius:12px;border:1px solid #e8c15a;background:rgba(40,28,8,.92);color:#ffe28a;font:800 14px system-ui,sans-serif;white-space:nowrap"></button>
    <div id="kg-sqpv" style="display:none;position:fixed;left:50%;bottom:36%;transform:translateX(-50%);z-index:30;gap:8px;align-items:center;max-width:92vw">
      <button id="kg-pv-l" class="kg-pvrot" type="button" style="display:none;padding:10px 14px;border-radius:12px;border:1px solid #e8c15a;background:rgba(40,28,8,.92);color:#ffe28a;font:800 18px system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none">⟲</button>
      <button id="kg-sqpv-ok" type="button" style="padding:10px 16px;border-radius:12px;border:1px solid #7be08a;background:rgba(10,40,16,.92);color:#c8ffd0;font:800 14px system-ui,sans-serif"></button>
      <button id="kg-pv-r" class="kg-pvrot" type="button" style="display:none;padding:10px 14px;border-radius:12px;border:1px solid #e8c15a;background:rgba(40,28,8,.92);color:#ffe28a;font:800 18px system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none">⟳</button>
      <button id="kg-sqpv-x" type="button" style="padding:10px 14px;border-radius:12px;border:1px solid #888;background:rgba(24,24,24,.92);color:#ddd;font:800 14px system-ui,sans-serif">✕</button>
    </div>` : ''}
    <div id="kg-confirm" class="kg-confirm"></div>
    <div id="kg-site" class="kg-confirm"></div>`;
  document.body.appendChild(overlay);
  if (IS_STAGE) {
    nlPanel = new NewLands({
      root: overlay, mpBase: apiHost, toast,
      currentParcel: () => { const c = world?.currentLand(); return c ? { id: c.p.id, ocean: !!c.p.ocean } : null; },
      backpack: () => (world ? world.getInventory() as unknown as Record<string, number> : {}),
      takeBackpack: () => world?.takeBackpack() ?? {},
      returnBackpack: (r) => world?.returnBackpack(r),
      // Олег 07.10: поместье (Ратуша в мире) учитывается в экономике — сервер узнаёт его участок, добычу и склад.
      estate: () => { const i = world?.estateInfo(); return i && i.hall ? { pid: i.pid, hall: true, prod: i.prod ? i.prodKind : null, wh: i.wh } : null; },
      coastParcels: () => world?.coastParcels() ?? [],
      workers: () => world?.workersInfo() ?? null,
      workerJob: (i, job) => world?.setWorkerJob(i, job as 'mine' | 'feed' | 'take' | null) ?? '',
      workerHire: () => world?.hireWorker() ?? '',
      onLand: (land) => world?.setLandOwners(land),
    });
    bindCrownMove(overlay.querySelector('#kg-nl-btn') as HTMLElement | null, (b) => { noobHintSet(1); closeTabs('nl'); nlPanel?.toggleFan(b); });
    bindCrownFan();
  }
  // ⚙️ Шестерёнка вместо ✕ (задача Олега): своё меню с «Свернуть» (вернуться в игру)
  // и «Закрыть» (закрыть приложение). Нативные кнопки Telegram/системы убрать нельзя.
  const gearMenu = overlay.querySelector('#kg-gearmenu') as HTMLElement | null;
  // подсветка выбранного в рядах «Камера» и «Туман» (меню собирается до входа в мир, поэтому сверяем при каждом открытии)
  const gearSync = (): void => {
    const cf = !!world?.getCamFollow(), fg = !!world?.getFogView();
    gearMenu?.querySelector('[data-g="cam0"]')?.classList.toggle('on', !cf); gearMenu?.querySelector('[data-g="cam1"]')?.classList.toggle('on', cf);
    gearMenu?.querySelector('[data-g="fog0"]')?.classList.toggle('on', !fg); gearMenu?.querySelector('[data-g="fog1"]')?.classList.toggle('on', fg);
    const wd = !!world?.getWorldDetail();   // WDETAIL
    gearMenu?.querySelector('[data-g="wd0"]')?.classList.toggle('on', !wd); gearMenu?.querySelector('[data-g="wd1"]')?.classList.toggle('on', wd);
  };
  overlay.querySelector('#kg-gear')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const on = !gearMenu?.classList.contains('open'); if (on) { closeTabs('gear'); gearSync(); } gearMenu?.classList.toggle('open', on); });
  gearMenu?.querySelectorAll('.kg-gm-item').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    gearMenu.classList.remove('open');
    const gq = (b as HTMLElement).dataset.g || '';
    if (gq === 'ctl') return;   // 🎮 управление — окно открывает bindControls
    // Владелец 13.10 (стейдж): камера и туман переключаются сразу, без перезахода
    if (gq === 'cam0' || gq === 'cam1') { world?.setCamFollow(gq === 'cam1'); gearSync(); return; }
    if (gq === 'fog0' || gq === 'fog1') { world?.setFogView(gq === 'fog1'); gearSync(); return; }
    if (gq === 'wd0' || gq === 'wd1') { world?.setWorldDetail(gq === 'wd1'); gearSync(); return; }   // WDETAIL
    if (gq === 'gate') { const all = !gateDevAll(); try { localStorage.setItem(GATE_DEV_KEY, all ? '1' : '0'); } catch { /* */ } b.textContent = all ? '🔒 Кнопки как у игрока' : '🔓 Все кнопки'; gateSync(); return; }
    if (gq === 'q0' || gq === 'q1' || gq === 'q2' || gq === 'q3') {
      // Олег 30.09: качество графики — применяем перезаходом (трава/тени/чёткость строятся при входе).
      setQuality(Number(gq.slice(1)) as QualityLevel, true);
      try { sessionStorage.setItem('surv:menu', '1'); } catch { /* */ }
      try { location.reload(); } catch { /* */ }
      return;
    }
    // Олег 12.10: минуту после начала боя из игры не выйти — сражайся или убегай
    const lockS = world?.exitLockSec() || 0;
    if (lockS > 0) { toast(`⚔️ ${t('k.exit_fight', { n: String(lockS) })}`); return; }
    if ((b as HTMLElement).dataset.g === 'close') { try { (window as any).Telegram?.WebApp?.close?.(); } catch { /* */ } }
    else if ((b as HTMLElement).dataset.g === 'lobby') {
      // Стейдж (Олег 28.09, п.4): выход из квеста в лобби (выбор режима).
      try { sessionStorage.setItem('surv:menu', '1'); } catch { /* */ }
      try { location.reload(); } catch { /* */ }
    }
    else closeKingdoms();   // «Свернуть» — вернуться в игру
  }));
  if (IS_STAGE) {
    buildPalette();   // BUILD: модели + купола (Олег 30.09: раздел «Проект» и кнопка «Купола» убраны)
    buildWeapons();
    overlay.querySelector('#kg-models')?.addEventListener('pointerdown', (e) => { e.preventDefault(); togglePalette(); });
    overlay.querySelector('#kg-weapons-btn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); toggleWeapons(); });
    overlay.querySelector('#kg-map-btn')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); closeTabs('map'); mapToggle?.(); });
    // Меню моделей по клавише «M» (десктоп) — как в индустриальном сеттинге.
    onKeyM = (e: KeyboardEvent) => { if ((e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') && overlay) { e.preventDefault(); togglePalette(); } };
    window.addEventListener('keydown', onKeyM);
  }

  pauseGame();
  const canvas = overlay.querySelector('#kg3d-canvas') as HTMLCanvasElement;
  if (IS_STAGE) { noobResetOnce(tgUser().id); buildResetOnce(tgUser().id); prodFoldOnce(tgUser().id); lvlResetOnce(tgUser().id); }
  world = new KingdomWorld(canvas, heroChoice || undefined);
  if (IS_STAGE) (window as any).__kw = world;   // стенд замера памяти
  world.setBuildSync(tgUser().id, postBuild);   // персист построек + общий мир
  if (IS_STAGE) world.onSiteTap((id) => openSitePanel(id));   // тап по стройке → ускорение
  world.onNear(() => renderPanel());
  // Олег 07.10: карта мира показывает владения (цена, лорд, оброк); тап по владению открывает раздел «Земля».
  if (IS_STAGE) world.setMapDomains((id) => nlPanel?.domainInfo(id) ?? null, (id) => { mapToggle?.(); nlPanel?.openDomain(id); });
  if (IS_STAGE) world.onLand((p, owner) => showLandPill(p, owner));   // Олег 29.09: гектары
  if (IS_STAGE) { bindHud(); bindLordCtx(); bindCombat(); bindControls(); }
  world.init().then(() => {
    ready = true;
    const l = overlay?.querySelector('#kg-load'); if (l) (l as HTMLElement).style.display = 'none';
    if (state) { world?.applyState(state); world?.applyBuilds(state.builds || []); }
    // Дрон 07.10 (iPhone 13 mini падает по памяти): картинки палитры рисуем при первом открытии раздела,
    // а не при входе в мир — иначе вход тянул GLB всех судов и мельницы ради превью.
  }).catch((e) => {
    const l = overlay?.querySelector('#kg-load'); if (l) l.textContent = t('k.load_failed');
    console.warn('[kingdoms] world init failed', e);
  });

  void refresh();
  ensurePoll();
  ensurePosePoll();
}

/** Стейдж-HUD открытого мира (задача Олега 28.09): кнопка выстрела, автострельба вкл/выкл,
 *  часы (местное время часового пояса лорда на шаре) и компас (Восток = сторона восхода). */
function bindHud(): void {
  if (!overlay || !world) return;
  const fireBtn = overlay.querySelector('#kg-fire') as HTMLElement | null;
  // Олег 28.09: кнопки «Автовыстрел» больше нет — тап = выстрел, зажатие 0.6с = вкл/выкл автострельбы.
  let fireHold = 0;
  const fireUp = (): void => { if (fireHold) { clearTimeout(fireHold); fireHold = 0; } };
  fireBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!world) return;
    world.fire();
    fireUp();
    fireHold = window.setTimeout(() => {
      fireHold = 0;
      if (!world || world.heroGear().unarmed) return;
      const on = !world.isAutoFire();
      world.setAutoFire(on);
      fireBtn.classList.toggle('on', on);
      try { navigator.vibrate?.(40); } catch { /* */ }
      toast(`${t('k.autofire')}: ${on ? t('k.on') : t('k.off')}`);
    }, 600);
  });
  fireBtn?.addEventListener('pointerup', fireUp);
  fireBtn?.addEventListener('pointercancel', fireUp);
  fireBtn?.addEventListener('pointerleave', fireUp);
  // Карта мира (задача Дрона 28.09): вся планета, крутится пальцем/мышью, щипок/колесо — зум.
  const cmp = overlay.querySelector('#kg-compass') as HTMLElement | null;
  const mapOv = overlay.querySelector('#kg-map') as HTMLElement | null;
  const setMap = (on: boolean): void => {
    if (on) closeTabs('map');
    world?.setMapMode(on, mapOv ?? undefined);
    mapOv?.classList.toggle('open', on);
    overlay?.classList.toggle('kg-mapping', on);
  };
  mapToggle = () => setMap(!world?.isMapMode());
  // Дрон 08.10 (2): кнопка карты — снова плоская карта, а отъезд к шару — нажатие на компас.
  // При открытой карте кнопки скрыты, поэтому тот же компас её закрывает.
  cmp?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (world?.isMapMode()) setMap(false); else world?.globeToggle();
  });
  cmp?.addEventListener('contextmenu', (e) => e.preventDefault());
  // Дрон 30.09: переключатель под компасом — Авто (реальное время) → День → Ночь.
  const dnBtn = overlay.querySelector('#kg-daynight') as HTMLButtonElement | null;
  const dnPaint = (m: 'auto' | 'day' | 'night'): void => {
    if (!dnBtn) return;
    dnBtn.dataset.m = m;
    dnBtn.innerHTML = `${m === 'day' ? '☀️' : m === 'night' ? '🌙' : '🌗'}<b>${t(m === 'day' ? 'k.dn_day' : m === 'night' ? 'k.dn_night' : 'k.dn_auto')}</b>`;
  };
  dnPaint(world.getDayMode());
  if (dnBtn && !world.dayModeDev()) dnBtn.style.display = 'none';   // Дрон 09.10: кнопка только разработчикам
  dnBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!world) return;
    dnPaint(world.cycleDayMode());
  });
  fireBtn?.addEventListener('contextmenu', (e) => e.preventDefault());
  overlay.querySelector('#kg-map-x')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); setMap(false); });
  if (mapOv) {
    const pts = new Map<number, { x: number; y: number }>();
    let pinch0 = 0;
    const pdist = (): number => { const a = [...pts.values()]; return a.length >= 2 ? Math.hypot(a[0]!.x - a[1]!.x, a[0]!.y - a[1]!.y) : 0; };
    mapOv.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      try { mapOv.setPointerCapture(e.pointerId); } catch { /* */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch0 = pdist();
    });
    mapOv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p || !world) return;
      e.preventDefault();
      if (pts.size >= 2) {
        p.x = e.clientX; p.y = e.clientY;
        const d = pdist();
        if (pinch0 > 0 && d > 0) world.mapZoom(pinch0 / d);
        pinch0 = d;
      } else {
        world.mapRotate(e.clientX - p.x, e.clientY - p.y);
        p.x = e.clientX; p.y = e.clientY;
      }
    });
    const up = (e: PointerEvent): void => { pts.delete(e.pointerId); pinch0 = pdist(); };
    mapOv.addEventListener('pointerup', up);
    mapOv.addEventListener('pointercancel', up);
    mapOv.addEventListener('wheel', (e) => { e.preventDefault(); world?.mapZoom(e.deltaY > 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  }
  // Здоровье лорда (Ходоки нападают, п.11 Олега 28.09) + события мира тостами.
  const hpBox = overlay.querySelector('#kg-hp') as HTMLElement | null;
  const hpFill = overlay.querySelector('#kg-hp-fill') as HTMLElement | null;
  const hpTxt = overlay.querySelector('#kg-hp-txt') as HTMLElement | null;
  world.onHeroHp((hp, max, hit) => {
    if (hpFill) hpFill.style.width = `${Math.max(0, Math.min(100, hp / max * 100)).toFixed(1)}%`;
    if (hpTxt) hpTxt.textContent = `${Math.ceil(hp)}`;   // Олег 13.10 (14): значок плашки рисует стиль (золотой рельеф), эмодзи в тексте нет
    if (hit && hpBox) { hpBox.classList.remove('hit'); void hpBox.offsetWidth; hpBox.classList.add('hit'); }
  });
  // Дрон 10.10: шкала опыта — появляется после убийства монстра и сама пропадает.
  const xpBox = overlay.querySelector('#kg-xp') as HTMLElement | null;
  const xpFill = overlay.querySelector('#kg-xp-fill') as HTMLElement | null;
  const xpTxt = overlay.querySelector('#kg-xp-txt') as HTMLElement | null;
  let xpHide = 0;
  // Дрон 13.10: под усталостью всегда видны шкала и уровень облика и оружия.
  const lvRow = (id: string, v: { lvl: number; max: number; xp: number; need: number } | null | undefined): void => {
    const box = overlay?.querySelector('#' + id) as HTMLElement | null;
    if (!box) return;
    box.style.display = v ? '' : 'none';
    if (!v) return;
    const fill = box.querySelector('i') as HTMLElement | null, txt = box.querySelector('span') as HTMLElement | null;
    if (fill) fill.style.width = `${(v.lvl >= v.max ? 100 : Math.max(0, Math.min(100, v.xp / Math.max(1, v.need) * 100))).toFixed(1)}%`;
    if (txt) txt.textContent = `${t('k.lvl')} ${v.lvl}`;
  };
  const lvUpd = (): void => { if (!world) return; lvRow('kg-lvs', world.skinInfo()); lvRow('kg-lvw', world.wpnInfo().find((w) => w.slot === 'w')); };
  let lvAt = 0;
  world.onXp((x) => {
    lvUpd();
    if (!xpBox) return;
    if (xpFill) xpFill.style.width = `${Math.max(0, Math.min(100, x.xp / Math.max(1, x.need) * 100)).toFixed(1)}%`;
    if (xpTxt) xpTxt.textContent = `${x.ic} ${t('k.lvl')} ${x.lvl} · ${Math.floor(x.xp)} / ${x.need}  (+${x.gain})`;
    xpBox.classList.add('on');
    if (xpHide) clearTimeout(xpHide);
    xpHide = window.setTimeout(() => { xpHide = 0; xpBox.classList.remove('on'); }, 4000);
  });
  // Шкала сна (Олег 28.09): бодрость тает без сна; при усталости ХР убывает.
  const enBox = overlay.querySelector('#kg-en') as HTMLElement | null;
  const enFill = overlay.querySelector('#kg-en-fill') as HTMLElement | null;
  const enTxt = overlay.querySelector('#kg-en-txt') as HTMLElement | null;
  world.onHeroEnergy((e, max) => {
    if (enBox) { enBox.style.display = ''; enBox.classList.toggle('low', e < max * 0.25); }
    overlay?.querySelector('#kg-tired')?.classList.toggle('on', e <= max * 0.1);   // Дрон 08.10 (11): красная пульсация по краям — герой устал
    if (enFill) enFill.style.width = `${Math.max(0, Math.min(100, e / max * 100)).toFixed(1)}%`;
    if (enTxt) enTxt.textContent = `${Math.ceil(e)}`;
  });
  world.onWorldEvent((msg, keep) => keep ? toastKeep(msg) : toast(msg, !/одолел|⚔️/.test(msg) && msg !== t('k.tired') && msg !== t('k.tired_half') && msg !== t('k.exhausted')));
  const clock = overlay.querySelector('#kg-clock') as HTMLElement | null;
  const marks = Array.from(overlay.querySelectorAll('#kg-compass .kg-cn')) as HTMLElement[];
  const dial = overlay.querySelector('#kg-cdial') as HTMLElement | null;
  // Буквы сторон света стоят на картушке (радиус 30px) — позицию задаём один раз.
  for (const m of marks) { const a = Number(m.dataset.a) * Math.PI / 180; m.style.left = `${(50 + Math.sin(a) * 36).toFixed(1)}%`; m.style.top = `${(50 - Math.cos(a) * 36).toFixed(1)}%`; }
  let lastClock = '';
  let lastHead = -999;
  const homeMark = overlay.querySelector('#kg-chome') as HTMLElement | null;
  const homeDist = overlay.querySelector('#kg-chome-d') as HTMLElement | null;
  const homeNeedle = overlay.querySelector('#kg-cneedle') as HTMLElement | null;
  let lastHome = '';
  world.onHud(({ heading, hh, mm, tz, home }) => {
    if (Date.now() - lvAt > 1000) { lvAt = Date.now(); lvUpd(); }
    // Олег 28.09 (п.10): «сторона твоего замка» — 🏰 на ободе картушки (вращается вместе с ней) +
    // расстояние под компасом, чтобы из любой точки шара вернуться домой.
    const hk = home ? `${Math.round(home.bearing)}|${Math.round(home.dist)}|${Math.round(heading)}|${home.plot ? 1 : 0}` : '';
    if (hk !== lastHome) {
      lastHome = hk;
      if (homeNeedle) {
        homeNeedle.style.display = home ? 'block' : 'none';
        if (home) homeNeedle.style.transform = `rotate(${home.bearing.toFixed(1)}deg)`;
      }
      if (homeMark) {
        homeMark.style.display = home ? 'block' : 'none';
        if (home) {
          homeMark.textContent = home.plot ? '📦' : '🏰';   // новичок: стрелка ведёт к своему квадрату, не к замку
          const a = home.bearing * Math.PI / 180;
          homeMark.style.left = `${(50 + Math.sin(a) * 47).toFixed(1)}%`;
          homeMark.style.top = `${(50 - Math.cos(a) * 47).toFixed(1)}%`;
          homeMark.style.transform = `translate(-50%,-50%) rotate(${heading.toFixed(1)}deg)`;
        }
      }
      if (homeDist) {
        homeDist.style.display = home ? 'block' : 'none';
        if (home) homeDist.textContent = `${home.plot ? '📦' : '🏰'} ${home.dist < 1000 ? t('k.dist_m', { n: Math.round(home.dist) }) : t('k.dist_km', { n: (home.dist / 1000).toFixed(1) })}`;
      }
    }
    const txt = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · UTC${tz >= 0 ? '+' : '−'}${Math.abs(tz)}`;
    if (clock && txt !== lastClock) { clock.textContent = txt; lastClock = txt; }
    if (Math.abs(heading - lastHead) < 0.5) return;
    lastHead = heading;
    // Классический компас (Олег 28.09): картушка со стрелкой вращается так, что «С» всегда
    // указывает на настоящий север; метка-риска сверху = куда смотрит камера. Буквы — прямо.
    if (dial) dial.style.transform = `rotate(${(-heading).toFixed(1)}deg)`;
    if (homeMark && home) homeMark.style.transform = `translate(-50%,-50%) rotate(${heading.toFixed(1)}deg)`;
    for (const m of marks) m.style.transform = `translate(-50%,-50%) rotate(${heading.toFixed(1)}deg)`;
  });
}

// ——— Лорды на шаре (Олег 28.09, п.5): подошли друг к другу и не стреляли → чат + пустить под купол.
// Кнопки действий у нижнего края (🛏 Спать у своей кровати — п.11; 🤝 Имя — рядом лорд без огня).
type ChatIn = { from: string; name: string; text: string; ts: number };
const chatLog = new Map<string, { me: boolean; text: string }[]>();
const chatNames = new Map<string, string>();
let lordWith: { id: string; name: string } | null = null;

function escHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/** Дрон 29.09: окно можно передвигать пальцем. holdMs=0 — сразу при сдвиге, иначе после долгого нажатия.
 *  onTap — короткий тап (для кнопки), позиция остаётся между открытиями. */
function makeDraggable(el: HTMLElement | null, holdMs: number, onTap?: () => void): void {
  if (!el) return;
  el.style.touchAction = 'none';
  let pid = -1, sx = 0, sy = 0, bx = 0, by = 0, drag = false, armed = false, timer = 0, z = 1;
  const start = (): void => {
    const r = el.getBoundingClientRect(), pr = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() || { left: 0, top: 0 };
    z = parseFloat((getComputedStyle(el) as any).zoom) || 1;   // Олег 13.10 (17): на компьютере окна укрупнены через zoom
    bx = (r.left - pr.left) / z; by = (r.top - pr.top) / z;
    el.style.left = `${bx}px`; el.style.top = `${by}px`; el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.transform = 'none';
    drag = true; el.classList.add('kg-drag');
    if (holdMs) { try { navigator.vibrate?.(30); } catch { /* */ } }
  };
  el.addEventListener('pointerdown', (e) => {
    if (pid >= 0) return;
    pid = e.pointerId; sx = e.clientX; sy = e.clientY; drag = false; armed = !holdMs;
    e.stopPropagation();
    if (onTap) e.preventDefault();
    try { el.setPointerCapture(pid); } catch { /* */ }
    if (holdMs) timer = window.setTimeout(() => { timer = 0; if (pid >= 0) { armed = true; start(); } }, holdMs);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    let dx = e.clientX - sx, dy = e.clientY - sy;
    if (!drag) {
      if (Math.hypot(dx, dy) < 8) return;
      if (!armed) { if (timer) { clearTimeout(timer); timer = 0; } return; }   // сдвинул до долгого нажатия — не тащим
      start();
    }
    const par = el.offsetParent as HTMLElement | null;
    const W = par?.clientWidth || window.innerWidth, H = par?.clientHeight || window.innerHeight;
    dx /= z; dy /= z;
    el.style.left = `${Math.max(-el.offsetWidth + 40, Math.min((W - 40) / z, bx + dx))}px`;
    el.style.top = `${Math.max(0, Math.min((H - 30) / z, by + dy))}px`;
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== pid) return;
    if (timer) { clearTimeout(timer); timer = 0; }
    const moved = Math.hypot(e.clientX - sx, e.clientY - sy);
    pid = -1; el.classList.remove('kg-drag');
    if (!drag && onTap && moved < 8 && e.type === 'pointerup') onTap();
    drag = false;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

/** Дрон 29.09 (стейдж): бой в Открытом мире — мини-окно ходока, окно лошади (команды + характеристики),
 *  сумка с добычей ходока и инвентарь героя (золото/еда, «Съесть»). */
let hwinTimer = 0;
let heroTimer = 0;
let noobTimer = 0;
// Олег 13.10: кнопки открываются по мере развития (new-lands.ts, applyGate). Разработчик может включить все кнопки в меню ⚙️.
const GATE_DEV_KEY = 'surv:kw-gate-dev-all';
function gateDevAll(): boolean { try { return localStorage.getItem(GATE_DEV_KEY) === '1'; } catch { return false; } }
function gateSync(): void {
  if (!world || !nlPanel) return;
  const n = world.noobInfo();
  nlPanel.setGate({ on: !(isDevUser() && gateDevAll()), hall: !!world.estateInfo()?.hall, free: !n || n.step === 'free' });
}
let openInvWin: (() => void) | null = null;   // Дрон 30.09 (ч.4): квест «квадрат» открывает сумку с карточкой
/** Дрон 30.09: квесты Острова Нубов — трекер слева (📜 сворачивает). */
function bindNoob(tap: (el: Element | null | undefined, fn: () => void) => void): void {
  if (!overlay || !world) return;
  const box = overlay.querySelector('#kg-noob') as HTMLElement | null;
  const btn = overlay.querySelector('#kg-noob-btn') as HTMLElement | null;
  if (!box || !btn) return;
  // владелец 07.10: в маленьком окне (Telegram на ПК, около 380×550) раскрытые квесты закрывали пол-экрана — там стартуем свёрнутыми, 📜 раскрывает
  // Олег 12.10: на стейдже плашка квестов при входе свёрнута всегда — открывает кнопка-свиток
  let open = !IS_STAGE && !(window.innerHeight < 600 && window.innerWidth < 600), last = '', pathOpen = false, contOpen = false;
  const chestBtn = overlay.querySelector('#kg-chest-btn') as HTMLElement | null;
  const sqPv = overlay.querySelector('#kg-sqpv') as HTMLElement | null, sqPvOk = overlay.querySelector('#kg-sqpv-ok') as HTMLElement | null;
  const esc = (v: number): string => v.toLocaleString();
  const bar = (v: number, max: number, lbl: string): string => `<div class="kg-bar xp"><i style="width:${Math.min(100, v / Math.max(1, max) * 100).toFixed(1)}%"></i><span>${lbl} ${esc(Math.min(v, max))} / ${esc(max)}</span></div>`;
  const RI: Record<string, string> = { wood: '🪵', stone: '🪨', food: '🌾' };
  const RN: Record<string, string> = { wood: 'k.res_wood', stone: 'k.res_stone', food: 'k.noob_res_food' };
  const render = (): void => {
    if (!world || !box || !btn) return;
    const n = world.noobInfo();
    btn.style.display = n ? '' : 'none';
    gateSync();
    const hint = IS_STAGE && world.isNewbie() ? noobHint() : 2;
    overlay?.querySelector('#kg-nl-btn')?.classList.toggle('kg-hintpulse', hint === 0);
    btn.classList.toggle('kg-hintpulse', hint === 1);
    // Дрон 30.09 (ч.5): пока оружие не получено — в руках пусто, кнопки выстрела нет.
    const unarmed = !!world.heroGear().unarmed;
    overlay?.querySelector('.kg-firewrap')?.classList.toggle('kg-unarmed', unarmed);
    overlay?.querySelector('#kg-res')?.classList.toggle('on', !!world.estateInfo()?.hall);   // 4 баланса сверху — с установки Ратуши
    // Дрон 08.10 (6): у сундука своего квадрата — кнопка «Положить золото» (иначе золото на баланс не попадает)
    const ch = world.chestInfo();
    if (chestBtn) {
      const show = !!ch && ch.near && ch.purse > 0;
      chestBtn.style.display = show ? '' : 'none';
      if (show) { const tx = `🧰 ${t('k.chest_put')} · ${ch!.purse} 🪙`; if (chestBtn.textContent !== tx) chestBtn.textContent = tx; }
    }
    // Дрон 08.10 (15): предпросмотр установки квадрата — «Поставить» (или причина, почему не встаёт) и отмена
    // Дрон 08.10 (17): тот же блок — для построек поместья, с кнопками поворота по бокам
    const bpv = world.prodPreviewInfo();
    const pv = world.sqPreviewInfo() || bpv;
    if (sqPv && sqPvOk) {
      sqPv.style.display = pv ? 'flex' : 'none';
      sqPv.querySelectorAll('.kg-pvrot').forEach((b) => { (b as HTMLElement).style.display = bpv ? '' : 'none'; });
      if (pv) {
        const tx = pv.err ? `⛔ ${pv.err}` : bpv ? `✅ ${t('k.est_build_here', { what: t('k.est_prod_' + bpv.kind) })}` : `✅ ${t('k.sq_pv_set')}`;
        if (sqPvOk.textContent !== tx) { sqPvOk.textContent = tx; sqPvOk.style.borderColor = pv.err ? '#ff6a5a' : '#7be08a'; sqPvOk.style.color = pv.err ? '#ffc8c0' : '#c8ffd0'; sqPvOk.style.background = pv.err ? 'rgba(48,14,10,.92)' : 'rgba(10,40,16,.92)'; sqPvOk.style.font = pv.err ? '700 12px system-ui,sans-serif' : '800 14px system-ui,sans-serif'; }
      }
    }
    if (unarmed && world.isAutoFire()) { world.setAutoFire(false); overlay?.querySelector('#kg-fire')?.classList.remove('on'); }
    if (!n || !open) { box.classList.remove('open'); btn.classList.remove('on'); last = ''; return; }
    btn.classList.add('on');
    let body = '';
    const carry = n.carry.n > 0 && n.carry.k ? `${RI[n.carry.k]} ${n.carry.n}/${n.carryMax}` : t('k.noob_empty');
    const hands = `<div class="kg-noob-l">✋ ${t('k.noob_hands')}: <b>${carry}</b>${n.plotDist != null ? ` · 📦 ${t('k.noob_to_plot', { d: String(n.plotDist) })}` : ''}</div>`;
    const plotBtn = `<button type="button" data-a="plot">${n.plot ? t('k.noob_plot_move') : t('k.noob_plot_btn')}</button>`;
    // Дрон 02.10 ч.8: ловкость (кролики) — идёт параллельно с любым шагом, пока нет разрешения на оружие.
    const rab = n.weapon ? '' : bar(n.rabbits, n.rabbitNeed, `🐔 ${t('k.noob_rabbits')}`);
    // Дрон 09.10: замки острова — слот питомца (по 100 каждого ресурса на квадрате) и облики/одежда (3 курицы пешком).
    // Дрон 13.10: что сделать, чтобы открыть питомца и облики — отдельным блоком в квестах, пока хоть один замок висит.
    const horseLk = n.horseLock ? `🔒 🐎 ${t('k.noob_horse_lock', { n: String(n.horseNeed) })} · <b>${(['wood', 'stone', 'food'] as const).map((k) => `${RI[k]} ${Math.min(n.store[k], n.horseNeed)}/${n.horseNeed}`).join(' ')}</b>` : `✅ 🐎 ${t('k.noob_horse_open')}`;
    const skinLk = n.skinLock ? `🔒 🎭 ${t('k.noob_skin_lock', { n: String(n.skinNeed) })} · <b>${Math.min(n.rabFoot, n.skinNeed)}/${n.skinNeed}</b>` : `✅ 🎭 ${t('k.noob_skin_open')}`;
    const unlock = n.horseLock || n.skinLock ? `<div style="display:flex;flex-direction:column;gap:4px;padding:6px 7px;border:1px solid rgba(255,211,107,.4);border-radius:9px;background:rgba(255,211,107,.08);font-size:11.5px;line-height:1.35"><b>🔓 ${t('k.noob_unlock_h')}</b><span>${horseLk}</span><span>${skinLk}</span></div>` : '';
    if (n.step === 'plot') body = rab + `<div class="kg-hint">🃏 ${t('k.noob_card_hint')}</div><div class="kg-hint">${t('k.noob_plot_hint')}</div><div class="kg-hcmd"><button type="button" class="on" data-a="bag">🎒 ${t('k.noob_card_open')}</button></div>`;
    else if (n.step === 'haul') {
      body = (['wood', 'stone', 'food'] as const).map((k) => bar(n.store[k], n.scrollNeed, `${RI[k]} ${t(RN[k]!)}`)).join('') + rab + hands
        + `<div class="kg-hint">${t('k.noob_haul_hint')}</div>` + (rab ? `<div class="kg-hint">🐔 ${t('k.noob_permit_hint')}</div>` : '')
        + `<div class="kg-hcmd">${plotBtn}<button type="button" class="on" data-a="scroll" ${(['wood', 'stone', 'food'] as const).every((k) => n.store[k] >= n.scrollNeed) ? '' : 'disabled'}>${scrollIco(t('k.noob_scroll_btn'))}</button></div>`;
    } else if (n.step === 'weapon' && n.recipe) {
      body = rab + `<div class="kg-hint">🐔 ${t('k.noob_permit_hint')}</div>`
        + `<div class="kg-hcmd"><button type="button" class="on" data-a="craft" ${n.rabbits >= n.rabbitNeed ? '' : 'disabled'}>${t('k.noob_craft_btn')}</button></div>`;
    } else if (n.step === 'ticket') {
      body = bar(n.gold, n.ticketCost, '🪙')
        + `<div class="kg-noob-l">👛 ${t('k.gold_purse')}: <b>${esc(n.purse)}</b></div><div class="kg-hint">🧰 ${t('k.chest_hint')}</div>`
        + `<div class="kg-hint">💀 ${t('k.noob_fight_hint')}</div>`
        + `<div class="kg-hcmd"><button type="button" class="on" data-a="conts" ${n.gold >= n.ticketCost ? '' : 'disabled'}>${t('k.noob_ticket_btn')} · ${esc(n.ticketCost)} 🪙</button></div>`
        // Дрон 08.10 (6): с билетом выбирают материк
        + (contOpen && n.gold >= n.ticketCost ? `<div class="kg-noob-l"><b>${t('k.noob_cont_pick')}</b></div><div class="kg-hcmd" style="flex-wrap:wrap">`
          + ['kryazh', 'bor', 'niva'].map((c) => `<button type="button" class="on" data-a="ticket:${c}">${t('k.cont_' + c)}</button>`).join('') + `</div>` : '');
    } else body = `<div class="kg-hint">${t('k.noob_s_free')}</div>`;
    // Дрон 04.10: наём работников за голду с баланса, не из кошеля (1000 / 2000 / 3000) — как только поставлен квадрат.
    // Дрон 08.10 (11): квест только разблокирует купленных работников; не куплены — не предлагается.
    if (n.plot && n.step !== 'free' && n.workerMax > 0) {
      body += `<div class="kg-noob-l">👷 ${t('k.noob_workers')}: <b>${n.workers}/${n.workerMax}</b></div>`
        + (n.workers < n.workerMax
          ? `<div class="kg-hint">${t('k.noob_hire_hint')}</div><div class="kg-hcmd"><button type="button" class="${n.gold >= n.workerCost ? 'on' : ''}" data-a="hire">👷 ${t('k.noob_hire_btn')} · ${esc(n.workerCost)} 🪙</button></div>`
          : '');
    }
    if (n.dev && n.step !== 'free') body += `<div class="kg-hcmd"><button type="button" data-a="skip">⏩ ${t('k.noob_skip')}</button></div>`;
    if (n.clsMismatch && (n.step === 'weapon' || n.step === 'fight' || n.step === 'ticket')) body += `<div class="kg-hint">⚠️ ${t('k.noob_cls_hint')}</div>`;
    // Дрон 02.10: понятно, зачем квест и что за него дают — «Зачем/Награда» у текущего шага + весь путь с наградами.
    const STEPS = ['plot', 'haul', 'weapon', 'ticket'];
    const done: Record<string, boolean> = { plot: n.plot, haul: n.scroll, weapon: n.weapon, ticket: n.ticket };
    const si = STEPS.indexOf(n.step);
    let why = '';
    if (si >= 0) {
      why = `<div class="kg-noob-why">🎯 <b>${t('k.noob_why')}:</b> ${t('k.noob_why_' + n.step)}</div>`
        + `<div class="kg-noob-rw">🎁 <b>${t('k.noob_reward')}:</b> ${scrollIco(t('k.noob_rw_' + n.step))}</div>`;
      body += `<div class="kg-hcmd"><button type="button" data-a="path">🗺 ${t('k.noob_path')} ${pathOpen ? '▴' : '▾'}</button></div>`;
      if (pathOpen) body += `<div class="kg-noob-path"><div class="kg-noob-goal">🏁 ${t('k.noob_goal')}</div>`
        + STEPS.map((s, i) => `<div class="kg-noob-st${s === n.step ? ' cur' : ''}${done[s] ? ' ok' : ''}">${done[s] ? '✅' : s === n.step ? '▶️' : '🔒'} <b>${i + 1}. ${t('k.noob_n_' + s)}</b> → ${scrollIco(t('k.noob_rw_' + s))}</div>`).join('') + `</div>`;
    }
    const head = si >= 0 ? `<div class="kg-noob-num">${t('k.noob_quest_n', { n: String(si + 1), m: String(STEPS.length) })}</div>` : '';
    const html = `${head}<div class="kg-foe-h"><b>${SCROLL_IMG} ${t('k.noob_s_' + n.step)}</b><button class="kg-x" type="button" data-a="x">✕</button></div>${why}${unlock}${body}`;
    if (html !== last) { last = html; box.innerHTML = html; }
    box.classList.add('open');
  };
  box.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest('button[data-a]') as HTMLButtonElement | null;
    if (!b || b.disabled || !world) return;
    e.preventDefault();
    const a = b.dataset.a || '';
    if (a === 'x') { open = false; last = ''; render(); return; }   // Олег 13.10: крестик закрывает плашку без захода в веер
    if (a === 'path') { pathOpen = !pathOpen; last = ''; render(); return; }
    if (a === 'conts') { contOpen = !contOpen; last = ''; render(); return; }
    if (a === 'bag') { openInvWin?.(); return; }
    const msg = a === 'plot' ? world.noobPlacePlot() : world.noobAct(a);
    if (msg) toast(msg, /^[✅📦📜🔨🎫⏩🏹⚔🪓🔮👷]/u.test(msg));
    last = ''; render();
  });
  tap(btn, () => { open = !open; noobHintSet(2); last = ''; render(); });
  // Дрон 08.10 (9): лорд что-то несёт — над головой кнопка «Сбросить всё»; сброшенное сгорает
  const dropBtn = overlay.querySelector('#kg-drop-btn') as HTMLElement | null;
  let dropRaf = 0;
  const dropTick = (): void => {
    if (!dropBtn || !dropBtn.isConnected) { dropRaf = 0; return; }
    dropRaf = requestAnimationFrame(dropTick);
    const c = world?.carryDropInfo();
    dropBtn.style.display = c ? '' : 'none';
    if (!c) return;
    const tx = `🔥 ${t('k.carry_drop')} · ${c.icon} ${c.n}`;
    if (dropBtn.textContent !== tx) dropBtn.textContent = tx;
    dropBtn.style.left = c.x.toFixed(0) + 'px'; dropBtn.style.top = c.y.toFixed(0) + 'px';
  };
  if (dropBtn && !dropRaf) dropTick();
  tap(dropBtn, () => {
    const got = world?.carryDrop() || 0;
    if (got > 0) { toast(`🔥 ${t('k.carry_burned', { n: String(got) })}`, false); last = ''; render(); }
  });
  tap(chestBtn, () => {
    const got = world?.chestDeposit() || 0;
    if (got > 0) { toast(`🧰 +${got} 🪙`, true); last = ''; render(); }
  });
  tap(sqPvOk, () => {
    if (!world || (world.sqPreviewInfo() || world.prodPreviewInfo())?.err) return;
    const msg = (world.prodPreviewInfo() ? world.estateBuild('prod') : world.estateUseScroll()) || '';
    if (msg) toast(msg, msg.startsWith('✅'));
    last = ''; render();
  });
  tap(overlay.querySelector('#kg-sqpv-x') as HTMLElement | null, () => { world?.estatePreview(false); world?.prodPreview(false); last = ''; render(); });
  // поворот постройки: крутится плавно, пока кнопка зажата
  for (const [id, dir] of [['#kg-pv-l', -1], ['#kg-pv-r', 1]] as const) {
    const b = overlay.querySelector(id) as HTMLElement | null;
    if (!b) continue;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* */ } world?.prodRotate(dir); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(ev, () => world?.prodRotate(0));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // Дрон 09.10: облики открылись (3 курицы пешком) — надетый заранее облик сразу садится на лорда.
  let skinLk0: boolean | null = null;
  world.onNoob(() => {
    render();
    const nb = world?.noobInfo();
    if (!nb) return;
    if (skinLk0 && !nb.skinLock) {
      let has = false;
      try { has = !!JSON.parse(localStorage.getItem('surv:equip:' + (heroChoice?.heroId || '')) || '{}').skin; } catch { /* */ }
      if (has) setTimeout(() => relookCb?.(), 1500);
    }
    skinLk0 = nb.skinLock;
  });
  // Дрон 30.09 (ч.4): при появлении на острове в сумке — карточка своего квадрата.
  if (world.noobInfo()?.step === 'plot') window.setTimeout(() => toast('🃏 ' + t('k.noob_card_got'), true), 1200);
  if (noobTimer) clearInterval(noobTimer);
  noobTimer = window.setInterval(() => {
    if (!world || !overlay) { clearInterval(noobTimer); noobTimer = 0; return; }
    render();
  }, 400);
}
function bindCombat(): void {
  if (!overlay || !world) return;
  const foe = overlay.querySelector('#kg-foe') as HTMLElement | null;
  const hwin = overlay.querySelector('#kg-hwin') as HTMLElement | null;
  const bag = overlay.querySelector('#kg-bag') as HTMLElement | null;
  const inv = overlay.querySelector('#kg-inv') as HTMLElement | null;
  const invBtn = overlay.querySelector('#kg-inv-btn') as HTMLElement | null;
  const invN = overlay.querySelector('#kg-inv-n') as HTMLElement | null;
  const horseBtn = overlay.querySelector('#kg-horse-btn') as HTMLElement | null;
  const isleBtn = overlay.querySelector('#kg-isle-btn') as HTMLElement | null;
  const kagunBtn = overlay.querySelector('#kg-kagun-btn') as HTMLElement | null;
  const caveBtn = overlay.querySelector('#kg-cave-btn') as HTMLElement | null;
  const horseN = overlay.querySelector('#kg-horse-n') as HTMLElement | null;
  const tap = (el: Element | null | undefined, fn: () => void): void => el?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
  const bar = (v: number, max: number, cls: string): string => `<div class="kg-bar ${cls}"><i style="width:${Math.max(0, Math.min(100, v / Math.max(1, max) * 100)).toFixed(1)}%"></i><span>${Math.ceil(v)} / ${max}</span></div>`;
  // Мини-окно ходока вверху.
  let foeHide = 0;
  world.onFoe((f) => {
    if (!foe) return;
    if (foeHide) { clearTimeout(foeHide); foeHide = 0; }
    if (!f || IS_STAGE) { foe.classList.remove('open'); return; }   // Дрон 02.10: на стейдже окна нет — полоска над мобом + кольцо
    foe.innerHTML = `<div class="kg-foe-h"><b>${f.deer ? '🦌 ' + t('k.deer') : f.wolf ? '🐺 ' + t('k.wolf') : '💀 ' + t('k.walker')}</b>${f.dead ? `<em>${t('k.w_dead')}${f.loot ? ` · 🎒${gpk('open_loot')}` : ''}</em>` : ''}<button class="kg-x" type="button">✕</button></div>
      ${bar(f.hp, f.maxHp, 'hp')}
      <div class="kg-foe-s"><span>❤ ${t('k.st_hp')} ${f.hp}</span><span>⚔ ${t('k.st_atk')} ${f.atk}</span><span>🛡 ${t('k.st_def')} ${f.def}</span></div>`;
    foe.classList.add('open');
    tap(foe.querySelector('.kg-x'), () => world?.clearFoe());
    if (f.dead) foeHide = window.setTimeout(() => world?.clearFoe(), 4000);
  });
  // Дрон 29.09 (PvP): тап по другому лорду → предупреждение «это живой игрок, а не бот» → атака.
  world.onPvpAsk((id, name) => {
    overlay?.querySelector('#kg-pvp-ask')?.remove();
    const box = document.createElement('div');
    box.id = 'kg-pvp-ask';
    box.style.cssText = 'position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);pointer-events:auto';
    const nm = name.replace(/[<>&"]/g, '');
    box.innerHTML = `<div style="width:min(300px,84vw);padding:14px 14px 12px;border-radius:14px;background:linear-gradient(180deg,rgba(52,16,18,.97),rgba(24,8,10,.98));border:1px solid rgba(255,110,90,.55);box-shadow:0 6px 24px rgba(0,0,0,.6);color:#fff;text-align:center;font:600 14px system-ui,sans-serif">
      <div style="font:900 17px system-ui,sans-serif;color:#ffb199;margin-bottom:6px">⚠️ ${t('k.pvp_title')}</div>
      <div style="margin-bottom:12px;line-height:1.35">${t('k.pvp_warn', { name: nm })}</div>
      <div style="display:flex;gap:8px;justify-content:center">
        <button type="button" data-a="no" style="flex:1;padding:9px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:800 14px system-ui,sans-serif">${t('k.pvp_cancel')}</button>
        <button type="button" data-a="yes" style="flex:1;padding:9px;border-radius:10px;border:0;background:linear-gradient(180deg,#e0483a,#a82418);color:#fff;font:900 14px system-ui,sans-serif">⚔️ ${t('k.pvp_attack')}</button>
      </div></div>`;
    overlay?.appendChild(box);
    const close = (): void => box.remove();
    box.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === box) { e.preventDefault(); close(); } });
    tap(box.querySelector('[data-a="no"]'), close);
    tap(box.querySelector('[data-a="yes"]'), () => { close(); world?.setPvpTarget(id); });
  });
  world.onPvp((id, name) => toast(id ? t('k.pvp_on', { name }) : t('k.pvp_off', { name }), !id));
  // Окно лошади (долгое нажатие на лошадь).
  const renderHorse = (): void => {
    if (!hwin || !world) return;
    const h = world.horseInfo();
    if (!h) { hwin.classList.remove('open'); return; }
    const mode = h.down ? t('k.h_m_dead') : h.riding ? t('k.h_m_ride') : h.fighting ? t('k.h_m_fight') : h.cmd === 'attack' ? t('k.h_attack') : h.cmd === 'stay' ? t('k.h_m_stay') : t('k.h_m_follow');
    // Дрон 29.09: окно поменьше; «Охранять» и «Оседлать» (в бою нельзя, издалека — лорд подбегает сам).
    const hic = world.gearInfo().fx === 'basilisk' ? '🐉' : '🐎';   // Дрон 29.09: карточка Василиска — только облик, окно то же
    const mountLbl = h.riding ? t('k.dismount') : h.going ? `🏃 ${t('k.h_going_btn')}` : `${hic} ${t('k.h_mount')}`;
    const mountOff = !h.riding && (h.fighting || h.down);
    const cb = (c: HorseCmd, ic: string, lb: string): string => `<button type="button" data-c="${c}" class="${h.cmd === c ? 'on' : ''}">${ic} ${t(lb)}${gpk(('h_' + c) as CtlAction)}</button>`;
    hwin.innerHTML = `<div class="kg-foe-h"><b>${hic} ${t('k.lvl')} ${h.lvl}</b><em>${mode}</em><button class="kg-x kg-hopen" type="button" title="${t('k.horse_win')}">🎨</button><button class="kg-x kg-hclose" type="button">✕</button></div>
      ${bar(h.hp, h.maxHp, 'hp')}
      <div class="kg-bar xp"><i style="width:${(h.xp / h.xpNeed * 100).toFixed(1)}%"></i><span>${t('k.xp')} ${h.xp} / ${h.xpNeed}</span></div>
      ${h.livesMax ? `<div class="kg-hint">${t('k.h_lives')}: ${'❤️'.repeat(h.lives)}${'🖤'.repeat(h.livesMax - h.lives)}${h.lifeIn > 0 ? ` · +1 ⏳ ${Math.floor(h.lifeIn / 3600000)}:${String(Math.floor(h.lifeIn / 60000) % 60).padStart(2, '0')}` : ''}</div>` : ''}
      <div class="kg-hst">
        <span>⚔</span><b>${h.atk}</b><span>🛡</span><b>${h.def}</b><span>💪</span><b>${h.str}</b>
        <span>🤸</span><b>${h.agi}</b><span>🫀</span><b>${h.sta}</b>
      </div>
      <div class="kg-hcmd kg-hcmd2">
        ${cb('follow', '🐾', 'k.h_follow')}${cb('guard', '🛡', 'k.h_guard')}
        ${cb('stay', '✋', 'k.h_stay')}${cb('attack', '⚔', 'k.h_attack')}
      </div>
      <div class="kg-hcmd"><button type="button" class="kg-hmount${h.going ? ' on' : ''}" ${mountOff ? 'disabled' : ''}>${mountLbl}${gpk('mount')}</button></div>
      ${mountOff && h.fighting ? `<div class="kg-hint">${t('k.h_busy')}</div>` : ''}`;
    tap(hwin.querySelector('.kg-hopen'), () => setHorseWinOpen(!horseWin?.classList.contains('open')));
    tap(hwin.querySelector('.kg-hclose'), () => setHorseOpen(false));
    hwin.querySelectorAll<HTMLElement>('.kg-hcmd button[data-c]').forEach((b) => tap(b, () => {
      if (!world) return;
      const msg = world.horseCommand(b.dataset.c as HorseCmd);
      if (msg) toast(msg, true);
      renderHorse();
    }));
    tap(hwin.querySelector('.kg-hmount'), () => {
      if (!world) return;
      const msg = world.requestMount();
      if (msg) toast(msg, msg !== t('k.h_busy'));
      renderHorse();
    });
  };
  // Дрон 29.09: панель лошади выезжает слева по кнопке 🐎 и остаётся открытой до повторного нажатия.
  const setHorseOpen = (open: boolean): void => {
    if (!hwin) return;
    if (open) renderHorse();
    hwin.classList.toggle('open', open);
    horseBtn?.classList.toggle('on', open);
  };
  tap(horseBtn, () => setHorseOpen(!hwin?.classList.contains('open')));
  // Олег 29.09: Остров Нубов — переправа (тестеры всегда; новичок — после недели).
  tap(isleBtn, () => { const m = world?.isleTravel(); if (m) toast(m, true); });
  tap(kagunBtn, () => { const m = world?.kagunTravel(); if (m) toast(m, true); });
  tap(caveBtn, () => { const m = world?.caveTravel(); if (m) toast(m, true); });
  bindNoob(tap);
  hwin?.addEventListener('pointerdown', (e) => e.stopPropagation());
  world.onHorseMenu(() => setHorseOpen(true));
  if (hwinTimer) clearInterval(hwinTimer);
  hwinTimer = window.setInterval(() => {
    if (!world || !overlay) { clearInterval(hwinTimer); hwinTimer = 0; return; }
    const h = world.horseInfo();
    if (horseBtn) horseBtn.style.display = h ? '' : 'none';
    if (isleBtn) {
      const st = world.isleBtnState();
      isleBtn.style.display = st === 'hidden' ? 'none' : '';
      isleBtn.textContent = st === 'to_main' ? '⛵' : '🏝'; isleBtn.dataset.st = st;
      isleBtn.title = st === 'to_main' ? t('k.isle_to_main') : t('k.isle_name');
    }
    if (kagunBtn) {
      const st = world.kagunBtnState();
      kagunBtn.style.display = st === 'hidden' ? 'none' : '';
      kagunBtn.textContent = st === 'to_home' ? '🏰' : '☠️'; kagunBtn.dataset.st = st;
      kagunBtn.title = st === 'to_home' ? t('k.kagun_to_home') : t('k.kagun_ruins');
    }
    if (caveBtn) {
      const st = world.caveBtnState();
      caveBtn.style.display = st === 'hidden' ? 'none' : '';
      caveBtn.textContent = st === 'exit' ? '🚪' : '🕳️'; caveBtn.dataset.st = st;
      caveBtn.title = st === 'exit' ? t('k.cave_exit_btn') : t('k.cave');
    }
    if (horseN) horseN.textContent = h ? String(h.lvl) : '';
    if (!h) { if (hwin?.classList.contains('open')) setHorseOpen(false); return; }
    if (hwin?.classList.contains('open')) renderHorse();
  }, 500);
  // Сумка ходока.
  let bagHide = 0;
  world.onLoot((l) => {
    if (!bag) return;
    inv?.classList.remove('open');
    bag.innerHTML = `<div class="kg-foe-h"><b>🎒 ${t('k.loot')}</b><button class="kg-x" type="button">✕</button></div>
      <div class="kg-items"><div class="kg-item">🪙<b>×${l.gold}</b><span>${t('k.gold')}</span></div>${l.food > 0 ? `<div class="kg-item">🍖<b>×${l.food}</b><span>${t('k.food')}</span></div>` : ''}</div>
      <div class="kg-hint">✅ ${t('k.take_all')}${gpk('loot')}</div>`;
    // Дрон 29.09: при открытии сумки всё само забирается в инвентарь, сумка закрывается.
    bag.classList.add('open');
    if (bagHide) clearTimeout(bagHide);
    const got = world?.takeLoot();
    if (got) toast(`🎒 +${got.gold} 🪙` + (got.food > 0 ? `  +${got.food} 🍖` : ''), true);
    bagHide = window.setTimeout(() => { bagHide = 0; bag.classList.remove('open'); }, 900);
  });
  // Инвентарь героя.
  const renderInv = (): void => {
    if (!inv || !world) return;
    const v = world.getInventory();
    const plotCard = world.noobInfo()?.step === 'plot';   // карточка квадрата лежит, пока квадрат не установлен
    // Дрон 04.10: свиток первой Ратуши (двойной тап — поставить), затем карточки добычи и склада.
    const est = world.estateInfo();
    const estIcon = est ? ({ mine: '🔥', saw: '🪚', mill: '🌬️' } as const)[est.prodKind] : '';
    const estTax = !est || !est.hall ? '' : est.taxWho === 'me' ? t('k.est_tax_me') : est.taxWho === 'king' ? t('k.est_tax_king', { p: 10 })
      : t('k.est_tax_lord', { p: est.tax, name: est.taxName || t('k.lord') });
    const ei = (k: string): string => `<img class="kg-ei" src="assets/icons/empire/${k}.webp" alt="" draggable="false">`;   // Олег 13.10 (14): значки вещей — золотые рельефы «Ампир»
    inv.innerHTML = `<div class="kg-foe-h"><b>${t('k.inv')}</b><button class="kg-x" type="button">✕${gpk('inv')}</button></div>
      <div class="kg-items">${IS_STAGE ? `<div class="kg-item">${ei('purse')}<b>×${v.purse || 0}</b><span>${t('k.gold_purse')}</span></div>` : ''}${IS_STAGE ? '' : `<div class="kg-item">🍖<b>×${world.readyFood()}</b><span>${t('k.food')}</span>${gpk('eat')}</div>`}${
        // Дрон 08.10 (4): на стейдже в сумке героя ресурсов нет — они лежат в Ратуше (балансы сверху) и на квадратах переработки
        (IS_STAGE ? [] : [['wood', '🪵'], ['stone', '🪨'], ['ore', '⛏️'], ['fur', '🦊']] as const).filter(([k]) => v[k] > 0)
          .map(([k, ic]) => `<div class="kg-item">${ic}<b>×${v[k]}</b><span>${t('k.res_' + k)}</span></div>`).join('')}${
        (plotCard ? `<div class="kg-item">${ei('card')}<b>×1</b><span>${t('k.noob_card')}</span></div>` : '')}${
        (est?.scroll ? `<div class="kg-item" style="outline:1px solid #e8c15a">${ei('crate')}<b>×1</b><span>${t('k.noob_sq_item')}</span></div>` : '')}${
        (!IS_STAGE && est?.prod && est.mat > 0 && est.prodKind !== 'mill' ? `<div class="kg-item">${est.matIcon}<b>×${est.mat}</b><span>${t('k.mat_' + est.prodKind)}</span></div>` : '')}</div>
      ${IS_STAGE && (v.purse || 0) > 0 ? `<div class="kg-hint">🧰 ${t('k.chest_hint')}</div>` : ''}
      ${est?.scroll ? `<div class="kg-hint">📦 ${t('k.est_scroll_hint')}</div><div class="kg-hcmd"><button type="button" class="on kg-sqset">${t('k.noob_card_set')}</button></div>` : ''}
      ${est?.hall ? `<div class="kg-hint">📦 ${t('k.est_hall_at', { n: est.pid + 1 })} · ${escHtml(estTax)}</div>` : ''}
      ${est?.hall && est.sq ? `<div class="kg-hcmd"><button type="button" class="kg-sqfold">📦 ${foldAsk ? '❗ ' : ''}${t('k.sq_fold_btn', { n: est.foldCost })}</button></div>` : ''}
      ${est?.hall && !est.prod ? `<div class="kg-hint">${estIcon} ${t('k.est_prod_hint', { n: est.pid + 1 })}</div><div class="kg-hcmd"><button type="button" class="on kg-estprod">${estIcon} ${t('k.est_build_here', { what: t('k.est_prod_' + est.prodKind) })} · ${est.prodCost} ${est.prodCostIcon}</button></div>` : ''}
      ${est?.prod ? `<div class="kg-hint">${estIcon} ${t('k.est_haul_hall')}</div>` : ''}
      ${plotCard ? `<div class="kg-hint">🃏 ${t('k.noob_plot_hint')}</div><div class="kg-hcmd"><button type="button" class="on kg-plotcard">${t('k.noob_card_set')}</button></div>` : ''}`;
    tap(inv.querySelector('.kg-plotcard'), () => {
      const msg = world?.noobPlacePlot() || '';
      if (msg) toast(msg, /^[✅📦]/u.test(msg));
      renderInv();
    });
    // Дрон 08.10 (13): свернуть квадрат в сумку (второе нажатие подтверждает — списывается голда)
    tap(inv.querySelector('.kg-sqfold'), () => {
      if (!foldAsk) { foldAsk = true; renderInv(); return; }
      foldAsk = false;
      const msg = world?.estateFold() || '';
      if (msg) toast(msg, msg.startsWith('📦'));
      if (world) renderRes(world.getInventory() as unknown as Record<string, number>);
      renderInv();
    });
    // Дрон 08.10 (6): выкупленный квадрат ставится на землю материка (вместо первой Ратуши)
    tap(inv.querySelector('.kg-sqset'), () => {
      // Дрон 08.10 (15): сразу не ставится — сначала граница участка идёт за лордом, ставит кнопка «Поставить»
      const msg = world?.estatePreview(true) || '';
      if (msg) { toast(msg, false); renderInv(); return; }
      inv.classList.remove('open');
    });
    // Дрон 08.10 (17): постройка сразу не ставится — контур и модель идут перед лордом, поворот кнопками, ставит «Поставить»
    tap(inv.querySelector('.kg-estprod'), () => { world?.prodPreview(true); inv.classList.remove('open'); });
    tap(inv.querySelector('.kg-x'), () => inv.classList.remove('open'));
  };
  // Дрон 04.10 (2): после установки Ратуши сверху — 4 баланса (голда, дерево, руда, еда); сданное в Ратушу видно сразу.
  const resEl = overlay.querySelector('#kg-res') as HTMLElement | null;
  const resFmt = (n: number): string => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'k' : String(n);
  const renderRes = (v: Record<string, number>): void => {
    if (!resEl) return;
    const est = world?.estateInfo();
    resEl.classList.toggle('on', !!est?.hall);
    // Дрон 08.10 (2): пятый баланс — готовый материал своей переработки (доски / готовая еда / металл)
    const matEl = resEl.querySelector('#kg-res-mat') as HTMLElement | null;
    if (matEl) { matEl.style.display = est?.prod ? '' : 'none'; matEl.querySelector('i')!.textContent = est?.matIcon || ''; v = { ...v, mat: est?.mat || 0 }; }
    resEl.querySelectorAll('b').forEach((b) => { b.textContent = resFmt(Math.floor(v[(b as HTMLElement).dataset.r || ''] || 0)); });
  };
  world.onNlFeed((id) => (nlPanel ? nlPanel.feedUpgrade(id) : Promise.resolve(null)));
  world.onInventory((v) => {
    renderRes(v as unknown as Record<string, number>);
    const rf = world ? world.readyFood() : v.food;
    if (invN) invN.textContent = rf > 0 ? String(rf) : '';
    if (inv?.classList.contains('open')) renderInv();
  });
  // Дрон 29.09: окна ходока/лошади/сумки тащатся сразу, инвентарь и кнопка 🎒 — долгим нажатием.
  makeDraggable(foe, 0); makeDraggable(bag, 0);
  makeDraggable(inv, 450);
  const toggleInv = (): void => {
    if (!inv) return;
    const open = !inv.classList.contains('open');
    bag?.classList.remove('open');
    if (open) { closeTabs('inv'); renderInv(); }
    inv.classList.toggle('open', open);
  };
  tap(invBtn, toggleInv);   // Дрон 02.10: INVENTORY — в нижнем ряду, не перетаскивается
  openInvWin = (): void => { if (inv && !inv.classList.contains('open')) toggleInv(); else if (inv) renderInv(); };
  // Дрон 30.09 (ч.3): полноценное окно героя — слоты одежды и оружия + питомец; отдельные окна лошади и скинов лошади.
  const heroWin = overlay.querySelector('#kg-hero') as HTMLElement | null;
  const heroBtn = overlay.querySelector('#kg-hero-btn') as HTMLElement | null;
  const heroN = overlay.querySelector('#kg-hero-n') as HTMLElement | null;
  const horseWin = overlay.querySelector('#kg-horsewin') as HTMLElement | null;
  const hskWin = overlay.querySelector('#kg-hskins') as HTMLElement | null;
  const heroId = heroChoice?.heroId || '';
  const eqKey = 'surv:equip:' + heroId;   // то же хранилище, что инвентарь героя в аренах
  const getEq = (): Record<string, string> => { try { const v = JSON.parse(localStorage.getItem(eqKey) || '{}'); if (v && typeof v === 'object') { if (WPN_MOVED[v.weapon]) v.weapon = WPN_MOVED[v.weapon]; return v; } return {}; } catch { return {}; } };
  const setEq = (e: Record<string, string>): void => { try { localStorage.setItem(eqKey, JSON.stringify(e)); } catch { /* */ } };
  const getOwned = (): Set<string> => { try { const v = JSON.parse(localStorage.getItem('surv:owned') || '[]'); const o = new Set<string>(Array.isArray(v) ? v : []); for (const id in WPN_MOVED) if (o.has(id)) o.add(WPN_MOVED[id]!); for (const id of relicItems()) o.add(id); for (const id of zbtItems()) o.add(id); return o; } catch { return new Set([...relicItems(), ...zbtItems()]); } };
  const addOwned = (id: string): void => { const o = getOwned(); o.add(id); try { localStorage.setItem('surv:owned', JSON.stringify([...o])); } catch { /* */ } };
  const clsIcon: Record<string, string> = { archer: '🏹', knight: '⚔️', paladin: '🪓', mage: '🔮' };
  const esc = (x: string): string => x.replace(/[<>&"]/g, '');
  let heroSel: string | null = null;   // открытый слот (список вещей под куклой)
  let heroTab: 'doll' | 'gear' = IS_STAGE ? 'gear' : 'doll';   // Дрон 13.10: вкладка «Снаряжение» — уровни, умения и обнуление надетого; вкладка «Герой» убрана, осталось только снаряжение
  const gearAct = (msg: string): void => { if (msg) toast(msg, true); renderHero(); renderHorseWin(); renderSkins(); if (inv?.classList.contains('open')) renderInv(); };
  let heroSig = '';
  const heroState = (): string => { const nb = world?.noobInfo(); const sk0 = world?.skinInfo(); return JSON.stringify([world?.gearInfo(), world?.heroGear(), heroSel, getEq(), !!world?.horseInfo(), nb?.skinLock, nb?.horseLock, nb?.rabFoot, sk0?.lvl, sk0 ? Math.floor(sk0.xp / sk0.need * 20) : 0, heroTab, heroTab === 'gear' ? world?.wpnInfo().map((w) => [w.slot, w.lvl, Math.floor(w.xp / w.need * 20), w.pass.length]) : 0, heroTab === 'gear' ? [world?.horseInfo()?.lvl, world?.horseInfo()?.role] : 0]); };
  const renderHero = (): void => {
    if (!heroWin || !world || !heroWin.classList.contains('open')) return;
    heroSig = heroState();
    const g: KwGearInfo = world.gearInfo();
    const hg = world.heroGear();
    const eq = getEq();
    const owned = getOwned();
    const wDef = WEAPONS.find((w) => w.id === eq.weapon && w.model === hg.weapon) || WEAPONS.find((w) => w.model === hg.weapon && w.classId === heroId);
    const bDef = ARMORS.find((a) => a.back && a.model === hg.back);
    // Дрон 08.10 (стейдж): в окне героя — всё купленное: вся броня, все облики, все питомцы.
    const aDef = ARMORS.find((a) => !a.back && a.id === eq.armor);
    const sDef = SKINS.find((s) => s.id === eq.skin);
    const own1st = <T extends { classId: string }>(l: T[]): T[] => [...l].sort((a, b) => (a.classId === heroId ? 0 : 1) - (b.classId === heroId ? 0 : 1));
    const petOn = (p: typeof PET_SKINS[number]): boolean => !!g.pet && (p.basil ? g.fx === 'basilisk' : !g.fx && g.skin === p.skin);
    const FREE = isDevUser();   // ЗБТ: бесплатная оружейная — только разработчикам; игрок видит и надевает лишь своё
    const note = (on: boolean, own: boolean): string => (on ? t('k.hw_equipped') : own ? '' : FREE ? t('k.hw_free') : t('k.hw_locked'));
    const slot = (id: string, ic: string, lbl: string, val: string | null, cls = ''): string =>
      `<div class="kg-hslot${val ? ' full' : ''}${heroSel === id ? ' sel' : ''} ${cls}" data-s="${id}"><i>${ic}</i>${t(lbl)}<em>${val ? esc(val) : t('k.slot_empty')}</em></div>`;
    const wpnVal = hg.unarmed ? '🔒' : !hg.weapon ? null : wDef ? wDef.name : t('k.hw_default_wpn');
    const nb = world.noobInfo();
    const skinLk = !!nb?.skinLock, horseLk = !!nb?.horseLock;   // Дрон 09.10: замки Острова Нубов
    const petVal = horseLk ? '🔒' : g.pet ? `${g.fx === 'basilisk' ? '🐉' : '🐎'} ${t('k.lvl')} ${g.horseLvl}` : null;
    // Список вещей выбранного слота.
    let pick = '';
    if (heroSel === 'weapon') {
      if (hg.unarmed) pick = `<div class="kg-hint">🔒 ${t('k.hw_noob_lock')}</div>`;
      else {
        // Дрон 08.10 (стейдж): любое оружие на любом герое — своё оружие класса первым.
        const list = FREE ? [...WEAPONS].sort((a, b) => (a.classId === heroId ? 0 : 1) - (b.classId === heroId ? 0 : 1)) : IS_STAGE ? [...WEAPONS].filter((w) => owned.has(w.id)).sort((a, b) => (a.classId === heroId ? 0 : 1) - (b.classId === heroId ? 0 : 1)) : WEAPONS.filter((w) => w.classId === heroId);
        pick = `<button type="button" data-w="" class="${!eq.weapon ? 'on' : ''}">${IS_STAGE ? '✋ ' + t('k.hw_take_off') : (clsIcon[heroId] || '⚔️') + ' ' + t('k.hw_default_wpn')}</button>` + list.map((w) => {
          const own = owned.has(w.id);
          const on = eq.weapon === w.id;
          return `<button type="button" data-w="${w.id}" class="${on ? 'on' : ''}${own ? '' : ' lock'}">${w.icon} ${esc(w.name)}<small>${on ? t('k.hw_equipped') : own ? '' : FREE ? t('k.hw_free') : t('k.hw_locked')}</small></button>`;
        }).join('');
      }
    } else if (heroSel === 'back') {
      const list = ARMORS.filter((a) => a.back && (a.anyClass || a.classId === heroId));
      pick = list.length ? list.map((a) => {
        const own = owned.has(a.id);
        const on = hg.back === a.model;
        return `<button type="button" data-b="${a.id}" class="${on ? 'on' : ''}${own ? '' : ' lock'}">${a.icon} ${esc(a.name)}<small>${on ? t('k.hw_take_off') : own ? '' : FREE ? t('k.hw_free') : t('k.hw_locked')}</small></button>`;
      }).join('') : `<div class="kg-hint">${t('k.hw_no_items')}</div>`;
    } else if ((heroSel === 'body' || heroSel === 'skin') && skinLk) {
      pick = `<div class="kg-hint">🔒 ${t('k.noob_skin_lock', { n: String(nb!.skinNeed) })} · <b>${Math.min(nb!.rabFoot, nb!.skinNeed)}/${nb!.skinNeed}</b></div>`;
    } else if (heroSel === 'pet' && horseLk) {
      pick = `<div class="kg-hint">🔒 ${t('k.noob_horse_lock', { n: String(nb!.horseNeed) })}</div>`;
    } else if (heroSel === 'body') {
      const list = own1st(ARMORS.filter((a) => !a.back && (FREE || owned.has(a.id))));
      pick = list.length ? list.map((a) => {
        const on = eq.armor === a.id;
        return `<button type="button" data-a="${a.id}" class="${on ? 'on' : ''}${owned.has(a.id) ? '' : ' lock'}">${a.icon} ${esc(a.name)}<small>${note(on, owned.has(a.id))}</small></button>`;
      }).join('') : `<div class="kg-hint">${t('k.hw_no_items')}</div>`;
    } else if (heroSel === 'skin') {
      const list = own1st(SKINS.filter((s) => (FREE || owned.has(s.id)) && !kingLocked(s.id)));
      pick = list.length ? list.map((s) => {
        const on = eq.skin === s.id;
        return `<button type="button" data-k="${s.id}" class="${on ? 'on' : ''}${owned.has(s.id) ? '' : ' lock'}">${s.icon} ${esc(s.name)}<small>${note(on, owned.has(s.id))}</small></button>`;
      }).join('') : `<div class="kg-hint">${t('k.hw_no_items')}</div>`;
    } else if (heroSel === 'pet') {
      const has = g.cards.includes('basilisk');
      pick = (g.pet ? `<button type="button" data-p="">📋 ${t('k.horse_win')}</button>` : '') + PET_SKINS.filter((p) => (FREE || p.basil || !p.skin || owned.has(p.id)) && !kingLocked(p.id)).map((p) => {
        const ok = p.basil ? has : !p.skin || owned.has(p.id);
        return `<button type="button" data-p="${p.id}" class="${petOn(p) ? 'on' : ''}${ok ? '' : ' lock'}">${p.icon} ${t(p.nameKey)}<small>${p.basil && !has ? '🔒 ' + t('k.hs_need_card') : note(petOn(p), ok)}</small></button>`;
      }).join('');
    } else if (heroSel) pick = `<div class="kg-hint">${t('k.hw_no_items')}</div>`;
    const card = g.cards.includes('basilisk') && !g.fx;
    // Дрон 04.10 (стейдж): HydraNFT — бонусы и тестовый счётчик числа NFT.
    const hy = world.hydraInfo();
    const hydra = !IS_STAGE ? '' : `<div class="kg-hint">🐉 <b>HydraNFT: ${hy.n}/${hy.max}</b> — ${t('k.hydra_bonus', { n: String(hy.n), t: String(hy.tier), name: hy.fx })}</div>` + (hy.owned || !isDevUser() ? '' : `
      <div class="kg-hcmd"><button type="button" data-hy="-10">−10</button><button type="button" data-hy="-1">−1</button><button type="button" class="on" data-hy="1">+1</button><button type="button" class="on" data-hy="10">+10</button></div>
      <div class="kg-hint">${t('k.hydra_test')}</div>`);
    // Дрон 10.10 (9): умения надетых оружия и щита
    // Дрон 10.10 (10): у вещи свой уровень, умения открываются на 10 ур.; перебросить нельзя — только обнулить вещь (второе нажатие подтверждает)
    const wpnSk = !IS_STAGE ? '' : world.wpnInfo().map((w) => `<div class="kg-hint">${w.slot === 'w' ? '⚔️' : '🛡'} <b>${t('k.wpv_' + w.slot)} · ${t('k.lvl')} ${w.lvl}/${w.max}</b> · ${w.def ? '🛡' : '⚔️'} +${w.pct}%<br>${w.lvl >= w.max ? t('k.slv_max') : t('k.wlv_xp', { a: w.xp.toLocaleString(), b: w.need.toLocaleString() })}</div>`
        + w.pass.map((p) => `<div class="kg-hint">✨ <b style="color:${SKILL_RANK_COLOR[p.rank]}">${t('k.wpv_' + p.id)}</b>${p.tier ? ' ' + '★'.repeat(p.tier) : ''} <span class="kg-rank" style="color:${SKILL_RANK_COLOR[p.rank]};border-color:${SKILL_RANK_COLOR[p.rank]}">${t('k.rank_' + p.rank)}</span> · ${t('k.wpv_' + p.id + '_d', { v: String(p.val) })}</div>`).join('')
        + (w.pass.length ? '' : `<div class="kg-hint" style="opacity:.55">🔒 ${t('k.wlv_hidden', { n: String(w.n), l: String(w.from) })}</div>`)
        + `<div class="kg-hcmd"><button type="button" class="kg-wpreset${wpResetAsk === w.slot ? ' on' : ''}" data-ws="${w.slot}">🎲 ${wpResetAsk === w.slot ? t('k.wlv_reset_ask') : t('k.wlv_reset', { n: w.resetCost.toLocaleString() })}</button></div>`).join('');
    // Дрон 10.10 (стейдж): уровень надетого облика и его пассивные умения
    const sk = world.skinInfo();
    const skin = !sk ? '' : `<div class="kg-hint">🎭 <b>${esc(!skinLk && sDef ? sDef.name : t('k.slv_body'))} · ${t('k.lvl')} ${sk.lvl}/${sk.max}</b> · ❤ +${sk.hpPct}% · 🛡 +${sk.defPct}%<br>${sk.lvl >= sk.max ? t('k.slv_max') : t('k.slv_xp', { a: sk.xp.toLocaleString(), b: sk.need.toLocaleString() })}</div>`
      + sk.pass.map((p) => `<div class="kg-hint"${p.on ? '' : ' style="opacity:.55"'}>${p.on ? '✨' : '🔒'} <b style="color:${SKILL_RANK_COLOR[p.rank]}">${t('k.spv_' + p.id)}</b>${p.tier ? ' ' + '★'.repeat(p.tier) : ''} <span class="kg-rank" style="color:${SKILL_RANK_COLOR[p.rank]};border-color:${SKILL_RANK_COLOR[p.rank]}">${t('k.rank_' + p.rank)}</span> · ${p.on ? t('k.spv_' + p.id + '_d', { v: String(p.val) }) : t('k.slv_from', { n: String(p.from) })}</div>`).join('')
      + (sk.pass.length ? '' : `<div class="kg-hint" style="opacity:.55">🔒 ${t('k.slv_hidden')}</div>`)
      + `<div class="kg-hint" style="opacity:.7">${t('k.slv_ranks')}</div>`
      // Дрон 10.10 (3): обнулить облик за голду — уровень 1 и три новых случайных умения (второе нажатие подтверждает)
      + `<div class="kg-hcmd"><button type="button" class="kg-skreset${skResetAsk ? ' on' : ''}">🎲 ${skResetAsk ? t('k.slv_reset_ask') : t('k.slv_reset', { n: sk.resetCost.toLocaleString() })}</button></div>`;
    // Дрон 13.10: вкладка «Снаряжение» — надетые облик, оружие, щит и питомец: уровень, статы, выпавшие умения, обнуление за голду
    const ph = g.pet && !horseLk ? world.horseInfo() : null;
    const pSk = PET_SKINS.find((p) => (g.fx === 'basilisk' ? !!p.basil : !p.basil && p.skin === g.skin)) ?? PET_SKINS[0]!;
    const petSk = !IS_STAGE || !g.pet || horseLk ? '' : `<div class="kg-hint">${pSk.icon} <b>${t(pSk.nameKey)} · ${t('k.lvl')} ${ph ? ph.lvl : g.horseLvl}</b>${ph ? ` · ⚔ ${ph.atk} · 🛡 ${ph.def} · ❤ ${Math.ceil(ph.hp)}/${ph.maxHp}<br>${t('k.xp')} ${ph.xp} / ${ph.xpNeed}` : ''}</div>`
      + (ph && ph.resetCost ? (ph.role && ph.roleRank
        ? `<div class="kg-hint">✨ <b style="color:${SKILL_RANK_COLOR[ph.roleRank]}">${t('k.pr_' + ph.role)}</b> <span class="kg-rank" style="color:${SKILL_RANK_COLOR[ph.roleRank]};border-color:${SKILL_RANK_COLOR[ph.roleRank]}">${t('k.rank_' + ph.roleRank)}</span> · ${t('k.pr_' + ph.role + '_d', { v: String(ph.roleVal) })}</div>`
        : `<div class="kg-hint" style="opacity:.55">🔒 ${t('k.pr_hidden', { n: String(ph.roleFrom) })}</div>`) : '')
      + `<div class="kg-hcmd"><button type="button" class="kg-gearpet">📋 ${t('k.gear_pet_open')}</button></div>`;
    const gearTabs = '';   // Дрон 13.10: вкладка «Герой» убрана, в окне только снаряжение
    heroWin.innerHTML = `<div class="kg-foe-h"><b>${IS_STAGE ? '🎽 ' + t('k.gear_tab') : '🛡 ' + t('k.hero_win')}</b><button class="kg-x" type="button">✕</button></div>
      <div class="kg-foe-s"><span>❤ ${hg.hp}/${hg.maxHp}</span><span>⚔ ${hg.atk}</span><span>🛡 ${hg.def}</span>${hg.lvl ? `<span>⭐ ${t('k.lvl')} ${hg.lvl}</span>` : ''}</div>
      ${gearTabs}${IS_STAGE && heroTab === 'gear' ? (skin + wpnSk + petSk || `<div class="kg-hint">${t('k.hw_no_items')}</div>`) : `<div class="kg-doll">
        ${slot('skin', '🎭', 'k.hs_skin', skinLk ? '🔒' : sDef ? sDef.name : null)}
        <div class="kg-dollfig">${clsIcon[heroId] || '🧍'}</div>
        ${slot('weapon', '⚔️', 'k.slot_weapon', wpnVal, 'wpn')}
        ${slot('body', '👕', 'k.slot_body', skinLk ? '🔒' : aDef ? aDef.name : null)}
        ${slot('back', '🎒', 'k.slot_back', bDef ? bDef.name : null)}
        ${slot('legs', '👢', 'k.slot_legs', null)}
        ${slot('amulet', '📿', 'k.slot_amulet', null)}
        ${slot('pet', '🐎', 'k.slot_pet', petVal, 'pet')}
      </div>
      ${pick ? `<div class="kg-hpick">${pick}</div>` : `<div class="kg-hint">${t('k.hw_pick')}</div>`}
      ${card ? `<div class="kg-hint">🃏 ${t('k.hw_bag_card')}</div>` : ''}${hydra}`}`;
    heroWin.querySelectorAll<HTMLElement>('[data-ht]').forEach((el) => tap(el, () => { heroTab = el.dataset.ht === 'gear' ? 'gear' : 'doll'; heroSel = null; skResetAsk = false; wpResetAsk = ''; renderHero(); }));
    tap(heroWin.querySelector('.kg-gearpet'), () => setHorseWinOpen(true));
    tap(heroWin.querySelector('.kg-x'), () => setHeroOpen(false));
    tap(heroWin.querySelector('.kg-skreset'), () => {
      if (!skResetAsk) { skResetAsk = true; renderHero(); return; }
      skResetAsk = false;
      const msg = world?.skinReset() || '';
      if (msg) toast(msg, msg.startsWith('🎲'));
      if (world) renderRes(world.getInventory() as unknown as Record<string, number>);
      renderHero();
    });
    heroWin.querySelectorAll<HTMLElement>('.kg-wpreset').forEach((el) => tap(el, () => {
      const sl = el.dataset.ws === 'b' ? 'b' : 'w';
      if (wpResetAsk !== sl) { wpResetAsk = sl; renderHero(); return; }
      wpResetAsk = '';
      const msg = world?.wpnReset(sl) || '';
      if (msg) toast(msg, msg.startsWith('🎲'));
      if (world) renderRes(world.getInventory() as unknown as Record<string, number>);
      renderHero();
    }));
    const twoHandOn = (): boolean => noShieldWeapon(world?.heroGear().weapon);   // в руках лук или посох
    // Дрон 10.10 (14): надел щит — двуручный меч снимается
    const dropSword = (e: Record<string, string>): void => {
      if (!world || !twoHandSwordWeapon(WEAPONS.find((w) => w.id === e.weapon)?.model ?? world.heroGear().weapon)) return;
      delete e.weapon;
      void world.setHeroWeapon(null).then(() => {
        const f = overlay?.querySelector('#kg-fire');
        if (f) f.innerHTML = `${fireIcon(heroChoice)}${gpk('fire')}`;
        renderHero();
      });
    };
    heroWin.querySelectorAll<HTMLElement>('[data-hy]').forEach((el) => tap(el, () => { setHydraCount(hy.n + Number(el.dataset.hy)); renderHero(); }));
    heroWin.querySelectorAll<HTMLElement>('.kg-hslot').forEach((el) => tap(el, () => {
      const id = el.dataset.s || '';
      heroSel = heroSel === id ? null : id;
      renderHero();
    }));
    heroWin.querySelectorAll<HTMLElement>('.kg-hpick button[data-w]').forEach((el) => tap(el, () => {
      if (!world) return;
      const id = el.dataset.w || '';
      const def = WEAPONS.find((w) => w.id === id);
      if (id && !getOwned().has(id)) { if (!isDevUser()) { toast(t('k.hw_locked')); return; } addOwned(id); }   // стейдж: оружейная бесплатная
      const e = getEq();
      if (id) e.weapon = id; else delete e.weapon;
      // Дрон 10.10 (11): лук и посох двуручные — щит снимается
      const dropShield = !!def && (noShieldWeapon(def.model) || twoHandSwordWeapon(def.model));
      if (dropShield) delete e.armor;
      setEq(e);
      if (dropShield && world.heroGear().back) void world.setHeroBack(null).then(() => renderHero());
      void world.setHeroWeapon(def ? def.model : null).then(() => {
        const f = overlay?.querySelector('#kg-fire');
        if (f) f.innerHTML = `${fireIcon(heroChoice)}${gpk('fire')}`;
        renderHero();
      });
      renderHero();
    }));
    heroWin.querySelectorAll<HTMLElement>('.kg-hpick button[data-a]').forEach((el) => tap(el, () => {
      if (!world) return;
      const def = ARMORS.find((a) => a.id === el.dataset.a);
      if (!def) return;
      const e = getEq();
      const off = e.armor === def.id;
      if (!off && twoHandOn()) { toast('🛡 ' + t('k.hw_2h_no_shield')); return; }
      if (!off && !getOwned().has(def.id)) { if (!isDevUser()) { toast(t('k.hw_locked')); return; } addOwned(def.id); }
      if (off) delete e.armor; else { e.armor = def.id; dropSword(e); }   // слот брони один: комплект снимает щит со спины
      setEq(e);
      if (!off && world.heroGear().back) void world.setHeroBack(null).then(() => renderHero());
      renderHero();
    }));
    heroWin.querySelectorAll<HTMLElement>('.kg-hpick button[data-k]').forEach((el) => tap(el, () => {
      const def = SKINS.find((s) => s.id === el.dataset.k);
      if (!def) return;
      const e = getEq();
      const off = e.skin === def.id;
      if (!off && !getOwned().has(def.id)) { if (!isDevUser()) { toast(t('k.hw_locked')); return; } addOwned(def.id); }
      if (off) delete e.skin; else e.skin = def.id;
      setEq(e);
      renderHero();
      relookCb?.();   // облик — другая модель лорда: мир пересобирается
    }));
    heroWin.querySelectorAll<HTMLElement>('.kg-hpick button[data-p]').forEach((el) => tap(el, () => {
      if (!world) return;
      if (!el.dataset.p) { setHorseWinOpen(true); return; }
      const p = PET_SKINS.find((x) => x.id === el.dataset.p);
      if (!p) return;
      if (petOn(p)) { setHorseOpen(false); gearAct(world.setGearPet(null)); return; }
      if (p.basil && !world.gearInfo().cards.includes('basilisk')) { toast(t('k.basil_card_how')); return; }
      if (!p.basil && p.skin && !getOwned().has(p.id)) { if (!isDevUser()) { toast(t('k.hw_locked')); return; } addOwned(p.id); }
      const m1 = world.setGearPet('horse');
      const m2 = p.basil ? world.setGearFx('basilisk') : world.setGearSkin(p.skin);
      gearAct(m2 || m1);
    }));
    heroWin.querySelectorAll<HTMLElement>('.kg-hpick button[data-b]').forEach((el) => tap(el, () => {
      if (!world) return;
      const def = ARMORS.find((a) => a.id === el.dataset.b);
      if (!def) return;
      const off = world.heroGear().back === def.model;
      if (!off && twoHandOn()) { toast('🛡 ' + t('k.hw_2h_no_shield')); return; }
      if (!off && !getOwned().has(def.id)) { if (!isDevUser()) { toast(t('k.hw_locked')); return; } addOwned(def.id); }
      const e = getEq();
      if (off) { if (e.armor === def.id) delete e.armor; } else { e.armor = def.id; dropSword(e); }
      setEq(e);
      void world.setHeroBack(off ? null : def.model).then(() => renderHero());
    }));
  };
  const setHeroOpen = (open: boolean): void => {
    if (!heroWin) return;
    if (open) closeTabs('hero');
    else heroSel = null;
    heroWin.classList.toggle('open', open);
    heroBtn?.classList.toggle('on', open);
    renderHero();
  };
  // Окно лошади: статы, слоты снаряжения лошади (облик → окно скинов), взять/отпустить, команды.
  let petResetAsk = false;
  const renderHorseWin = (): void => {
    if (!horseWin || !world || !horseWin.classList.contains('open')) return;
    const g = world.gearInfo();
    const h = world.horseInfo();
    const psk = PET_SKINS.find((p) => (g.fx === 'basilisk' ? !!p.basil : !p.basil && p.skin === g.skin)) ?? PET_SKINS[0]!;
    const hic = psk.icon;
    const body = !g.pet ? `<div class="kg-hint">${t('k.hs_none')}</div>
        <div class="kg-hcmd"><button type="button" class="on" data-a="on">🐎 ${t('k.hs_put_on')}</button></div>`
      : `${h ? `${bar(h.hp, h.maxHp, 'hp')}
        <div class="kg-bar xp"><i style="width:${(h.xp / h.xpNeed * 100).toFixed(1)}%"></i><span>${t('k.xp')} ${h.xp} / ${h.xpNeed}</span></div>
        <div class="kg-hst"><span>⚔</span><b>${h.atk}</b><span>🛡</span><b>${h.def}</b><span>💪</span><b>${h.str}</b><span>🤸</span><b>${h.agi}</b><span>🫀</span><b>${h.sta}</b><span>📦</span><b>+${h.lvl * PET_CARRY_PER_LVL}</b>${petGatherBonus(h.lvl) > 0 ? `<span>⛏</span><b>+${petGatherBonus(h.lvl)}</b>` : ''}</div>` : ''}
        ${h && h.resetCost ? (h.role && h.roleRank
          ? `<div class="kg-hint">✨ <b style="color:${SKILL_RANK_COLOR[h.roleRank]}">${t('k.pr_' + h.role)}</b> <span class="kg-rank" style="color:${SKILL_RANK_COLOR[h.roleRank]};border-color:${SKILL_RANK_COLOR[h.roleRank]}">${t('k.rank_' + h.roleRank)}</span> · ${t('k.pr_' + h.role + '_d', { v: String(h.roleVal) })}</div>`
          : `<div class="kg-hint" style="opacity:.55">🔒 ${t('k.pr_hidden', { n: String(h.roleFrom) })}</div>`)
          + `<div class="kg-hcmd"><button type="button" class="kg-petreset${petResetAsk ? ' on' : ''}">🎲 ${petResetAsk ? t('k.pr_reset_ask') : t('k.pr_reset', { n: h.resetCost.toLocaleString() })}</button></div>` : ''}
        <div class="kg-hcmd">
          <button type="button" data-a="cmd" ${h ? '' : 'disabled'}>📋 ${t('k.hs_cmds')}</button>
        </div>`;   // Дрон 13.10: слоты седла, подков и попоны и «отпустить» убраны — только статы, обнуление и команды
    horseWin.innerHTML = `<div class="kg-foe-h"><b>${hic} ${t('k.horse_win')}${h ? ` · ${t('k.lvl')} ${h.lvl}` : ''}</b><button class="kg-x" type="button">✕</button></div>${body}`;
    tap(horseWin.querySelector('.kg-x'), () => setHorseWinOpen(false));
    // Дрон 12.10: обнулить питомца за голду — уровень 1 и новое случайное умение на 10 ур. (второе нажатие подтверждает)
    tap(horseWin.querySelector('.kg-petreset'), () => {
      if (!petResetAsk) { petResetAsk = true; renderHorseWin(); return; }
      petResetAsk = false;
      const msg = world?.petReset() || '';
      if (msg) toast(msg, msg.startsWith('🎲'));
      if (world) renderRes(world.getInventory() as unknown as Record<string, number>);
      renderHorseWin();
    });
    tap(horseWin.querySelector('[data-a="on"]'), () => world && gearAct(world.setGearPet('horse')));
    tap(horseWin.querySelector('[data-a="off"]'), () => { if (world) { setHorseOpen(false); gearAct(world.setGearPet(null)); } });
    tap(horseWin.querySelector('[data-a="cmd"]'), () => setHorseOpen(!hwin?.classList.contains('open')));
    horseWin.querySelectorAll<HTMLElement>('.kg-hslot').forEach((el) => tap(el, () => {
      toast(t('k.hw_no_items'));   // Дрон 13.10: облик питомца меняется только в оружейной
    }));
  };
  const setHorseWinOpen = (open: boolean): void => {
    if (!horseWin) return;
    horseWin.classList.toggle('open', open);
    petResetAsk = false;
    if (!open) hskWin?.classList.remove('open');
    renderHorseWin();
  };
  // Окно скинов лошади: обычный жеребец / Василиск (карточка за Ратушу 5).
  const renderSkins = (): void => {
    if (!hskWin || !world || !hskWin.classList.contains('open')) return;
    const g = world.gearInfo();
    const has = g.cards.includes('basilisk');
    const card = (id: string, ic: string, name: string, on: boolean, ok: boolean, note: string): string =>
      `<div class="kg-hsk${on ? ' on' : ''}${ok ? '' : ' lock'}" data-k="${id}"><i>${ic}</i><b>${name}</b><em>${on ? '✅ ' + t('k.hw_equipped') : ok ? t('k.hs_choose') : note}</em></div>`;
    // Дрон 05.10: облики из оружейной (раздел «Питомец») — купленные надеваются тут; на стейдже берутся бесплатно.
    const owned = getOwned();
    const list = PET_SKINS.filter((p) => (isDevUser() || p.basil || !p.skin || owned.has(p.id)) && !kingLocked(p.id));
    hskWin.innerHTML = `<div class="kg-foe-h"><b>🎨 ${t('k.hs_skins_win')}</b><button class="kg-x" type="button">✕</button></div>
      <div class="kg-hsks">
        ${list.map((p) => p.basil
          ? card(p.id, p.icon, t(p.nameKey), g.fx === 'basilisk', has, '🔒 ' + t('k.hs_need_card'))
          : card(p.id, p.icon, t(p.nameKey), !g.fx && g.skin === p.skin, !p.skin || owned.has(p.id) || isDevUser(), t('k.hw_locked'))).join('')}
      </div>
      <div class="kg-hint">${t('k.hs_skin_hint')}</div>
      ${!g.pet ? `<div class="kg-hint">${t('k.basil_need_pet')}</div>` : ''}`;
    tap(hskWin.querySelector('.kg-x'), () => setSkinsOpen(false));
    hskWin.querySelectorAll<HTMLElement>('.kg-hsk').forEach((el) => tap(el, () => {
      const p = PET_SKINS.find((x) => x.id === el.dataset.k);
      if (!world || !p) return;
      if (p.basil) { if (!has) { toast(t('k.basil_card_how')); return; } gearAct(world.setGearFx('basilisk')); return; }
      if (p.skin && !owned.has(p.id)) { if (!isDevUser()) { toast(t('k.hw_locked')); return; } addOwned(p.id); }   // стейдж: оружейная бесплатная
      gearAct(world.setGearSkin(p.skin));
    }));
  };
  const setSkinsOpen = (open: boolean): void => {
    if (!hskWin) return;
    hskWin.classList.toggle('open', open);
    renderSkins();
  };
  for (const w of [heroWin, horseWin, hskWin]) { w?.addEventListener('pointerdown', (e) => e.stopPropagation()); makeDraggable(w, 450); }
  tap(heroBtn, () => setHeroOpen(!heroWin?.classList.contains('open')));   // Дрон 13.10: кнопка окна героя лежит в веере короны
  if (heroTimer) clearInterval(heroTimer);
  heroTimer = window.setInterval(() => {
    if (!world || !heroWin || !overlay) { clearInterval(heroTimer); heroTimer = 0; return; }
    const g = world.gearInfo();
    if (heroN) heroN.textContent = g.cards.includes('basilisk') && !g.fx ? '1' : '';
    if (heroWin.classList.contains('open') && heroState() !== heroSig) renderHero();
    renderHorseWin();
  }, 700);
  // Действия для клавиатуры/джойстика (Дрон 29.09, окно настроек 🎮).
  const horseCmd = (c: HorseCmd): void => { const m = world?.horseCommand(c); if (m) toast(m, true); if (hwin?.classList.contains('open')) renderHorse(); };
  ctlActions = {
    inv: toggleInv,
    eat: () => { if (!world || IS_STAGE) return; if (world.eatFood()) toast(`🍖 ${t('k.ate')}`, true); else toast(t(world.heroInFight() ? 'k.eat_fight' : 'k.no_food')); if (inv?.classList.contains('open')) renderInv(); },
    open_loot: () => world?.openNearestLoot(),
    loot: () => { const got = world?.takeLoot(); bag?.classList.remove('open'); if (got) toast(`🎒 +${got.gold} 🪙` + (got.food > 0 ? `  +${got.food} 🍖` : ''), true); },
    horse: () => { if (world?.horseInfo()) setHorseOpen(!hwin?.classList.contains('open')); },
    mount: () => { const m = world?.requestMount(); if (m) toast(m, m !== t('k.h_busy')); if (hwin?.classList.contains('open')) renderHorse(); },
    h_follow: () => horseCmd('follow'),
    h_guard: () => horseCmd('guard'),
    h_stay: () => horseCmd('stay'),
    h_attack: () => horseCmd('attack'),
    fire: () => world?.fire(),
    jump: () => world?.jump(),   // Олег 30.09: пробел — прыжок на ПК
    interact: () => { const m = world?.interact(); if (m) toast(m, m !== t('k.h_busy')); if (hwin?.classList.contains('open')) renderHorse(); },
    zoom_in: () => world?.camZoom(0.8),
    zoom_out: () => world?.camZoom(1.25),
    map: () => mapToggle?.(),
    crown: () => { const b = overlay?.querySelector('#kg-nl-btn') as HTMLElement | null; if (b && nlPanel) { noobHintSet(1); closeTabs('nl'); nlPanel.toggleFan(b); } },
  };
}

// ——— Дрон 29.09: окно «🎮 Настройки игры» — вкладки Джойстик / Клавиатура: назначение кнопок
// для инвентаря, лошади и выстрела. Хранится локально (surv:kw-ctl).
type CtlAction = 'mv_up' | 'mv_down' | 'mv_left' | 'mv_right' | 'cam_left' | 'cam_right'
  | 'inv' | 'eat' | 'open_loot' | 'loot' | 'horse' | 'mount' | 'h_follow' | 'h_guard' | 'h_stay' | 'h_attack' | 'fire'
  | 'zoom_in' | 'zoom_out' | 'map' | 'jump' | 'sprint' | 'crouch' | 'interact' | 'crown';
// Дрон 29.09: движение и поворот камеры — «удерживаемые» действия (работают, пока кнопка зажата).
const CTL_HOLD: CtlAction[] = ['mv_up', 'mv_down', 'mv_left', 'mv_right', 'cam_left', 'cam_right'];
const CTL_ACTIONS: { id: CtlAction; ic: string; lb: string }[] = [
  { id: 'mv_up', ic: '⬆️', lb: 'k.mv_up' }, { id: 'mv_down', ic: '⬇️', lb: 'k.mv_down' },
  { id: 'mv_left', ic: '⬅️', lb: 'k.mv_left' }, { id: 'mv_right', ic: '➡️', lb: 'k.mv_right' },
  { id: 'cam_left', ic: '↪️', lb: 'k.cam_left' }, { id: 'cam_right', ic: '↩️', lb: 'k.cam_right' },
  { id: 'inv', ic: '🎒', lb: 'k.inv' }, { id: 'open_loot', ic: '💀', lb: 'k.open_loot' }, { id: 'loot', ic: '✅', lb: 'k.take_all' },
  { id: 'horse', ic: '🐎', lb: 'k.horse_btn' }, { id: 'mount', ic: '🏇', lb: 'k.h_mount' },
  { id: 'h_follow', ic: '🐾', lb: 'k.h_follow' }, { id: 'h_guard', ic: '🛡', lb: 'k.h_guard' },
  { id: 'h_stay', ic: '✋', lb: 'k.h_stay' }, { id: 'h_attack', ic: '⚔', lb: 'k.h_attack' }, { id: 'fire', ic: '🏹', lb: 'k.fire' }, { id: 'jump', ic: '🦘', lb: 'k.jump' }, { id: 'sprint', ic: '🏃', lb: 'k.sprint' }, { id: 'crouch', ic: '🧎', lb: 'k.crouch' }, { id: 'interact', ic: '✋', lb: 'k.interact' },
  { id: 'zoom_in', ic: '🔍', lb: 'k.zoom_in' }, { id: 'zoom_out', ic: '🔭', lb: 'k.zoom_out' }, { id: 'map', ic: '🗺️', lb: 'k.worldmap' }, { id: 'crown', ic: '👑', lb: 'k.ctl_crown' },
];
// Дрон 29.09: зум повторяется при удержании клавиши.
const CTL_REPEAT: CtlAction[] = ['zoom_in', 'zoom_out'];
const CTL_KEY = 'surv:kw-ctl';
const CTL_DEF_KB: Record<CtlAction, string> = { mv_up: 'KeyW', mv_down: 'KeyS', mv_left: 'KeyA', mv_right: 'KeyD', cam_left: 'KeyQ', cam_right: '', inv: 'KeyI', eat: 'KeyV', open_loot: 'KeyG', loot: 'KeyT', horse: 'KeyH', mount: 'KeyR', h_follow: 'Digit1', h_guard: 'Digit2', h_stay: 'Digit3', h_attack: 'Digit4', fire: 'KeyE',
  zoom_in: 'Equal', zoom_out: 'Minus', map: 'KeyM', jump: 'Space', sprint: 'ShiftLeft', crouch: 'KeyC', interact: 'KeyF', crown: '' };
// Стандартная раскладка геймпада: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 12-15 крестовина ↑↓←→.
// Дрон 29.09: движение/камера на джойстике — только стиками (из вкладки «Джойстик» убраны), освободившиеся LB/RB — зум, Start — карта.
const CTL_DEF_GP: Record<CtlAction, number> = { mv_up: -1, mv_down: -1, mv_left: -1, mv_right: -1, cam_left: -1, cam_right: -1,
  inv: 3, eat: 1, open_loot: 0, loot: -1, horse: 2, mount: 6, h_follow: 8, h_guard: -1, h_stay: -1, h_attack: -1, fire: 7, jump: -1, sprint: -1, crouch: -1, interact: -1,
  zoom_in: 5, zoom_out: 4, map: 9, crown: 12 };
const GP_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', '↑', '↓', '←', '→', 'Home'];
let ctlActions: Partial<Record<CtlAction, () => void>> = {};
let mapToggle: (() => void) | null = null;
let ctl: { kb: Record<CtlAction, string>; gp: Record<CtlAction, number> } | null = null;
let ctlCapture: { kind: 'kb' | 'gp'; id: CtlAction } | null = null;
let ctlTab: 'gp' | 'kb' = 'gp';
let onCtlKey: ((e: KeyboardEvent) => void) | null = null;
let gpTimer = 0;
let gpPrev: boolean[] = [];
let onCtlKeyUp: ((e: KeyboardEvent) => void) | null = null;
const kbHeld = new Set<CtlAction>();
// Дрон 13.10 (3): кнопки атаки на экране нет. Кнопка атаки пада выбирает цель: каждое нажатие берёт следующего
// противника по близости, двойное нажатие — лорд идёт бить выбранного.
let gpFoeT = 0;
function gpFoePress(): void {
  const now = performance.now();
  const dbl = now - gpFoeT < 350;
  gpFoeT = dbl ? 0 : now;
  if (dbl) world?.attackFoe(); else world?.cycleFoe();
}
let fireKeyT = 0;          // Олег 30.09: удержание клавиши выстрела → автострельба
let fireKeyAuto = false;
const gpHeld = new Set<CtlAction>();
let gpStick = [0, 0, 0, 0];
const gpRest = new Map<number, boolean[]>();   // оси, «занятые» в покое (курки), по слоту пада
/** Стики + зажатые кнопки движения/камеры → оси мира (знаки как у тач-джойстиков: y вниз +). */
function pushPadAxes(): void {
  if (!world) return;
  const h = (id: CtlAction): number => (kbHeld.has(id) || gpHeld.has(id) ? 1 : 0);
  const cl = (v: number): number => Math.max(-1, Math.min(1, v));
  world.setPadAxes(
    cl(gpStick[0]! + h('mv_right') - h('mv_left')), cl(gpStick[1]! + h('mv_down') - h('mv_up')),
    cl(gpStick[2]! + h('cam_right') - h('cam_left')), cl(gpStick[3]!));
}

function loadCtl(): { kb: Record<CtlAction, string>; gp: Record<CtlAction, number> } {
  if (ctl) return ctl;
  let o: { kb?: Record<string, unknown>; gp?: Record<string, unknown> } | null = null;
  try { o = JSON.parse(localStorage.getItem(CTL_KEY) || 'null'); } catch { o = null; }
  const kb = { ...CTL_DEF_KB }, gp = { ...CTL_DEF_GP };
  const fresh: CtlAction[] = [];
  for (const a of CTL_ACTIONS) {
    const k = o?.kb?.[a.id]; if (typeof k === 'string') kb[a.id] = k.slice(0, 24);
    const g = o?.gp?.[a.id]; if (typeof g === 'number' && Number.isInteger(g) && g >= -1 && g < 32) gp[a.id] = g;
    if (o && (o.kb?.[a.id] === undefined || o.gp?.[a.id] === undefined)) fresh.push(a.id);
  }
  // Новые действия из старого сохранения: их кнопка по умолчанию снимается с прежних действий.
  for (const id of fresh) for (const a of CTL_ACTIONS) {
    if (fresh.includes(a.id)) continue;
    if (kb[id] && kb[a.id] === kb[id]) kb[a.id] = '';
    if (gp[id] >= 0 && gp[a.id] === gp[id]) gp[a.id] = -1;
  }
  // Олег 30.09: E теперь «выстрел». В старых сохранениях E стояла на «съесть» — переносим её на F.
  if (kb.fire === 'KeyE' && (kb.eat === 'KeyE' || !kb.eat || kb.eat === kb.interact)) kb.eat = 'KeyV';
  // Олег 30.09 (классика): прыжок — пробел, бег — Shift; C — присед (поворот камеры с C снят — есть мышь).
  if (!kb.jump || kb.jump === kb.sprint) kb.jump = 'Space';
  if (kb.cam_right && kb.cam_right === kb.crouch) kb.cam_right = '';
  ctl = { kb, gp };
  return ctl;
}
function saveCtl(): void { try { localStorage.setItem(CTL_KEY, JSON.stringify(ctl)); } catch { /* */ } }
function keyName(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return ({ Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt', Tab: 'Tab', Enter: 'Enter', Backquote: '`', Equal: '=', Minus: '-' } as Record<string, string>)[code] || code;
}
function gpName(i: number): string { return i < 0 ? '—' : (GP_NAMES[i] || `#${i}`); }
/** Дрон 29.09: бейдж кнопки геймпада в левом нижнем углу элемента (виден только при подключённом паде — класс kg-gp). */
function gpk(id: CtlAction): string {
  const i = loadCtl().gp[id];
  return `<i class="kg-gpk" data-gpk="${id}">${i >= 0 ? escHtml(gpName(i)) : ''}</i>`;
}
function refreshGpk(): void {
  const c = loadCtl();
  overlay?.querySelectorAll<HTMLElement>('.kg-gpk').forEach((el) => {
    const i = c.gp[el.dataset.gpk as CtlAction];
    el.textContent = i >= 0 ? gpName(i) : '';
  });
}

function renderSettings(): void {
  const el = overlay?.querySelector('#kg-set') as HTMLElement | null;
  if (!el) return;
  const c = loadCtl();
  const pads = (navigator.getGamepads?.() || []).filter(Boolean) as Gamepad[];
  const rows = CTL_ACTIONS.filter((a) => ctlTab === 'kb' || !CTL_HOLD.includes(a.id)).map((a) => {
    const cap = ctlCapture && ctlCapture.kind === ctlTab && ctlCapture.id === a.id;
    const v = ctlTab === 'kb' ? keyName(c.kb[a.id]) : gpName(c.gp[a.id]);
    return `<div class="kg-setrow"><span>${a.ic} ${t(a.lb)}</span><button type="button" data-b="${a.id}" class="${cap ? 'on' : ''}">${cap ? t('k.set_press') : escHtml(v)}</button></div>`;
  }).join('');
  el.innerHTML = `<div class="kg-foe-h"><b>🎮 ${t('k.settings')}</b><button class="kg-x" type="button" data-x="1">✕</button></div>
    <div class="kg-settabs"><button type="button" data-t="gp" class="${ctlTab === 'gp' ? 'on' : ''}">🕹️ ${t('k.set_gp')}</button><button type="button" data-t="kb" class="${ctlTab === 'kb' ? 'on' : ''}">⌨️ ${t('k.set_kb')}</button></div>
    <div class="kg-hint">${ctlTab === 'gp' ? (pads.length ? `✅ ${escHtml(pads[0]!.id.slice(0, 40))}` : t('k.set_gp_none')) : t('k.set_kb_hint')}</div>
    ${ctlTab === 'gp' ? `<div class="kg-hint">🕹️ ${t('k.set_sticks')}</div><div class="kg-hint">👑 ${t('k.set_crown_hint')}</div>` : ''}
    <div class="kg-setlist">${rows}</div>
    <div class="kg-hint">${t('k.set_tap_hint')}</div>
    <div class="kg-hcmd"><button type="button" data-r="1">↺ ${t('k.set_reset')}</button></div>
    <div class="kg-setsec">🎥 ${t('k.cam_title')}</div>
    <div class="kg-settabs"><button type="button" data-cf="0" class="${world?.getCamFollow() ? '' : 'on'}">${t('k.cam_free')}</button><button type="button" data-cf="1" class="${world?.getCamFollow() ? 'on' : ''}">${t('k.cam_follow')}</button></div>
    <div class="kg-hint">${t('k.cam_hint')}</div>
    <div class="kg-setsec">🎚 ${t('k.gq_title')}</div>
    <div class="kg-settabs">${(ULTRA_OK ? [0, 1, 2, 3] : [0, 1, 2]).map((q) => `<button type="button" data-q="${q}" class="${getQuality() === q ? 'on' : ''}">${t('k.gq' + q)}</button>`).join('')}</div>
    <div class="kg-hint">${t('k.gq_hint')}</div>`;
  const tp = (b: Element | null, fn: () => void): void => b?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
  tp(el.querySelector('[data-x]'), () => { ctlCapture = null; el.classList.remove('open'); });
  el.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => tp(b, () => { ctlTab = b.dataset.t as 'gp' | 'kb'; ctlCapture = null; renderSettings(); }));
  el.querySelectorAll<HTMLElement>('[data-b]').forEach((b) => tp(b, () => {
    const id = b.dataset.b as CtlAction;
    ctlCapture = ctlCapture && ctlCapture.id === id && ctlCapture.kind === ctlTab ? null : { kind: ctlTab, id };
    gpPrev = [];
    renderSettings();
  }));
  // Дрон 30.09: 3 варианта графики прямо в 🎮 — применяем перезаходом (как в ⚙️).
  el.querySelectorAll<HTMLElement>('[data-q]').forEach((b) => tp(b, () => {
    const q = Number(b.dataset.q) as QualityLevel;
    if (q === getQuality()) return;
    setQuality(q, true);
    try { sessionStorage.setItem('surv:menu', '1'); } catch { /* */ }
    try { location.reload(); } catch { /* */ }
  }));
  // Владелец 13.10: камера — обычная или «за спиной»; действует сразу, без перезахода.
  el.querySelectorAll<HTMLElement>('[data-cf]').forEach((b) => tp(b, () => { world?.setCamFollow(b.dataset.cf === '1'); renderSettings(); }));
  tp(el.querySelector('[data-fm]'), () => { ctlCapture = null; el.classList.remove('open'); setFireEdit(true); });
  tp(el.querySelector('[data-fr]'), () => { try { localStorage.removeItem(FIRE_POS_KEY); } catch { /* */ } applyFirePos(); toast(`✅ ${t('k.set_saved')}`, true); });
  tp(el.querySelector('[data-r]'), () => {
    const cc = loadCtl();
    if (ctlTab === 'kb') cc.kb = { ...CTL_DEF_KB }; else cc.gp = { ...CTL_DEF_GP };
    ctlCapture = null; saveCtl(); refreshGpk(); renderSettings();
  });
}
// ── Дрон 30.09: кнопку атаки можно передвинуть (позиция — доли экрана, localStorage) ──
const FIRE_POS_KEY = 'kw_firepos';
let fireEdit = false;
function applyFirePos(): void {
  const w = overlay?.querySelector('.kg-firewrap') as HTMLElement | null;
  if (!w) return;
  let p: { x: number; y: number } | null = null;
  try { p = JSON.parse(localStorage.getItem(FIRE_POS_KEY) || 'null'); } catch { /* */ }
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
    w.style.left = (p.x * 100).toFixed(2) + '%'; w.style.top = (p.y * 100).toFixed(2) + '%';
    w.style.right = 'auto'; w.style.bottom = 'auto'; w.style.transform = 'translate(-50%,-50%)';
  } else {
    w.style.left = w.style.top = w.style.right = w.style.bottom = w.style.transform = '';
  }
}
function setFireEdit(on: boolean): void {
  fireEdit = on;
  overlay?.querySelector('.kg-firewrap')?.classList.toggle('kg-moving', on);
  let done = overlay?.querySelector('#kg-fire-done') as HTMLElement | null;
  if (on && !done && overlay) {
    done = document.createElement('div');
    done.id = 'kg-fire-done'; done.className = 'kg-fire-done';
    done.innerHTML = `<span>✋ ${t('k.fire_move_hint')}</span><button type="button">✅ ${t('k.fire_done')}</button>`;
    done.addEventListener('pointerdown', (e) => e.stopPropagation());
    done.querySelector('button')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); setFireEdit(false); toast(`✅ ${t('k.set_saved')}`, true); });
    overlay.appendChild(done);
  } else if (!on) done?.remove();
}
function bindFireMove(): void {
  const w = overlay?.querySelector('.kg-firewrap') as HTMLElement | null;
  if (!w || !overlay) return;
  applyFirePos();
  let dragId = -1;
  const move = (e: PointerEvent): void => {
    if (!overlay) return;
    const r = overlay.getBoundingClientRect();
    const x = Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / Math.max(1, r.width)));
    const y = Math.min(0.95, Math.max(0.08, (e.clientY - r.top) / Math.max(1, r.height)));
    try { localStorage.setItem(FIRE_POS_KEY, JSON.stringify({ x: +x.toFixed(4), y: +y.toFixed(4) })); } catch { /* */ }
    applyFirePos();
  };
  // capture: в режиме перемещения кнопка не стреляет, а тянется пальцем/мышью
  w.addEventListener('pointerdown', (e) => {
    if (!fireEdit) return;
    e.preventDefault(); e.stopPropagation();
    dragId = e.pointerId;
    try { w.setPointerCapture(e.pointerId); } catch { /* */ }
    move(e);
  }, true);
  w.addEventListener('pointermove', (e) => { if (fireEdit && e.pointerId === dragId) { e.preventDefault(); move(e); } });
  const up = (e: PointerEvent): void => { if (e.pointerId === dragId) dragId = -1; };
  w.addEventListener('pointerup', up);
  w.addEventListener('pointercancel', up);
}

/** Назначить кнопку: снимаем её с других действий, чтобы одна кнопка = одно действие. */
function assignCtl(kind: 'kb' | 'gp', id: CtlAction, v: string | number): void {
  const c = loadCtl();
  if (kind === 'kb') { for (const a of CTL_ACTIONS) if (c.kb[a.id] === v) c.kb[a.id] = ''; c.kb[id] = String(v); }
  else { for (const a of CTL_ACTIONS) if (c.gp[a.id] === v) c.gp[a.id] = -1; c.gp[id] = Number(v); }
  ctlCapture = null;
  saveCtl();
  refreshGpk();
  renderSettings();
  toast(`✅ ${t('k.set_saved')}`, true);
}

function bindControls(): void {
  if (!overlay) return;
  const setEl = overlay.querySelector('#kg-set') as HTMLElement | null;
  const setBtn = overlay.querySelector('#kg-set-btn') as HTMLElement | null;
  setBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!setEl) return;
    const open = !setEl.classList.contains('open');
    ctlCapture = null;
    if (open) { closeTabs('set'); renderSettings(); }
    setEl.classList.toggle('open', open);
  });
  setEl?.addEventListener('pointerdown', (e) => e.stopPropagation());
  fireEdit = false;
  bindFireMove();
  loadCtl();
  if (onCtlKey) window.removeEventListener('keydown', onCtlKey);
  onCtlKey = (e: KeyboardEvent): void => {
    if (!overlay || !world) return;
    const tg = e.target as HTMLElement | null;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    if (ctlCapture && ctlCapture.kind === 'kb') {
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Escape') { ctlCapture = null; renderSettings(); return; }
      assignCtl('kb', ctlCapture.id, e.code);
      return;
    }
    const c = loadCtl();
    const a = CTL_ACTIONS.find((x) => c.kb[x.id] && c.kb[x.id] === e.code);
    if (!a) return;
    e.preventDefault();
    if (CTL_HOLD.includes(a.id)) { kbHeld.add(a.id); pushPadAxes(); return; }
    if (a.id === 'sprint' || a.id === 'crouch') {
      if (a.id === 'sprint') world.setSprint(true); else world.setCrouch(true);
      return;
    }
    if (a.id === 'fire') {
      if (e.repeat) return;
      ctlActions.fire?.();
      if (fireKeyT) clearTimeout(fireKeyT);
      fireKeyT = window.setTimeout(() => { fireKeyT = 0; fireKeyAuto = true; world?.setAutoFire(true); }, 350);
      return;
    }
    if (e.repeat && !CTL_REPEAT.includes(a.id)) return;
    ctlActions[a.id]?.();
  };
  window.addEventListener('keydown', onCtlKey, true);
  if (onCtlKeyUp) window.removeEventListener('keyup', onCtlKeyUp, true);
  onCtlKeyUp = (e: KeyboardEvent): void => {
    const c = loadCtl();
    let ch = false;
    for (const id of CTL_HOLD) if (c.kb[id] === e.code && kbHeld.delete(id)) ch = true;
    if (c.kb.sprint === e.code) world?.setSprint(false);
    if (c.kb.crouch === e.code) world?.setCrouch(false);
    if (c.kb.fire === e.code) {
      if (fireKeyT) { clearTimeout(fireKeyT); fireKeyT = 0; }
      if (fireKeyAuto) { fireKeyAuto = false; world?.setAutoFire(false); }
    }
    if (ch) pushPadAxes();
  };
  window.addEventListener('keyup', onCtlKeyUp, true);
  window.addEventListener('blur', () => { kbHeld.clear(); gpHeld.clear(); pushPadAxes(); });
  // Джойстик: опрос нажатий (фронт кнопки), назначение при захвате.
  if (gpTimer) clearInterval(gpTimer);
  let padsSeen = 0;
  gpTimer = window.setInterval(() => {
    if (!overlay) { clearInterval(gpTimer); gpTimer = 0; return; }
    const pads = (navigator.getGamepads?.() || []).filter(Boolean) as Gamepad[];
    if (pads.length !== padsSeen) {
      padsSeen = pads.length;
      gpRest.clear();
      overlay.classList.toggle('kg-gp', pads.length > 0);
      if (setEl?.classList.contains('open') && ctlTab === 'gp') renderSettings();
      if (pads.length) toast(`🕹️ ${t('k.set_gp_on')}`, true);
    }
    // Дрон 29.09: пад может сидеть не в первом слоте (iOS/WebKit) — кнопки сливаем по всем, стики берём самые отклонённые.
    if (!pads.length) { gpPrev = []; if (gpHeld.size || gpStick.some((v) => v)) { gpHeld.clear(); gpStick = [0, 0, 0, 0]; pushPadAxes(); } return; }
    const now: boolean[] = [];
    const st = [0, 0, 0, 0];
    for (const p of pads) {
      p.buttons.forEach((b, i) => { if (b && (b.pressed || b.value > 0.5)) now[i] = true; });
      // Нестандартный маппинг: на месте оси правого стика может оказаться курок (в покое ≈ ±1) — такую ось не слушаем.
      // Дрон 30.09: пад виден странице только после первого действия на нём — если «разбудили» левым стиком,
      // оси 0/1 в первом опросе отклонены и раньше глушились навсегда (движение мёртвое). Оси 0/1 — всегда левый стик,
      // а при mapping 'standard' (iOS/большинство Android) все 4 оси — стики по спецификации.
      const rest = gpRest.get(p.index) || (gpRest.set(p.index, p.axes.slice(0, 4).map((v, k) => k >= 2 && p.mapping !== 'standard' && Math.abs(v || 0) > 0.6)), gpRest.get(p.index)!);
      for (let k = 0; k < 4; k++) { if (rest[k]) continue; const v = p.axes[k] || 0; if (Math.abs(v) > Math.abs(st[k]!)) st[k] = v; }
    }
    const dz = (x: number, y: number): [number, number] => {
      const m = Math.hypot(x, y);
      if (m < 0.18) return [0, 0];
      const sc = Math.min(1, (m - 0.18) / 0.82) / m;
      return [x * sc, y * sc];
    };
    const [mx, my] = dz(st[0]!, st[1]!), [lx, ly] = dz(st[2]!, st[3]!);
    gpStick = [mx, my, lx, ly];
    const c = loadCtl();
    if (!ctlCapture && gpMenu(now, gpPrev, mx, my, c)) { gpHeld.clear(); gpStick = [0, 0, 0, 0]; gpPrev = now; pushPadAxes(); return; }
    gpHeld.clear();   // Дрон 29.09: движение/камера с кнопок пада отключены — только стики
    for (const id of CTL_REPEAT) if (c.gp[id] >= 0 && now[c.gp[id]] && gpPrev[c.gp[id]]) world?.camZoom(id === 'zoom_in' ? 0.97 : 1.03);
    for (let i = 0; i < now.length; i++) {
      if (!now[i] || gpPrev[i]) continue;
      if (ctlCapture && ctlCapture.kind === 'gp') { assignCtl('gp', ctlCapture.id, i); break; }
      const a = CTL_ACTIONS.find((x) => c.gp[x.id] === i && !CTL_HOLD.includes(x.id));
      if (a && !CTL_HOLD.includes(a.id)) { if (a.id === 'fire') gpFoePress(); else ctlActions[a.id]?.(); }
    }
    gpPrev = now;
    pushPadAxes();
  }, 30);
}

// Дрон 13.10: кнопка пада «👑 Корона» раскрывает веер. Пока открыт веер или панель Новых Земель, пад занят только ими:
// левый стик листает (кнопки веера, вкладки панели), A выбирает раздел, B или кнопка короны закрывает. Закрыли — пад снова управляет игрой.
let gpFanEl: HTMLElement | null = null;
let gpNavT = 0;
let fanActivate: ((b: HTMLElement) => void) | null = null;
function gpFanFocus(b: HTMLElement | null): void { if (gpFanEl === b) return; gpFanEl?.classList.remove('gpf'); gpFanEl = b; b?.classList.add('gpf'); }
// Дрон 13.10 (2): раздел, открытый из веера (рюкзак, герой, питомец, квесты, настройки, Новые Земли…), тоже держит пад:
// стик переводит выбор по кнопкам раздела, A нажимает, B или кнопка короны закрывает раздел. Игра получает пад, когда закрыто всё.
// Палитры «Модели» и «Орудия» и карта мира пад не забирают: там лорд ходит и ставит постройку на месте.
const GP_SECS = ['#kg-confirm', '#kg-site', '#kg-set', '#kg-hskins', '#kg-horsewin', '#kg-hero', '#kg-inv', '#kg-gearmenu', '#kg-lord', '#nl-root', '#kg-noob', '#kg-hwin'];
const GP_SEC_BTN: Record<string, string> = { '#kg-gearmenu': '#kg-gear', '#kg-noob': '#kg-noob-btn', '#kg-hwin': '#kg-horse-btn', '#kg-inv': '#kg-inv-btn', '#kg-hero': '#kg-hero-btn' };
const GP_PICK = 'button,input,select,[data-a],.kg-hslot,.kg-hsk,.kg-act';
const GP_CLOSE = '.kg-x,.nl-x,[data-x],[data-a="x"],[data-c="no"]';
let gpSecPos: [number, number] | null = null;
function gpSection(): [string, HTMLElement] | null {
  for (const s of GP_SECS) {
    const el = overlay?.querySelector(s) as HTMLElement | null;
    if (el && el.classList.contains('open') && !el.classList.contains('closing') && el.getClientRects().length) return [s, el];
  }
  return null;
}
function gpPress(b: HTMLElement): void {
  if (b instanceof HTMLInputElement || b instanceof HTMLSelectElement) { b.focus(); return; }
  const r = b.getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fbPass = true;
  try { b.dispatchEvent(new PointerEvent('pointerdown', init)); b.dispatchEvent(new PointerEvent('pointerup', init)); b.click(); } finally { fbPass = false; }
}
function gpSecMenu(s: string, el: HTMLElement, hit: (i: number) => boolean, back: boolean, mx: number, my: number): void {
  if (back) {
    gpFanFocus(null); gpSecPos = null;
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (s === '#nl-root') { nlPanel?.close(); return; }
    const x = (el.querySelector(GP_CLOSE) || (GP_SEC_BTN[s] ? overlay?.querySelector(GP_SEC_BTN[s]!) : null) || el) as HTMLElement;
    gpPress(x);
    if (el.classList.contains('open')) el.classList.remove('open');
    return;
  }
  const btns = Array.from(el.querySelectorAll<HTMLElement>(GP_PICK)).filter((b) => !(b as HTMLButtonElement).disabled && b.getClientRects().length > 0);
  const mid = (b: HTMLElement): [number, number] => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const focus = (b: HTMLElement | null): void => { gpFanFocus(b); if (b) { gpSecPos = mid(b); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } };
  if (!gpFanEl || !btns.includes(gpFanEl)) {
    // Раздел перерисовался или только что открылся: берём кнопку на прежнем месте, иначе первую (не крестик).
    let pick: HTMLElement | null = null, bd = Infinity;
    const p = gpSecPos;
    if (p) for (const b of btns) { const [x, y] = mid(b), dd = Math.hypot(x - p[0], y - p[1]); if (dd < bd) { bd = dd; pick = b; } }
    focus(pick || btns.find((b) => !b.matches(GP_CLOSE)) || btns[0] || null);
  }
  const cur = gpFanEl;
  if (cur && hit(0)) { gpPress(cur); return; }
  const m = Math.hypot(mx, my), ts = performance.now();
  if (m <= 0.5) { gpNavT = 0; return; }
  if (ts < gpNavT) return;
  let best: HTMLElement | null = null, bs = Infinity;
  if (cur) {
    const [cx, cy] = mid(cur);
    for (const b of btns) {
      if (b === cur) continue;
      const [x, y] = mid(b), dx = x - cx, dy = y - cy, dist = Math.hypot(dx, dy);
      if (dist < 1) continue;
      const cos = (dx * mx + dy * my) / (dist * m);
      if (cos < 0.45) continue;
      const sc = dist * (2 - cos);
      if (sc < bs) { bs = sc; best = b; }
    }
  }
  if (best) { gpNavT = ts + 230; focus(best); return; }
  // В эту сторону кнопок нет: вверх/вниз прокручиваем раздел, влево/вправо в Новых Землях листаем вкладки.
  if (Math.abs(my) >= Math.abs(mx)) {
    gpNavT = ts + 30;
    let sc: HTMLElement | null = cur || el;
    while (sc && sc !== el.parentElement && !(sc.scrollHeight > sc.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    if (s === '#nl-root') nlPanel?.padScroll(my * 22); else if (sc && sc !== el.parentElement) sc.scrollTop += my * 22;
  } else { gpNavT = ts + 320; if (s === '#nl-root') nlPanel?.padTab(Math.sign(mx)); }
}
function gpMenu(now: boolean[], prev: boolean[], mx: number, my: number, c: ReturnType<typeof loadCtl>): boolean {
  const nl = nlPanel, fan = !!nl?.isFanOpen();
  const sec = fan ? null : gpSection();
  if (!overlay || !nl || (!fan && !sec)) { gpFanFocus(null); gpSecPos = null; gpNavT = 0; return false; }
  const hit = (i: number): boolean => !!now[i] && !prev[i];
  const back = hit(1) || (c.gp.crown >= 0 && hit(c.gp.crown));
  if (sec) { gpSecMenu(sec[0], sec[1], hit, back, mx, my); return true; }
  gpSecPos = null;
  const btns = Array.from(overlay.querySelectorAll<HTMLElement>('#nl-fan button,button.kg-fb.pin')).filter((b) => !b.classList.contains('in-dock') && b.style.display !== 'none');
  if (!gpFanEl || !btns.includes(gpFanEl)) gpFanFocus(btns[0] || null);
  if (back) { nl.closeFan(); gpFanFocus(null); return true; }
  const cur = gpFanEl;
  if (!cur) return true;
  if (hit(0)) { gpFanFocus(null); fanActivate?.(cur); return true; }
  const m = Math.hypot(mx, my), ts = performance.now();
  if (m <= 0.5) { gpNavT = 0; return true; }
  if (ts < gpNavT) return true;
  gpNavT = ts + 260;
  const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best: HTMLElement | null = null, bs = Infinity;
  for (const b of btns) {
    if (b === cur) continue;
    const q = b.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy, dist = Math.hypot(dx, dy);
    if (dist < 1) continue;
    const cos = (dx * mx + dy * my) / (dist * m);
    if (cos < 0.45) continue;
    const sc = dist * (2 - cos);
    if (sc < bs) { bs = sc; best = b; }
  }
  if (best) gpFanFocus(best);
  return true;
}

function bindLordCtx(): void {
  if (!overlay || !world) return;
  const box = overlay.querySelector('#kg-ctx') as HTMLElement | null;
  world.onContext((c: LordCtx) => {
    if (!box) return;
    const parts: string[] = [];
    if (c.bed) parts.push(`<button class="kg-ctxb" data-a="sleep" type="button">${c.sleeping ? t('k.wake') : t('k.sleep')}</button>`);
    if (c.lord) parts.push(`<button class="kg-ctxb kg-ctxl" data-a="lord" type="button">🤝 ${escHtml(c.lord.name)}</button>`);
    if (c.horse) parts.push(`<button class="kg-ctxb kg-ctxh" data-a="horse" type="button">${c.horse === 'dismount' ? t('k.dismount') : t('k.mount')}</button>`);
    // Олег 07.10: кнопки «Сойти на берег» нет — с судна спрыгивают за борт
    if (!c.sail?.on) for (const k of c.sail?.opts || []) parts.push(`<button class="kg-ctxb kg-ctxs" data-a="sail" data-k="${k}" type="button">${t(`k.sail_${k}`)}</button>`);
    box.innerHTML = parts.join('');
    box.style.display = parts.length ? 'flex' : 'none';
    box.querySelectorAll<HTMLElement>('.kg-ctxb').forEach((b) => b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!world) return;
      if (b.dataset.a === 'sleep') {
        const was = c.sleeping;
        if (world.toggleSleep()) toast(was ? t('k.woke') : t('k.slept'), true);
      } else if (b.dataset.a === 'lord' && c.lord) openLordPanel(c.lord);
      else if (b.dataset.a === 'horse') {
        const was = c.horse === 'dismount';
        if (world.toggleRide()) toast(was ? t('k.dismounted') : t('k.mounted'), true);
      } else if (b.dataset.a === 'sail') {
        const msg = world.sailToggle(b.dataset.k as VesselType | undefined);
        if (msg) toast(msg, true);
      }
    }));
  });
}

function openLordPanel(l: { id: string; name: string }): void {
  if (!overlay || !world) return;
  lordWith = l;
  chatNames.set(l.id, l.name);
  renderLordPanel();
}

function renderLordPanel(): void {
  const el = overlay?.querySelector('#kg-lord') as HTMLElement | null;
  if (!el || !world) return;
  const l = lordWith;
  if (!l) { el.classList.remove('open'); el.innerHTML = ''; return; }
  const log = chatLog.get(l.id) || [];
  const allowed = world.isAllowed(l.id);
  el.innerHTML = `
    <div class="kg-lhead"><b>🤝 ${escHtml(l.name)}</b><button class="kg-msmall" data-a="x" type="button">✕</button></div>
    <div class="kg-lhint">${t('k.lord_hint')}</div>
    <div class="kg-llog">${log.length ? log.map((m) => `<div class="kg-lm${m.me ? ' me' : ''}">${escHtml(m.text)}</div>`).join('') : `<div class="kg-lempty">${t('k.chat_empty')}</div>`}</div>
    <div class="kg-lrow"><input class="kg-lin" maxlength="200" placeholder="${t('k.chat_ph')}"><button class="kg-lsend" data-a="send" type="button">➤</button></div>
    <button class="kg-lallow${allowed ? ' on' : ''}" data-a="allow" type="button">${allowed ? t('k.allow_off') : t('k.allow_on')}</button>`;
  el.classList.add('open');
  const logEl = el.querySelector('.kg-llog') as HTMLElement | null;
  if (logEl) logEl.scrollTop = logEl.scrollHeight;
  const inp = el.querySelector('.kg-lin') as HTMLInputElement | null;
  const send = (): void => {
    const text = (inp?.value || '').trim();
    if (!text || !lordWith) return;
    if (inp) inp.value = '';
    void sendChat(lordWith.id, text);
  };
  inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  el.querySelectorAll<HTMLElement>('button[data-a]').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.a;
    if (a === 'x') { lordWith = null; renderLordPanel(); }
    else if (a === 'send') send();
    else if (a === 'allow' && world && lordWith) {
      const on = !world.isAllowed(lordWith.id);
      world.setAllow(lordWith.id, on);
      void sendChat(lordWith.id, on ? t('k.allow_msg_on') : t('k.allow_msg_off'));
      toast(on ? t('k.allow_toast_on', { name: lordWith.name }) : t('k.allow_toast_off', { name: lordWith.name }), on);
      renderLordPanel();
    }
  }));
}

async function sendChat(to: string, text: string): Promise<void> {
  const u = tgUser(); if (!u.id) return;
  const arr = chatLog.get(to) || [];
  arr.push({ me: true, text }); while (arr.length > 60) arr.shift();
  chatLog.set(to, arr);
  if (lordWith?.id === to) renderLordPanel();
  try {
    await fetch(`${apiHost()}/kingdoms/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: u.id, name: u.name, to, text }),
    });
  } catch { toast(t('k.net_down')); }
}

function onChatMsgs(list: ChatIn[]): void {
  for (const m of list) {
    if (!m || !m.from || !m.text) continue;
    chatNames.set(m.from, m.name || chatNames.get(m.from) || '');
    const arr = chatLog.get(m.from) || [];
    arr.push({ me: false, text: m.text }); while (arr.length > 60) arr.shift();
    chatLog.set(m.from, arr);
    if (lordWith?.id === m.from) renderLordPanel();
    else toast(`💬 ${m.name || ''}: ${m.text}`, true);
  }
}

export function closeKingdoms(): void {
  nlPanel?.destroy(); nlPanel = null;
  if (poll) { clearInterval(poll); poll = null; }
  if (posePoll) { clearInterval(posePoll); posePoll = null; }
  if (onKeyM) { window.removeEventListener('keydown', onKeyM); onKeyM = null; }
  if (onCtlKey) { window.removeEventListener('keydown', onCtlKey, true); onCtlKey = null; }
  if (gpTimer) { clearInterval(gpTimer); gpTimer = 0; }
  ctlCapture = null; ctlActions = {}; kbHeld.clear(); gpHeld.clear(); gpStick = [0, 0, 0, 0];
  if (siteTick) { clearInterval(siteTick); siteTick = null; }
  if (domeTick) { clearInterval(domeTick); domeTick = null; }
  lordWith = null;
  paletteOpen = false;
  projectsOpen = false;
  weaponsOpen = false;
  domesOpen = false;
  resumeGame();
  ready = false;
  if (world) { world.destroy(); world = null; }
  if (overlay) { overlay.remove(); overlay = null; }
  try { (window as any).game?.onWorldClosed?.(); } catch { /* */ }
}

function pauseGame(): void {
  if (gamePaused) return;
  try {
    const app = (window as any).game?.app;
    if (app) { gamePaused = { autoRender: app.autoRender, timeScale: app.timeScale }; app.autoRender = false; app.timeScale = 0; }
    // Дрон 03.10 «иногда слетают текстуры»: пока тикает app игры, он каждый кадр объявляет себя «текущим»
    // приложением PlayCanvas, и объекты мира, созданные через new pc.Entity() без app (в т.ч. экземпляры GLB),
    // по гонке попадали в сцену/видеоконтекст игры — в мире оставались без текстур или пропадали.
    // На время мира цикл кадров игры останавливаем совсем (заодно не греем телефон).
    if (app && IS_STAGE && app.frameRequestId) { cancelAnimationFrame(app.frameRequestId); app.frameRequestId = null; }
  } catch { /* */ }
}
function resumeGame(): void {
  try {
    const app = (window as any).game?.app;
    if (app && gamePaused) { app.autoRender = gamePaused.autoRender; app.timeScale = gamePaused.timeScale; }
    if (app && gamePaused && IS_STAGE && !app.frameRequestId && app.graphicsDevice) app.requestAnimationFrame();
  } catch { /* */ }
  gamePaused = null;
}

function ensurePoll(): void {
  if (poll) return;
  poll = window.setInterval(() => { if (!busy) void refresh(true); }, 3500);
}

// Быстрый канал присутствия: шлём свою позицию, получаем других лордов (живой мир).
function ensurePosePoll(): void {
  if (posePoll) return;
  posePoll = window.setInterval(() => { void sendPose(); }, IS_STAGE ? 500 : 1200);   // Дрон 29.09: стейдж чаще — плавнее движение других лордов
}
let poseBusy = false;
async function sendPose(): Promise<void> {
  if (poseBusy || !ready || !world) return;
  const u = tgUser(); if (!u.id) return;
  poseBusy = true;
  let txOk = false;
  try {
    const p = world.getPose();
    const r = await fetch(`${apiHost()}/kingdoms/pos`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: u.id, name: u.name, landV: landVer, ...p }),
    });
    const d = await r.json();
    if (d && d.land && typeof d.land === 'object' && world) { landVer = Number(d.landV) || 0; world.setLandOwners(d.land); }
    if (d && Array.isArray(d.others) && world) world.applyOthers(d.others);
    if (d && Array.isArray(d.domes) && world) world.applyRemoteDomes(d.domes as RemoteDome[]);
    if (d && Array.isArray(d.plots) && world) world.applyRemotePlots(d.plots as { o: string; n: string; d: number[] }[], u.name);
    if (d && Array.isArray(d.msgs)) onChatMsgs(d.msgs as ChatIn[]);
    if (d && Array.isArray(d.hits) && d.hits.length && world) world.applyPvpHits(d.hits as PvpHitIn[]);
    if (d && (Array.isArray(d.cps) || d.cpOk || d.cg) && world) world.applyCorpses(d as CorpseResp);
    if (d && d.mb && typeof d.mb === 'object' && world) world.applyMobs(d.mb as Record<string, [number, number, number, number]>);
    if (d && d.sm && typeof d.sm === 'object' && world) world.applySurmag(d.sm as { hp: number; max: number; dead: number });
    if (d && d.taxIn && typeof d.taxIn === 'object' && world) world.applyTaxIn(d.taxIn as Record<string, number>);
    if (d && Array.isArray(d.ests) && world) world.applyRemoteEstates(d.ests as EstRemoteRec[], Number(d.esV) || 0);
    if (d && d.esBad && world) world.estRejected();
    if (d && d.evict && world) world.estEvicted(String((d.evict as { n?: string }).n || ''));
    if (d && Array.isArray(d.nlb) && world) world.applyNlBuilds(d.nlb as NlBuildRec[], String(d.nlV || ''));
    txOk = !!(d && d.txOk);
  } catch { /* сеть моргнула — не шумим */ }
  finally { poseBusy = false; world?.estTaxDone(txOk); }
}

let buildsVer = -1;   // версия списка построек с сервера (-1 — ещё не получали)
async function refresh(silent = false): Promise<void> {
  const u = tgUser();
  if (!u.id) { toast(t('k.no_tg_id')); return; }
  try {
    // Олег 30.09: постройки приходят только когда изменились (bv — наша версия списка)
    const bvq = state && Array.isArray(state.builds) && buildsVer >= 0 ? `&bv=${buildsVer}` : '';
    const r = await fetch(`${apiHost()}/kingdoms/state?id=${encodeURIComponent(u.id)}&name=${encodeURIComponent(u.name)}${bvq}`);
    const d = await r.json();
    if (d && d.error) { if (!silent) toast(errText(d.error)); return; }
    if (d && Array.isArray(d.buildsDelta) && state && Array.isArray(state.builds)) {
      // только изменения с нашей версии: добавить/обновить/удалить/очистить
      let arr = state.builds.slice();
      for (const e of d.buildsDelta as { op: string; b: { bid: string } | null }[]) {
        if (e.op === 'clear') arr = [];
        else if (e.op === 'rm' && e.b) { const bid = e.b.bid; arr = arr.filter((x) => x.bid !== bid); }
        else if (e.b) { const nb = e.b as (typeof arr)[number]; const i = arr.findIndex((x) => x.bid === nb.bid); if (i >= 0) arr[i] = nb; else arr.push(nb); }
      }
      d.builds = arr;
    } else if (d && !Array.isArray(d.builds) && state && Array.isArray(state.builds)) d.builds = state.builds;
    if (d && typeof d.buildsV === 'number') buildsVer = d.buildsV;
    state = d as State;
    applyState();
  } catch (e) { if (!silent) toast(t('k.net_down')); }
}

function applyState(): void {
  if (!state) return;
  if (ready) { world?.applyState(state); world?.applyBuilds(state.builds || []); }
  renderHud();
  renderPanel();
}

async function act(action: string, tile: number): Promise<void> {
  if (busy) return; busy = true;
  const u = tgUser();
  try {
    const r = await fetch(`${apiHost()}/kingdoms/act`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: u.id, name: u.name, action, tile }),
    });
    const d = await r.json();
    if (d && d.error && !d.state) { toast(errText(d.error)); return; }
    if (d && d.state) { state = d.state as State; applyState(); }
    if (d && d.ok) toast(d.msg || t('k.done'), true);
    else if (d && d.error) toast(errText(d.error));
  } catch (e) { toast(t('k.net_down')); }
  finally { busy = false; }
}

function renderHud(): void {
  if (!overlay || !state) return;
  const gEl = overlay.querySelector('#kg-gold'); if (gEl) gEl.textContent = state.me.gold.toLocaleString();
  const cdEl = overlay.querySelector('#kg-cd');
  if (cdEl) cdEl.textContent = state.me.raidCd > 0 ? t('k.cooldown_hud', { s: Math.ceil(state.me.raidCd / 1000) }) : '';
}

function renderPanel(): void {
  if (!overlay || !state) return;
  const panel = overlay.querySelector('#kg-panel') as HTMLDivElement | null;
  if (!panel) return;
  if (IS_STAGE) { panel.style.display = 'none'; return; }   // стейдж — пустой мир, панели территорий нет
  const idx = world ? world.nearTile() : -1;
  if (idx < 0 || !state.tiles[idx]) {
    panel.innerHTML = `<div class="kg-hint">${t('k.hint_approach')}</div>`;
    return;
  }
  const t2 = state.tiles[idx]; const meId = state.me.id;
  const owned = t2.o != null; const mine = owned && String(t2.o) === String(meId);
  const c = state.costs;
  const btn = (id: string, label: string, cost: number, ok: boolean) =>
    `<button class="kg-act${ok ? '' : ' off'}" data-act="${id}" ${ok ? '' : 'disabled'}>${label}<span class="kg-cost">🪙${cost}</span></button>`;
  let head = '', acts = '';
  if (!owned) {
    head = t('k.head_neutral');
    acts = btn('claim', t('k.act_claim'), c.claim, state.me.gold >= c.claim);
  } else if (mine) {
    head = t('k.head_mine') + (t2.l > 0 ? t('k.suffix_castle_lvl', { n: t2.l }) : t('k.suffix_no_castle'));
    if (t2.l < 1) acts += btn('build', t('k.act_build'), c.build, state.me.gold >= c.build);
    else if (t2.l < state.maxLvl) acts += btn('upgrade', t('k.act_upgrade', { n: t2.l + 1 }), upgradeCost(t2.l), state.me.gold >= upgradeCost(t2.l));
    else acts += `<div class="kg-hint">${t('k.castle_max')}</div>`;
  } else {
    head = t('k.head_enemy', { name: (t2.n || t('k.enemy')).slice(0, 12) }) + (t2.l > 0 ? t('k.suffix_castle_lvl', { n: t2.l }) : '');
    const canRaid = state.me.raidCd <= 0 && state.me.gold >= c.raid;
    acts = btn('raid', t('k.act_raid'), c.raid, canRaid);
  }
  panel.innerHTML = `<div class="kg-phead">${head}</div><div class="kg-acts">${acts}</div>`;
  panel.querySelectorAll('.kg-act').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const a = (b as HTMLElement).dataset.act || '';
    if (a && !(b as HTMLButtonElement).disabled) void act(a, idx);
  }));
}

// ══ Гектары планеты (Олег 29.09): кто владелец, ресурсы, покупка ничьей земли ══
let landVer = -1;
let landHideT: number | null = null;
let landConfirm = -1;
let landBusy = false;
let evictConfirm = '';
let foldAsk = false;   // «Свернуть квадрат» ждёт второго нажатия
let skResetAsk = false;   // «Обнулить облик» ждёт второго нажатия
let wpResetAsk = '';       // «Обнулить вещь» (слот w/b) ждёт второго нажатия
const LAND_ICON: Record<LandRes, string> = { ore: '⛏️', forest: '🌲', fur: '🦊', gold: '🪙', water: '💧' };
function landResText(r: LandRes): string { return `${LAND_ICON[r]} ${t('k.land_res_' + r)}`; }
function showLand(p: Parcel, owner: LandOwner | null, keep = false): void {
  if (!overlay) return;
  const el = overlay.querySelector('#kg-land') as HTMLDivElement | null; if (!el) return;
  if (landConfirm !== p.id) landConfirm = -1;
  const me = tgUser().id;
  const price = p.price.toLocaleString();
  const res = landResText(p.res) + ' ' + '★'.repeat(p.rich) + (p.res2 ? ' · ' + landResText(p.res2) : '');
  let who: string, act = '';
  if (p.ocean) who = `<div class="kg-land-who">🌊 ${t('k.land_ocean')}</div>`;
  else if (owner && owner.o === me) who = `<div class="kg-land-who mine">👑 ${t('k.land_mine')}</div>`;
  else if (owner) who = `<div class="kg-land-who other">🏰 ${t('k.land_owner', { name: escHtml(owner.n || t('k.lord')) })}</div>`;
  else {
    who = `<div class="kg-land-who">🏳️ ${t('k.land_free')}</div>`;
    act = `<button class="kg-land-buy${landConfirm === p.id ? ' confirm' : ''}" type="button">${landConfirm === p.id ? t('k.land_confirm', { price }) : t('k.land_buy', { price })}</button>`;
  }
  // Стейдж: земля покупается в «Новых Землях» (тип участка, цена в CROWN, налог) — и свой участок управляется там же.
  if (nlPanel && !p.ocean) act = `<button class="kg-land-buy kg-land-nl" type="button">👑 ${owner && owner.o === me ? 'Управлять' : owner ? 'Подробнее' : 'Тип, цена, покупка'}</button>`;
  // Дрон 04.10: налог с дохода чужих ратуш — ничья земля = земля короля (10%), владелец ставит свои 1–50%.
  let tax = '';
  if (IS_STAGE && !p.ocean) {
    // Дрон 08.10 (5): ставка лорда фиксированная — 10% за переработку на его земле; ползунок убран
    // Дрон 08.10 (11): лорд земли сам ставит свой процент (1–70%) и может убрать чужой квадрат со своей земли
    const cur = Math.max(1, Math.min(70, Math.round(Number(owner?.t) || 10)));
    const bs = 'min-width:34px;padding:4px 6px;margin:0 2px;border-radius:8px;border:1px solid #e8c15a;background:#2a2318;color:#ffe9a8;font-weight:700';
    const sqs = owner && owner.o === me && world ? world.squaresOn(p.id) : [];
    tax = owner && owner.o === me
      ? `<div class="kg-land-tax" style="margin:6px 0;font-size:12px">${t('k.est_tax_set')}<br>${[-5, -1].map((v) => `<button type="button" class="kg-tax-b" data-v="${v}" style="${bs}">${v}</button>`).join('')}<b style="margin:0 6px;font-size:15px">${cur}%</b>${[1, 5].map((v) => `<button type="button" class="kg-tax-b" data-v="${v}" style="${bs}">+${v}</button>`).join('')}</div>`
        + sqs.map((q) => `<button type="button" class="kg-sq-evict" data-o="${escHtml(q.o)}" data-n="${escHtml(q.n)}" style="${bs};display:block;width:100%;margin:4px 0">${evictConfirm === q.o ? '❗ ' + t('k.sq_evict_sure', { name: escHtml(q.n) }) : '📦 ' + t('k.sq_evict', { name: escHtml(q.n) })}</button>`).join('')
      : `<div class="kg-land-tax" style="margin:6px 0;font-size:12px">${owner ? t('k.est_tax_lord', { p: cur, name: escHtml(owner.n || t('k.lord')) }) : t('k.est_tax_king', { p: 10 })}</div>`;
  }
  el.classList.remove('mini'); el.onpointerdown = null;
  el.innerHTML = `<div class="kg-land-t">${t('k.land_title', { n: p.id + 1 })}</div>${who}
    <div class="kg-land-res">${p.ocean ? '' : res}</div>${p.coast ? `<div class="kg-land-coast">${t('k.land_coast')}</div>` : ''}${tax}${act}`;
  el.classList.add('show');
  el.querySelectorAll('.kg-tax-b').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const cur = Math.round(Number(owner?.t) || 10);
    void onLandTax(p, Math.max(1, Math.min(70, cur + Number((b as HTMLElement).dataset.v || 0))));
  }));
  el.querySelectorAll('.kg-sq-evict').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const o = (b as HTMLElement).dataset.o || '';
    if (evictConfirm !== o) { evictConfirm = o; showLand(p, owner, true); return; }
    evictConfirm = '';
    void onSquareEvict(p, o, (b as HTMLElement).dataset.n || '');
  }));
  el.querySelector('.kg-land-buy')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (nlPanel) { el.classList.remove('show'); closeTabs('nl'); nlPanel.openParcel(); return; }
    void onLandBuy(p);
  });
  if (landHideT) clearTimeout(landHideT);
  landHideT = window.setTimeout(() => { el.classList.remove('show'); landConfirm = -1; }, keep || act ? 9000 : 5000);
}
/** Олег 30.09: «плашка слишком навязчивая» — при входе на гектар только маленькая пилюля на 3 с;
 *  тап по ней раскрывает полную карточку (ресурсы, покупка). Океан не объявляем. */
function showLandPill(p: Parcel, owner: LandOwner | null): void {
  if (!overlay || p.ocean) return;
  const el = overlay.querySelector('#kg-land') as HTMLDivElement | null; if (!el) return;
  if (el.classList.contains('show') && !el.classList.contains('mini') && landConfirm >= 0) return;   // не сбиваем подтверждение покупки
  const me = tgUser().id;
  const who = owner && owner.o === me ? `<span class="mine">👑 ${t('k.land_mine')}</span>`
    : owner ? `<span class="other">🏰 ${escHtml(owner.n || t('k.lord'))}</span>` : `🏳️ ${t('k.land_free')}`;
  landConfirm = -1;
  el.classList.add('mini');
  // Олег 07.10: гектаров больше нет — плашка называет владение и показывается только при входе в новое
  const place = nlPanel ? nlPanel.placeName(p.id) : t('k.land_title', { n: p.id + 1 });
  if (!place) return;
  el.innerHTML = `<b>${escHtml(place)}</b> · ${who} <i>›</i>`;
  el.classList.add('show');
  el.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); const c = world?.currentLand(); showLand(c ? c.p : p, c ? c.owner : owner, true); };
  if (landHideT) clearTimeout(landHideT);
  landHideT = window.setTimeout(() => { el.classList.remove('show'); }, 3000);
}
/** Дрон 08.10 (11): лорд земли убирает чужой квадрат со своего участка (ресурсы хозяина квадрата сохраняются). */
async function onSquareEvict(p: Parcel, o: string, name: string): Promise<void> {
  if (landBusy || !world) return;
  const u = tgUser(); if (!u.id) { toast(t('k.no_tg_id')); return; }
  landBusy = true;
  try {
    const r = await fetch(`${apiHost()}/kingdoms/land`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: u.id, name: u.name, op: 'evict', p: p.id, o }),
    });
    const d = await r.json();
    if (d && d.ok) toast('📦 ' + t('k.sq_evict_ok', { name }), true); else toast(errText(String(d?.error || 'net')));
    const el = overlay?.querySelector('#kg-land'); el?.classList.remove('show');
  } catch { toast(t('k.net_down')); }
  finally { landBusy = false; }
}
/** Владелец участка меняет свой процент с чужих квадратов (1–70%). */
async function onLandTax(p: Parcel, tax: number): Promise<void> {
  if (landBusy || !world) return;
  const u = tgUser(); if (!u.id) { toast(t('k.no_tg_id')); return; }
  landBusy = true;
  try {
    const r = await fetch(`${apiHost()}/kingdoms/land`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: u.id, name: u.name, op: 'tax', p: p.id, tax }),
    });
    const d = await r.json();
    if (d && d.land && world) { landVer = Number(d.landV) || 0; world.setLandOwners(d.land); }
    if (d && d.ok) toast('👑 ' + t('k.est_tax_saved', { p: tax }), true); else toast(errText(String(d?.error || 'net')));
    const o = (d && d.land && d.land[String(p.id)]) as LandOwner | undefined;
    if (o) showLand(p, o, true);
  } catch { toast(t('k.net_down')); }
  finally { landBusy = false; }
}
async function onLandBuy(p: Parcel): Promise<void> {
  if (landBusy || !world) return;
  if (landConfirm !== p.id) { landConfirm = p.id; const c = world.currentLand(); if (c) showLand(c.p, c.owner, true); return; }
  const u = tgUser(); if (!u.id) { toast(t('k.no_tg_id')); return; }
  landBusy = true;
  try {
    const r = await fetch(`${apiHost()}/kingdoms/land`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: u.id, name: u.name, op: 'buy', p: p.id, price: p.price }),
    });
    const d = await r.json();
    if (d && d.land && world) { landVer = Number(d.landV) || 0; world.setLandOwners(d.land); }
    landConfirm = -1;
    if (d && d.ok) toast(t('k.land_bought', { n: p.id + 1 }), true);
    else toast(d && d.error === 'insufficient_gold' ? t('k.land_nogold') + (d.bal != null ? ` (🪙 ${Number(d.bal).toLocaleString()})` : '') : d && d.error === 'taken' ? t('k.land_taken') : errText(String(d?.error || 'net')));
    const c = world?.currentLand(); if (c) showLand(c.p, c.owner);
  } catch { toast(t('k.net_down')); }
  finally { landBusy = false; }
}

let toastT: number | null = null;
function toast(msg: string, good = false): void {
  if (!overlay) return;
  if (good) return;   // Олег 12.10: подсказки («Ты спешился» и т.п.) убраны совсем — остаются только отказы и ошибки
  const el = overlay.querySelector('#kg-toast') as HTMLDivElement | null; if (!el) return;
  if (msg.includes('📜')) el.innerHTML = scrollIco(escHtml(msg)); else el.textContent = msg;
  el.className = 'kg-toast show' + (good ? ' good' : ' bad');
  if (toastT) clearTimeout(toastT);
  if (toastHold && toastCur != null) { toastQ.unshift(toastCur); toastCur = null; }   // отказ перебил рост уровня: покажем его снова
  toastT = window.setTimeout(() => { el.className = 'kg-toast'; if (toastHold) toastT = window.setTimeout(toastStep, 250); }, 2600);
}
// Дрон 13.10 (21): рост уровня (облик, оружие, питомец) показывается по очереди и держится 3.5 с, чтобы успеть прочесть.
const TOAST_KEEP_MS = 3500;
let toastQ: string[] = [];
let toastHold = false;
let toastCur: string | null = null;
function toastKeep(msg: string): void {
  if (!overlay) return;
  if (toastQ.length < 8) toastQ.push(msg);
  if (!toastHold) toastStep();
}
function toastStep(): void {
  const el = overlay?.querySelector('#kg-toast') as HTMLDivElement | null;
  const msg = toastQ.shift();
  if (!el || msg == null) { toastHold = false; toastCur = null; if (!el) toastQ = []; return; }
  toastHold = true; toastCur = msg;
  el.textContent = msg;
  el.className = 'kg-toast show good';
  if (toastT) clearTimeout(toastT);
  toastT = window.setTimeout(() => { el.className = 'kg-toast'; toastCur = null; toastT = window.setTimeout(toastStep, 250); }, TOAST_KEEP_MS);
}

// Олег 12.10: все кнопки мира, кроме атаки, лежат в веере короны. Долгое нажатие на кнопку веера —
// перенос: её можно поставить в любое место экрана для быстрого доступа (запоминается), бросить на корону — вернуть в веер.
const FAN_BTNS = ['kg-map-btn', 'kg-inv-btn', 'kg-hero-btn', 'kg-horse-btn', 'kg-models', 'kg-weapons-btn', 'kg-noob-btn', 'kg-isle-btn', 'kg-kagun-btn', 'kg-cave-btn', 'kg-daynight', 'kg-gear'];
const FAN_PINS_KEY = 'surv:kw-fanpins-v1';
const FAN_TIP_KEY = 'surv:kw-fantip-v1';
let fbPass = false;
function bindCrownFan(): void {
  const ov = overlay, nl = nlPanel; if (!ov || !nl) return;
  const crown = ov.querySelector('#kg-nl-btn') as HTMLElement | null, fanBox = ov.querySelector('#nl-fan') as HTMLElement | null;
  for (const id of FAN_BTNS) { const b = ov.querySelector('#' + id) as HTMLElement | null; if (b) { b.classList.add('kg-fb'); nl.fanAdd(b); } }
  ov.querySelectorAll<HTMLElement>('#nl-fan .nl-fan-b').forEach((b) => b.classList.add('kg-fb'));
  // Олег 13.10 (17): подсказка о переносе видна в веере, пока игрок сам ни разу не перенёс кнопку
  let tip: HTMLElement | null = null;
  try { if (fanBox && !localStorage.getItem(FAN_TIP_KEY)) { tip = document.createElement('div'); tip.className = 'kg-fan-tip'; tip.textContent = t('k.fan_tip'); fanBox.appendChild(tip); } } catch { /* */ }
  const keyOf = (b: HTMLElement): string => b.id || 'nl:' + (b.dataset.t || '');
  const byKey = (k: string): HTMLElement | null => (k.startsWith('nl:') ? ov.querySelector(`.nl-fan-b[data-t="${k.slice(3)}"]`) : ov.querySelector('#' + k)) as HTMLElement | null;
  let pins: Record<string, [number, number]> = {};
  try { const v = JSON.parse(localStorage.getItem(FAN_PINS_KEY) || '{}'); if (v && typeof v === 'object') pins = v; } catch { /* */ }
  const save = (): void => { try { localStorage.setItem(FAN_PINS_KEY, JSON.stringify(pins)); } catch { /* */ } };
  const place = (b: HTMLElement, fx: number, fy: number): void => {
    const W = window.innerWidth, H = window.innerHeight;
    b.style.left = `${Math.max(30, Math.min(W - 30, fx * W))}px`; b.style.top = `${Math.max(30, Math.min(H - 30, fy * H))}px`;
  };
  const pin = (b: HTMLElement, fx: number, fy: number): void => { if (b.parentElement !== ov) ov.appendChild(b); b.classList.add('pin'); place(b, fx, fy); };
  const unpin = (b: HTMLElement): void => { b.classList.remove('pin'); nl.fanAdd(b); };
  for (const k of Object.keys(pins)) { const b = /^[\w:-]+$/.test(k) ? byKey(k) : null, p = pins[k]; if (b && Array.isArray(p)) pin(b, +p[0] || 0.5, +p[1] || 0.5); else delete pins[k]; }
  const onResize = (): void => { if (overlay !== ov) { window.removeEventListener('resize', onResize); return; } for (const k of Object.keys(pins)) { const b = byKey(k); if (b) place(b, pins[k]![0], pins[k]![1]); } };
  window.addEventListener('resize', onResize);
  const act = (b: HTMLElement, e: PointerEvent): void => {
    nl.closeFan();
    if (b.classList.contains('nl-fan-b')) { closeTabs('nl'); nl.open(b.dataset.t || 'home'); return; }
    fbPass = true;
    try {
      const init = { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true };
      b.dispatchEvent(new PointerEvent('pointerdown', init)); b.dispatchEvent(new PointerEvent('pointerup', init)); b.click();
    } finally { fbPass = false; }
  };
  fanActivate = (b) => { const r = b.getBoundingClientRect(); act(b, { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse' } as PointerEvent); };
  ov.addEventListener('click', (e) => { if (!fbPass && (e.target as HTMLElement).closest?.('.kg-fb')) { e.stopPropagation(); e.preventDefault(); } }, true);
  ov.addEventListener('pointerdown', (ev) => {
    if (fbPass) return;
    const e = ev as PointerEvent, b = (e.target as HTMLElement).closest?.('.kg-fb') as HTMLElement | null;
    if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
    let drag = false, dead = false;
    const hold = window.setTimeout(() => {
      if (dead) return;
      drag = true;
      // узел на время переноса не перекладываем (на iOS касание теряется) — веер просто прячет остальные кнопки
      b.classList.add('drag'); fanBox?.classList.add('kg-fan-drag'); crown?.classList.add('kg-fb-home');
      try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('medium'); } catch { /* */ }
    }, 450);
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== pid) return;
      if (drag) { b.style.left = `${m.clientX}px`; b.style.top = `${m.clientY}px`; }
      else if (Math.hypot(m.clientX - sx, m.clientY - sy) > 12) { dead = true; clearTimeout(hold); }
    };
    const up = (u: PointerEvent): void => {
      if (u.pointerId !== pid) return;
      clearTimeout(hold);
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      crown?.classList.remove('kg-fb-home');
      if (drag) {
        fanBox?.classList.remove('kg-fan-drag');
        b.classList.remove('drag');
        const c = crown?.getBoundingClientRect(), k = keyOf(b);
        if (u.type === 'pointercancel' && !pins[k]) unpin(b);
        else if (c && Math.hypot(u.clientX - (c.left + c.width / 2), u.clientY - (c.top + c.height / 2)) < 44) { delete pins[k]; unpin(b); }
        else if (u.type !== 'pointercancel') { pins[k] = [u.clientX / window.innerWidth, u.clientY / window.innerHeight]; pin(b, pins[k]![0], pins[k]![1]); }
        else pin(b, pins[k]![0], pins[k]![1]);
        save();
        // Олег 13.10 (22): после переноса веер остаётся раскрытым (сворачивает его корона), остальные кнопки раскладываются заново
        nl.closeFan(); if (crown) nl.toggleFan(crown);
        if (tip) { tip.remove(); tip = null; try { localStorage.setItem(FAN_TIP_KEY, '1'); } catch { /* */ } }
      } else if (!dead && u.type === 'pointerup') act(b, u);
    };
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  }, true);
}

// Олег 13.10 (17): корону тоже можно переставить долгим нажатием в любое место экрана (запоминается),
// веер раскрывается уже от нового места. Короткое нажатие, как раньше, открывает веер.
const CROWN_POS_KEY = 'surv:kw-crownpos-v1';
function bindCrownMove(crownEl: HTMLElement | null, tap: (b: HTMLElement) => void): void {
  const ov = overlay; if (!crownEl || !ov) return;
  const crown: HTMLElement = crownEl;
  let pos: [number, number] | null = null;
  try { const v = JSON.parse(localStorage.getItem(CROWN_POS_KEY) || 'null'); if (Array.isArray(v) && isFinite(+v[0]) && isFinite(+v[1])) pos = [+v[0], +v[1]]; } catch { /* */ }
  const put = (x: number, y: number): void => {
    const W = window.innerWidth, H = window.innerHeight, h = (crown.offsetWidth || 52) / 2;
    crown.classList.add('kg-crown-free');
    crown.style.left = `${Math.max(30, Math.min(W - 30, x)) - h}px`; crown.style.top = `${Math.max(30, Math.min(H - 30, y)) - h}px`;
  };
  const place = (): void => { if (pos) put(pos[0] * window.innerWidth, pos[1] * window.innerHeight); };
  place();
  const onResize = (): void => { if (overlay !== ov) { window.removeEventListener('resize', onResize); return; } place(); };
  window.addEventListener('resize', onResize);
  crown.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
    let drag = false, dead = false;
    const hold = window.setTimeout(() => {
      if (dead) return;
      drag = true; crown.classList.add('drag');
      try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('medium'); } catch { /* */ }
    }, 450);
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== pid) return;
      if (drag) put(m.clientX, m.clientY);
      else if (Math.hypot(m.clientX - sx, m.clientY - sy) > 12) { dead = true; clearTimeout(hold); }
    };
    const up = (u: PointerEvent): void => {
      if (u.pointerId !== pid) return;
      clearTimeout(hold);
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      if (drag) {
        crown.classList.remove('drag');
        if (u.type === 'pointerup') {
          pos = [Math.max(0, Math.min(1, u.clientX / window.innerWidth)), Math.max(0, Math.min(1, u.clientY / window.innerHeight))];
          try { localStorage.setItem(CROWN_POS_KEY, JSON.stringify(pos)); } catch { /* */ }
        }
        if (pos) place(); else { crown.classList.remove('kg-crown-free'); crown.style.left = crown.style.top = ''; }
      } else if (!dead && u.type === 'pointerup') tap(crown);
    };
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  });
}

let paletteOpen = false;
let onKeyM: ((e: KeyboardEvent) => void) | null = null;

// Тап vs свайп-скролл в палитрах (задача Олега): списки должны слайдиться
// вверх/вниз, а кнопка модели не должна срабатывать сразу при нажатии —
// только на «отпускании» пальца, если он почти не двигался (иначе это был
// свайп-скролл списка, и кнопку жать не надо).
function attachTap(el: Element, fn: (el: HTMLElement) => void): void {
  let sx = 0, sy = 0, st = 0, id = -1, moved = false;
  el.addEventListener('pointerdown', (ev) => {
    const e = ev as PointerEvent;
    id = e.pointerId; sx = e.clientX; sy = e.clientY; st = e.timeStamp; moved = false;
    // НЕ preventDefault — иначе браузер не даст прокрутить список свайпом.
  });
  el.addEventListener('pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerId !== id) return;
    if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) moved = true;
  });
  el.addEventListener('pointerup', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerId !== id) return;
    id = -1;
    if (moved) return;                     // это был свайп/скролл — кнопку не жмём
    if (e.timeStamp - st > 800) return;    // слишком долгое удержание — тоже не тап
    e.preventDefault(); e.stopPropagation();
    fn(el as HTMLElement);
  });
  el.addEventListener('pointercancel', () => { id = -1; });
}

function buildPalette(): void {
  if (!overlay) return;
  const pal = overlay.querySelector('#kg-palette') as HTMLDivElement | null;
  if (!pal) return;
  const groups = buildCatalog();
  const body = groups.map((g) => {
    const gicon = g.title.trim().split(/\s+/)[0] || '🧱';   // эмодзи-заглушка до загрузки картинки
    const items = g.items.map((it) =>
      `<button class="kg-mitem" data-kind="${it.kind}" data-key="${it.key}" title="${it.label}">` +
        `<span class="kg-mthumb">${gicon}</span>` +
        `<span class="kg-mlabel">${it.label}</span>` +
      `</button>`).join('');
    return `<div class="kg-mgrp"><div class="kg-mtitle">${g.title}</div><div class="kg-mrow">${items}</div></div>`;
  }).join('');
  // Олег 30.09: купола перенесены в BUILD (отдельной кнопки больше нет) — первой группой.
  const domeItems = DOME_PROJECTS.map((d) =>
    `<button class="kg-mitem kg-domeitem" data-id="${d.id}" title="${d.name}">` +
      `<span class="kg-mthumb">${d.emoji}</span>` +
      `<span class="kg-mlabel">${d.name}</span>` +
      `<span class="kg-mprice">🪙 ${d.price.toLocaleString()}${DOMES_FREE_TEST ? ' · тест 🆓' : ''}</span>` +
      `<span class="kg-mdur">⏱ ${Math.round(d.durMs / 3600000)} ч</span>` +
      `<span class="kg-dtimer" data-timer="${d.id}"></span>` +
    `</button>`).join('');
  const domeGrp = `<div class="kg-mgrp"><div class="kg-mtitle">🔵 Купола <button class="kg-msmall" data-op="undoDome">↶ Убрать купол</button></div><div class="kg-mrow">${domeItems}</div></div>`;
  pal.innerHTML = `
    <div class="kg-mhead">
      <b>🏰 Build</b>
      <div class="kg-mhbtns">
        <button class="kg-msmall" data-op="undo">↶ Убрать</button>
      </div>
    </div>
    <div class="kg-mtools">
      <button class="kg-mtool" data-op="rotL" title="Повернуть влево">↺</button>
      <button class="kg-mtool" data-op="rotR" title="Повернуть вправо">↻</button>
      <button class="kg-mtool" data-op="scaleUp" title="Увеличить">＋</button>
      <button class="kg-mtool" data-op="scaleDn" title="Уменьшить">－</button>
      <button class="kg-mtool kg-snap on" data-op="snap" title="Привязка к сетке">⊞ Сетка</button>
      <button class="kg-mtool kg-hammer" data-op="hammer" title="Молот разрушения">🔨 Молот</button>
    </div>
    <div class="kg-mscroll">${domeGrp}${body}</div>`;
  pal.querySelectorAll('.kg-domeitem').forEach((b) => attachTap(b, (el) => {
    const id = el.dataset.id || '';
    if (!world || !id) return;
    if (world.previewDome(id)) { showDomePreviewBar(); toast('Макет купола: ' + (el.title || id), true); }
  }));
  if (domeTick) clearInterval(domeTick);
  domeTick = setInterval(renderDomeTimers, 1000);
  renderDomeTimers();
  pal.querySelectorAll('.kg-mitem:not(.kg-domeitem)').forEach((b) => attachTap(b, (el) => {
    // Тап по модели → сначала подтверждение постройки, только потом ставим (задача Олега).
    askBuild(el.dataset.kind as 'model' | 'scenery' | 'industrial' | 'hex', el.dataset.key || '', el);
  }));
  pal.querySelectorAll('.kg-msmall').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const op = (b as HTMLElement).dataset.op;
    if (!world) return;
    if (op === 'undo') { world.undoPlaced(); toast('Убрано', true); }
    else if (op === 'undoDome') { if (world.undoDome()) toast('Купол убран', true); else toast('Куполов нет', false); renderDomeTimers(); }
  }));
  pal.querySelectorAll('.kg-mtool').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!world) return;
    const el = b as HTMLElement; const op = el.dataset.op;
    if (op === 'rotL') { if (!world.rotateLast(-45)) toast('Сначала поставь модель', false); }
    else if (op === 'rotR') { if (!world.rotateLast(45)) toast('Сначала поставь модель', false); }
    else if (op === 'scaleUp') { if (!world.scaleLast(1.15)) toast('Сначала поставь модель', false); }
    else if (op === 'scaleDn') { if (!world.scaleLast(1 / 1.15)) toast('Сначала поставь модель', false); }
    else if (op === 'snap') { const on = !world.isSnap(); world.setSnap(on); el.classList.toggle('on', on); toast(on ? 'Привязка к сетке: вкл' : 'Привязка к сетке: выкл', true); }
    else if (op === 'hammer') { if (world.deleteNearest()) toast('Снесено 🔨', true); else toast('Рядом нечего сносить', false); }
  }));
}

/** Дрон 02.10: вкладки HUD не накладываются — открытие одной закрывает остальные. */
function closeTabs(keep: 'pal' | 'wpn' | 'map' | 'gear' | 'set' | 'inv' | 'hero' | 'nl'): void {
  if (!overlay) return;
  if (keep !== 'nl') { nlPanel?.close(); nlPanel?.closeFan(); }
  if (keep !== 'pal' && paletteOpen) togglePalette();
  if (keep !== 'wpn' && weaponsOpen) toggleWeapons();
  if (keep !== 'map' && world?.isMapMode()) mapToggle?.();
  if (keep !== 'gear') overlay.querySelector('#kg-gearmenu')?.classList.remove('open');
  if (keep !== 'set') { ctlCapture = null; overlay.querySelector('#kg-set')?.classList.remove('open'); }
  if (keep !== 'inv') overlay.querySelector('#kg-inv')?.classList.remove('open');
  if (keep !== 'hero') for (const id of ['#kg-hero', '#kg-horsewin', '#kg-hskins']) overlay.querySelector(id)?.classList.remove('open');
}

function togglePalette(): void {
  if (!overlay) return;
  const pal = overlay.querySelector('#kg-palette') as HTMLDivElement | null;
  const btn = overlay.querySelector('#kg-models') as HTMLElement | null;
  if (!pal) return;
  paletteOpen = !paletteOpen;
  if (paletteOpen) closeTabs('pal');
  if (paletteOpen && IS_STAGE) fillThumbs();
  pal.classList.toggle('open', paletteOpen);
  btn?.classList.toggle('on', paletteOpen);
  world?.setPlacing(paletteOpen);   // призрачный контур места установки, пока палитра открыта
  if (paletteOpen && projectsOpen) toggleProjects();   // не показываем несколько палитр сразу
  if (paletteOpen && weaponsOpen) toggleWeapons();
  if (paletteOpen && domesOpen) toggleDomes();
}

// ——— Проекты крепостей (задача Олега) — только стейдж ———
let projectsOpen = false;
let siteTick: number | null = null;   // тикер обновления панели стройки
// Олег 30.09: раздел «Проект» убран из ОМ (buildProjects удалён); toggleProjects оставлен — без палитры он ничего не делает.

function toggleProjects(): void {
  if (!overlay) return;
  const pal = overlay.querySelector('#kg-projects') as HTMLDivElement | null;
  const btn = overlay.querySelector('#kg-projects-btn') as HTMLElement | null;
  if (!pal) return;
  projectsOpen = !projectsOpen;
  pal.classList.toggle('open', projectsOpen);
  btn?.classList.toggle('on', projectsOpen);
  // При открытии проектов прячем остальные палитры (и наоборот).
  if (projectsOpen && paletteOpen) togglePalette();
  if (projectsOpen && weaponsOpen) toggleWeapons();
  if (projectsOpen && domesOpen) toggleDomes();
}

// ——— Раздел «Орудия» (задача Олега): катапульты + всё оружие (перенесено из «Моделей») ———
let weaponsOpen = false;
function buildWeapons(): void {
  if (!overlay) return;
  const pal = overlay.querySelector('#kg-weapons') as HTMLDivElement | null;
  if (!pal) return;
  const groups = buildWeaponsCatalog();
  const body = groups.map((g) => {
    const gicon = g.title.trim().split(/\s+/)[0] || '⚔️';
    const items = g.items.map((it) =>
      `<button class="kg-mitem" data-kind="${it.kind}" data-key="${it.key}" title="${it.label}">` +
        `<span class="kg-mthumb">${gicon}</span>` +
        `<span class="kg-mlabel">${it.label}</span>` +
      `</button>`).join('');
    return `<div class="kg-mgrp"><div class="kg-mtitle">${g.title}</div><div class="kg-mrow">${items}</div></div>`;
  }).join('');
  pal.innerHTML = `
    <div class="kg-mhead">
      <b>🎯 Орудия</b>
      <div class="kg-mhbtns">
        <button class="kg-msmall" data-op="undo">↶ Убрать</button>
      </div>
    </div>
    <div class="kg-mtools">
      <button class="kg-mtool" data-op="rotL" title="Повернуть влево">↺</button>
      <button class="kg-mtool" data-op="rotR" title="Повернуть вправо">↻</button>
      <button class="kg-mtool" data-op="scaleUp" title="Увеличить">＋</button>
      <button class="kg-mtool" data-op="scaleDn" title="Уменьшить">－</button>
      <button class="kg-mtool kg-snap on" data-op="snap" title="Привязка к сетке">⊞ Сетка</button>
      <button class="kg-mtool kg-hammer" data-op="hammer" title="Молот разрушения">🔨 Молот</button>
    </div>
    <div class="kg-mscroll">${body}</div>`;
  pal.querySelectorAll('.kg-mitem').forEach((b) => attachTap(b, (el) => {
    askBuild(el.dataset.kind as 'model' | 'scenery' | 'industrial' | 'hex', el.dataset.key || '', el);
  }));
  pal.querySelectorAll('.kg-msmall').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (world && (b as HTMLElement).dataset.op === 'undo') { world.undoPlaced(); toast('Убрано', true); }
  }));
  pal.querySelectorAll('.kg-mtool').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!world) return;
    const el = b as HTMLElement; const op = el.dataset.op;
    if (op === 'rotL') { if (!world.rotateLast(-45)) toast('Сначала поставь орудие', false); }
    else if (op === 'rotR') { if (!world.rotateLast(45)) toast('Сначала поставь орудие', false); }
    else if (op === 'scaleUp') { if (!world.scaleLast(1.15)) toast('Сначала поставь орудие', false); }
    else if (op === 'scaleDn') { if (!world.scaleLast(1 / 1.15)) toast('Сначала поставь орудие', false); }
    else if (op === 'snap') { const on = !world.isSnap(); world.setSnap(on); el.classList.toggle('on', on); toast(on ? 'Привязка к сетке: вкл' : 'Привязка к сетке: выкл', true); }
    else if (op === 'hammer') { if (world.deleteNearest()) toast('Снесено 🔨', true); else toast('Рядом нечего сносить', false); }
  }));
}

function toggleWeapons(): void {
  if (!overlay) return;
  const pal = overlay.querySelector('#kg-weapons') as HTMLDivElement | null;
  const btn = overlay.querySelector('#kg-weapons-btn') as HTMLElement | null;
  if (!pal) return;
  weaponsOpen = !weaponsOpen;
  if (weaponsOpen) closeTabs('wpn');
  if (weaponsOpen && IS_STAGE) fillThumbs();
  pal.classList.toggle('open', weaponsOpen);
  btn?.classList.toggle('on', weaponsOpen);
  world?.setPlacing(weaponsOpen);   // призрачный контур места установки, пока раздел открыт
  if (weaponsOpen && paletteOpen) togglePalette();
  if (weaponsOpen && projectsOpen) toggleProjects();
  if (weaponsOpen && domesOpen) toggleDomes();
}

// ——— Раздел «Купола» (задача Олега): полупрозрачный энергокупол над городом ———
// Ставится «как проект»: тап по куполу → голо-превью следует за лордом → «Возвести».
// Утверждается за токен Crown (в тесте — бесплатно). — только стейдж.
let domesOpen = false;

// Таймер обратного отсчёта под активным куполом (Олег 28.09).
let domeTick: ReturnType<typeof setInterval> | null = null;
function renderDomeTimers(): void {
  if (!overlay || !world) return;
  const act = new Map(world.myDomes().map((d) => [d.defId, d.remainingMs]));
  overlay.querySelectorAll('#kg-palette .kg-dtimer').forEach((el) => {
    const h = el as HTMLElement;
    const ms = act.get(h.dataset.timer || '');
    const item = h.closest('.kg-mitem');
    item?.classList.toggle('kg-dactive', ms !== undefined);
    if (ms === undefined) { if (h.textContent) h.textContent = ''; return; }
    const t = Math.ceil(ms / 1000);
    const txt = `⏳ ${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    if (h.textContent !== txt) h.textContent = txt;
  });
}

function toggleDomes(): void {
  if (!overlay) return;
  const pal = overlay.querySelector('#kg-domes') as HTMLDivElement | null;
  const btn = overlay.querySelector('#kg-domes-btn') as HTMLElement | null;
  if (!pal) return;
  domesOpen = !domesOpen;
  pal.classList.toggle('open', domesOpen);
  btn?.classList.toggle('on', domesOpen);
  if (domesOpen && paletteOpen) togglePalette();
  if (domesOpen && projectsOpen) toggleProjects();
  if (domesOpen && weaponsOpen) toggleWeapons();
}

// Панель «Отмена / Возвести» под показанным голо-макетом купола.
function showDomePreviewBar(): void {
  if (!overlay) return;
  const bar = overlay.querySelector('#kg-preview') as HTMLDivElement | null;
  if (!bar) return;
  bar.innerHTML = `
    <div class="kg-pvbox">
      <div class="kg-pvhead">🔵 Возвести купол здесь?</div>
      <div class="kg-pvhint">Купол над героем — иди, он следует. ＋－ размер, 📍 — зафиксировать.</div>
      <div class="kg-pvtools">
        <button class="kg-mtool" data-p="scaleUp" title="Больше">＋</button>
        <button class="kg-mtool" data-p="scaleDn" title="Меньше">－</button>
        <button class="kg-mtool" data-p="lock" title="Зафиксировать/отпустить">📍</button>
      </div>
      <div class="kg-pvbtns">
        <button class="kg-cbtn cancel" data-p="cancel">Отмена</button>
        <button class="kg-cbtn ok" data-p="build">🔵 Возвести<br><span class="kg-sub">за голд (тест: бесплатно)</span></button>
      </div>
    </div>`;
  bar.classList.add('open');
  const close = (): void => { bar.classList.remove('open'); bar.innerHTML = ''; };
  bar.querySelector('[data-p="scaleUp"]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); world?.previewScaleBy(1.12); });
  bar.querySelector('[data-p="scaleDn"]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); world?.previewScaleBy(1 / 1.12); });
  bar.querySelector('[data-p="lock"]')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const follow = world?.previewToggleFollow();
    (e.currentTarget as HTMLElement)?.classList.toggle('on', !follow);
    toast(follow ? 'Купол следует за тобой' : 'Купол зафиксирован 📍', true);
  });
  bar.querySelector('[data-p="cancel"]')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation(); world?.cancelPreview(); close();
  });
  bar.querySelector('[data-p="build"]')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const id = world?.confirmPreview();
    close();
    if (id) { toast('Купол возведён! 🔵 (тест: бесплатно)', true); renderDomeTimers(); }
    else toast('Сначала выбери купол', false);
  });
}

// Панель стройки: прогресс + «Ускорить за Crown» (на тесте — бесплатно/мгновенно).
function openSitePanel(id: string): void {
  if (!overlay || !world) return;
  const modal = overlay.querySelector('#kg-site') as HTMLDivElement | null;
  if (!modal) return;
  const render = (): boolean => {
    const info = world?.siteInfo(id);
    if (!info) return false;
    const pct = Math.round(info.progress * 100);
    const rem = fmtDur(info.remainingMs);
    modal.innerHTML = `
      <div class="kg-cbox">
        <div class="kg-chead">${info.emoji} ${info.name}</div>
        ${info.done
          ? `<div class="kg-cname">✅ Крепость построена</div>`
          : `<div class="kg-cname">Идёт стройка — ${pct}%<br><span class="kg-sub">осталось ~${rem}</span></div>
             <div class="kg-pbar"><div class="kg-pbar-fill" style="width:${pct}%"></div></div>`}
        <div class="kg-cbtns">
          <button class="kg-cbtn cancel" data-s="close">Закрыть</button>
          ${info.done
            ? `<button class="kg-cbtn danger" data-s="remove">🔨 Снести</button>`
            : `<button class="kg-cbtn ok" data-s="speed">⚡ Ускорить за Crown<br><span class="kg-sub">(тест: бесплатно)</span></button>`}
        </div>
      </div>`;
    modal.querySelector('[data-s="close"]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); close(); });
    modal.querySelector('[data-s="speed"]')?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (world?.speedUpSite(id)) { toast('Крепость достроена! ⚡', true); render(); }
    });
    modal.querySelector('[data-s="remove"]')?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (world?.removeSite(id)) { toast('Крепость снесена 🔨', true); close(); }
    });
    return true;
  };
  function close(): void {
    modal!.classList.remove('open'); modal!.removeEventListener('pointerdown', onBg); modal!.innerHTML = '';
    if (siteTick) { clearInterval(siteTick); siteTick = null; }
  }
  const onBg = (e: Event): void => { if (e.target === modal) { e.preventDefault(); close(); } };
  if (!render()) return;   // стройки уже нет
  modal.classList.add('open');
  modal.addEventListener('pointerdown', onBg);
  if (siteTick) clearInterval(siteTick);
  siteTick = window.setInterval(() => { if (!render()) close(); }, 1000);
}

function fmtDur(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}д ${h}ч`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

function indLabel(key: string): string {
  if (SIEGE_LABELS[key]) return SIEGE_LABELS[key]!;
  if (isDk(key)) return dkLabel(key, t);
  for (const g of INDUSTRIAL) for (const it of g.items) if (it.key === key) return it.label;
  if (key === 'hero_home') return t('k.home');
  if (key === 'house_1') return t('k.house-1');
  if (key === 'house_2') return t('k.house-2');
  if (key === 'house_3') return t('k.house-3');
  if (key === 'house_5') return t('k.house-5');
  if (key === 'house_5b') return t('k.house-5b');
  if (key === 'sawmill_1') return t('k.sawmill-1');
  if (key === 'sawmill_2') return t('k.sawmill-2');
  if (key === 'sawmill_3') return t('k.sawmill-3');
  if (key === 'sawmill_4') return t('k.sawmill-4');
  if (key === 'sawmill_5') return t('k.sawmill-5');
  if (key === 'sawmill_6') return t('k.sawmill-6');
  if (key === 'mine_1') return t('k.mine-1');
  if (key === 'mine_2') return t('k.mine-2');
  if (key === 'mine_3') return t('k.mine-3');
  if (key === 'mine_4') return t('k.mine-4');
  if (key === 'mine_5') return t('k.mine-5');
  if (key === 'castle_2') return t('k.castle-2');
  if (key === 'fort_1') return t('k.fort-1');
  if (key === 'mine_6') return t('k.mine-6');
  if (key === 'shipyard_1') return t('k.shipyard-1');
  if (key === 'shipyard_2') return t('k.shipyard-2');
  if (key === 'shipyard_3') return t('k.shipyard-3');
  if (key === 'shipyard_4') return t('k.shipyard-4');
  if (key === 'shipyard_5') return t('k.shipyard-5');
  if (key.startsWith('vessel_')) return t('k.vessel-' + key.slice(7));
  if (key === 'meshy_mill') return t('k.mill');
  if (/^meshy_mill_[2-6]$/.test(key)) return t('k.mill-' + key.slice(-1));
  if (/^townhall_[1-6]$/.test(key)) return t('k.' + key.replace('_', '-'));
  return key;
}
function labelFor(kind: 'model' | 'scenery' | 'industrial' | 'hex', key: string): string {
  if (kind === 'hex') return hexItem(key)?.label || key;
  return kind === 'industrial' ? indLabel(key) : kind === 'model' ? modelLabel(key) : sceneryLabel(key);
}
function placeItem(kind: 'model' | 'scenery' | 'industrial' | 'hex', key: string): void {
  if (!world || !key) return;
  if (kind === 'industrial' && key.startsWith('vessel_')) {   // Олег 06.10: суда не ставятся на землю — спускаются на воду перед лордом, лорд сразу на борту
    const msg = world.testVessel(key.slice(7) as VesselType);
    if (msg == null) toast(t('k.vessel-need-water'), false);
    return;
  }
  if (kind === 'industrial' && key === 'hero_home' && !world.canPlaceHome()) { toast(t('k.home-limit'), false); return; }
  const ok = kind === 'industrial' ? world.placeIndustrial(key)
    : kind === 'hex' ? world.placeHex(key)
    : kind === 'model' ? world.placeModel(key as never)
    : world.placeScenery(key as never);
  if (ok) toast('Поставлено: ' + labelFor(kind, key), true);
  else toast(world.placeError() || 'Модель не загружена', false);
}

// Подтягиваем мини-картинки (реальные 3D-превью самих моделей) во ВСЕ кнопки палитры —
// персонажи, предметы, декор и индустриал. Если рендер не удался — остаётся эмодзи-заглушка.
function fillThumbs(): void {
  if (!overlay || !world) return;
  overlay.querySelectorAll('.kg-mitem').forEach((b) => {
    const el = b as HTMLElement;
    const key = el.dataset.key || '';
    const kind = (el.dataset.kind || 'model') as 'model' | 'scenery' | 'industrial' | 'hex';
    const slot = b.querySelector('.kg-mthumb') as HTMLElement | null;
    if (!key || !slot || slot.dataset.req) return;
    slot.dataset.req = '1';
    const live = (): void => {
      world?.thumbFor(key, kind).then((url) => {
        if (!url || !overlay || !slot.isConnected) return;
        slot.innerHTML = `<img class="kg-mthumb-img" src="${url}" alt="">`;
      }).catch(() => { /* превью не вышло — оставляем эмодзи */ });
    };
    // Олег 07.10: сначала запечённая картинка модели (не ждёт загрузки GLB), живой рендер — только если её нет.
    const pre = new Image();
    pre.onload = () => { if (slot.isConnected) slot.innerHTML = `<img class="kg-mthumb-img" src="${pre.src}" alt="">`; };
    pre.onerror = live;
    pre.src = thumbUrl(key);
  });
}

// Модалка подтверждения постройки: показываем картинку/эмодзи + название, строим по «Построить».
function askBuild(kind: 'model' | 'scenery' | 'industrial' | 'hex', key: string, btn: HTMLElement): void {
  if (!overlay || !key) return;
  const modal = overlay.querySelector('#kg-confirm') as HTMLDivElement | null;
  if (!modal) return;
  const label = labelFor(kind, key);
  const img = btn.querySelector('img.kg-mthumb-img') as HTMLImageElement | null;
  const emoji = btn.querySelector('.kg-mthumb')?.textContent || '🧱';
  const media = img && img.src
    ? `<img class="kg-cimg" src="${img.src}" alt="">`
    : `<div class="kg-cemoji">${emoji}</div>`;
  modal.innerHTML = `
    <div class="kg-cbox">
      <div class="kg-chead">Построить объект?</div>
      ${media}
      <div class="kg-cname">${label}</div>
      <div class="kg-cbtns">
        <button class="kg-cbtn cancel" data-c="no">Отмена</button>
        <button class="kg-cbtn ok" data-c="yes">🏗️ Построить</button>
      </div>
    </div>`;
  modal.classList.add('open');
  // Всплываем на месте запроса — рядом с нажатой кнопкой (задача Олега), компактно.
  const box = modal.querySelector('.kg-cbox') as HTMLElement | null;
  if (box) {
    const r = btn.getBoundingClientRect();
    const bw = 118, bh = 158;
    let left = r.right + 8, top = r.top;
    if (left + bw > window.innerWidth - 4) left = r.left - bw - 8;
    if (left < 4) left = 4;
    if (top + bh > window.innerHeight - 4) top = window.innerHeight - bh - 4;
    if (top < 4) top = 4;
    box.style.left = left + 'px'; box.style.top = top + 'px';
  }
  function close(): void { modal!.classList.remove('open'); modal!.removeEventListener('pointerdown', onBg); modal!.innerHTML = ''; }
  const onBg = (e: Event): void => { if (e.target === modal) { e.preventDefault(); close(); } };
  modal.addEventListener('pointerdown', onBg);
  modal.querySelector('[data-c="no"]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); close(); });
  modal.querySelector('[data-c="yes"]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); close(); placeItem(kind, key); });
}

function injectStyle(): void {
  if (document.getElementById('kg-style')) return;
  const s = document.createElement('style'); s.id = 'kg-style';
  s.textContent = `
  #kg-ov{position:fixed;inset:0;z-index:450;display:flex;flex-direction:column;background:#0a1020;color:#e8eefc;overflow:hidden}
  /* touch-action:none только на самом 3D-полотне — чтобы жесты вращали мир,
     но списки в палитрах при этом можно было прокручивать пальцем. */
  #kg-ov #kg3d-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;z-index:0;touch-action:none}
  /* Весь игровой UI перенесён ВНИЗ экрана (задача Олега): вверху налезали нативные
     кнопки Telegram (Закрыть/меню/часы). Гольда — компактным чипом сверху-слева,
     кнопки Купола/Проект/Орудия/Модели — растянуты в ряд по всей ширине снизу. */
  #kg-ov .kg-top{position:absolute;bottom:0;left:0;right:0;z-index:2;display:flex;flex-direction:column;align-items:stretch;gap:8px;padding:0 10px calc(12px + env(safe-area-inset-bottom));pointer-events:none}
  #kg-ov .kg-top .kg-x{pointer-events:auto}
  #kg-ov .kg-res{position:absolute;top:calc(env(safe-area-inset-top) + 26px);left:50%;transform:translateX(-50%);z-index:3;display:none;align-items:center;gap:10px;max-width:calc(100vw - 120px);white-space:nowrap;pointer-events:none;font-size:13px;background:rgba(8,12,26,.55);backdrop-filter:blur(6px);border:1px solid rgba(255,215,140,.28);border-radius:12px;padding:5px 11px}
  #kg-ov .kg-res.on{display:flex}
  #kg-ov .kg-res b{margin-left:3px;color:#ffe9a8;font-weight:800}
  #kg-ov .kg-bar{align-self:flex-start;display:flex;align-items:center;gap:12px;font-size:14px;background:rgba(8,12,26,.55);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:8px 12px}
  #kg-ov .kg-gold b{color:#ffd166;font-size:16px}
  #kg-ov .kg-mdur{font-size:10px;color:#9fc4ff;line-height:1.1}
  #kg-ov .kg-dtimer{font-size:11px;font-weight:800;color:#7dffb0;font-variant-numeric:tabular-nums;line-height:1.1}
  #kg-ov .kg-dtimer:empty{display:none}
  #kg-ov .kg-mitem.kg-dactive{box-shadow:0 0 0 2px rgba(125,255,176,.65) inset}
  #kg-ov .kg-clock{position:absolute;top:calc(env(safe-area-inset-top) + 58px);left:10px;z-index:2;pointer-events:none;background:rgba(8,12,26,.28);backdrop-filter:blur(3px);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:5px 9px;font-size:13px;font-weight:700;color:rgba(255,233,168,.82);white-space:nowrap;font-variant-numeric:tabular-nums}
  #kg-ov .kg-hp{position:absolute;top:calc(env(safe-area-inset-top) + 88px);left:10px;z-index:2;pointer-events:none;width:110px;height:16px;border-radius:8px;background:rgba(8,12,26,.35);border:1px solid rgba(255,255,255,.14);overflow:hidden}
  #kg-ov .kg-hp i{position:absolute;left:0;top:0;bottom:0;width:100%;background:linear-gradient(90deg,#c83a3a,#ff6b5a);transition:width .2s}
  #kg-ov .kg-hp span{position:relative;display:block;text-align:center;font-size:10px;font-weight:800;line-height:16px;color:#fff;text-shadow:0 1px 2px #000}
  #kg-ov .kg-hp.hit{animation:kgHit .35s}
  #kg-ov .kg-en{top:calc(env(safe-area-inset-top) + 108px)}
  #kg-ov .kg-hintpulse::before{content:'';position:absolute;inset:-5px;border-radius:50%;border:3px solid #ffe28a;box-shadow:0 0 14px #ffd166,inset 0 0 8px #ffd166;pointer-events:none;animation:kgHintPulse 1.1s ease-out infinite}
  @keyframes kgHintPulse{0%{transform:scale(.85);opacity:1}100%{transform:scale(1.5);opacity:0}}
  #kg-ov button.kg-fb{position:absolute!important;width:56px!important;height:56px!important;margin:-28px 0 0 -28px!important;padding:0!important;border-radius:50%!important;border:2px solid #ffd166!important;cursor:pointer;
    background:radial-gradient(circle at 35% 28%,#6a4f26,#2a1e0d 72%)!important;box-shadow:0 4px 10px rgba(0,0,0,.6),inset 0 -4px 8px rgba(0,0,0,.4),0 0 0 3px rgba(20,14,6,.7);
    display:flex;flex-direction:row;align-items:center;justify-content:center;gap:0;color:#f3ead6;font-size:25px;line-height:1;right:auto;bottom:auto;transform:none;filter:none;
    pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
  #kg-ov button.kg-fb img{width:30px;height:30px;pointer-events:none}
  #kg-ov #nl-fan button.kg-fb{animation:nl-fan-in .26s cubic-bezier(.2,.9,.3,1.25) both;animation-delay:calc(var(--i,0)*22ms)}
  #kg-ov button.kg-fb:not(.nl-fan-b):not(.kg-daynight)::after{content:attr(title);position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;max-width:78px;overflow:hidden;text-overflow:ellipsis;font:800 10.5px/1 system-ui,sans-serif;white-space:nowrap;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;pointer-events:none}
  #kg-ov button.kg-fb.kg-daynight b{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;max-width:none;overflow:visible;font:800 10.5px/1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;pointer-events:none}
  #kg-ov button.kg-fb.on{border-color:#fff3c4!important;filter:brightness(1.3)}
  #kg-ov .gpf:not(.kg-fb){outline:3px solid #7ee787!important;outline-offset:1px;box-shadow:0 0 14px #7ee787!important;filter:brightness(1.2)}
  #kg-ov button.kg-fb.gpf{border-color:#fff!important;filter:brightness(1.35);box-shadow:0 0 0 4px #7ee787,0 0 18px #7ee787!important;z-index:2}
  #kg-ov button.kg-fb.pin{position:fixed!important;z-index:6;width:48px!important;height:48px!important;margin:-24px 0 0 -24px!important;font-size:22px;opacity:.92;animation:none}
  #kg-ov button.kg-fb.pin::after,#kg-ov button.kg-fb.pin .nl-fan-n,#kg-ov button.kg-fb.pin.kg-daynight b{display:none}
  #kg-ov button.kg-fb.pin .nl-fan-i{font-size:22px;line-height:1;pointer-events:none}
  #kg-ov button.kg-fb.drag{z-index:90;transform:scale(1.25);opacity:1;box-shadow:0 0 0 4px rgba(255,209,102,.55),0 8px 18px rgba(0,0,0,.7)}
  #kg-ov #nl-fan.kg-fan-drag{background:none}
  #kg-ov #nl-fan.kg-fan-drag button:not(.drag){visibility:hidden}
  #kg-ov .kg-fb-home{box-shadow:0 0 0 4px #7ee787,0 0 18px #7ee787!important}
  #kg-ov .kg-xp{top:calc(env(safe-area-inset-top) + 150px);left:50%;width:200px;margin-left:-100px;opacity:0;transition:opacity .4s;background:rgba(8,12,26,.6)}
  #kg-ov .kg-xp.on{opacity:1}
  #kg-ov .kg-lv i{background:linear-gradient(90deg,#6a3ac8,#c9a2ff);transition:width .5s}
  #kg-ov .kg-lvs{top:calc(env(safe-area-inset-top) + 128px)}
  #kg-ov .kg-lvw{top:calc(env(safe-area-inset-top) + 148px)}
  #kg-ov .kg-xp i{background:linear-gradient(90deg,#6a3ac8,#c9a2ff);transition:width .5s}
  #kg-ov .kg-en i{background:linear-gradient(90deg,#3a5ec8,#7aa8ff)}
  #kg-ov #kg-tired{position:absolute;inset:0;pointer-events:none;z-index:2;display:none;background:radial-gradient(ellipse at center,rgba(255,0,0,0) 52%,rgba(210,0,0,.6) 100%)}
  #kg-ov #kg-tired.on{display:block;animation:kgTired 1.3s ease-in-out infinite}
  @keyframes kgTired{0%,100%{opacity:.25}50%{opacity:1}}
  #kg-ov .kg-en.low i{background:linear-gradient(90deg,#6a3ac8,#b07aff);animation:kgPulse 1.2s infinite}
  @keyframes kgPulse{50%{opacity:.45}}
  @keyframes kgHit{0%{box-shadow:0 0 0 0 rgba(255,60,60,.9)}100%{box-shadow:0 0 0 8px rgba(255,60,60,0)}}
  #kg-ov .kg-compass{position:absolute;top:calc(env(safe-area-inset-top) + 54px);right:10px;z-index:2;pointer-events:auto;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;cursor:pointer;width:78px;height:78px;border-radius:50%;background:radial-gradient(circle,rgba(20,28,52,.32),rgba(8,12,26,.18));box-shadow:0 0 0 1px rgba(255,215,140,.28),0 2px 8px rgba(0,0,0,.18);opacity:.85}
  #kg-ov .kg-cdial{position:absolute;inset:0;transition:transform .12s linear}
  #kg-ov .kg-crose{position:absolute;inset:0;width:100%;height:100%}
  #kg-ov .kg-cring{fill:none;stroke:rgba(255,215,140,.55);stroke-width:1.2}
  #kg-ov .kg-cring2{fill:none;stroke:rgba(255,255,255,.14);stroke-width:.6}
  #kg-ov .kg-ctick{stroke:rgba(255,236,190,.6);stroke-width:.8}
  #kg-ov .kg-cn-red{fill:rgba(232,72,72,.9)}
  #kg-ov .kg-cn-white{fill:rgba(238,242,255,.75)}
  #kg-ov .kg-cn-dim{fill:rgba(200,210,235,.32)}
  #kg-ov .kg-chub{fill:#e8c77a}
  #kg-ov .kg-cn{position:absolute;font:600 10px/1 Georgia,'Times New Roman',serif;color:rgba(235,240,255,.85);text-shadow:0 1px 2px rgba(0,0,0,.7);letter-spacing:.5px}
  #kg-ov .kg-cnn{color:#ff7b7b;font-size:11px}
  #kg-ov .kg-ce{color:rgba(255,190,110,.9)}
  #kg-ov .kg-chome{position:absolute;display:none;z-index:2;font-size:18px;line-height:1;filter:drop-shadow(0 0 4px rgba(255,210,120,1)) drop-shadow(0 0 2px #000)}
  #kg-ov .kg-cneedle{position:absolute;display:none;left:50%;top:14%;width:6px;height:36%;margin-left:-3px;transform-origin:50% 100%;background:linear-gradient(180deg,#ffd35a,rgba(255,170,40,.35));clip-path:polygon(50% 0,100% 30%,65% 30%,65% 100%,35% 100%,35% 30%,0 30%);filter:drop-shadow(0 0 3px rgba(255,200,80,.9))}
  #kg-ov .kg-mapbtn{position:absolute;top:calc(env(safe-area-inset-top) + 156px);right:10px;z-index:3;width:78px;display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 2px;border-radius:12px;font-size:22px;line-height:1;background:rgba(8,12,26,.5);border:1px solid rgba(255,215,140,.4);color:#ffe9a8;cursor:pointer;touch-action:none;pointer-events:auto}
  #kg-ov .kg-mapbtn b{font-size:10px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:74px}
  #kg-ov .kg-map{position:absolute;inset:0;z-index:50;display:none;touch-action:none;pointer-events:auto;cursor:grab}
  #kg-ov .kg-map.open{display:block}
  #kg-ov .kg-map-top{position:absolute;top:calc(env(safe-area-inset-top) + 12px);left:12px;right:12px;display:flex;align-items:center;justify-content:space-between;font-size:18px;font-weight:800;color:#ffe9a8;text-shadow:0 1px 3px #000;pointer-events:none}
  #kg-ov .kg-map-x{pointer-events:auto;width:44px;height:44px;border-radius:50%;font-size:20px;background:rgba(8,12,26,.7);border:1px solid rgba(255,255,255,.35);color:#fff;cursor:pointer}
  #kg-ov .kg-map-hint{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 22px);text-align:center;font-size:13px;font-weight:700;color:#fff;text-shadow:0 1px 3px #000;pointer-events:none}
  #kg-ov.kg-mapping > :not(#kg3d-canvas):not(.kg-map):not(canvas):not(.kg-compass){visibility:hidden}
  #kg-ov.kg-mapping .kg-compass{z-index:51}
  #kg-ov .kg-compass.hold{transform:scale(1.12);box-shadow:0 0 0 2px #ffd36b,0 0 14px rgba(255,211,107,.7);transition:transform 1s,box-shadow 1s}
  #kg-ov .kg-daynight{position:absolute;top:calc(env(safe-area-inset-top) + 154px);right:10px;z-index:3;width:78px;display:flex;flex-direction:column;align-items:center;gap:1px;padding:4px 2px;border-radius:12px;font-size:18px;line-height:1;background:rgba(8,12,26,.45);border:1px solid rgba(255,215,140,.35);color:#ffe9a8;cursor:pointer;touch-action:none;pointer-events:auto}
  #kg-ov .kg-daynight b{font-size:10px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:74px}
  #kg-ov.kg-mapping .kg-daynight{display:none}
  #kg-ov .kg-chome-d{position:absolute;top:calc(env(safe-area-inset-top) + 136px);right:10px;z-index:2;pointer-events:none;display:none;width:78px;text-align:center;font-size:11px;font-weight:800;color:rgba(255,226,160,.9);text-shadow:0 1px 2px #000}
  #kg-ov .kg-ctx{position:absolute;left:50%;bottom:calc(128px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:3;display:none;gap:8px;pointer-events:auto}
  #kg-ov .kg-ctxb{padding:10px 16px;border-radius:14px;font-size:15px;font-weight:800;color:#fff;background:linear-gradient(180deg,#5a78d8,#3a52a8);border:1px solid rgba(255,255,255,.35);box-shadow:0 4px 14px rgba(0,0,0,.45);cursor:pointer;white-space:nowrap;max-width:60vw;overflow:hidden;text-overflow:ellipsis}
  #kg-ov .kg-ctxl{background:linear-gradient(180deg,#3fb96a,#2e9152)}
  #kg-ov .kg-ctxh{background:linear-gradient(180deg,#b9853f,#8a5a24)}
  #kg-ov .kg-ctxs{background:linear-gradient(180deg,#3f9fb9,#24688a)}
  #kg-ov .kg-foe{position:absolute;top:calc(env(safe-area-inset-top) + 56px);left:50%;transform:translateX(-50%);z-index:4;width:min(260px,70vw);display:none;flex-direction:column;gap:5px;padding:8px 10px;border-radius:12px;background:linear-gradient(180deg,rgba(40,18,22,.94),rgba(20,10,14,.96));border:1px solid rgba(255,120,110,.35);box-shadow:0 4px 16px rgba(0,0,0,.5);color:#fff;pointer-events:auto}
  #kg-ov .kg-foe.open,#kg-ov .kg-hwin.open{display:flex}
  #kg-ov .kg-drag{outline:2px solid rgba(255,211,107,.8);opacity:.92;z-index:20!important}
  #kg-ov .kg-foe-h{display:flex;align-items:center;gap:6px;font-size:13px}
  #kg-ov .kg-foe-h b{flex:1;color:#ffe9a8}
  #kg-ov .kg-foe-h em{font-style:normal;font-size:11px;color:#ffb0a0}
  #kg-ov .kg-x{background:none;border:0;color:#fff;font-size:15px;padding:0 4px;cursor:pointer}
  #kg-ov .kg-bar{position:relative;height:14px;border-radius:7px;background:rgba(255,255,255,.1);overflow:hidden}
  #kg-ov .kg-bar i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#c83a3a,#ff6b5a);transition:width .2s}
  #kg-ov .kg-bar.xp i{background:linear-gradient(90deg,#b58a1e,#ffd24a)}
  #kg-ov .kg-bar span{position:relative;display:block;text-align:center;font-size:10px;font-weight:800;line-height:14px;text-shadow:0 1px 2px #000}
  #kg-ov .kg-foe-s{display:flex;justify-content:space-between;gap:4px;font-size:11px;font-weight:700;color:#e8ecf5}
  #kg-ov .kg-hwin{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:6;width:min(300px,86vw);display:none;flex-direction:column;gap:7px;padding:12px;border-radius:14px;background:linear-gradient(180deg,rgba(28,36,64,.97),rgba(14,20,40,.98));border:1px solid rgba(255,255,255,.18);box-shadow:0 6px 24px rgba(0,0,0,.55);color:#fff;pointer-events:auto}
  #kg-ov .kg-hst{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:4px 8px;font-size:12px;align-items:center}
  #kg-ov .kg-hst span{color:#b9c3dc}
  #kg-ov .kg-hst b{color:#fff;text-align:right}
  #kg-ov .kg-hcmd{display:flex;gap:6px}
  #kg-ov .kg-hcmd button{flex:1;padding:9px 4px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;font-size:12px;font-weight:800;cursor:pointer}
  #kg-ov .kg-hcmd button.on{background:linear-gradient(180deg,#ffcf6b,#d9772b);color:#2a1600}
  #kg-ov .kg-hcmd button:disabled{opacity:.45}
  #kg-ov .kg-items{display:flex;gap:8px}
  #kg-ov .kg-item{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px;border-radius:10px;background:rgba(255,255,255,.06);font-size:26px}
  #kg-ov .kg-item b{font-size:14px}
  #kg-ov .kg-item span{font-size:11px;color:#b9c3dc}
  #kg-ov .kg-hint{font-size:11px;color:#b9c3dc;text-align:center}
  #kg-ov .kg-rank{display:inline-block;font-size:9px;font-weight:700;line-height:1.3;padding:0 5px;border:1px solid;border-radius:7px;vertical-align:1px}
  #kg-ov .kg-invbtn{position:absolute;top:calc(env(safe-area-inset-top) + 130px);left:10px;z-index:2;width:44px;height:44px;border-radius:12px;font-size:22px;background:rgba(8,12,26,.45);border:1px solid rgba(255,255,255,.2);color:#fff;cursor:pointer;pointer-events:auto;padding:0}
  #kg-ov .kg-invbtn b{position:absolute;right:-4px;top:-4px;min-width:16px;height:16px;border-radius:8px;background:#3fb96a;font-size:10px;line-height:16px}
  #kg-ov .kg-invbtn b:empty{display:none}
  #kg-ov .kg-horsebtn{top:calc(env(safe-area-inset-top) + 182px)}
  #kg-ov .kg-herobtn{left:62px}
  #kg-ov #kg-inv-btn{position:relative}
  #kg-ov #kg-inv-btn b{position:absolute;right:0;top:0;min-width:16px;height:16px;border-radius:8px;background:#3fb96a;color:#fff;font-size:10px;line-height:16px}
  #kg-ov #kg-inv-btn b:empty{display:none}
  #kg-ov #kg-hero-btn{left:80px;width:52px;height:52px;background:none;border:0;border-radius:50%}
  #kg-ov #kg-inv-btn>img,#kg-ov #kg-hero-btn>img{width:100%;height:100%;object-fit:contain;pointer-events:none;-webkit-user-drag:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.55))}
  #kg-ov #kg-hero-btn.on{background:none;filter:drop-shadow(0 0 8px #b98cff) brightness(1.18)}
  #kg-ov .kg-herobtn b{background:#9b5cff}
  #kg-ov .kg-herobtn.on{background:linear-gradient(180deg,#b98cff,#6a36c9);border-color:#e0ccff}
  #kg-ov .kg-hslots{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  #kg-ov .kg-hslot{display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 4px;border-radius:10px;border:1px dashed rgba(255,255,255,.3);background:rgba(255,255,255,.05);color:#fff;font:700 11px system-ui,sans-serif;cursor:pointer;min-height:74px;justify-content:center}
  #kg-ov .kg-hslot i{font-style:normal;font-size:26px;line-height:1}
  #kg-ov .kg-hslot em{font-style:normal;opacity:.7;font-size:10px}
  #kg-ov .kg-hslot.full{border-style:solid;border-color:#ffd36b;background:rgba(255,211,107,.12)}
  #kg-ov .kg-hslot.fx.full{border-color:#c79bff;background:rgba(155,92,255,.18)}
  #kg-ov .kg-hbag{display:flex;flex-wrap:wrap;gap:6px}
  #kg-ov .kg-doll{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px}
  #kg-ov .kg-doll .kg-hslot{min-height:62px;padding:5px 3px;font-size:10px;text-align:center}
  #kg-ov .kg-doll .kg-hslot i{font-size:21px}
  #kg-ov .kg-doll .kg-hslot em{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #kg-ov .kg-hslot.sel{outline:2px solid #7fd1ff;background:rgba(127,209,255,.14)}
  #kg-ov .kg-hslot.wpn.full{border-color:#ff9f5a;background:rgba(255,140,60,.14)}
  #kg-ov .kg-hslot.pet.full{border-color:#8fe07a;background:rgba(120,220,100,.14)}
  #kg-ov .kg-dollfig{grid-row:span 2;display:flex;align-items:center;justify-content:center;font-size:44px;border-radius:12px;background:radial-gradient(circle,rgba(255,211,107,.22),rgba(255,255,255,.03) 70%)}
  #kg-ov .kg-hdoll{grid-template-columns:1fr 1fr}
  #kg-ov .kg-hpick{display:flex;flex-direction:column;gap:4px;max-height:170px;overflow-y:auto}
  #kg-ov .kg-hpick button{display:flex;justify-content:space-between;align-items:center;gap:6px;padding:7px 8px;border-radius:9px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.07);color:#fff;font:700 12px system-ui,sans-serif;text-align:left}
  #kg-ov .kg-hpick button small{font-size:10px;opacity:.75;white-space:nowrap}
  #kg-ov .kg-hpick button.on{border-color:#ffd36b;background:rgba(255,211,107,.18)}
  #kg-ov .kg-hpick button.lock{opacity:.7}
  #kg-ov .kg-hsks{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  #kg-ov .kg-hsk{display:flex;flex-direction:column;align-items:center;gap:3px;padding:10px 4px;border-radius:12px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);cursor:pointer;text-align:center;font-size:12px}
  #kg-ov .kg-hsk i{font-style:normal;font-size:34px;line-height:1}
  #kg-ov .kg-hsk em{font-style:normal;font-size:10px;opacity:.8}
  #kg-ov .kg-hsk.on{border-color:#c79bff;background:rgba(155,92,255,.22)}
  #kg-ov .kg-hsk.lock{opacity:.55}
  #kg-ov .kg-hbag button{flex:1 1 45%;padding:7px 4px;border-radius:10px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;font:700 12px system-ui,sans-serif;cursor:pointer}
  #kg-ov .kg-hbag button.card{border-color:#c79bff;background:linear-gradient(180deg,rgba(155,92,255,.35),rgba(80,40,150,.35))}
  #kg-ov .kg-islebtn{top:calc(env(safe-area-inset-top) + 234px)}
  #kg-ov .kg-kagunbtn{top:calc(env(safe-area-inset-top) + 234px);left:62px}
  #kg-ov .kg-cavebtn{top:calc(env(safe-area-inset-top) + 234px);left:114px}
  #kg-ov .kg-noobbtn{top:calc(env(safe-area-inset-top) + 182px);left:62px}
  #kg-ov .kg-noobbtn.on{background:linear-gradient(180deg,#ffcf6b,#d9772b);border-color:#ffe2a0}
  #kg-ov .kg-noob{position:absolute;left:10px;top:calc(env(safe-area-inset-top) + 286px);z-index:3;width:min(236px,62vw);display:none;flex-direction:column;gap:5px;padding:8px 9px;border-radius:12px;background:linear-gradient(180deg,rgba(28,36,64,.9),rgba(14,20,40,.92));border:1px solid rgba(255,211,107,.35);box-shadow:0 4px 16px rgba(0,0,0,.45);color:#fff;pointer-events:auto;font-size:12px}
  #kg-ov .kg-noob.open{display:flex}
  #kg-ov .kg-noob{max-height:calc(100vh - env(safe-area-inset-top) - 286px - env(safe-area-inset-bottom) - 34px);max-height:calc(100dvh - env(safe-area-inset-top) - 286px - env(safe-area-inset-bottom) - 34px);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch}
  #kg-ov .kg-noob>*{flex-shrink:0}
  @media (max-height:560px) and (orientation:landscape){#kg-ov .kg-noob{left:164px;top:calc(env(safe-area-inset-top) + 56px);max-height:calc(100vh - env(safe-area-inset-top) - 56px - env(safe-area-inset-bottom) - 34px);max-height:calc(100dvh - env(safe-area-inset-top) - 56px - env(safe-area-inset-bottom) - 34px)}}
  #kg-ov .kg-noob .kg-foe-h b{font-size:12px;line-height:1.25}
  #kg-ov .kg-noob .kg-hcmd button{padding:7px 3px;font-size:11px;border-radius:8px}
  #kg-ov .kg-noob .kg-hcmd2{flex-wrap:wrap}
  #kg-ov .kg-noob .kg-hcmd2 button{flex:1 1 45%}
  #kg-ov .kg-noob .kg-hint{text-align:left;font-size:10.5px;line-height:1.3}
  #kg-ov .kg-noob-l{font-size:11px;color:#dfe6f7}
  #kg-ov .kg-noob-num{font-size:9.5px;letter-spacing:.06em;text-transform:uppercase;color:#ffd36b;opacity:.85}
  #kg-ov .kg-noob-why,#kg-ov .kg-noob-rw{font-size:10.5px;line-height:1.3;color:#dfe6f7}
  #kg-ov .kg-noob-rw{padding:4px 6px;border-radius:7px;background:rgba(255,211,107,.13);border:1px solid rgba(255,211,107,.3);color:#ffe9b0}
  #kg-ov .kg-noob-path{display:flex;flex-direction:column;gap:3px;font-size:10.5px;line-height:1.3;max-height:34vh;overflow-y:auto}
  #kg-ov .kg-noob-goal{color:#ffe9b0}
  #kg-ov .kg-noob-st{color:#9fa9c4}
  #kg-ov .kg-noob-st.ok{color:#9be29b}
  #kg-ov .kg-noob-st.cur{color:#fff}
  #kg-ov .kg-horsebtn b{background:#d9a13a;color:#2a1600;padding:0 3px}
  #kg-ov .kg-horsebtn.on{background:linear-gradient(180deg,#ffcf6b,#d9772b);border-color:#ffe2a0}
  #kg-ov #kg-hwin{display:flex;left:0;top:calc(env(safe-area-inset-top) + 236px);width:min(212px,62vw);gap:5px;padding:8px 9px;font-size:12px;max-height:calc(100% - env(safe-area-inset-top) - 250px);overflow-y:auto;border-radius:0 14px 14px 0;border-left:0;transform:translateX(-110%);visibility:hidden;transition:transform .38s cubic-bezier(.2,.8,.2,1),visibility 0s linear .38s}
  #kg-ov #kg-hwin.open{transform:translateX(0);visibility:visible;transition:transform .38s cubic-bezier(.2,.8,.2,1),visibility 0s}
  #kg-ov #kg-hwin .kg-foe-h{font-size:12px}
  #kg-ov .kg-noob .kg-x,#kg-ov #kg-hwin .kg-x{width:32px;height:32px;font-size:14px;border-radius:9px;padding:0}
  #kg-ov .kg-noob .kg-foe-h{align-items:flex-start}
  #kg-ov #kg-hwin .kg-hst{grid-template-columns:auto 1fr auto 1fr auto 1fr;gap:2px 5px;font-size:11px}
  #kg-ov #kg-hwin .kg-hcmd button{padding:6px 2px;font-size:11px;border-radius:8px}
  #kg-ov #kg-hwin .kg-hcmd2{display:grid;grid-template-columns:1fr 1fr;gap:4px}
  #kg-ov #kg-hwin .kg-hmount:not(:disabled){background:linear-gradient(180deg,#b9853f,#8a5a24)}
  #kg-ov #kg-hwin .kg-hmount.on{background:linear-gradient(180deg,#ffcf6b,#d9772b);color:#2a1600}
  #kg-ov .kg-set{z-index:9;width:min(320px,90vw);max-height:80%;overflow-y:auto}
  #kg-ov .kg-settabs{display:flex;gap:6px}
  #kg-ov .kg-settabs button{flex:1;padding:8px 4px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;font-weight:800;font-size:12px;cursor:pointer}
  #kg-ov .kg-settabs button.on{background:linear-gradient(180deg,#7c5cff,#5a3fe0);border-color:transparent}
  #kg-ov .kg-setlist{display:flex;flex-direction:column;gap:4px}
  #kg-ov .kg-setsec{margin-top:6px;font-size:12px;font-weight:800;color:#ffe9a8}
  #kg-ov .kg-firewrap.kg-moving{outline:2px dashed #ffe9a8;outline-offset:6px;border-radius:50%;animation:kgblink 1s infinite;touch-action:none}
  #kg-ov .kg-fire-done{position:absolute;left:50%;top:calc(70px + env(safe-area-inset-top));transform:translateX(-50%);z-index:10;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:rgba(10,12,24,.85);border:1px solid rgba(255,233,168,.5);color:#fff;font-size:12px;font-weight:700;pointer-events:auto;max-width:92vw}
  #kg-ov .kg-fire-done button{padding:6px 12px;border-radius:9px;border:0;background:linear-gradient(180deg,#8dffb0,#2e9152);color:#062a14;font-weight:900;font-size:12px;cursor:pointer}
  #kg-ov .kg-setrow{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
  #kg-ov .kg-setrow button{min-width:78px;padding:5px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.1);color:#ffe9a8;font-weight:800;font-size:12px;cursor:pointer}
  #kg-ov .kg-setrow button.on{background:linear-gradient(180deg,#ffcf6b,#d9772b);color:#2a1600;animation:kgblink 1s infinite}
  @keyframes kgblink{50%{opacity:.6}}
  #kg-ov .kg-lord{position:absolute;right:10px;top:50%;transform:translateY(-50%);z-index:5;width:min(290px,78vw);display:none;flex-direction:column;gap:8px;padding:10px 12px;border-radius:14px;background:linear-gradient(180deg,rgba(28,36,64,.97),rgba(14,20,40,.98));border:1px solid rgba(255,255,255,.16);pointer-events:auto}
  #kg-ov .kg-lord.open{display:flex}
  #kg-ov .kg-lhead{display:flex;align-items:center;justify-content:space-between;gap:8px}
  #kg-ov .kg-lhead b{font-size:14px;color:#ffd166;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #kg-ov .kg-lhint{font-size:11px;color:#9fb0e0}
  #kg-ov .kg-llog{max-height:34vh;min-height:60px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding:6px;border-radius:10px;background:rgba(0,0,0,.25);touch-action:pan-y}
  #kg-ov .kg-lm{align-self:flex-start;max-width:85%;padding:5px 9px;border-radius:10px;font-size:13px;background:rgba(120,140,200,.25);word-break:break-word}
  #kg-ov .kg-lm.me{align-self:flex-end;background:rgba(63,185,106,.35)}
  #kg-ov .kg-lempty{font-size:12px;color:#8793b8;text-align:center;padding:10px 0}
  #kg-ov .kg-lrow{display:flex;gap:6px}
  #kg-ov .kg-lin{flex:1;min-width:0;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(8,12,26,.6);color:#fff;font-size:14px}
  #kg-ov .kg-lsend{width:42px;border-radius:10px;border:none;background:linear-gradient(180deg,#7c5cff,#5a3fe0);color:#fff;font-size:16px;cursor:pointer}
  #kg-ov .kg-lallow{padding:9px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(120,140,200,.2);color:#fff;font-size:13px;font-weight:800;cursor:pointer}
  #kg-ov .kg-lallow.on{background:linear-gradient(180deg,#d9772b,#b85a1c)}
  #kg-ov .kg-clubber{position:absolute;left:50%;top:-4px;width:0;height:0;margin-left:-4px;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid rgba(255,215,140,.85)}
  #kg-ov .kg-firewrap.kg-unarmed{display:none!important}
  #kg-ov .kg-firewrap{position:absolute;right:12px;bottom:calc(130px + env(safe-area-inset-bottom));z-index:2;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:auto}
  #kg-ov .kg-fire{width:66px;height:66px;border-radius:50%;font-size:30px;background:radial-gradient(circle at 35% 30%,#ffcf6b,#d9772b);border:2px solid rgba(255,255,255,.5);box-shadow:0 3px 12px rgba(0,0,0,.45);cursor:pointer;touch-action:none}
  #kg-ov .kg-fire:active{transform:scale(.92)}
  #kg-ov .kg-fire,#kg-ov .kg-hcmd button,#kg-ov .kg-item,#kg-ov .kg-hint,#kg-ov .kg-x{position:relative}
  #kg-ov .kg-gpk{display:none;position:absolute;left:-3px;bottom:-3px;min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:#ffd23f;color:#1a1a1a;font:900 9px/14px system-ui,sans-serif;font-style:normal;text-align:center;box-shadow:0 0 0 1px rgba(0,0,0,.5),0 0 6px rgba(255,210,63,.7);pointer-events:none;z-index:3}
  #kg-ov.kg-gp .kg-gpk{display:block}
  #kg-ov.kg-gp .kg-gpk:empty{display:none}
  #kg-ov .kg-fire{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
  #kg-ov .kg-fire.on{background:radial-gradient(circle at 35% 30%,#8dffb0,#2e9152);box-shadow:0 0 0 3px rgba(63,185,106,.6),0 3px 12px rgba(0,0,0,.45)}
  #kg-ov .kg-auto{min-width:66px;padding:5px 6px;border-radius:10px;font-size:11px;font-weight:700;color:#e8eefc;background:rgba(8,12,26,.6);border:1px solid rgba(255,255,255,.2);display:flex;flex-direction:column;align-items:center;gap:1px;cursor:pointer;touch-action:none}
  #kg-ov .kg-auto b{font-size:12px;color:#ff9a76}
  #kg-ov .kg-auto.on{background:linear-gradient(180deg,#3fb96a,#2e9152);border-color:transparent}
  #kg-ov .kg-auto.on b{color:#fff}
  #kg-ov .kg-rate{color:#7ee787}
  #kg-ov .kg-cd{color:#ff9a76}
  #kg-ov .kg-topbtns{display:flex;gap:6px;pointer-events:auto}
  #kg-ov .kg-x{background:rgba(8,12,26,.55);border:1px solid rgba(255,255,255,.18);color:#fff;font-size:16px;width:46px;height:46px;border-radius:12px;cursor:pointer;flex:none}
  #kg-ov .kg-modbtn{flex:1;width:auto;min-width:0;padding:0 6px;height:46px;font-size:14px;font-weight:700;white-space:nowrap}
  #kg-ov .kg-imgbtn{width:60px;height:60px;padding:0;background:none;border:0;border-radius:50%;display:flex;align-items:center;justify-content:center;transition:transform .12s,filter .12s}
  #kg-ov .kg-imgbtn img{width:100%;height:100%;object-fit:contain;pointer-events:none;-webkit-user-drag:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.55))}
  #kg-ov .kg-imgbtn.on{filter:drop-shadow(0 0 8px #ffd166) brightness(1.18);transform:scale(1.06)}
  #kg-ov .kg-imgbtn:active{transform:scale(.94)}
  #kg-ov .kg-nlbtn{font-size:28px;line-height:1;background:radial-gradient(circle at 35% 30%,#fff3c4,#ffd166 45%,#b8801f);box-shadow:0 2px 8px rgba(0,0,0,.5),inset 0 -3px 6px rgba(0,0,0,.25);width:52px;height:52px}
  #kg-ov .kg-topbtns{justify-content:flex-end;align-items:center}
  #kg-ov .kg-modbtn.on{background:linear-gradient(180deg,#7c5cff,#5a3fe0);border-color:transparent}
  #kg-ov .kg-palette{position:absolute;bottom:70px;left:10px;z-index:3;width:min(236px,64vw);max-height:64vh;display:none;flex-direction:column;
    background:linear-gradient(180deg,rgba(28,36,64,.96),rgba(14,20,40,.97));border:1px solid rgba(255,255,255,.14);border-radius:14px;overflow:hidden;pointer-events:auto}
  #kg-ov .kg-palette.open{display:flex}
  #kg-ov .kg-mhead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.1)}
  #kg-ov .kg-mhead b{font-size:14px;color:#ffd166}
  #kg-ov .kg-mhbtns{display:flex;gap:6px}
  #kg-ov .kg-msmall{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);color:#e8eefc;font-size:12px;font-weight:600;padding:6px 8px;border-radius:8px;cursor:pointer}
  #kg-ov .kg-mtools{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,.1)}
  #kg-ov .kg-mtool{background:rgba(120,140,200,.18);border:1px solid rgba(255,255,255,.16);color:#eaf0ff;font-size:13px;font-weight:700;min-width:38px;padding:7px 9px;border-radius:9px;cursor:pointer}
  #kg-ov .kg-mtool:active{background:linear-gradient(180deg,#7c5cff,#5a3fe0)}
  #kg-ov .kg-snap.on{background:linear-gradient(180deg,#3fb96a,#2e9152);border-color:transparent;color:#fff}
  #kg-ov .kg-hammer{margin-left:auto;background:rgba(255,120,90,.2);border-color:rgba(255,150,120,.4);color:#ffd6c7}
  #kg-ov .kg-hammer:active{background:linear-gradient(180deg,#ff7a5c,#e0503f)}
  #kg-ov .kg-mscroll{overflow-y:auto;overscroll-behavior:contain;padding:10px 12px 14px;-webkit-overflow-scrolling:touch;touch-action:pan-y}
  #kg-ov .kg-mgrp{margin-bottom:10px}
  #kg-ov .kg-mtitle{font-size:12px;font-weight:700;color:#9fb0e0;margin-bottom:6px}
  /* Ровно 2 иконки в ряд, список скролится по вертикали (задача Олега). */
  #kg-ov .kg-mrow{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
  #kg-ov .kg-mitem{display:flex;flex-direction:column;align-items:center;gap:4px;width:auto;
    background:rgba(120,140,200,.16);border:1px solid rgba(255,255,255,.14);color:#eaf0ff;
    font-size:11px;font-weight:600;padding:6px 4px;border-radius:11px;cursor:pointer}
  #kg-ov .kg-mitem:active{background:linear-gradient(180deg,#7c5cff,#5a3fe0)}
  #kg-ov .kg-mthumb{display:flex;align-items:center;justify-content:center;width:60px;height:60px;font-size:26px;
    border-radius:9px;background:rgba(10,16,32,.45);overflow:hidden}
  #kg-ov .kg-mthumb-img{width:100%;height:100%;object-fit:contain;display:block}
  /* Карточка-ссылка (Basilisk): картинка растянута на весь квадрат превью. */
  #kg-ov .kg-mthumb-cover{object-fit:cover}
  #kg-ov a.kg-plink{text-decoration:none}
  #kg-ov .kg-mlabel{max-width:100%;line-height:1.1;text-align:center;overflow:hidden;text-overflow:ellipsis;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
  #kg-ov .kg-mprice{font-size:10px;font-weight:700;color:#ffd166;line-height:1.1;text-align:center;white-space:nowrap}
  #kg-ov .kg-pvprice{font-size:13px;font-weight:800;color:#ffd166;margin:2px 0 4px}
  #kg-ov .kg-confirm{position:absolute;inset:0;z-index:6;display:none;align-items:center;justify-content:center;
    background:none;pointer-events:auto}
  #kg-ov .kg-confirm.open{display:flex}
  /* Подтверждение постройки — компактное (≈в 3 раза меньше), всплывает у нажатой кнопки. */
  #kg-ov #kg-confirm .kg-cbox{position:absolute;width:118px;padding:8px;border-radius:11px}
  #kg-ov #kg-confirm .kg-chead{font-size:10px;margin-bottom:5px}
  #kg-ov #kg-confirm .kg-cimg,#kg-ov #kg-confirm .kg-cemoji{width:44px;height:44px;font-size:22px;border-radius:8px}
  #kg-ov #kg-confirm .kg-cname{font-size:10px;margin:5px 0 7px}
  #kg-ov #kg-confirm .kg-cbtns{gap:5px}
  #kg-ov #kg-confirm .kg-cbtn{font-size:10px;padding:6px;border-radius:8px}
  /* ⚙️ Меню шестерёнки (Свернуть/Закрыть) вместо ✕ и нативных кнопок. */
  #kg-ov .kg-gearwrap{position:relative}
  #kg-ov .kg-gearmenu{position:absolute;bottom:52px;right:0;display:none;flex-direction:column;gap:6px;z-index:7;
    background:linear-gradient(180deg,rgba(30,40,72,.98),rgba(16,22,44,.98));border:1px solid rgba(255,255,255,.16);
    border-radius:12px;padding:8px;box-shadow:0 12px 40px rgba(0,0,0,.5);min-width:150px}
  #kg-ov .kg-gearmenu.open{display:flex}
  #kg-ov .kg-gm-item{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);color:#e8eefc;
    font-size:13px;font-weight:700;padding:10px 12px;border-radius:9px;cursor:pointer;text-align:left;white-space:nowrap}
  #kg-ov .kg-gm-item:active{background:linear-gradient(180deg,#7c5cff,#5a3fe0)}
  #kg-ov .kg-gm-q{display:flex;flex-wrap:wrap;align-items:center;gap:4px;color:#e8eefc;font-size:12px}
  #kg-ov .kg-gm-qb{flex:1;min-width:0;padding:6px 4px}
  #kg-ov .kg-gm-qb.on{background:linear-gradient(180deg,#7c5cff,#5a3fe0)}
  /* Дрон 30.09 (стейдж): ⚙️ окном по центру экрана, кнопки качества крупные. */
  #kg-ov .kg-gearmenu.kg-gm-center{position:fixed;left:50%;top:50%;bottom:auto;right:auto;transform:translate(-50%,-50%);
    width:min(340px,90vw);min-width:0;gap:10px;padding:14px;border-radius:16px;z-index:50}
  #kg-ov .kg-gm-center .kg-gm-item{font-size:15px;padding:12px 14px;text-align:center}
  #kg-ov .kg-gm-center .kg-gm-q{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:14px}
  #kg-ov .kg-gm-center .kg-gm-ql{grid-column:1/-1;text-align:center;font-weight:700}
  #kg-ov .kg-gm-center .kg-gm-qb{font-size:16px;padding:16px 8px;min-height:56px;border-radius:12px}
  #kg-ov .kg-cbox{width:min(300px,84vw);background:linear-gradient(180deg,rgba(30,40,72,.98),rgba(16,22,44,.98));
    border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:18px 18px 16px;text-align:center;
    box-shadow:0 12px 40px rgba(0,0,0,.5)}
  #kg-ov .kg-chead{font-size:15px;font-weight:800;color:#ffd166;margin-bottom:12px}
  #kg-ov .kg-cimg{width:120px;height:120px;object-fit:contain;border-radius:12px;background:rgba(10,16,32,.5);margin:0 auto}
  #kg-ov .kg-cemoji{width:120px;height:120px;display:flex;align-items:center;justify-content:center;font-size:56px;
    border-radius:12px;background:rgba(10,16,32,.5);margin:0 auto}
  #kg-ov .kg-cname{font-size:14px;font-weight:700;margin:10px 0 14px}
  #kg-ov .kg-cbtns{display:flex;gap:10px}
  #kg-ov .kg-cbtn{flex:1;border:none;font-size:14px;font-weight:800;padding:12px;border-radius:11px;cursor:pointer}
  #kg-ov .kg-cbtn.cancel{background:rgba(255,255,255,.12);color:#e8eefc;border:1px solid rgba(255,255,255,.18)}
  #kg-ov .kg-cbtn.ok{background:linear-gradient(180deg,#3fb96a,#2e9152);color:#fff}
  #kg-ov .kg-cbtn.danger{background:linear-gradient(180deg,#ff7a5c,#e0503f);color:#fff}
  #kg-ov .kg-sub{font-size:11px;opacity:.8;font-weight:600}
  #kg-ov .kg-phint{font-size:11px;color:#9fb0e0;padding:8px 12px;border-bottom:1px solid rgba(255,255,255,.1)}
  #kg-ov .kg-pbar{height:10px;border-radius:6px;background:rgba(10,16,32,.6);overflow:hidden;margin:4px auto 12px;width:80%}
  #kg-ov .kg-pbar-fill{height:100%;background:linear-gradient(90deg,#ffd166,#ff9a3c);transition:width .4s}
  /* Бар «Отмена/Строить» выпадает СПРАВА по центру — основной экран остаётся виден (задача Олега). */
  #kg-ov .kg-preview{position:absolute;right:12px;top:50%;transform:translateY(-50%);z-index:5;display:none;pointer-events:auto}
  #kg-ov .kg-preview.open{display:block}
  #kg-ov .kg-pvbox{background:linear-gradient(180deg,rgba(30,40,72,.98),rgba(16,22,44,.98));border:1px solid rgba(255,255,255,.16);
    border-radius:14px;padding:10px 12px;box-shadow:0 12px 40px rgba(0,0,0,.5);width:min(216px,54vw)}
  #kg-ov .kg-pvhead{font-size:12px;font-weight:800;color:#ffd166;text-align:center;margin-bottom:6px}
  #kg-ov .kg-pvhint{font-size:10px;color:#9fb0e0;text-align:center;margin-bottom:8px}
  #kg-ov .kg-pvtools{display:flex;gap:6px;justify-content:center;margin-bottom:10px;flex-wrap:wrap}
  #kg-ov .kg-mtool.on{background:linear-gradient(180deg,#3fb96a,#2e9152);border-color:transparent;color:#fff}
  #kg-ov .kg-pvbtns{display:flex;gap:8px}
  #kg-ov .kg-pvbtns .kg-cbtn{flex:1;border:none;font-size:12px;font-weight:800;padding:9px;border-radius:10px;cursor:pointer}
  #kg-ov .kg-load{position:absolute;inset:0;z-index:3;display:flex;align-items:center;justify-content:center;font-size:15px;color:#cdd7f5;background:radial-gradient(120% 80% at 50% -10%,rgba(48,60,98,.9),rgba(8,12,26,.98)),#0a1020}
  #kg-ov .kg-panel{position:absolute;left:50%;bottom:calc(78px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2;width:min(520px,92vw);
    background:linear-gradient(180deg,rgba(40,52,86,.92),rgba(18,26,48,.95));border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:12px 14px;backdrop-filter:blur(8px)}
  #kg-ov .kg-hint{opacity:.75;font-size:13px;text-align:center;padding:6px 0}
  #kg-ov .kg-phead{font-size:14px;font-weight:700;margin-bottom:10px}
  #kg-ov .kg-acts{display:flex;gap:8px;flex-wrap:wrap}
  #kg-ov .kg-act{flex:1;min-width:130px;display:flex;align-items:center;justify-content:center;gap:8px;
    background:linear-gradient(180deg,#7c5cff,#5a3fe0);color:#fff;border:none;font-size:14px;font-weight:800;padding:12px;border-radius:11px;cursor:pointer}
  #kg-ov .kg-act .kg-cost{font-size:12px;opacity:.9;background:rgba(0,0,0,.22);border-radius:7px;padding:2px 6px}
  #kg-ov .kg-act.off{background:#4b5563;opacity:.55;cursor:not-allowed}
  #kg-ov .kg-toast{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 50px);transform:translate(-50%,-20px);opacity:0;pointer-events:none;z-index:8;
    background:#1c2440;border:1px solid rgba(255,255,255,.18);border-radius:11px;padding:10px 16px;font-size:13px;font-weight:600;max-width:90vw;text-align:center;transition:.2s}
  #kg-ov .kg-toast.show{opacity:1;transform:translate(-50%,0)}
  #kg-ov .kg-land{position:fixed;left:50%;top:92px;transform:translate(-50%,-14px);opacity:0;pointer-events:none;z-index:5;min-width:220px;max-width:88vw;
    background:linear-gradient(180deg,rgba(40,30,12,.94),rgba(24,20,14,.94));border:1px solid rgba(255,209,102,.55);border-radius:13px;padding:9px 14px 10px;text-align:center;transition:.25s;
    box-shadow:0 6px 22px rgba(0,0,0,.45);color:#f5ecd6;font-size:13px}
  #kg-ov .kg-land.show{opacity:1;transform:translate(-50%,0);pointer-events:auto}
  #kg-ov .kg-land-t{font-weight:900;font-size:15px;color:#ffd166;letter-spacing:.3px}
  #kg-ov .kg-land-who{font-weight:700;margin-top:3px}
  #kg-ov .kg-land-who.mine{color:#7ee787}
  #kg-ov .kg-land-who.other{color:#ff9a76}
  #kg-ov .kg-land-res{margin-top:3px;opacity:.95}
  #kg-ov .kg-land-coast{margin-top:3px;color:#8fd3ff;font-weight:700}
  #kg-ov .kg-land-buy{margin-top:8px;width:100%;border:none;border-radius:10px;padding:9px 12px;font-weight:900;font-size:13px;cursor:pointer;
    background:linear-gradient(180deg,#ffd166,#e0a526);color:#3a2600}
  #kg-ov .kg-land-buy.confirm{background:linear-gradient(180deg,#7ee787,#2ea043);color:#07210c}
  #kg-ov.kg-mapping .kg-land{display:none}
  #kg-ov .kg-land.mini{min-width:0;padding:5px 12px;border-radius:18px;font-size:12px;background:rgba(24,20,14,.72);border-color:rgba(255,209,102,.35);box-shadow:0 3px 10px rgba(0,0,0,.3);white-space:nowrap}
  #kg-ov .kg-land.mini b{color:#ffd166}
  #kg-ov .kg-land.mini .mine{color:#7ee787}
  #kg-ov .kg-land.mini .other{color:#ff9a76}
  #kg-ov .kg-land.mini i{font-style:normal;opacity:.6;margin-left:2px}
  #kg-ov .kg-toast.good{border-color:#7ee787;color:#c7ffd0}
  #kg-ov .kg-toast.bad{border-color:#ff9a76;color:#ffd6c7}
  /* Панель стройки/ускорения выпадает СПРАВА, не затемняя и не перекрывая основной экран. */
  #kg-ov #kg-site{inset:auto;right:12px;top:50%;left:auto;bottom:auto;transform:translateY(-50%);background:none;backdrop-filter:none;width:auto;height:auto;justify-content:flex-end}
  #kg-ov #kg-site .kg-cbox{width:min(280px,66vw)}
  /* Горизонталь: компактный UI (задача Олега) — кнопки ~в 1.5 раза меньше, палитра уже,
     элементы пакуются в ~2 ряда вместо 4, основной экран остаётся виден. */
  @media (orientation:landscape){
    #kg-ov .kg-x{width:36px;height:36px;font-size:13px;border-radius:9px}
    #kg-ov .kg-modbtn{flex:1;padding:0 6px;height:36px;font-size:11px}
    #kg-ov .kg-imgbtn{width:46px;height:46px;border-radius:50%}
    #kg-ov .kg-palette{bottom:62px;width:min(200px,46vw);max-height:82vh}
    #kg-ov .kg-mtool{min-width:28px;padding:5px 6px;font-size:11px}
    #kg-ov .kg-msmall{font-size:10px;padding:4px 6px}
    #kg-ov .kg-mitem{width:auto;font-size:9px;padding:4px 3px;border-radius:9px}
    #kg-ov .kg-mthumb{width:40px;height:40px;font-size:18px}
    #kg-ov .kg-mlabel{max-width:100%}
    #kg-ov .kg-mrow{gap:6px}
  }
  /* Олег 13.10 (8): все окна мира в одном стиле «классический Ампир» (тёмное дерево, золотая двойная рамка, антиква в заголовках)
     и открываются одинаково, по центру экрана: питомец, квесты и разговор с лордом больше не прижаты к краю. */
  #kg-ov .kg-hwin,#kg-ov .kg-noob,#kg-ov .kg-lord,#kg-ov .kg-gearmenu,#kg-ov .kg-cbox,#kg-ov .kg-palette,#kg-ov .kg-panel{
    background:linear-gradient(180deg,rgba(40,29,16,.97),rgba(19,14,8,.98));border:1px solid #c9a24a;border-radius:8px;color:#f3ead6;backdrop-filter:none;
    box-shadow:inset 0 0 0 3px rgba(16,11,6,.92),inset 0 0 0 4px rgba(201,162,74,.5),0 10px 34px rgba(0,0,0,.62)}
  #kg-ov #kg-hwin,#kg-ov .kg-noob,#kg-ov .kg-lord{left:50%;right:auto;top:50%;bottom:auto;transform:translate(-50%,-50%);z-index:6;width:min(300px,86vw);gap:7px;padding:12px;
    max-height:82%;overflow-y:auto;border-radius:8px;border:1px solid #c9a24a}
  #kg-ov #kg-hwin{display:none;visibility:visible;transition:none;font-size:12px}
  #kg-ov #kg-hwin.open{display:flex;transform:translate(-50%,-50%);transition:none}
  #kg-ov .kg-hwin.open,#kg-ov .kg-noob.open,#kg-ov .kg-lord.open,#kg-ov .kg-gearmenu.open{animation:kgEmpIn .2s ease-out both}
  @keyframes kgEmpIn{from{opacity:0}to{opacity:1}}
  @media (prefers-reduced-motion:reduce){#kg-ov .kg-hwin.open,#kg-ov .kg-noob.open,#kg-ov .kg-lord.open,#kg-ov .kg-gearmenu.open{animation:none}}
  #kg-ov .kg-hwin .kg-foe-h,#kg-ov .kg-noob .kg-foe-h,#kg-ov .kg-lhead,#kg-ov .kg-chead{padding-bottom:6px;
    background:linear-gradient(90deg,rgba(201,162,74,0),#c9a24a 18%,#f4dc92 50%,#c9a24a 82%,rgba(201,162,74,0)) bottom/100% 1px no-repeat}
  #kg-ov .kg-hwin .kg-foe-h b,#kg-ov .kg-noob .kg-foe-h b,#kg-ov .kg-lhead b,#kg-ov .kg-chead,#kg-ov .kg-setsec{
    font-family:Georgia,'Times New Roman',serif;font-weight:700;letter-spacing:.05em;color:#f1d58a;text-shadow:0 1px 0 rgba(0,0,0,.6)}
  #kg-ov .kg-hwin .kg-x,#kg-ov .kg-noob .kg-x,#kg-ov .kg-lord .kg-x{border:1px solid rgba(201,162,74,.55);border-radius:6px;background:rgba(0,0,0,.28);color:#f1d58a}
  #kg-ov .kg-hst span,#kg-ov .kg-hint,#kg-ov .kg-lhint{color:#cdbb94}
  #kg-ov .kg-hst b{color:#fff6dc}
  #kg-ov .kg-noob-l,#kg-ov .kg-noob-why{color:#efe4c8}
  #kg-ov .kg-hcmd button,#kg-ov .kg-settabs button,#kg-ov .kg-setrow button,#kg-ov .kg-gm-item,#kg-ov .kg-cbtn.cancel,#kg-ov .kg-lallow{
    border:1px solid rgba(201,162,74,.5);border-radius:6px;background:linear-gradient(180deg,rgba(201,162,74,.16),rgba(201,162,74,.05));color:#f3ead6}
  #kg-ov .kg-hcmd button.on,#kg-ov .kg-settabs button.on,#kg-ov .kg-setrow button.on,#kg-ov .kg-gm-qb.on,#kg-ov .kg-gm-item:active,#kg-ov .kg-lallow.on,#kg-ov .kg-lsend{
    background:linear-gradient(180deg,#f4dc92,#c9912e);border-color:#f4dc92;color:#2a1d05}
  #kg-ov .kg-item,#kg-ov .kg-llog{background:rgba(0,0,0,.26);border-radius:6px;box-shadow:inset 0 0 0 1px rgba(201,162,74,.22)}
  #kg-ov .kg-lin{border-color:rgba(201,162,74,.45);background:rgba(0,0,0,.35);border-radius:6px}
  #kg-ov .kg-lm{background:rgba(201,162,74,.16)}
  #kg-ov .kg-cimg,#kg-ov .kg-cemoji{background:rgba(0,0,0,.3);border-radius:6px;box-shadow:inset 0 0 0 1px rgba(201,162,74,.3)}
  /* Олег 13.10 (12): кнопки веера и корона — золотые рельефы «Ампир» (assets/icons/empire, нарисованы Gemini) вместо эмодзи.
     Эмодзи в разметке остались (их меняет код), они спрятаны нулевым кеглем; вернуть прежний вид: убрать этот блок. */
  #kg-ov button.kg-fb{background:#1c140b center/cover no-repeat!important;border:2px solid #c9a24a!important;font-size:0!important;
    box-shadow:0 0 0 2px rgba(16,11,6,.92),0 0 0 3px rgba(244,220,146,.5),0 4px 10px rgba(0,0,0,.6)}
  #kg-ov button.kg-fb>img,#kg-ov button.kg-fb .nl-fan-i{display:none!important}
  #kg-ov button.kg-fb .nl-fan-n,#kg-ov button.kg-fb:not(.nl-fan-b):not(.kg-daynight)::after,#kg-ov button.kg-fb.kg-daynight b{color:#ffeebd}
  #kg-ov #kg-nl-btn{background:#1c140b url(assets/icons/empire/crown.webp) center/cover no-repeat;border:2px solid #c9a24a;font-size:0;
    box-shadow:0 0 0 2px rgba(16,11,6,.92),0 0 0 3px rgba(244,220,146,.5),0 3px 9px rgba(0,0,0,.6)}
  #kg-ov #kg-map-btn.kg-fb{background-image:url(assets/icons/empire/map.webp)!important}
  #kg-ov #kg-inv-btn.kg-fb{background-image:url(assets/icons/empire/inv.webp)!important}
  #kg-ov #kg-hero-btn.kg-fb{background-image:url(assets/icons/empire/hero.webp)!important}
  #kg-ov #kg-horse-btn.kg-fb{background-image:url(assets/icons/empire/horse.webp)!important}
  #kg-ov #kg-models.kg-fb{background-image:url(assets/icons/empire/models.webp)!important}
  #kg-ov #kg-noob-btn.kg-fb{background-image:url(assets/icons/empire/quest.webp)!important}
  #kg-ov #kg-isle-btn.kg-fb{background-image:url(assets/icons/empire/isle.webp)!important}
  #kg-ov #kg-isle-btn[data-st="to_main"].kg-fb{background-image:url(assets/icons/empire/sail.webp)!important}
  #kg-ov #kg-kagun-btn.kg-fb{background-image:url(assets/icons/empire/skull.webp)!important}
  #kg-ov #kg-kagun-btn[data-st="to_home"].kg-fb{background-image:url(assets/icons/empire/models.webp)!important}
  #kg-ov #kg-cave-btn.kg-fb{background-image:url(assets/icons/empire/cave.webp)!important}
  #kg-ov #kg-cave-btn[data-st="exit"].kg-fb{background-image:url(assets/icons/empire/door.webp)!important}
  #kg-ov #kg-daynight.kg-fb{background-image:url(assets/icons/empire/daynight.webp)!important}
  #kg-ov #kg-daynight[data-m="day"].kg-fb{background-image:url(assets/icons/empire/sun.webp)!important}
  #kg-ov #kg-daynight[data-m="night"].kg-fb{background-image:url(assets/icons/empire/moon.webp)!important}
  #kg-ov #kg-gear.kg-fb{background-image:url(assets/icons/empire/gear.webp)!important}
  #kg-ov .nl-fan-b[data-t="build"].kg-fb{background-image:url(assets/icons/empire/build.webp)!important}
  #kg-ov .nl-fan-b[data-t="people"].kg-fb{background-image:url(assets/icons/empire/people.webp)!important}
  #kg-ov .nl-fan-b[data-t="home"].kg-fb{background-image:url(assets/icons/empire/home.webp)!important}
  #kg-ov .nl-fan-b[data-t="land"].kg-fb{background-image:url(assets/icons/empire/land.webp)!important}
  #kg-ov .nl-fan-b[data-t="market"].kg-fb{background-image:url(assets/icons/empire/market.webp)!important}
  #kg-ov .nl-fan-b[data-t="army"].kg-fb{background-image:url(assets/icons/empire/army.webp)!important}
  #kg-ov .nl-fan-b[data-t="fleet"].kg-fb{background-image:url(assets/icons/empire/fleet.webp)!important}
  #kg-ov .nl-fan-b[data-t="era"].kg-fb{background-image:url(assets/icons/empire/era.webp)!important}
  #kg-ov .nl-fan-b[data-t="perks"].kg-fb{background-image:url(assets/icons/empire/perks.webp)!important}
  #kg-ov .nl-fan-b[data-t="log"].kg-fb{background-image:url(assets/icons/empire/log.webp)!important}
  /* Олег 13.10 (14): плашки слева (время, здоровье, силы, уровни) в стиле кнопок «Ампир» — ореховая плашка, золотой кант, круглый золотой значок;
     все надписи мира шрифтами Philosopher (подписи) и Forum (заголовки), у окон золотые уголки и виньетка под заголовком (нарисованы Gemini),
     экран загрузки королевства — с мельницей. Вернуть прежний вид: убрать этот блок. */
  #kg-ov,#kg-ov *,#nl-fan,#nl-fan *,#nl-dock,#nl-dock *{font-family:'Philosopher',Georgia,'Times New Roman',serif!important}
  #kg-ov .kg-hwin .kg-foe-h b,#kg-ov .kg-noob .kg-foe-h b,#kg-ov .kg-lhead b,#kg-ov .kg-chead,#kg-ov .kg-setsec,#kg-ov .kg-load-t,#kg-ov .kg-load-t *{font-family:'Forum',Georgia,'Times New Roman',serif!important;font-weight:400}
  #kg-ov .kg-hwin .kg-foe-h b,#kg-ov .kg-noob .kg-foe-h b,#kg-ov .kg-lhead b,#kg-ov .kg-chead{font-size:16px;letter-spacing:.07em}
  #kg-ov .kg-hwin,#kg-ov .kg-noob,#kg-ov .kg-lord,#kg-ov .kg-gearmenu,#kg-ov .kg-cbox,#kg-ov .kg-palette,#kg-ov .kg-panel{
    background:url(assets/icons/empire/orn-tl.webp) left 2px top 2px/26px no-repeat,url(assets/icons/empire/orn-tr.webp) right 2px top 2px/26px no-repeat,url(assets/icons/empire/orn-bl.webp) left 2px bottom 2px/26px no-repeat,url(assets/icons/empire/orn-br.webp) right 2px bottom 2px/26px no-repeat,
      linear-gradient(180deg,rgba(44,31,17,.84),rgba(19,14,8,.93)),#1c140b url(assets/icons/empire/wood.webp) center/cover no-repeat}
  #kg-ov .kg-hwin .kg-foe-h,#kg-ov .kg-noob .kg-foe-h,#kg-ov .kg-lhead,#kg-ov .kg-chead{padding-bottom:15px;background:url(assets/icons/empire/orn-div.webp) center bottom/150px auto no-repeat}
  #kg-ov .kg-clock{top:calc(env(safe-area-inset-top) + 58px);left:13px;height:24px;box-sizing:border-box;padding:0 11px 0 27px;border-radius:12px;border:1px solid #c9a24a;
    background:#1c140b url(assets/icons/empire/wood.webp) center/cover no-repeat;backdrop-filter:none;font-size:13px;font-weight:700;line-height:22px;letter-spacing:.03em;color:#f4dc92;
    box-shadow:0 0 0 2px rgba(16,11,6,.92),0 0 0 3px rgba(244,220,146,.45),0 3px 8px rgba(0,0,0,.55)}
  #kg-ov .kg-hp:not(.kg-xp){top:calc(env(safe-area-inset-top) + 90px);left:13px;width:128px;height:20px;box-sizing:border-box;border-radius:10px;overflow:visible;border:1px solid #c9a24a;
    background:rgba(16,11,6,.88);box-shadow:0 0 0 2px rgba(16,11,6,.92),0 0 0 3px rgba(244,220,146,.45),0 3px 8px rgba(0,0,0,.55)}
  #kg-ov .kg-hp.kg-en{top:calc(env(safe-area-inset-top) + 118px)}
  #kg-ov .kg-hp.kg-lvs{top:calc(env(safe-area-inset-top) + 146px)}
  #kg-ov .kg-hp.kg-lvw{top:calc(env(safe-area-inset-top) + 174px)}
  #kg-ov .kg-hp:not(.kg-xp) i{border-radius:9px;max-width:100%}
  #kg-ov .kg-hp:not(.kg-xp) span{padding-left:20px;font-size:12px;font-weight:700;line-height:18px;letter-spacing:.03em;color:#fff6dc;text-shadow:0 1px 2px #000,0 0 4px rgba(0,0,0,.85)}
  #kg-ov .kg-hp:not(.kg-xp):not(.kg-en):not(.kg-lv) i{background:linear-gradient(180deg,#e0604a,#96231a)}
  #kg-ov .kg-en:not(.low) i{background:linear-gradient(180deg,#5f8fe0,#27489a)}
  #kg-ov .kg-lv i,#kg-ov .kg-xp i{background:linear-gradient(180deg,#d9b55a,#8f6418)}
  #kg-ov .kg-xp{border:1px solid #c9a24a;background:rgba(16,11,6,.85)}
  #kg-ov .kg-clock::after,#kg-ov .kg-hp:not(.kg-xp)::after{content:'';position:absolute;left:-6px;top:50%;width:26px;height:26px;margin-top:-13px;box-sizing:border-box;border-radius:50%;border:1px solid #f4dc92;
    background:#1c140b center/cover no-repeat;box-shadow:0 0 0 1.5px rgba(16,11,6,.92),0 2px 5px rgba(0,0,0,.6)}
  #kg-ov .kg-clock::after{background-image:url(assets/icons/empire/clock.webp)}
  #kg-ov .kg-hp:not(.kg-xp)::after{background-image:url(assets/icons/empire/heart.webp)}
  #kg-ov .kg-hp.kg-en::after{background-image:url(assets/icons/empire/energy.webp)}
  #kg-ov .kg-hp.kg-lvs::after{background-image:url(assets/icons/empire/level.webp)}
  #kg-ov .kg-hp.kg-lvw::after{background-image:url(assets/icons/empire/sword.webp)}
  #kg-ov .kg-res{background:#1c140b url(assets/icons/empire/wood.webp) center/cover no-repeat;backdrop-filter:none;border:1px solid #c9a24a;box-shadow:0 0 0 2px rgba(16,11,6,.92),0 0 0 3px rgba(244,220,146,.45),0 3px 8px rgba(0,0,0,.55)}
  #kg-ov .kg-item .kg-ei{width:46px;height:46px;border-radius:8px;box-shadow:0 0 0 1px #c9a24a,0 2px 5px rgba(0,0,0,.5);pointer-events:none;-webkit-user-drag:none}
  #kg-ov .kg-item b{color:#fff6dc}
  #kg-ov .kg-item span{color:#cdbb94}
  #kg-ov .kg-load{flex-direction:column;gap:12px;text-align:center;font-size:15px;color:#cdbb94;background:radial-gradient(circle at 50% 40%,#3a2a16 0%,#130e08 72%)}
  #kg-ov .kg-load-t{font-size:30px;line-height:1.08;letter-spacing:.14em;color:#f4dc92;text-shadow:0 2px 14px rgba(0,0,0,.7);padding-bottom:22px;background:url(assets/icons/empire/orn-div.webp) center bottom/190px auto no-repeat}
  #kg-ov .kg-load-t span{color:#c9a24a}
  #kg-ov .kg-mill{position:relative;width:132px;height:150px;flex:none}
  #kg-ov .kg-mill-b{position:absolute;left:0;top:0;width:100%;height:100%}
  #kg-ov .kg-mill-w{position:absolute;left:50%;top:41.9%;width:122px;height:122px;margin:-61px 0 0 -61px;transform:scaleX(.86)}
  #kg-ov .kg-mill-w img{display:block;width:100%;height:100%;animation:kgMill 4s linear infinite}
  @keyframes kgMill{to{transform:rotate(360deg)}}
  @media (max-height:330px){#kg-ov .kg-load-t{font-size:22px;padding-bottom:16px}#kg-ov .kg-mill{width:97px;height:110px}#kg-ov .kg-mill-w{width:90px;height:90px;margin:-45px 0 0 -45px}}
  /* Олег 13.10 (17): корону можно переставить долгим нажатием; в веере подсказка о переносе кнопок. */
  #kg-ov #kg-nl-btn{touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
  #kg-ov #kg-nl-btn.kg-crown-free{position:fixed;z-index:6;margin:0;right:auto;bottom:auto}
  #kg-ov #kg-nl-btn.drag{z-index:90;transform:scale(1.25);box-shadow:0 0 0 4px rgba(255,209,102,.55),0 8px 18px rgba(0,0,0,.7)}
  #kg-ov #nl-fan .kg-fan-tip{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 58px);transform:translateX(-50%);width:max-content;max-width:86vw;padding:7px 14px;border-radius:8px;text-align:center;
    font-size:13px;line-height:1.3;color:#ffeebd;background:rgba(28,20,11,.92);border:1px solid #c9a24a;box-shadow:0 4px 12px rgba(0,0,0,.55);pointer-events:none}
  #kg-ov #nl-fan.kg-fan-drag .kg-fan-tip{display:none}
  /* Олег 13.10 (17): на компьютере (мышь) окна и меню мира крупнее на четверть: мелкий шрифт плохо читался. Вернуть: убрать этот блок. */
  @media (hover:hover) and (pointer:fine){
    #kg-ov .kg-hwin,#kg-ov .kg-noob,#kg-ov .kg-lord,#kg-ov .kg-gearmenu,#kg-ov .kg-cbox,#kg-ov .kg-palette,#kg-ov .kg-panel,#kg-ov .kg-foe,#kg-ov .kg-toast,#kg-ov .kg-land,#nl-root .nl-card{zoom:1.25}
    #kg-ov #kg-confirm .kg-cbox{zoom:1}
    #kg-ov button.kg-fb .nl-fan-n,#kg-ov button.kg-fb:not(.nl-fan-b):not(.kg-daynight)::after,#kg-ov button.kg-fb.kg-daynight b{font-size:13px}
    #kg-ov #nl-fan .kg-fan-tip{font-size:16px}
  }
  /* Олег 13.10 (18): кнопки веера, вынесенные на экран кнопки и корона слегка прозрачные; под пальцем, при переносе и с подсказкой плотные. Вернуть: убрать этот блок. */
  @keyframes kgFanIn{from{transform:translate(var(--dx,0),var(--dy,0)) scale(.3);opacity:0}}
  #kg-ov #nl-fan button.kg-fb{animation-name:kgFanIn;opacity:.86}
  #kg-ov button.kg-fb.pin,#kg-ov #kg-nl-btn{opacity:.72}
  #kg-ov button.kg-fb:active,#kg-ov button.kg-fb.drag,#kg-ov button.kg-fb.gpf,#kg-ov #kg-nl-btn:active,#kg-ov #kg-nl-btn.drag,#kg-ov #kg-nl-btn.kg-hintpulse,#kg-ov #kg-nl-btn.kg-fb-home{opacity:1!important}
  /* Олег 13.10 (22): вынесенные кнопки сворачиваются вместе с веером (нажатие на корону) и при раскрытии встают на свои места. Вернуть: убрать этот блок. */
  #kg-ov:not(.kg-fan-on) button.kg-fb.pin{display:none!important}
  #kg-ov.kg-fan-on button.kg-fb.pin{z-index:79;opacity:.86;animation:kgPinIn .2s ease-out both}
  #kg-ov.kg-fan-on button.kg-fb.pin.drag{z-index:90;animation:none}
  @keyframes kgPinIn{from{transform:scale(.3);opacity:0}}`;
  document.head.appendChild(s);
}

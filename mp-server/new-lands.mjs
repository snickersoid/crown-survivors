// «Новые Земли» — экономика открытого мира (СТЕЙДЖ, Олег 03.10.2026).
// Концепт: docs/OPEN-WORLD-CONCEPT.md. Сервер авторитетен: склады, Gold, CROWN(тест), земля, стройка,
// работники, рынок, армия, набеги, эпохи, рождения — всё считается здесь, клиент только показывает.
// Деньги ТЕСТОВЫЕ: этот модуль не трогает ни Crownville-голду, ни TON/CROWN. Включается env NL_ENABLED=1.
// Персист — один JSON (/data/new-lands.json), атомарная запись раз в 5 с при изменениях.
import fs from 'fs';

// ═══════════════════════ НАСТРОЙКИ (крутить здесь) ═══════════════════════
// Решения по открытым вопросам концепта (раздел 12) — значения по умолчанию на время теста:
//  1) курс фиксированный тестовый; 2) очередь продаётся только после рождения; 3) юниты гибнут навсегда,
//  герой — нет; 4) сезон 90 дней, земля пока НЕ сбрасывается; 5) нефть — тестовые жилы (MiningCrown API нет),
//  открываются при постройке Шахты; 6) цены ×10, зарплата найма тоже ×10 (50k G/ч).
export const NL = {
  TON_GOLD: 2_270_000,       // 1 TON-экв. в Gold (курс CrownPay на 28.09)
  TON_CROWN: 150,            // 1 TON-экв. в тестовых CROWN
  START_GOLD: 5_000_000,     // тестовый старт
  START_CROWN: 300,
  FAUCET_GOLD: 3_000_000,    // кнопка «тестовое пополнение»
  FAUCET_CROWN: 600,
  FAUCET_RES: 2000,
  FAUCET_CD_MS: 10 * 60_000,
  TREASURY_START: 200_000_000,
  WAGE_NPC: 50_000,          // G/ч за наёмного работника-NPC
  MARKET_FEE: 0.05,          // 5% с продавца, сгорает
  MARKET_FEE_RAIL: 0.03,     // с 5+ сегментами железной дороги
  NPC_BUY_K: 0.7,            // казна выкупает по 70% опорной цены
  NPC_SELL_K: 1.5,           // и продаёт по 150%
  NPC_BUY_CAP_G: 20_000_000, // лимит выкупа казной на игрока в сутки (в Gold)
  TAX_WEEK: 0.01,            // налог на землю 1% цены в неделю
  OVERDUE_WEAK_DAYS: 3,      // долг дольше — стены слабеют (×0.6)
  OVERDUE_CAPTURE_DAYS: 7,   // долг дольше — участок можно захватить набегом
  SPEED_TON_PER_MANH: 0.1,   // ускорение стройки: 0.1 TON-экв. за человеко-час
  BURN_CROWN: 0.5,           // доля сгорания CROWN-платежей
  BIRTH_BASE_DAY: 30,        // базовые рождения мира в сутки
  BIRTH_HOUSE_DAY: 0.02,     // шанс рождения в сутки на жилой дом
  CERT_HOURS: 72,            // сколько ждёт грамота рождения
  NEWBIE_SHIELD_H: 72,       // купол новичка
  NEWBIE_SHIELD_MAX_G: 500_000,
  RAID_SHIELD_H: 8,          // купол после обороны
  RAID_CD_MS: 60_000,        // пауза между набегами одного лорда
  LOOT_FRAC: 0.2,            // уносится до 20% незащищённого
  LOOT_BURN: 0.1,            // 10% добычи сгорает
  GRANARY_PROTECT_G: 50_000, // амбар защищает 50k G стоимости каждого ресурса на уровень
  OIL_VEIN_CHANCE: 0.25,     // шанс нефти при постройке шахты на наделе/графстве
  OIL_VEINS_SEASON: 100,
  SEASON_DAYS: 90,
  TICK_MS: 30_000,
};
const LAND_N = 320;
// Запечённая география (geo-bake.mjs, 07.10): материк и владение каждого гектара. Два пролива режут шар на четыре материка.
const NL_GEO = {"v":1,"n":320,"region":["kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","","kryazh","kryazh","","kryazh","","bor","kryazh","","kryazh","kryazh","bor","kryazh","niva","bor","kryazh","","kryazh","niva","bor","kryazh","niva","","kryazh","bor","kryazh","niva","bor","kryazh","niva","kryazh","kryazh","bor","kryazh","niva","bor","kryazh","isle","kryazh","niva","bor","kryazh","niva","bor","","bor","kryazh","niva","bor","kryazh","kagun","kryazh","","bor","kryazh","niva","bor","","bor","kryazh","niva","bor","kryazh","kagun","bor","","bor","kryazh","niva","bor","kryazh","kagun","kryazh","niva","bor","kryazh","niva","bor","niva","","kryazh","niva","bor","kryazh","kagun","","niva","bor","kryazh","niva","bor","","kagun","kryazh","niva","bor","kryazh","kagun","bor","niva","bor","kryazh","niva","bor","kryazh","kagun","","niva","bor","kryazh","","bor","niva","kagun","kryazh","niva","bor","kryazh","kagun","bor","niva","bor","kryazh","niva","bor","niva","kagun","","niva","bor","kryazh","kagun","bor","niva","kagun","kryazh","niva","bor","","kagun","","niva","bor","kryazh","","bor","niva","kagun","kryazh","niva","bor","kryazh","kagun","","niva","kagun","kryazh","niva","","niva","kagun","","niva","bor","kryazh","kagun","bor","niva","kagun","kryazh","niva","bor","","kagun","","niva","kagun","kryazh","","","niva","kagun","","niva","bor","kryazh","kagun","bor","niva","kagun","kryazh","niva","bor","niva","kagun","","niva","kagun","kryazh","kagun","","niva","kagun","","niva","bor","","kagun","","niva","kagun","kryazh","","bor","niva","kagun","bor","niva","bor","kryazh","kagun","bor","niva","kagun","","niva","bor","niva","kagun","bor","niva","kagun","kryazh","kagun","bor","niva","kagun","bor","niva","","","kagun","bor","niva","kagun","","kagun","bor","niva","kagun","bor","niva","kagun","","kagun","bor","niva","kagun","bor","niva","","niva","kagun","bor","niva","kagun","","kagun","bor","niva","kagun","bor","niva","kagun","niva","kagun","bor","niva","kagun","","kagun","","niva","kagun","","niva","kagun","kagun","","","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun"],"dom":[3,8,3,3,8,3,8,8,3,8,5,6,8,3,-1,5,6,-1,5,-1,26,6,-1,5,6,27,0,19,26,6,-1,5,16,26,0,19,-1,6,27,0,16,26,1,19,5,6,27,0,19,26,1,-1,2,16,25,0,19,26,-1,27,0,16,26,1,-1,2,-1,25,0,19,22,-1,27,2,16,25,1,-1,22,-1,25,0,15,20,1,-1,2,16,25,0,15,22,13,-1,2,16,20,1,-1,-1,10,25,7,15,22,-1,-1,2,16,21,4,-1,22,13,25,7,15,20,1,-1,-1,10,21,4,-1,22,13,-1,7,15,20,4,-1,22,10,21,7,15,20,13,-1,-1,10,21,4,-1,22,13,-1,7,15,20,-1,-1,-1,10,21,4,-1,22,13,-1,7,12,21,4,-1,-1,10,-1,7,15,-1,17,-1,-1,10,21,4,-1,24,17,-1,7,12,23,-1,-1,-1,10,-1,9,-1,-1,17,-1,-1,12,21,4,-1,24,11,-1,9,12,23,17,-1,-1,11,-1,9,-1,-1,17,-1,-1,12,23,-1,-1,-1,11,-1,9,-1,23,17,-1,28,12,23,9,-1,24,11,-1,-1,12,23,17,-1,28,11,-1,9,-1,23,17,-1,28,14,-1,-1,-1,24,11,-1,-1,-1,23,18,-1,28,14,-1,-1,-1,28,18,-1,28,14,-1,18,-1,28,14,-1,-1,-1,23,18,-1,28,14,-1,18,-1,28,18,-1,-1,-1,-1,18,-1,-1,14,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1],"domains":[{"id":0,"region":"kryazh","dep":true,"tier":0,"n":9,"c":[0.7449,0.6388,-0.1926],"coast":false,"name":"Королевские копи"},{"id":1,"region":"kryazh","dep":false,"tier":1,"n":7,"c":[0.7963,0.5345,0.2831],"coast":true,"name":"Железный увал"},{"id":2,"region":"kryazh","dep":false,"tier":1,"n":6,"c":[0.5684,0.5339,-0.626],"coast":true,"name":"Каменный пояс"},{"id":3,"region":"kryazh","dep":false,"tier":2,"n":6,"c":[0.2495,0.9664,-0.0622],"coast":false,"name":"Гремячий ключ"},{"id":4,"region":"kryazh","dep":false,"tier":2,"n":8,"c":[0.9959,0.0902,-0.0109],"coast":true,"name":"Медная гора"},{"id":5,"region":"kryazh","dep":false,"tier":2,"n":6,"c":[0.2148,0.8582,-0.4663],"coast":true,"name":"Кузнечная слобода"},{"id":6,"region":"kryazh","dep":false,"tier":3,"n":7,"c":[0.3844,0.8632,0.3274],"coast":true,"name":"Орлиное гнездо"},{"id":7,"region":"kryazh","dep":false,"tier":3,"n":8,"c":[0.855,0.0576,-0.5155],"coast":true,"name":"Серый перевал"},{"id":8,"region":"kryazh","dep":false,"tier":3,"n":6,"c":[-0.1423,0.9897,0.0171],"coast":true,"name":"Рудный лог"},{"id":9,"region":"kryazh","dep":false,"tier":3,"n":6,"c":[0.893,-0.3765,-0.2468],"coast":true,"name":"Штольный берег"},{"id":10,"region":"niva","dep":true,"tier":0,"n":8,"c":[0.256,0.0468,0.9655],"coast":true,"name":"Королевские поля"},{"id":11,"region":"niva","dep":false,"tier":1,"n":6,"c":[0.4041,-0.4222,0.8115],"coast":false,"name":"Златополье"},{"id":12,"region":"niva","dep":false,"tier":1,"n":7,"c":[-0.1665,-0.2352,0.9576],"coast":true,"name":"Тучные луга"},{"id":13,"region":"niva","dep":false,"tier":2,"n":6,"c":[0.656,0.134,0.7428],"coast":true,"name":"Пшеничный дол"},{"id":14,"region":"niva","dep":false,"tier":2,"n":6,"c":[0.1789,-0.6739,0.7168],"coast":true,"name":"Медовая слобода"},{"id":15,"region":"niva","dep":false,"tier":2,"n":8,"c":[-0.3876,0.2747,0.88],"coast":true,"name":"Ветряной холм"},{"id":16,"region":"niva","dep":false,"tier":3,"n":8,"c":[0.0021,0.6104,0.7921],"coast":true,"name":"Ржаной край"},{"id":17,"region":"niva","dep":false,"tier":3,"n":8,"c":[0.7899,-0.3288,0.5177],"coast":true,"name":"Заречье"},{"id":18,"region":"niva","dep":false,"tier":3,"n":7,"c":[0.6275,-0.7288,0.274],"coast":true,"name":"Тёплый стан"},{"id":19,"region":"niva","dep":false,"tier":3,"n":6,"c":[-0.3879,0.6989,0.6009],"coast":true,"name":"Жатвенный берег"},{"id":20,"region":"bor","dep":true,"tier":0,"n":6,"c":[-0.3776,0.1819,-0.9079],"coast":true,"name":"Королевский лес"},{"id":21,"region":"bor","dep":false,"tier":1,"n":8,"c":[-0.7654,0.0382,-0.6424],"coast":true,"name":"Дубрава"},{"id":22,"region":"bor","dep":false,"tier":1,"n":9,"c":[0.0694,0.2875,-0.9553],"coast":true,"name":"Соколиный лог"},{"id":23,"region":"bor","dep":false,"tier":2,"n":9,"c":[-0.3708,-0.4732,-0.7991],"coast":true,"name":"Медвежий угол"},{"id":24,"region":"bor","dep":false,"tier":2,"n":4,"c":[0.0908,-0.3564,-0.9299],"coast":true,"name":"Тихая заводь"},{"id":25,"region":"bor","dep":false,"tier":2,"n":7,"c":[-0.7521,0.4835,-0.448],"coast":true,"name":"Кедровый стан"},{"id":26,"region":"bor","dep":false,"tier":3,"n":7,"c":[-0.2931,0.7578,-0.5829],"coast":true,"name":"Ясный яр"},{"id":27,"region":"bor","dep":false,"tier":3,"n":5,"c":[-0.6492,0.7404,-0.1745],"coast":true,"name":"Волчья падь"},{"id":28,"region":"bor","dep":false,"tier":3,"n":9,"c":[0.3204,-0.6767,-0.6629],"coast":true,"name":"Сосновый берег"}],"centers":{"kryazh":[0.7472,0.6386,-0.1843],"niva":[0.2573,-0.0658,0.9641],"bor":[-0.3841,0.0966,-0.9182],"kagun":[-0.7796,-0.6005,0.1776]}};

// ═══════════════════════ ПЛАТНЫЕ УДОБСТВА (Олег 07.10) ═══════════════════════
// CROWN тратится на время и удобство, а не на силу; половина платежа сгорает (BURN_CROWN).
// Цены в TON-экв., в CROWN пересчитываются по NL.TON_CROWN. Тестерам стейджа всё бесплатно.
export const PERKS = {
  steward: { name: 'Управляющий', day: 0.15, month: 3, hint: 'Пока вас нет в игре, жители работают как при лорде.' },
  guild:   { name: 'Купеческая гильдия', month: 3, hint: 'Комиссия рынка 3% вместо 5%.' },
  charter: { name: 'Торговая грамота', ton: 1, hint: 'Право возить товар за море на своих кораблях.' },
  slot3:   { name: 'Третья очередь стройки', ton: 2, hint: 'Три стройки одновременно.' },
  slot4:   { name: 'Четвёртая очередь стройки', ton: 5, need: 'slot3', hint: 'Четыре стройки одновременно.' },
};
const BUILD_SLOTS = 2;                       // бесплатно строятся и улучшаются две постройки сразу
const SKIP_TON = (lvl) => 0.05 * lvl * lvl;  // пропуск суток улучшения до уровня lvl: 0.2 / 0.45 / 0.8 / 1.25 / 1.8 TON
// Присмотр: при лорде в игре (или при управляющем) жители работают втрое быстрее, чем без него.
const SUP_OFF = 0.5, SUP_ON = 1.5;
const SEEN_MS = 150_000;                     // лорд «в игре», если клиент отмечался не позже этого

// ═══════════════════════ КАТАЛОГИ ═══════════════════════
// Сырьё (Олег 07.10): брёвна, зерно и руду добывают и приносят; в дерево, еду и железо их превращает своя
// лесопилка, мельница или шахта. Строить и торговать выгодно только готовым.
export const RES = ['logs', 'grain', 'ore', 'wood', 'stone', 'food', 'iron', 'fur', 'coal', 'saltpeter', 'sulfur', 'powder', 'steel', 'oil', 'mazut', 'kerosene', 'gasoline'];
const RES_RU = { logs: 'брёвен', grain: 'зерна', ore: 'руды', wood: 'дерева', stone: 'камня', food: 'еды', iron: 'железа', fur: 'пушнины', coal: 'угля', saltpeter: 'селитры', sulfur: 'серы', powder: 'пороха', steel: 'стали', oil: 'нефти', mazut: 'мазута', kerosene: 'керосина', gasoline: 'бензина' };
const rr = (r) => RES_RU[r] || r;
export const REF_PRICE = { logs: 100, grain: 60, ore: 800, wood: 250, stone: 400, food: 150, iron: 2000, fur: 600, coal: 300, saltpeter: 500, sulfur: 600, powder: 3000, steel: 5000, oil: 8000, mazut: 12000, kerosene: 15000, gasoline: 25000 };
// Депозит из рюкзака героя (то, что натаскал руками): потолок в час — грубая защита от накрутки.
// С 07.10 лес, еда и руда из рюкзака ложатся на склад СЫРЬЁМ (брёвна, зерно, руда) — в готовое их превращает производство.
const DEPOSIT = { wood: ['logs', 2500], stone: ['stone', 2500], food: ['grain', 2500], ore: ['ore', 2500], fur: ['fur', 500] };

// ═══════════════════════ РЕГИОНЫ И УРОВНИ ПОСТРОЕК (Олег 07.10) ═══════════════════════
// Регион участка задаёт его главный ресурс и своё производство. Пока материков нет, регион берётся из ресурса
// участка — так же, как в поместье (kingdom-world.ts estProdKind): руда → шахта, лес → лесопилка, прочее → мельница.
export const REGIONS = {
  bor:    { name: 'Лабия', raw: 'logs', out: 'wood', prod: 'lumber', job: 'wood' },
  niva:   { name: 'Солярия', raw: 'grain', out: 'food', prod: 'mill', job: 'farm' },
  kryazh: { name: 'Понтолас', raw: 'ore', out: 'iron', prod: 'mine', job: 'iron' },
};
const regionOfRes = (res) => (res === 'ore' ? 'kryazh' : res === 'forest' ? 'bor' : 'niva');
const PROD_OF = { lumber: 'bor', mill: 'niva', mine: 'kryazh' };          // производство → его регион
const CORE = ['wood', 'food', 'iron'];
// Уровни: total — цена уровня в единицах готового ресурса (индекс = уровень). 1-й уровень оплачивается только своим
// ресурсом региона, дальше половина своего и по четверти двух чужих — без торговли через океан не вырасти.
// rate — переработка сырья в час; house — жителей. Цифры из прогона баланса v1 (средний игрок: максимум за ~4 месяца).
export const LEVELS = {
  townhall: { max: 6, total: [0, 0, 4_000, 16_000, 60_000, 240_000, 1_000_000], names: ['', 'Староста', 'Управа', 'Ратуша', 'Магистрат', 'Дворец совета', 'Королевская ратуша'] },
  hut:      { max: 5, total: [0, 400, 1_600, 6_000, 24_000, 100_000], house: [0, 2, 3, 5, 8, 12], names: ['', 'Сруб', 'Каменный дом', 'Дом мастера', 'Фахверковый дом', 'Усадьба'] },
  lumber:   { max: 6, total: [0, 600, 3_000, 12_000, 50_000, 200_000, 800_000], rate: [0, 150, 300, 600, 1_200, 2_400, 4_800], names: ['', 'Пильная яма', 'Лесопилка', 'Водяная лесопилка', 'Большая лесопилка', 'Лесной двор', 'Королевская лесопилка'] },
  mill:     { max: 6, total: [0, 600, 3_000, 12_000, 50_000, 200_000, 800_000], rate: [0, 150, 300, 600, 1_200, 2_400, 4_800], names: ['', 'Ветряк', 'Мельница', 'Большая мельница', 'Каменная мельница', 'Мельничный двор', 'Водяная мельница'] },
  mine:     { max: 6, total: [0, 600, 3_000, 12_000, 50_000, 200_000, 800_000], rate: [0, 150, 300, 600, 1_200, 2_400, 4_800], names: ['', 'Штольня', 'Копёр', 'Рудник', 'Большой рудник', 'Кристальный рудник', 'Королевский рудник'] },
};
const TOWNHALL6_CROWN = 20_000;      // 6-й уровень ратуши — тем, кто держит от 20 тыс. CROWN (Олег 05.10)
const HAUL_PER_H = 16;               // сырья в час на жителя-носильщика при среднем присмотре (×0.5 без лорда, ×1.5 с ним)
const CART_K = 2, RAIL_K = 4;        // телеги с ратуши 3 ур., железная дорога с ратуши 5 ур.
function levelCost(kind, lvl, region) {
  const total = LEVELS[kind].total[lvl] || 0, own = REGIONS[region].out;
  if (!total) return {};
  if (lvl <= 1) return { [own]: total };
  const c = { [own]: total / 2 }; for (const r of CORE) if (r !== own) c[r] = total / 4;
  return c;
}

export const TIERS = {
  hutor: { name: 'Хутор', ton: 0.3, maxB: 6, maxW: 3, cap: 99999 },
  nadel: { name: 'Надел', ton: 2, maxB: 15, maxW: 10, cap: 99999 },
  county: { name: 'Графство', ton: 30, maxB: 40, maxW: 30, cap: 30 },
};
const TIER_RANK = { hutor: 0, nadel: 1, county: 2 };

// Постройки. tier — минимальный тип земли; era — эпоха; req — нужные постройки на ЭТОМ участке;
// manh — человеко-часы; house — жильё (мест для работников); def — множитель обороны; job — открывает работу.
// С 07.10 у ратуши, дома и производств есть уровни (LEVELS): их цена считается по региону участка (levelCost),
// поле cost здесь для них не используется. Всё, кроме ратуши, строится только там, где ратуша уже стоит.
export const BUILDS = {
  townhall:   { name: 'Ратуша', tier: 'hutor', era: 1, cost: {}, manh: 0.1 },
  hut:        { name: 'Дом', tier: 'hutor', era: 1, cost: {}, manh: 0.5, house: 2 },
  mill:       { name: 'Мельница', tier: 'hutor', era: 1, cost: {}, manh: 1, region: 'niva' },
  stonehouse: { name: 'Каменный дом', tier: 'hutor', era: 1, cost: { wood: 200, stone: 300 }, manh: 5, house: 6 },
  farm:       { name: 'Огород', tier: 'hutor', era: 1, cost: { wood: 60, stone: 20 }, manh: 1, job: 'farm' },
  granary:    { name: 'Амбар', tier: 'hutor', era: 1, cost: { wood: 300, stone: 200 }, manh: 4 },
  lumber:     { name: 'Лесопилка', tier: 'hutor', era: 1, cost: {}, manh: 1, region: 'bor' },
  barn:       { name: 'Хлев', tier: 'hutor', era: 1, cost: { wood: 400, stone: 100 }, manh: 4 },
  fort:       { name: 'Форт (замок I)', tier: 'nadel', era: 1, cost: { wood: 3000, stone: 2000, iron: 500 }, manh: 50, house: 20, def: 2 },
  castle2:    { name: 'Замок II', tier: 'nadel', era: 1, req: ['fort'], cost: { wood: 10000, stone: 15000, iron: 3000 }, manh: 300, house: 50, def: 2.5 },
  citadel:    { name: 'Цитадель III', tier: 'county', era: 1, req: ['castle2'], cost: { wood: 35000, stone: 52500, iron: 10500 }, manh: 1000, house: 150, def: 3 },
  walls:      { name: 'Стены', tier: 'nadel', era: 1, cost: { wood: 500, stone: 2000 }, manh: 30 },
  mine:       { name: 'Шахта', tier: 'hutor', era: 1, cost: {}, manh: 1, region: 'kryazh' },
  // Судоверфь (Олег 04.10): только на участке у воды, 5 уровней (SHIPYARD), строит корабли (SHIPS).
  shipyard:   { name: 'Судоверфь', tier: 'hutor', era: 1, coast: true, cost: { wood: 300, stone: 50 }, manh: 4 },
  powdermill: { name: 'Пороховая мельница', tier: 'nadel', era: 2, req: ['mine'], cost: { wood: 2000, stone: 3000, iron: 500 }, manh: 30 },
  foundry:    { name: 'Литейня', tier: 'nadel', era: 2, cost: { stone: 5000, iron: 1000, coal: 2000 }, manh: 40 },
  bastion:    { name: 'Бастион', tier: 'nadel', era: 2, cost: { stone: 5000, iron: 200 }, manh: 60 },
  boiler:     { name: 'Паровой котёл', tier: 'nadel', era: 3, cost: { steel: 200, coal: 500 }, manh: 10 },
  steamsaw:   { name: 'Паровая лесопилка', tier: 'nadel', era: 3, req: ['boiler'], cost: { steel: 1000, stone: 3000 }, manh: 40 },
  steamhammer:{ name: 'Паровой молот', tier: 'nadel', era: 3, req: ['boiler'], cost: { steel: 1500, stone: 2000 }, manh: 40 },
  railway:    { name: 'Железная дорога (сегмент)', tier: 'hutor', era: 3, cost: { steel: 50 }, manh: 2, multi: true },
  oilpump:    { name: 'Нефтекачка', tier: 'nadel', era: 4, req: ['boiler'], oil: true, cost: { steel: 800, stone: 2000 }, manh: 40 },
  refinery:   { name: 'НПЗ', tier: 'county', era: 4, req: ['oilpump'], cost: { steel: 3000, stone: 10000, iron: 1000 }, manh: 120 },
};
// Сколько раз можно поставить на одном участке (по умолчанию 1; жильё/амбары — несколько).
const BUILD_MAX_ON_PARCEL = { hut: 6, stonehouse: 6, granary: 5, farm: 4, railway: 50 };

// Уровни судоверфи. Уровень 1 ставится как обычная постройка, дальше — улучшение (op upgrade).
// tier — минимальный тип земли для этого уровня; ship — какой корабль открывает.
export const SHIPYARD = {
  1: { name: 'Лодочный сарай', tier: 'hutor', cost: { wood: 300, stone: 50 }, manh: 4, ship: 'boat' },
  2: { name: 'Причал', tier: 'hutor', cost: { wood: 1500, stone: 500, iron: 50 }, manh: 20, ship: 'longboat' },
  3: { name: 'Верфь', tier: 'nadel', cost: { wood: 5000, stone: 2000, iron: 500 }, manh: 60, ship: 'cog' },
  4: { name: 'Большая верфь', tier: 'nadel', cost: { wood: 12000, stone: 6000, iron: 2000 }, manh: 150, ship: 'carrack' },
  5: { name: 'Королевская верфь', tier: 'nadel', cost: { wood: 30000, stone: 15000, iron: 6000 }, manh: 400, ship: 'caravel' },
};
// Уровни шахты (Олег 06.10). Уровень 1 — обычная постройка, дальше — улучшение (op upgrade), как у верфи.
// k — множитель добычи работ, которым нужна шахта (руда, уголь, сера, селитра).
export const MINE = {
  1: { name: 'Штольня', k: 1 },
  2: { name: 'Копёр', tier: 'nadel', cost: { wood: 3000, stone: 5000, iron: 500 }, manh: 60, k: 1.5 },
  3: { name: 'Рудник', tier: 'nadel', cost: { wood: 8000, stone: 12000, iron: 2000 }, manh: 150, k: 2 },
  4: { name: 'Большой рудник', tier: 'nadel', cost: { wood: 20000, stone: 30000, iron: 6000 }, manh: 400, k: 2.5 },
  5: { name: 'Кристальный рудник', tier: 'nadel', cost: { wood: 50000, stone: 75000, iron: 15000 }, manh: 1000, k: 3 },
};
// Дрон 07.10: улучшение через треугольник у постройки — лорд стоит в нём, ресурсы со склада понемногу уходят в «копилку»
// улучшения (b.fund); набралось — стройка ровно сутки, здание на это время не работает и выглядит сломанным.
const UPGRADE_MS = 24 * 3_600_000;
const UP_FEED_K = 0.1;             // доля цены каждого ресурса, списываемая за один «тик» стояния в треугольнике
// Таблица уровней постройки: { уровень: { name, cost, manh, tier? } } или null, если уровней нет.
// У верфи своя таблица; у ратуши, дома и производств — LEVELS с ценой по региону участка.
function upDefs(b) {
  if (b.kind === 'shipyard') return SHIPYARD;
  const L = LEVELS[b.kind]; if (!L) return null;
  const region = PARCELS[b.pid] ? PARCELS[b.pid].region : 'niva', out = {};
  for (let l = 1; l <= L.max; l++) out[l] = { name: L.names[l], cost: levelCost(b.kind, l, region), manh: 24, ...(L.rate ? { rate: L.rate[l] } : {}), ...(L.house ? { house: L.house[l] } : {}) };
  return out;
}
// Корабли. lvl — нужный уровень верфи; seats — сколько человек (юнитов) перевозит; range — дальность
// (морские цели имеют dist; 99 = куда угодно); cargo — груз в единицах ресурса; manh — постройка в чел.-часах.
export const SHIPS = {
  boat:     { name: 'Лодка', lvl: 1, cost: { wood: 60 }, manh: 0.5, seats: 2, range: 1, cargo: 100 },
  longboat: { name: 'Ладья', lvl: 2, cost: { wood: 400, iron: 20 }, manh: 4, seats: 10, range: 3, cargo: 800 },
  cog:      { name: 'Когг', lvl: 3, cost: { wood: 1500, iron: 150, fur: 50 }, manh: 20, seats: 30, range: 6, cargo: 5000 },
  carrack:  { name: 'Каракка', lvl: 4, cost: { wood: 4000, iron: 500, fur: 150 }, manh: 60, seats: 80, range: 10, cargo: 15000 },
  caravel:  { name: 'Каравелла', lvl: 5, cost: { wood: 9000, iron: 1200, fur: 300 }, manh: 150, seats: 150, range: 99, cargo: 40000 },
};
const SHIP_QUEUE_MAX = 3;          // кораблей в очереди одной верфи
const VOYAGE_MIN_PER_DIST = 5;     // минут пути (туда-обратно) на единицу дальности — тестовый темп
const SEA_TRADE_K = 0.9;           // заморские купцы платят 90% опорной цены (казна — только 70%)
const SEA_TRADE_DIST = 4;          // до заморского рынка
const SEA_TRADE_CAP_G = 30_000_000; // лимит заморской торговли на игрока в сутки
// Морские цели — только на кораблях: нужна дальность (min range флота ≥ dist) и места под весь отряд.
const SEA_CAMPS = [
  { id: 's1', name: 'Отмель контрабандистов', dist: 1, def: 15, loot: { food: 150, fur: 30 } },
  { id: 's2', name: 'Пиратская бухта', dist: 3, def: 150, loot: { food: 1500, fur: 300, iron: 80 } },
  { id: 's3', name: 'Остров Чёрного флага', dist: 6, def: 700, loot: { iron: 500, wood: 3000, coal: 1500 } },
  { id: 's4', name: 'Форт корсаров', dist: 10, def: 2500, loot: { iron: 1500, steel: 150, sulfur: 600, saltpeter: 600 } },
  { id: 's5', name: 'Затерянный архипелаг', dist: 20, def: 6000, loot: { steel: 500, powder: 400, oil: 100, iron: 2500 } },
];

// Работы. Выработка в час на 1 работника. need — постройка на участке; res — ресурс участка (основной или второй).
export const JOBS = {
  // Носильщики сырья (Олег 07.10): жители приносят главный ресурс своего региона, по HAUL_PER_H в час на человека.
  // Работа доступна только в своём регионе; телеги и железная дорога умножают её (transportK).
  wood:      { name: 'Носят брёвна', out: { logs: HAUL_PER_H }, region: 'bor' },
  farm:      { name: 'Носят зерно', out: { grain: HAUL_PER_H }, region: 'niva' },
  iron:      { name: 'Носят руду', out: { ore: HAUL_PER_H }, region: 'kryazh' },
  stone:     { name: 'Камень', out: { stone: HAUL_PER_H }, resBonus: { ore: 2 } },
  hunt:      { name: 'Охота', res: 'fur', out: { food: 200, fur: 40 } },
  fish:      { name: 'Рыбалка', res: 'water', coastAlt: 'shipyard', out: { food: 400 } },   // на любом берегу с верфью
  coal:      { name: 'Уголь', need: 'mine', out: { coal: 240 } },
  sulfur:    { name: 'Сера', need: 'mine', out: { sulfur: 60 } },
  saltpeter: { name: 'Селитра', need: 'mine', out: { saltpeter: 60 }, needAlt: 'barn' },
  powder:    { name: 'Порох', need: 'powdermill', out: { powder: 20 }, inp: { saltpeter: 40, sulfur: 20, coal: 20 } },
  steel:     { name: 'Сталь', need: 'foundry', out: { steel: 10 }, inp: { iron: 20, coal: 30 } },
  oil:       { name: 'Нефть', need: 'oilpump', out: { oil: 10 }, inp: { coal: 30 }, max: 1 },
  refine:    { name: 'Переработка нефти', need: 'refinery', out: { mazut: 2, kerosene: 2, gasoline: 1 }, inp: { oil: 5 }, max: 2 },
  build:     { name: 'Стройка', out: {} },
  ship:      { name: 'Корабелы', need: 'shipyard', out: {} },   // ускоряют постройку кораблей на верфи участка
};
const EXTRACT = new Set(['wood', 'stone', 'hunt', 'fish', 'iron', 'coal', 'sulfur', 'saltpeter']);

// Армия. gold — цена найма; up — содержание в час; atk/def — сила; ammo — расход за бой (на юнита).
export const UNITS = {
  militia:   { name: 'Ополченец', era: 1, gold: 20_000, up: { food: 5 }, atk: 10, def: 10, carry: 50 },
  archer:    { name: 'Лучник', era: 1, gold: 30_000, up: { food: 6 }, atk: 14, def: 9, carry: 40 },
  knight:    { name: 'Рыцарь', era: 1, gold: 100_000, upGold: 500, up: { food: 10 }, atk: 45, def: 40, carry: 100, need: 'fort' },
  musketeer: { name: 'Мушкетёр', era: 2, gold: 150_000, up: { food: 6 }, atk: 42, def: 24, carry: 40, ammo: { powder: 1 }, dry: 0.2 },
  cannon:    { name: 'Пушка', era: 2, gold: 800_000, cost: { iron: 100 }, up: {}, atk: 30, def: 15, siege: 3, carry: 0, ammo: { powder: 20 }, dry: 0 },
  steamram:  { name: 'Паровой таран', era: 3, gold: 2_000_000, up: { coal: 20 }, atk: 5, def: 30, ram: true, carry: 0 },
  armoredcar:{ name: 'Броневик', era: 4, gold: 8_000_000, up: { mazut: 5 }, atk: 260, def: 200, carry: 300, fuel: 'mazut' },
};

export const ERAS = {
  2: { name: 'Порох', ton: 1, req: ['fort', 'mine'] },
  3: { name: 'Пар', ton: 3, req: ['castle2', 'foundry'] },
  4: { name: 'Нефть', ton: 5, req: ['castle2'], oil: true },
};

// Разбойничьи лагеря — цели для набегов, пока живых лордов мало (тест). Возрождаются через час.
const CAMPS = [
  { id: 'c1', name: 'Лагерь мародёров', def: 120, loot: { wood: 600, stone: 400, food: 800 } },
  { id: 'c2', name: 'Логово браконьеров', def: 350, loot: { fur: 300, food: 1500, iron: 60 } },
  { id: 'c3', name: 'Форт дезертиров', def: 900, loot: { iron: 300, stone: 3000, wood: 2000 } },
  { id: 'c4', name: 'Шахта гоблинов', def: 2200, loot: { coal: 2000, sulfur: 400, saltpeter: 400 } },
  { id: 'c5', name: 'Цитадель Чёрного барона', def: 6000, loot: { steel: 200, iron: 1500, powder: 300 } },
];

const PACKS = {
  hutor: { name: 'Хутор', tier: 'hutor', builds: ['townhall', 'hut'], units: {}, res: { wood: 300, stone: 200, food: 500 } },
  nadel: { name: 'Надел', tier: 'nadel', builds: ['townhall', 'hut', 'fort'], units: { militia: 5 }, res: { wood: 800, stone: 600, food: 1500 } },
  barony: { name: 'Баронство', tier: 'nadel', builds: ['townhall', 'hut', 'stonehouse', 'fort', 'walls'], units: { militia: 10 }, res: { wood: 2000, stone: 2000, food: 3000, iron: 200 } },
};

// ═══════════════════════ УЧАСТКИ (та же генерация, что у клиента land-parcels.ts) ═══════════════════════
const RES_W = [['forest', 30], ['ore', 24], ['fur', 18], ['water', 18], ['gold', 10]];
function genParcels() {
  let s = 20260929;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < LAND_N; i++) { rnd(); rnd(); rnd(); rnd(); }   // семена Вороного (как в клиенте)
  const out = [];
  for (let i = 0; i < LAND_N; i++) {
    let t = rnd() * 100, res = 'forest';
    for (const [k, w] of RES_W) { if (t < w) { res = k; break; } t -= w; }
    let res2 = null;
    if (rnd() < 0.45) { const o = RES_W[Math.floor(rnd() * RES_W.length)][0]; if (o !== res) res2 = o; }
    const rich = 1 + Math.floor(rnd() * 5);
    out.push({ id: i, res, res2, rich });
  }
  // Тип земли по богатству: 1–2 хутор, 3–4 надел, 5 — графство (первые 30 по номеру, остальные «пятёрки» — наделы).
  let counties = 0;
  for (const p of out) {
    if (p.rich >= 5 && counties < TIERS.county.cap) { p.tier = 'county'; counties++; }
    else p.tier = p.rich >= 3 ? 'nadel' : 'hutor';
    // Тестовые нефтяные жилы (MiningCrown API пока нет): детерминированно, ~25% наделов/графств.
    p.oilChance = p.tier === 'hutor' ? 0 : NL.OIL_VEIN_CHANCE;
    // Материк задаёт край (Олег 07.10: три материка людей, у каждого свой главный ресурс, и Кагун без земли).
    // На Кагуне и острове экономика старых участков считается по ресурсу гектара, как раньше.
    p.cont = NL_GEO.region[p.id] || '';
    p.dom = NL_GEO.dom[p.id] >= 0 ? NL_GEO.dom[p.id] : -1;
    p.region = REGIONS[p.cont] ? p.cont : regionOfRes(p.res);
  }
  return out;
}
const PARCELS = genParcels();
// Остров Нубов (Олег 07.10): ничья земля, ни к одному материку не относится — не продаётся и не заселяется.
const isIsle = (pid) => !!PARCELS[pid] && PARCELS[pid].cont === 'isle';
// Владения (Олег 07.10: «землю увеличить, количество уменьшить, она очень дорогая; кто не может купить — селится
// на земле лорда и платит оброк»). Владение — несколько соседних гектаров одного материка, продаётся целиком за Gold.
const CONT_NAME = { bor: 'Лабия', niva: 'Солярия', kryazh: 'Понтолас', kagun: 'Кагун', isle: 'Остров Нубов' };
const DOM_PRICE = { 0: 0, 1: 1_500_000_000, 2: 1_000_000_000, 3: 800_000_000 };   // Олег 08.10: 1,5 млрд / 1 млрд / 800 млн Gold   // у центрального месторождения дороже
const DOM_TIER_NAME = { 0: 'Королевское месторождение', 1: 'У месторождения', 2: 'Срединные земли', 3: 'Окраина' };
// Сырьё берут в королевском месторождении в центре материка: чем ближе владение к центру, тем короче путь носильщиков.
const HAUL_TIER = { 0: 1.6, 1: 1.5, 2: 1.25, 3: 1 };
const haulK = (pid) => { const d = PARCELS[pid] && PARCELS[pid].dom >= 0 ? NL_GEO.domains[PARCELS[pid].dom] : null; return d ? HAUL_TIER[d.tier] || 1 : 1; };
const KING_TAX = 10, TAX_DEF = 10, TAX_MIN = 1, TAX_MAX = 50;             // оброк, % готового ресурса поселенца
const DOMAINS = NL_GEO.domains.map((d) => ({ ...d, price: DOM_PRICE[d.tier], pids: PARCELS.filter((p) => p.dom === d.id).map((p) => p.id) }));
const domOwner = (dom) => (dom >= 0 && S.domains[dom] ? S.domains[dom].o : null);
// Гектары одного владения у его хозяина — одно хозяйство: ратуша одна на всё владение.
const sameEstate = (a, b, id) => a === b || (!!id && PARCELS[a] && PARCELS[b] && PARCELS[a].dom >= 0 && PARCELS[a].dom === PARCELS[b].dom && domOwner(PARCELS[a].dom) === id);
// Оброк с участка: кому и сколько процентов отдаёт поселенец (null — земля своя).
function rentOf(p, pid) {
  const l = S.land[pid]; if (l && l.o === p.id) return null;
  if (!l) return { to: null, pct: KING_TAX };                                   // земля короля
  const d = PARCELS[pid].dom, dm = d >= 0 ? S.domains[d] : null;
  return { to: l.o, pct: dm && dm.o === l.o ? (dm.tax || TAX_DEF) : (l.tax || TAX_DEF) };
}
function domainView(d) {
  const st = S.domains[d.id] || null;
  let settlers = 0; for (const id in S.players) { const h = S.players[id].home; if (h && h.pid >= 0 && PARCELS[h.pid] && PARCELS[h.pid].dom === d.id && (!st || st.o !== id)) settlers++; }
  return { id: d.id, name: d.name, region: d.region, regionName: CONT_NAME[d.region], dep: !!d.dep, haul: HAUL_TIER[d.tier] || 1, tier: d.tier, tierName: DOM_TIER_NAME[d.tier], n: d.n, coast: d.coast, price: d.price,
    free: d.pids.filter((pid) => !S.land[pid]).length, owner: st ? st.o : null, ownerName: st ? (S.players[st.o]?.name || 'Лорд') : null, tax: st ? (st.tax || TAX_DEF) : KING_TAX, settlers };
}
const TIER_TOTAL = { hutor: 0, nadel: 0, county: 0 };
for (const p of PARCELS) TIER_TOTAL[p.tier]++;

// ═══════════════════════ СОСТОЯНИЕ ═══════════════════════
let S = null, FILE = '', dirty = false, ctx = null;
const now = () => Date.now();
const H = 3_600_000;
const zeroRes = () => Object.fromEntries(RES.map((r) => [r, 0]));
const fmt = (n) => Math.round(n).toLocaleString('ru-RU');

function load() {
  try { S = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { S = null; }
  if (!S || S.v !== 1) {
    S = { v: 1, created: now(), season: { start: now(), n: 1 }, players: {}, land: {}, buildings: [], market: { orders: [], trades: [], seq: 1 },
      treasury: { gold: NL.TREASURY_START, burnedGold: 0, burnedCrown: 0, fees: 0 }, births: { queue: [], certs: [], total: 0, acc: 0, day: '' },
      contracts: [], raids: [], camps: {}, oilVeins: 0, seq: 1 };
  }
  for (const k of ['players', 'land', 'camps', 'domains']) if (!S[k] || typeof S[k] !== 'object') S[k] = {};
  for (const k of ['buildings', 'contracts', 'raids']) if (!Array.isArray(S[k])) S[k] = [];
}
function save() { dirty = true; }
function flush() {
  if (!dirty || !S) return;
  try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S)); fs.renameSync(FILE + '.tmp', FILE); dirty = false; }
  catch (e) { console.error('[nl] save', e && e.message); }
}
const nid = (p) => p + (S.seq++).toString(36);

function player(id, name) {
  let p = S.players[id];
  if (!p) {
    // ЗБТ: игрок начинает с нуля (всё зарабатывает сам); тестовый старт — только разработчикам.
    const dev = !!(ctx && ctx.isAdmin && ctx.isAdmin(id));
    p = S.players[id] = { id, name: name || 'Лорд', gold: dev ? NL.START_GOLD : 0, crown: dev ? NL.START_CROWN : 0, res: zeroRes(), units: {}, era: 1,
      workers: {}, free: 0, created: now(), lastTick: now(), shieldUntil: 0, pack: null,
      dep: { hour: 0, got: {} }, faucetTs: 0, npcDay: '', npcSold: 0, log: [], raidTs: 0, attackedBy: {}, debt: 0, citizen: true };
    plog(p, dev ? `Добро пожаловать в Новые Земли! Тестовый старт: ${fmt(NL.START_GOLD)} G и ${NL.START_CROWN} CROWN.` : 'Добро пожаловать в Новые Земли! Вы начинаете с нуля: ресурсы добываются на Острове Нубов и на материке.');
    save();
  }
  if (name && p.name !== name) { p.name = String(name).slice(0, 24); save(); }
  for (const r of RES) if (!Number.isFinite(p.res[r])) p.res[r] = 0;
  if (!p.ships) p.ships = {}; if (!Array.isArray(p.shipq)) p.shipq = []; if (!Array.isArray(p.voyages)) p.voyages = [];
  return p;
}
function plog(p, text) { p.log.unshift({ t: now(), text }); if (p.log.length > 60) p.log.length = 60; }
const crownPrice = (ton) => Math.ceil(ton * NL.TON_CROWN);
const goldOfTon = (ton) => Math.round(ton * NL.TON_GOLD);

// ── платные удобства ──
const isTester = (p) => !!(ctx && ctx.isAdmin && ctx.isAdmin(p.id));
const perksOf = (p) => p.perks || (p.perks = {});
// Списать CROWN (половина сгорает). Тестеру — бесплатно. Возвращает null или ответ с ошибкой.
function chargeCrown(p, c) {
  if (isTester(p)) return null;
  if (p.crown < c) return { ok: false, error: 'no_crown', need: c };
  p.crown -= c; S.treasury.burnedCrown += c * NL.BURN_CROWN;
  return null;
}
const paidTxt = (p, c) => (isTester(p) ? 'бесплатно для тестера' : `за ${c} CROWN (${Math.round(c * NL.BURN_CROWN)} сгорело)`);
// Доля отрезка [t0, t], когда жители были под присмотром: лорд в игре сейчас или действовал управляющий.
function supervisedFrac(p, t0, t) {
  if (t - (p.seenTs || 0) < SEEN_MS) return 1;
  const st = perksOf(p).stewardUntil || 0;
  return t > t0 ? Math.max(0, Math.min(1, (st - t0) / (t - t0))) : (st > t ? 1 : 0);
}
const supK = (frac) => SUP_OFF + (SUP_ON - SUP_OFF) * frac;
const buildSlots = (p) => BUILD_SLOTS + (perksOf(p).slot3 ? 1 : 0) + (perksOf(p).slot4 ? 1 : 0);
const busyBuilds = (p) => S.buildings.filter((b) => b.o === p.id && (!b.done || b.up) && b.kind !== 'railway').length;

// ── земля ──
function myParcels(id) { const out = []; for (const k in S.land) if (S.land[k].o === id) out.push(Number(k)); return out; }
// Поселенец (Олег 04.10 / 07.10): у кого нет своей земли, живёт на участке своей Ратуши (поместье) — на земле короля
// или лорда — и строит там же. Участок поместья сообщает клиент (p.home.pid); налог с добычи берёт само поместье.
const homePid = (p) => (p.home && p.home.pid >= 0 && p.home.pid < LAND_N ? p.home.pid : -1);
const canUse = (p, pid) => (S.land[pid] && S.land[pid].o === p.id) || homePid(p) === pid;
function usableParcels(p) { const out = myParcels(p.id), h = homePid(p); if (h >= 0 && !out.includes(h)) out.push(h); return out; }
const tierOf = (pid) => (S.land[pid] ? S.land[pid].tier : 'hutor');   // у поселенца на чужой земле — права хутора
const thLvl = (pid, id) => { const b = S.buildings.find((x) => sameEstate(x.pid, pid, id) && x.kind === 'townhall' && x.done && (!id || x.o === id)); return b ? (b.lvl || 1) : 0; };
const transportK = (pid, id) => { const l = thLvl(pid, id); return l >= 5 ? RAIL_K : l >= 3 ? CART_K : 1; };
const buildCost = (kind, pid) => (LEVELS[kind] ? levelCost(kind, 1, PARCELS[pid].region) : BUILDS[kind].cost);
function parcelWorkerCap(p, pid) {
  let h = 0;
  for (const b of S.buildings) if (b.o === p.id && b.pid === pid && b.done) h += b.kind === 'hut' ? LEVELS.hut.house[Math.min(b.lvl || 1, LEVELS.hut.max)] : (BUILDS[b.kind].house || 0);
  return Math.max(TIERS[tierOf(pid)].maxW, h);
}
const prodRate = (b) => (LEVELS[b.kind] && LEVELS[b.kind].rate ? LEVELS[b.kind].rate[Math.min(b.lvl || 1, LEVELS[b.kind].max)] : 0);
function tierPriceTon(tier) {
  let sold = 0; for (const k in S.land) if (PARCELS[k] && PARCELS[k].tier === tier) sold++;
  const steps = Math.floor((sold / Math.max(1, TIER_TOTAL[tier])) * 10);
  return TIERS[tier].ton * Math.pow(1.1, steps);
}
function parcelView(pid) {
  const p = PARCELS[pid], l = S.land[pid];
  const tier = p.tier, ton = l ? l.ton : tierPriceTon(tier);
  const dm = p.dom >= 0 ? DOMAINS[p.dom] : null;
  return { id: pid, res: p.res, res2: p.res2, rich: p.rich, region: p.region, regionName: REGIONS[p.region].name, cont: p.cont, contName: CONT_NAME[p.cont] || '', domain: dm ? domainView(dm) : null, tier, tierName: TIERS[tier].name, ton: +ton.toFixed(3), crown: crownPrice(ton),
    owner: l ? l.o : null, ownerName: l ? (S.players[l.o]?.name || 'Лорд') : null, oil: !!(l && l.oil), debtDays: l ? overdueDays(l) : 0, coast: isCoast(pid) };
}
function overdueDays(l) { return l.overdueSince ? (now() - l.overdueSince) / (24 * H) : 0; }
function syncLandToWorld(pid) {
  // Владение видно в 3D: границы/пилюля участка берут owners из мира королевств (/kingdoms/pos → land).
  const l = S.land[pid];
  try { if (l) ctx.setLandOwner(pid, { o: l.o, n: S.players[l.o]?.name || 'Лорд', ts: l.ts, price: goldOfTon(l.ton) }); else ctx.setLandOwner(pid, null); } catch (_) {}
}

// ── постройки ──
function parcelBuilds(pid, doneOnly = true) { return S.buildings.filter((b) => b.pid === pid && (!doneOnly || b.done)); }
function hasBuild(pid, kind) { return S.buildings.some((b) => b.pid === pid && b.kind === kind && b.done && !b.up); }   // на время улучшения здание не работает
function countBuild(id, kind) { let n = 0; for (const b of S.buildings) if (b.o === id && b.kind === kind && b.done) n++; return n; }
function housing(id) {
  let h = 0;
  for (const b of S.buildings) {
    if (b.o !== id || !b.done) continue;
    if (b.kind === 'hut') h += LEVELS.hut.house[Math.min(b.lvl || 1, LEVELS.hut.max)];   // дом растёт с уровнем: 2, 3, 5, 8, 12 жителей
    else if (BUILDS[b.kind].house) h += BUILDS[b.kind].house;
  }
  return h;
}
function workersTotal(p) { let n = 0; for (const k in p.workers) for (const j in p.workers[k]) n += p.workers[k][j] || 0; return n; }
function workersOn(p, pid) { let n = 0; const w = p.workers[pid] || {}; for (const j in w) n += w[j] || 0; return n; }
function railSegs(id) { return countBuild(id, 'railway'); }
function unitCap(id) { return 20 + 50 * countBuild(id, 'fort') + 150 * countBuild(id, 'castle2') + 400 * countBuild(id, 'citadel'); }
function unitsTotal(p) { let n = 0; for (const k in p.units) n += p.units[k] || 0; return n; }

function canPay(p, cost) { for (const r in cost) if ((p.res[r] || 0) < cost[r]) return r; return null; }
function pay(p, cost) { for (const r in cost) p.res[r] -= cost[r]; }

// ── оценка имущества (для купола новичка и рейтинга) ──
function worth(p) {
  let v = p.gold; for (const r of RES) v += (p.res[r] || 0) * REF_PRICE[r];
  for (const k in p.units) v += (p.units[k] || 0) * UNITS[k].gold;
  for (const pid of myParcels(p.id)) v += goldOfTon(S.land[pid].ton);
  for (const b of S.buildings) if (b.o === p.id && b.done) { const c = BUILDS[b.kind].cost; for (const r in c) v += c[r] * REF_PRICE[r]; }
  return v;
}
function power(p, mode) {
  let a = 0, d = 0;
  for (const k in p.units) {
    const n = p.units[k] || 0; if (!n) continue; const u = UNITS[k];
    const fuelOk = !u.fuel || (p.res[u.fuel] || 0) > 0;
    a += n * (fuelOk ? u.atk : 0); d += n * (fuelOk ? u.def : 0);
  }
  return mode === 'atk' ? a : d;
}
function defenseMult(p, vsCannon) {
  let m = 1;
  for (const pid of myParcels(p.id)) for (const b of parcelBuilds(pid)) { const df = BUILDS[b.kind].def; if (df && df > m) m = df; }
  const walls = countBuild(p.id, 'walls') > 0, bast = countBuild(p.id, 'bastion') > 0;
  if (bast) m *= vsCannon ? 2.5 : 1.6; else if (walls) m *= vsCannon ? 1.1 : 1.5;
  let maxDebt = 0; for (const pid of myParcels(p.id)) maxDebt = Math.max(maxDebt, overdueDays(S.land[pid]));
  if (maxDebt > NL.OVERDUE_WEAK_DAYS) m *= 0.6;
  return m;
}

// ═══════════════════════ ТИК: производство, содержание, налоги, стройка, рождения ═══════════════════════
function tickPlayer(p, t) {
  const dtH = Math.min(24, Math.max(0, (t - (p.lastTick || t)) / H));
  p.lastTick = t;
  if (dtH <= 0) return;
  // 1) зарплата наёмных NPC. С 07.10 жители своих домов работают без жалованья (их кормит поместье),
  //    платить нужно только за тех, кого больше, чем жилья, — а assign такого не допускает.
  const hired = Math.max(0, workersTotal(p) - Math.max(p.free || 0, housing(p.id)));
  if (hired > 0) {
    const due = hired * NL.WAGE_NPC * dtH;
    if (p.gold >= due) { p.gold -= due; S.treasury.gold += due; }
    else { // денег нет — наёмные уходят (снимаем с работ по очереди)
      const canKeep = Math.floor((p.gold / (NL.WAGE_NPC * dtH)) || 0) + (p.free || 0);
      S.treasury.gold += p.gold; p.gold = 0; trimWorkers(p, canKeep);
      plog(p, '⚠️ Не хватило Gold на зарплату — часть наёмных работников ушла.');
    }
  }
  // 2) работы (присмотр: при лорде или управляющем жители работают втрое быстрее, чем без него)
  const sk = supK(supervisedFrac(p, t - dtH * H, t));
  const occ = occupationsOn(p.id, t);
  for (const pidS in p.workers) {
    const pid = Number(pidS), parcel = PARCELS[pid], land = S.land[pid];
    if (!parcel || !canUse(p, pid)) { delete p.workers[pidS]; continue; }   // своя земля или участок своего поместья
    const rk = 0.8 + 0.1 * parcel.rich;
    const w = p.workers[pidS];
    for (const j in w) {
      const n = w[j] || 0; if (!n || j === 'build' || j === 'ship') continue;
      const job = JOBS[j]; if (!job || !jobAllowed(p.id, pid, j)) continue;
      let k = n * dtH * sk;
      if (EXTRACT.has(j)) {
        k *= rk;
        if (job.resBonus) { const b = job.resBonus[parcel.res] || (parcel.res2 && job.resBonus[parcel.res2] ? (job.resBonus[parcel.res2] + 1) / 2 : 1); k *= b; }
      }
      if (job.region) k *= transportK(pid, p.id) * haulK(pid);   // телеги (ратуша 3 ур.) и железная дорога (ратуша 5 ур.)
      if (job.need === 'mine') k *= mineK(pid);
      if (j === 'wood' && hasBuild(pid, 'steamsaw')) {
        const coal = 20 * dtH; if ((p.res.coal || 0) >= coal) { p.res.coal -= coal; k *= 5; }
      }
      if (j === 'fish' && hasBuild(pid, 'shipyard')) k *= 2;
      if (job.inp) { // переработка: ограничена сырьём
        let lim = 1; for (const r in job.inp) lim = Math.min(lim, (p.res[r] || 0) / (job.inp[r] * k || 1));
        k *= Math.max(0, Math.min(1, lim));
        for (const r in job.inp) p.res[r] -= job.inp[r] * k;
      }
      let share = 1; // захваченная в набеге нефть: 50% выработки уходит захватчику
      const oc = (j === 'oil' || j === 'refine') && occ;
      if (oc) share = 0.5;
      for (const r in job.out) {
        const v = job.out[r] * k;
        p.res[r] += v * share;
        if (oc && S.players[oc.by]) S.players[oc.by].res[r] += v * (1 - share);
      }
    }
  }
  // 2а) переработка (Олег 07.10): своя лесопилка, мельница или шахта превращает сырьё со склада в готовый ресурс —
  //     не быстрее своей мощности по уровню. На время улучшения производство стоит.
  for (const b of S.buildings) {
    if (b.o !== p.id || !b.done || b.up) continue;
    const reg = PROD_OF[b.kind]; if (!reg) continue;
    const { raw, out } = REGIONS[reg], q = Math.min(p.res[raw] || 0, prodRate(b) * dtH);
    if (q <= 0) continue;
    p.res[raw] -= q;
    // оброк: поселенец на чужой земле отдаёт долю готового лорду владения, на земле короля — десятину в казну
    const rent = rentOf(p, b.pid), cut = rent ? q * rent.pct / 100 : 0;
    p.res[out] += q - cut;
    if (cut > 0) {
      const lord = rent.to ? S.players[rent.to] : null, g = cut * (REF_PRICE[out] || 0);
      if (lord) { lord.res[out] = (lord.res[out] || 0) + cut; lord.rentGot = (lord.rentGot || 0) + g; }
      p.rentPaid = (p.rentPaid || 0) + g;
    }
  }
  // 3) стройка
  for (const b of S.buildings) {
    if (b.o !== p.id || b.done) continue;
    const builders = 1 + ((p.workers[b.pid] || {}).build || 0);   // +1 — сам лорд с семьёй
    let rate = builders;
    if (hasBuild(b.pid, 'steamhammer')) { const coal = 30 * dtH; if ((p.res.coal || 0) >= coal) { p.res.coal -= coal; rate *= 2; } }
    b.prog = Math.min(b.manh, (b.prog || 0) + rate * dtH);
    if (b.prog >= b.manh - 1e-9) finishBuild(p, b);
  }
  // 3а) улучшение верфи/шахты: ровно сутки (Дрон 07.10), здание всё это время не работает
  for (const b of S.buildings) {
    if (b.o !== p.id || !b.done || !b.up) continue;
    if (!b.up.until) { b.up.t0 = t; b.up.until = t + UPGRADE_MS; }   // улучшение, начатое до 07.10
    b.up.prog = b.up.manh * Math.max(0, Math.min(1, 1 - (b.up.until - t) / UPGRADE_MS));
    if (t >= b.up.until) finishUpgrade(p, b);
  }
  // 3б) корабли на стапелях: на каждой верфи строится первый в очереди (+1 мастер верфи + корабелы)
  if (p.shipq && p.shipq.length) {
    const budget = {};   // человеко-часы верфи за этот шаг; остаток переходит на следующий корабль в очереди
    for (const q of p.shipq) {
      if (!(q.pid in budget)) budget[q.pid] = hasBuild(q.pid, 'shipyard') ? (1 + ((p.workers[q.pid] || {}).ship || 0)) * dtH : 0;
      const add = Math.min(budget[q.pid], q.manh - (q.prog || 0));
      q.prog = (q.prog || 0) + add; budget[q.pid] -= add;
    }
    for (const q of p.shipq.filter((x) => x.prog >= x.manh - 1e-9)) {
      p.ships[q.type] = (p.ships[q.type] || 0) + 1;
      plog(p, `⚓ Спущен на воду: ${SHIPS[q.type].name} (верфь участка №${q.pid + 1}).`);
    }
    p.shipq = p.shipq.filter((x) => x.prog < x.manh - 1e-9);
  }
  // 3в) возвращение из плаваний
  if (p.voyages && p.voyages.length) {
    for (const v of p.voyages.filter((x) => x.until <= t)) {
      for (const k in v.ships) p.ships[k] = (p.ships[k] || 0) + v.ships[k];
      if (v.kind === 'trade') {
        const g = Math.min(v.gold, Math.max(0, S.treasury.gold));
        p.gold += g; S.treasury.gold -= g;
        plog(p, `⛵ Флот вернулся из-за моря: продано ${fmt(v.qty)} ${rr(v.res)} за ${fmt(g)} G.`);
      } else plog(p, `⛵ Флот вернулся из похода на «${v.name}».`);
    }
    p.voyages = p.voyages.filter((x) => x.until > t);
  }
  // 4) содержание армии
  for (const k in p.units) {
    const n = p.units[k] || 0; if (!n) continue; const u = UNITS[k];
    let ok = true;
    for (const r in u.up) { const need = u.up[r] * n * dtH; if ((p.res[r] || 0) >= need) p.res[r] -= need; else { p.res[r] = 0; ok = false; } }
    if (u.upGold) { const g = u.upGold * n * dtH; if (p.gold >= g) { p.gold -= g; S.treasury.gold += g; } else ok = false; }
    if (!ok && !u.fuel) { // голод/без жалования — дезертирство 10% в час
      const lost = Math.min(n, Math.ceil(n * 0.1 * dtH)); p.units[k] = n - lost;
      if (lost) plog(p, `⚠️ ${lost} × ${u.name} дезертировали: не хватает содержания.`);
    }
  }
  // 5) налог на землю (1%/нед, нефтяные — 2%)
  for (const pid of myParcels(p.id)) {
    const l = S.land[pid];
    const due = goldOfTon(l.ton) * NL.TAX_WEEK * (l.oil ? 2 : 1) * (dtH / (24 * 7));
    l.debt = (l.debt || 0) + due;
    if (p.gold >= l.debt) { p.gold -= l.debt; S.treasury.gold += l.debt; l.debt = 0; l.overdueSince = 0; }
    else if (l.debt > 1 && !l.overdueSince) { l.overdueSince = t; plog(p, `⚠️ Налог за участок №${pid + 1} не оплачен — пополните Gold, иначе стены ослабнут.`); }
  }
  for (const r of RES) if (p.res[r] < 1e-6) p.res[r] = 0;
}
function trimWorkers(p, keep) {
  let total = workersTotal(p);
  for (const pid in p.workers) for (const j in p.workers[pid]) {
    while (total > keep && p.workers[pid][j] > 0) { p.workers[pid][j]--; total--; }
  }
}
function jobAllowed(id, pid, j) {
  const job = JOBS[j], parcel = PARCELS[pid]; if (!job) return false;
  if (job.region && parcel.region !== job.region) return false;   // сырьё носят только в своём регионе
  if (job.res && parcel.res !== job.res && parcel.res2 !== job.res && !(job.coastAlt && isCoast(pid) && hasBuild(pid, job.coastAlt))) return false;
  if (job.need && !hasBuild(pid, job.need) && !(job.needAlt && hasBuild(pid, job.needAlt))) return false;
  if (j === 'oil' && !(S.land[pid] && S.land[pid].oil)) return false;
  return true;
}
// Берег: какие участки выходят к океану, знает клиент (геометрия планеты). Список один раз присылает
// клиент тестера (op coast_report) и он хранится на сервере; пока списка нет — верфи строить нельзя.
function isCoast(pid) { return !!(S.coast && S.coast[pid]); }
function mineK(pid) { const b = S.buildings.find((x) => x.pid === pid && x.kind === 'mine' && x.done && !x.up); return b ? 1 + 0.5 * ((b.lvl || 1) - 1) : 1; }
function shipyardLvl(pid) { const b = S.buildings.find((x) => x.pid === pid && x.kind === 'shipyard' && x.done && !x.up); return b ? (b.lvl || 1) : 0; }
function fleetOf(p, pick) { // проверить и собрать выбранные корабли: { ships, seats, cargo, range } или ошибка
  const ships = {}; let seats = 0, cargo = 0, range = 99, n = 0;
  for (const k in pick || {}) {
    const c = Math.floor(Number(pick[k]) || 0); if (!SHIPS[k] || c <= 0) continue;
    if ((p.ships[k] || 0) < c) return { error: 'no_ships' };
    ships[k] = c; n += c; seats += SHIPS[k].seats * c; cargo += SHIPS[k].cargo * c; range = Math.min(range, SHIPS[k].range);
  }
  if (!n) return { error: 'no_ships' };
  return { ships, seats, cargo, range };
}
function finishUpgrade(p, b) {
  b.lvl = (b.lvl || 1) + 1; delete b.up; delete b.fund; bldViewT = 0;
  if (b.kind === 'shipyard') { plog(p, `⚓ Судоверфь улучшена до уровня ${b.lvl} «${SHIPYARD[b.lvl].name}» (участок №${b.pid + 1}). Доступен корабль: ${SHIPS[SHIPYARD[b.lvl].ship].name}.`); return; }
  const L = LEVELS[b.kind], extra = L.rate ? ` Переработка ${fmt(L.rate[b.lvl])} в час.` : L.house ? ` Жителей: ${L.house[b.lvl]}.` : '';
  plog(p, `🏗️ ${BUILDS[b.kind].name}: уровень ${b.lvl} «${L.names[b.lvl]}» (участок №${b.pid + 1}).${extra}`);
}
function finishBuild(p, b) {
  b.done = true; b.doneTs = now();
  const def = BUILDS[b.kind];
  if ((b.kind === 'shipyard' || LEVELS[b.kind]) && !b.lvl) b.lvl = 1;
  plog(p, `🏗️ Построено: ${def.name} (участок №${b.pid + 1}).`);
  if (b.kind === 'mine') { // гномы MiningCrown копают: шанс нефтяной жилы
    const l = S.land[b.pid], parcel = PARCELS[b.pid];
    if (l && !l.oil && S.oilVeins < NL.OIL_VEINS_SEASON && parcel.oilChance > 0) {
      const roll = ((b.pid * 2654435761 + S.season.n * 97) >>> 0) % 1000 / 1000;   // детерминированно на сезон
      if (roll < parcel.oilChance) { l.oil = true; S.oilVeins++; plog(p, `🛢️ Гномы MiningCrown докопались до НЕФТИ на участке №${b.pid + 1}! Налог на нефтяную землю — двойной.`); }
    }
  }
}
// Захват нефти: { [victimId]: { by, until } }
function occupationsOn(id, t) { const o = S.occupy && S.occupy[id]; return o && o.until > t ? o : null; }

function tickBirths(t) {
  const b = S.births;
  // Жилые дома: сруб/каменный дом у лорда, у которого есть еда.
  const homes = [];
  for (const x of S.buildings) if (x.done && (x.kind === 'hut' || x.kind === 'stonehouse')) {
    const p = S.players[x.o]; if (p && (p.res.food || 0) > 10) homes.push(x);
  }
  const perDay = homes.length ? NL.BIRTH_BASE_DAY + homes.length * NL.BIRTH_HOUSE_DAY : 0;
  const dtH = Math.min(1, (t - (b.lastT || t)) / H); b.lastT = t;
  b.acc = (b.acc || 0) + perDay * dtH / 24;
  while (b.acc >= 1 && homes.length) {
    b.acc -= 1; b.total++;
    const home = homes[Math.floor(Math.random() * homes.length)], lord = S.players[home.o];
    const certExpire = t + NL.CERT_HOURS * H;
    // Очередь «нерождённых душ»: первому — грамота рождения (72 ч: войти или продать). Иначе — вольный житель лорду.
    const q = b.queue.shift();
    if (q) {
      b.certs.push({ id: nid('cert'), holder: q, pid: home.pid, lord: home.o, ts: t, until: certExpire, state: 'new' });
      if (S.players[q]) plog(S.players[q], `👶 Родилась душа в поселении лорда ${lord.name} (участок №${home.pid + 1}). У вас 72 часа: войти в мир или продать грамоту.`);
    } else if (lord) {
      const room = housing(lord.id) - workersTotal(lord) - (lord.idle || 0);
      if (room > 0) { lord.idle = (lord.idle || 0) + 1; lord.free = (lord.free || 0) + 1; plog(lord, `👶 В вашем поселении родился житель — бесплатный работник (назначьте ему работу).`); }
    }
  }
  // Просроченные грамоты: переходят следующему в очереди, иначе сгорают.
  for (const c of b.certs) if (c.state === 'new' && c.until < t) { c.state = 'expired'; const nx = b.queue.shift(); if (nx) b.certs.push({ ...c, id: nid('cert'), holder: nx, ts: t, until: t + NL.CERT_HOURS * H, state: 'new' }); }
  if (b.certs.length > 400) b.certs = b.certs.filter((c) => c.state === 'new' || c.state === 'sale').concat(b.certs.filter((c) => c.state !== 'new' && c.state !== 'sale').slice(-100));
}
function tickContracts(t) {
  for (const c of S.contracts) {
    if (c.state !== 'active') continue;
    const dtH = Math.min(24, (t - (c.lastPay || t)) / H); c.lastPay = t;
    const pay = Math.min(c.escrow, c.wage * dtH);
    c.escrow -= pay; c.paid = (c.paid || 0) + pay;
    const w = S.players[c.worker]; if (w) w.gold += pay;
    if (c.escrow <= 1 || t > c.until) { c.state = 'done'; const lord = S.players[c.lord]; if (lord && c.escrow > 0) { lord.gold += c.escrow; c.escrow = 0; } if (w) plog(w, `📜 Контракт с ${lord ? lord.name : 'лордом'} завершён. Заработано ${fmt(c.paid)} G.`); }
  }
  if (S.contracts.length > 300) S.contracts = S.contracts.filter((c) => c.state === 'open' || c.state === 'active').concat(S.contracts.filter((c) => c.state === 'done').slice(-100));
}
function tick() {
  const t = now();
  for (const id in S.players) tickPlayer(S.players[id], t);
  tickBirths(t); tickContracts(t);
  save();
}

// ═══════════════════════ РЫНОК (книга заявок, эскроу, комиссия сгорает) ═══════════════════════
function marketFee(id) {
  const g = S.players[id] && (perksOf(S.players[id]).guildUntil || 0) > now();   // купеческая гильдия: 3% вместо 5%
  return g || railSegs(id) >= 5 ? NL.MARKET_FEE_RAIL : NL.MARKET_FEE;
}
function placeOrder(p, side, res, qty, price) {
  if (!RES.includes(res)) return { ok: false, error: 'bad_res' };
  qty = Math.floor(Number(qty)); price = Math.round(Number(price));
  if (!(qty >= 1 && qty <= 10_000_000) || !(price >= 1 && price <= 10_000_000)) return { ok: false, error: 'bad_qty' };
  if (S.market.orders.filter((o) => o.o === p.id).length >= 40) return { ok: false, error: 'too_many_orders' };
  if (side === 'sell') { if ((p.res[res] || 0) < qty) return { ok: false, error: 'no_res' }; p.res[res] -= qty; }
  else if (side === 'buy') { const g = qty * price; if (p.gold < g) return { ok: false, error: 'no_gold' }; p.gold -= g; }
  else return { ok: false, error: 'bad_side' };
  const o = { id: nid('o'), o: p.id, side, res, qty, price, ts: now() };
  // Сведение: покупка берёт самые дешёвые продажи ≤ цены, продажа — самые дорогие покупки ≥ цены. Цена сделки — цена мейкера.
  const book = S.market.orders.filter((x) => x.res === res && x.side !== side && x.o !== p.id && (side === 'buy' ? x.price <= price : x.price >= price))
    .sort((a, b) => side === 'buy' ? a.price - b.price || a.ts - b.ts : b.price - a.price || a.ts - b.ts);
  let filled = 0;
  for (const m of book) {
    if (o.qty <= 0) break;
    const q = Math.min(o.qty, m.qty), px = m.price;
    const buyer = side === 'buy' ? p : S.players[m.o], seller = side === 'sell' ? p : S.players[m.o];
    const gross = q * px, fee = Math.round(gross * marketFee(seller.id));
    buyer.res[res] += q; seller.gold += gross - fee;
    if (side === 'buy') buyer.gold += (price - px) * q;   // покупатель зарезервировал по своей цене — возврат разницы
    S.treasury.burnedGold += fee; S.treasury.fees += fee;
    o.qty -= q; m.qty -= q; filled += q;
    S.market.trades.unshift({ t: now(), res, q, px, b: buyer.id, s: seller.id });
    plog(buyer, `🛒 Куплено ${fmt(q)} ${rr(res)} по ${fmt(px)} G.`); plog(seller, `💰 Продано ${fmt(q)} ${rr(res)} по ${fmt(px)} G (комиссия ${fmt(fee)} G сгорела).`);
  }
  S.market.orders = S.market.orders.filter((x) => x.qty > 0);
  if (S.market.trades.length > 300) S.market.trades.length = 300;
  if (o.qty > 0) S.market.orders.push(o);
  save();
  return { ok: true, filled, rest: o.qty };
}
function cancelOrder(p, oid) {
  const i = S.market.orders.findIndex((o) => o.id === oid && o.o === p.id); if (i < 0) return { ok: false, error: 'not_found' };
  const o = S.market.orders[i]; S.market.orders.splice(i, 1);
  if (o.side === 'sell') p.res[o.res] += o.qty; else p.gold += o.qty * o.price;
  save(); return { ok: true };
}
function npcTrade(p, side, res, qty) {
  if (!RES.includes(res)) return { ok: false, error: 'bad_res' };
  qty = Math.floor(Number(qty)); if (!(qty >= 1 && qty <= 1_000_000)) return { ok: false, error: 'bad_qty' };
  const day = new Date().toISOString().slice(0, 10);
  if (p.npcDay !== day) { p.npcDay = day; p.npcSold = 0; }
  if (side === 'sell') { // казна выкупает: по 70%, лимит в сутки, только если в казне есть Gold (мир не печатает голду)
    if ((p.res[res] || 0) < qty) return { ok: false, error: 'no_res' };
    const px = Math.floor(REF_PRICE[res] * NL.NPC_BUY_K), g = px * qty;
    if (p.npcSold + g > NL.NPC_BUY_CAP_G) return { ok: false, error: 'npc_cap', left: Math.max(0, NL.NPC_BUY_CAP_G - p.npcSold) };
    if (S.treasury.gold < g) return { ok: false, error: 'treasury_empty' };
    p.res[res] -= qty; p.gold += g; S.treasury.gold -= g; p.npcSold += g;
    plog(p, `🏛️ Казна выкупила ${fmt(qty)} ${rr(res)} по ${fmt(px)} G.`);
  } else { // казна продаёт по 150%
    const px = Math.ceil(REF_PRICE[res] * NL.NPC_SELL_K), g = px * qty;
    if (p.gold < g) return { ok: false, error: 'no_gold' };
    p.gold -= g; S.treasury.gold += g; p.res[res] += qty;
    plog(p, `🏛️ Куплено у казны ${fmt(qty)} ${rr(res)} по ${fmt(px)} G.`);
  }
  save(); return { ok: true };
}
function bookView(res) {
  const agg = (side) => {
    const m = new Map();
    for (const o of S.market.orders) if (o.res === res && o.side === side) m.set(o.price, (m.get(o.price) || 0) + o.qty);
    return [...m.entries()].map(([price, qty]) => ({ price, qty })).sort((a, b) => side === 'sell' ? a.price - b.price : b.price - a.price).slice(0, 12);
  };
  return { res, asks: agg('sell'), bids: agg('buy'), trades: S.market.trades.filter((x) => x.res === res).slice(0, 15).map((x) => ({ t: x.t, q: x.q, px: x.px })),
    npcBuy: Math.floor(REF_PRICE[res] * NL.NPC_BUY_K), npcSell: Math.ceil(REF_PRICE[res] * NL.NPC_SELL_K), ref: REF_PRICE[res] };
}

// ═══════════════════════ НАБЕГИ ═══════════════════════
function raid(p, targetId, send) {
  const t = now();
  if (t - (p.raidTs || 0) < NL.RAID_CD_MS) return { ok: false, error: 'cooldown' };
  const army = {}; let n = 0;
  for (const k in send || {}) { const c = Math.floor(Number(send[k])); if (UNITS[k] && c > 0) { if ((p.units[k] || 0) < c) return { ok: false, error: 'no_units' }; army[k] = c; n += c; } }
  if (!n) return { ok: false, error: 'no_units' };
  // Атака отряда: боеприпасы списываются, без пороха мушкет почти бесполезен, пушки без пороха молчат.
  let atk = 0, siege = 0, ram = false;
  for (const k in army) {
    const u = UNITS[k], c = army[k]; let a = u.atk;
    if (u.ammo) { let ok = true; for (const r in u.ammo) { const need = u.ammo[r] * c; if ((p.res[r] || 0) >= need) p.res[r] -= need; else ok = false; } if (!ok) a *= u.dry; }
    if (u.fuel && (p.res[u.fuel] || 0) <= 0) a = 0;
    atk += a * c; if (u.siege && a > 0) siege += c; if (u.ram) ram = true;
  }
  const camp = CAMPS.find((c) => c.id === targetId);
  let D, M, defender = null, lootSrc;
  if (camp) {
    const st = S.camps[camp.id] || {}; if (st.until && st.until > t) return { ok: false, error: 'camp_empty' };
    D = camp.def; M = 1; lootSrc = camp.loot;
  } else {
    defender = S.players[targetId]; if (!defender || defender.id === p.id) return { ok: false, error: 'bad_target' };
    if ((defender.shieldUntil || 0) > t) return { ok: false, error: 'shield', until: defender.shieldUntil };
    if (newbieShield(defender, t)) return { ok: false, error: 'newbie', until: defender.created + NL.NEWBIE_SHIELD_H * H };
    const myPow = power(p, 'atk') + power(p, 'def'), hisPow = power(defender, 'atk') + power(defender, 'def');
    const provoked = (p.attackedBy[defender.id] || 0) > t - 24 * H;
    if (hisPow * 2 < myPow && !provoked) return { ok: false, error: 'bully' };   // анти-травля
    // Пушки против средневековых: нельзя бить эпоху I, пока она вдвое слабее.
    if (siege && defender.era === 1 && hisPow * 2 < myPow && !provoked) return { ok: false, error: 'bully' };
    D = power(defender, 'def') + 30;   // +30 — вооружённые крестьяне
    M = defenseMult(defender, siege > 0);
    if (ram) M = Math.max(1, M * 0.5);
    if (siege) M = Math.max(1, M / (1 + siege * 0.15));
    lootSrc = defender.res;
  }
  const roll = 0.85 + Math.random() * 0.3;
  const A = atk * roll, DM = D * M;
  const win = A > DM;
  p.raidTs = t;
  // Потери (юниты гибнут навсегда).
  const ratio = DM / Math.max(1, A);
  const myLoss = win ? Math.min(0.6, Math.max(0.05, 0.3 * ratio)) : Math.min(0.9, Math.max(0.3, 0.5 * ratio));
  const lostA = {};
  for (const k in army) { const l = Math.min(army[k], Math.round(army[k] * myLoss)); if (l) { p.units[k] -= l; lostA[k] = l; } }
  const lostD = {};
  let loot = {}, burned = {}, captured = null;
  if (defender) {
    const dl = win ? Math.min(0.8, Math.max(0.2, 0.5 / Math.max(0.5, ratio))) : Math.min(0.4, 0.15 / Math.max(0.3, ratio));
    for (const k in defender.units) { const c = defender.units[k] || 0; const l = Math.min(c, Math.round(c * dl)); if (l) { defender.units[k] -= l; lostD[k] = l; } }
    defender.attackedBy = defender.attackedBy || {}; defender.attackedBy[p.id] = t;   // ответный удар разрешён
    defender.shieldUntil = Math.max(defender.shieldUntil || 0, t + NL.RAID_SHIELD_H * H);
  }
  if (win) {
    let cap = 0; for (const k in army) cap += (army[k] - (lostA[k] || 0)) * (UNITS[k].carry || 0);
    const gran = defender ? countBuild(defender.id, 'granary') : 0;
    // Сначала уносим самое ценное на единицу веса (железо/порох раньше еды).
    for (const r of [...RES].sort((a, b) => REF_PRICE[b] - REF_PRICE[a])) {
      const have = lootSrc[r] || 0; if (!have) continue;
      const prot = defender ? (gran * NL.GRANARY_PROTECT_G) / REF_PRICE[r] : 0;
      let take = camp ? have : Math.max(0, have - prot) * NL.LOOT_FRAC;
      take = Math.floor(Math.min(take, cap)); if (take <= 0) continue;
      cap -= take;
      const burn = Math.floor(take * NL.LOOT_BURN);
      if (defender) defender.res[r] -= take;
      p.res[r] += take - burn; loot[r] = take - burn; if (burn) burned[r] = burn;
    }
    if (camp) S.camps[camp.id] = { until: t + H };
    if (defender) {
      // Захват участка-должника (долг > 7 дней).
      const pidDebt = myParcels(defender.id).find((pid) => overdueDays(S.land[pid]) > NL.OVERDUE_CAPTURE_DAYS);
      if (pidDebt != null) { transferLand(pidDebt, p.id); captured = pidDebt; }
      // Захват нефти: 24 ч забираем 50% выработки нефтекачки/НПЗ.
      if (countBuild(defender.id, 'oilpump') || countBuild(defender.id, 'refinery')) { S.occupy = S.occupy || {}; S.occupy[defender.id] = { by: p.id, until: t + 24 * H }; }
    }
  }
  const rec = { id: nid('r'), t, a: p.id, an: p.name, d: defender ? defender.id : camp.id, dn: defender ? defender.name : camp.name, win, A: Math.round(A), D: Math.round(DM), lostA, lostD, loot, burned, captured };
  S.raids.unshift(rec); if (S.raids.length > 200) S.raids.length = 200;
  const lootTxt = Object.entries(loot).map(([r, v]) => `${fmt(v)} ${rr(r)}`).join(', ') || 'ничего';
  plog(p, win ? `⚔️ Победа над «${rec.dn}»! Добыча: ${lootTxt}.${captured != null ? ` Захвачен участок №${captured + 1}!` : ''}` : `💀 Набег на «${rec.dn}» отбит. Сила ${fmt(A)} против обороны ${fmt(DM)}.`);
  if (defender) plog(defender, win ? `🔥 Лорд ${p.name} разграбил ваш склад (${lootTxt}). Купол на ${NL.RAID_SHIELD_H} ч.` : `🛡️ Вы отбили набег лорда ${p.name}! Купол на ${NL.RAID_SHIELD_H} ч.`);
  save();
  return { ok: true, raid: rec };
}
// Морской набег: цель за водой, нужны корабли — дальность флота ≥ dist цели, мест ≥ бойцов в отряде.
// Бой решается сразу; корабли возвращаются через dist × VOYAGE_MIN_PER_DIST минут. Добыча ограничена и ношей бойцов, и трюмом.
function seaRaid(p, campId, send, pick) {
  const t = now();
  const camp = SEA_CAMPS.find((c) => c.id === campId); if (!camp) return { ok: false, error: 'bad_target' };
  if (t - (p.raidTs || 0) < NL.RAID_CD_MS) return { ok: false, error: 'cooldown' };
  if ((S.camps[camp.id] || {}).until > t) return { ok: false, error: 'camp_empty' };
  const fl = fleetOf(p, pick); if (fl.error) return { ok: false, error: fl.error };
  if (fl.range < camp.dist) return { ok: false, error: 'too_far', need: camp.dist };
  const army = {}; let n = 0;
  for (const k in send || {}) { const c = Math.floor(Number(send[k])); if (UNITS[k] && c > 0) { if ((p.units[k] || 0) < c) return { ok: false, error: 'no_units' }; army[k] = c; n += c; } }
  if (!n) return { ok: false, error: 'no_units' };
  if (n > fl.seats) return { ok: false, error: 'no_seats', max: fl.seats };
  let atk = 0;
  for (const k in army) {
    const u = UNITS[k], c = army[k]; let a = u.atk;
    if (u.ammo) { let ok = true; for (const r in u.ammo) { const need = u.ammo[r] * c; if ((p.res[r] || 0) >= need) p.res[r] -= need; else ok = false; } if (!ok) a *= u.dry; }
    if (u.fuel && (p.res[u.fuel] || 0) <= 0) a = 0;
    atk += a * c;
  }
  const A = atk * (0.85 + Math.random() * 0.3), D = camp.def, win = A > D, ratio = D / Math.max(1, A);
  p.raidTs = t;
  const myLoss = win ? Math.min(0.6, Math.max(0.05, 0.3 * ratio)) : Math.min(0.9, Math.max(0.3, 0.5 * ratio));
  const lostA = {}, loot = {}, burned = {};
  for (const k in army) { const l = Math.min(army[k], Math.round(army[k] * myLoss)); if (l) { p.units[k] -= l; lostA[k] = l; } }
  if (win) {
    let cap = 0; for (const k in army) cap += (army[k] - (lostA[k] || 0)) * (UNITS[k].carry || 0);
    cap = Math.min(cap, fl.cargo);
    for (const r of [...RES].sort((a, b) => REF_PRICE[b] - REF_PRICE[a])) {
      const take = Math.floor(Math.min(camp.loot[r] || 0, cap)); if (take <= 0) continue;
      cap -= take; const burn = Math.floor(take * NL.LOOT_BURN);
      p.res[r] += take - burn; loot[r] = take - burn; if (burn) burned[r] = burn;
    }
    S.camps[camp.id] = { until: t + H };
  }
  for (const k in fl.ships) p.ships[k] -= fl.ships[k];
  const until = t + camp.dist * VOYAGE_MIN_PER_DIST * 60_000;
  p.voyages.push({ id: nid('v'), kind: 'raid', name: camp.name, ships: fl.ships, start: t, until });
  const rec = { id: nid('r'), t, a: p.id, an: p.name, d: camp.id, dn: camp.name, sea: true, win, A: Math.round(A), D: Math.round(D), lostA, lostD: {}, loot, burned, captured: null };
  S.raids.unshift(rec); if (S.raids.length > 200) S.raids.length = 200;
  const lootTxt = Object.entries(loot).map(([r, v]) => `${fmt(v)} ${rr(r)}`).join(', ') || 'ничего';
  plog(p, win ? `⛵ Морской набег на «${camp.name}» удался! Добыча: ${lootTxt}. Флот вернётся через ${camp.dist * VOYAGE_MIN_PER_DIST} мин.` : `💀 Морской набег на «${camp.name}» отбит: ${fmt(A)} против ${fmt(D)}.`);
  save();
  return { ok: true, raid: rec, until };
}
// Купол новичка: первые 72 ч, пока имущество дешевле 500k G (раздел 4 концепта).
function newbieShield(p, t) { return p.created + NL.NEWBIE_SHIELD_H * H > t && worth(p) < NL.NEWBIE_SHIELD_MAX_G; }
function transferLand(pid, to) {
  const l = S.land[pid]; if (!l) return;
  const from = l.o; l.o = to; l.debt = 0; l.overdueSince = 0; l.ts = now();
  S.buildings.forEach((b) => { if (b.pid === pid) b.o = to; });
  const fp = S.players[from]; if (fp && fp.workers[pid]) delete fp.workers[pid];
  syncLandToWorld(pid);
}

// Можно ли поднять постройку на уровень next: null или ответ с ошибкой. Ратуша задаёт потолок остальным:
// дом и склад — не выше ратуши, производство — на уровень выше. 6-й уровень ратуши — держателям CROWN.
function upgradeGate(p, b, next) {
  if (b.kind === 'shipyard') return null;
  const L = LEVELS[b.kind]; if (!L || next > L.max) return { ok: false, error: 'max_level' };
  if (b.kind === 'townhall') {
    if (next === 6 && !isTester(p) && p.crown < TOWNHALL6_CROWN) return { ok: false, error: 'need_crown_hold', need: TOWNHALL6_CROWN };
    return null;
  }
  const need = PROD_OF[b.kind] ? next - 1 : next;
  if (thLvl(b.pid, p.id) < need) return { ok: false, error: 'need_townhall', need };
  return null;
}

// Цена ускорения в CROWN. Улучшение идёт ровно сутки: цена по уровню, пропорционально оставшемуся времени.
// Обычная стройка — по оставшимся человеко-часам, как раньше.
function speedPrice(b) {
  if (b.done && b.up) {
    const leftFrac = b.up.until ? Math.max(0, Math.min(1, (b.up.until - now()) / UPGRADE_MS)) : 1;
    return Math.max(1, Math.ceil(SKIP_TON((b.lvl || 1) + 1) * leftFrac * NL.TON_CROWN));
  }
  return Math.max(1, Math.ceil((b.manh - (b.prog || 0)) * NL.SPEED_TON_PER_MANH * NL.TON_CROWN));
}

// ═══════════════════════ ОПЕРАЦИИ ИГРОКА ═══════════════════════
const OPS = {
  // Купить платное удобство: { perk, term: 'day' | 'month' } — срочные продлеваются от текущего конца.
  perk_buy(p, d) {
    const k = String(d.perk || ''), def = PERKS[k]; if (!def) return { ok: false, error: 'bad_perk' };
    const pk = perksOf(p), t = now();
    if (def.ton) {
      if (pk[k]) return { ok: false, error: 'already' };
      if (def.need && !pk[def.need]) return { ok: false, error: 'req_perk', need: def.need };
      const c = crownPrice(def.ton), bad = chargeCrown(p, c); if (bad) return bad;
      pk[k] = t; plog(p, `💎 ${def.name}: куплено ${paidTxt(p, c)}.`);
      return { ok: true };
    }
    const term = d.term === 'day' && def.day ? 'day' : 'month', days = term === 'day' ? 1 : 30;
    const c = crownPrice(def[term]), bad = chargeCrown(p, c); if (bad) return bad;
    const key = k + 'Until'; pk[key] = Math.max(pk[key] || 0, t) + days * 24 * H;
    plog(p, `💎 ${def.name}: ${days === 1 ? 'сутки' : '30 дней'} ${paidTxt(p, c)}.`);
    return { ok: true };
  },
  pack(p, d) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };   // ЗБТ: пакеты, пополнение и покупка земли — только разработчикам
    if (p.pack) return { ok: false, error: 'pack_taken' };
    const pk = PACKS[d.pack]; if (!pk) return { ok: false, error: 'bad_pack' };
    p.pack = d.pack; p.voucher = { tier: pk.tier, builds: pk.builds };
    for (const k in pk.units) p.units[k] = (p.units[k] || 0) + pk.units[k];
    for (const r in pk.res) p.res[r] += pk.res[r];
    plog(p, `🎁 Стартовый пакет «${pk.name}»: займите свободный участок типа «${TIERS[pk.tier].name}» — он ваш бесплатно, постройки появятся сразу.`);
    return { ok: true };
  },
  faucet(p) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };
    if (now() - (p.faucetTs || 0) < NL.FAUCET_CD_MS) return { ok: false, error: 'cooldown', wait: NL.FAUCET_CD_MS - (now() - p.faucetTs) };
    p.faucetTs = now(); p.gold += NL.FAUCET_GOLD; p.crown += NL.FAUCET_CROWN;
    for (const r of ['wood', 'stone', 'food', 'iron']) p.res[r] += NL.FAUCET_RES;
    plog(p, `🧪 Тестовое пополнение: +${fmt(NL.FAUCET_GOLD)} G, +${NL.FAUCET_CROWN} CROWN, +${NL.FAUCET_RES} дерева/камня/еды/железа.`);
    return { ok: true };
  },
  deposit(p, d) { // из рюкзака героя на склад (с потолком в час)
    const hr = Math.floor(now() / H); if (p.dep.hour !== hr) p.dep = { hour: hr, got: {} };
    const took = {}, back = {};
    for (const k in d.items || {}) {
      const map = DEPOSIT[k]; const q = Math.max(0, Math.floor(Number(d.items[k]) || 0)); if (!map || !q) continue;
      const [res, cap] = map, used = p.dep.got[res] || 0, ok = Math.max(0, Math.min(q, cap - used));
      if (ok) { p.res[res] += ok; p.dep.got[res] = used + ok; took[k] = ok; }
      if (q - ok > 0) back[k] = q - ok;
    }
    if (Object.keys(took).length) plog(p, `📦 На склад сдано: ${Object.entries(took).map(([k, v]) => `${fmt(v)} ${rr(DEPOSIT[k][0])}`).join(', ')}.`);
    // Сдача по контракту найма: ресурсы уходят лорду-нанимателю.
    const c = S.contracts.find((x) => x.state === 'active' && x.worker === p.id);
    if (c && S.players[c.lord]) { const lord = S.players[c.lord]; for (const k in took) { const r = DEPOSIT[k][0]; p.res[r] -= took[k]; lord.res[r] += took[k]; } plog(lord, `📦 Работник ${p.name} сдал на ваш склад: ${Object.entries(took).map(([k, v]) => `${fmt(v)} ${rr(DEPOSIT[k][0])}`).join(', ')}.`); }
    return { ok: true, took, back };
  },
  land_buy(p, d) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };
    const pid = Math.floor(Number(d.pid)); if (!(pid >= 0 && pid < LAND_N)) return { ok: false, error: 'bad_parcel' };
    if (d.ocean) return { ok: false, error: 'ocean' };
    if (isIsle(pid)) return { ok: false, error: 'isle' };
    if (S.land[pid]) return { ok: false, error: 'taken' };
    // С 07.10 земля продаётся только целыми владениями (op domain_buy); гектар из стартового пакета — исключение.
    if (!(p.voucher && PARCELS[pid].tier === p.voucher.tier)) return { ok: false, error: 'domain_only' };
    const parcel = PARCELS[pid]; const ton = tierPriceTon(parcel.tier);
    let voucher = false;
    if (p.voucher && parcel.tier === p.voucher.tier) voucher = true;   // пакет даёт землю ровно своего типа
    if (!voucher) { const bad = chargeCrown(p, crownPrice(ton)); if (bad) return bad; }
    S.land[pid] = { o: p.id, tier: parcel.tier, ton, ts: now(), debt: 0, overdueSince: 0, oil: false };
    if (voucher) { for (const k of p.voucher.builds) S.buildings.push({ id: nid('b'), o: p.id, pid, kind: k, manh: BUILDS[k].manh, prog: BUILDS[k].manh, done: true, ts: now(), doneTs: now(), ...(LEVELS[k] ? { lvl: 1 } : {}) }); p.voucher = null; }
    plog(p, `🏳️ Ваш участок №${pid + 1} — ${TIERS[parcel.tier].name}${voucher ? ' (стартовый пакет)' : ` ${paidTxt(p, crownPrice(ton))}`}. Налог ${fmt(goldOfTon(ton) * NL.TAX_WEEK)} G в неделю.`);
    syncLandToWorld(pid);
    return { ok: true, pid };
  },
  // Купить владение целиком: все свободные гектары переходят лорду. Цена в Gold, тестеру бесплатно.
  // Гектары, уже купленные другими до 07.10, остаются у прежних хозяев.
  domain_buy(p, d) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };
    const dm = DOMAINS[Math.floor(Number(d.dom))]; if (!dm) return { ok: false, error: 'bad_domain' };
    if (dm.dep) return { ok: false, error: 'royal' };                      // королевское месторождение не продаётся
    if (S.domains[dm.id]) return { ok: false, error: 'taken' };
    const free = dm.pids.filter((pid) => !S.land[pid] || S.land[pid].o === p.id);
    if (!free.length) return { ok: false, error: 'taken' };
    if (!isTester(p)) {
      if (p.gold < dm.price) return { ok: false, error: 'no_gold', need: dm.price };
      p.gold -= dm.price; S.treasury.gold += dm.price;
    }
    S.domains[dm.id] = { o: p.id, ts: now(), tax: TAX_DEF, price: dm.price };
    for (const pid of free) {
      if (!S.land[pid]) S.land[pid] = { o: p.id, tier: PARCELS[pid].tier, ton: 0, ts: now(), debt: 0, overdueSince: 0, oil: false, dom: dm.id };
      syncLandToWorld(pid);
    }
    plog(p, `🏰 Владение «${dm.name}» (${CONT_NAME[dm.region]}, гектаров: ${free.length}) теперь ваше — ${isTester(p) ? 'бесплатно для тестера' : `за ${fmt(dm.price)} G`}. Оброк с поселенцев ${TAX_DEF}%.`);
    bldViewT = 0;
    return { ok: true, dom: dm.id };
  },
  domain_tax(p, d) {
    const dm = DOMAINS[Math.floor(Number(d.dom))], st = dm ? S.domains[dm.id] : null;
    if (!st || st.o !== p.id) return { ok: false, error: 'not_yours' };
    const tax = Math.floor(Number(d.tax)); if (!(tax >= TAX_MIN && tax <= TAX_MAX)) return { ok: false, error: 'bad_tax' };
    st.tax = tax; plog(p, `📜 Оброк во владении «${dm.name}»: ${tax}% готового ресурса поселенцев.`);
    return { ok: true };
  },
  build(p, d) {
    const pid = Math.floor(Number(d.pid)), kind = String(d.kind || ''), def = BUILDS[kind];
    if (!def) return { ok: false, error: 'bad_build' };
    if (!PARCELS[pid] || !canUse(p, pid)) return { ok: false, error: 'not_yours' };   // своя земля или участок своего поместья
    const l = S.land[pid] && S.land[pid].o === p.id ? S.land[pid] : null, tier = l ? l.tier : 'hutor';
    if (TIER_RANK[tier] < TIER_RANK[def.tier]) return { ok: false, error: 'tier', need: def.tier };
    if (p.era < def.era) return { ok: false, error: 'era', need: def.era };
    if (kind !== 'townhall' && !thLvl(pid, p.id)) return { ok: false, error: 'req', need: 'townhall' };   // сначала ратуша
    if (kind === 'townhall' && thLvl(pid, p.id)) return { ok: false, error: 'already' };                  // ратуша одна на владение
    if (def.region && def.region !== PARCELS[pid].region) return { ok: false, error: 'region', need: REGIONS[PARCELS[pid].region].prod };
    for (const r of def.req || []) if (!hasBuild(pid, r)) return { ok: false, error: 'req', need: r };
    if (def.oil && !(l && l.oil)) return { ok: false, error: 'no_oil' };
    if (def.coast && !isCoast(pid)) return { ok: false, error: 'no_coast' };
    const onP = S.buildings.filter((b) => b.pid === pid && b.o === p.id);
    if (onP.length >= TIERS[tier].maxB && kind !== 'railway') return { ok: false, error: 'parcel_full' };
    const same = onP.filter((b) => b.kind === kind).length;
    if (same >= (BUILD_MAX_ON_PARCEL[kind] || 1)) return { ok: false, error: 'already' };
    if (kind !== 'railway' && busyBuilds(p) >= buildSlots(p)) return { ok: false, error: 'slots', max: buildSlots(p) };
    const cost = buildCost(kind, pid);
    const lack = canPay(p, cost); if (lack) return { ok: false, error: 'no_res', res: lack };
    pay(p, cost);
    const b = { id: nid('b'), o: p.id, pid, kind, manh: def.manh, prog: 0, done: false, ts: now(), ...(kind === 'shipyard' || LEVELS[kind] ? { lvl: 1 } : {}) };
    S.buildings.push(b);
    plog(p, `🧱 Начата стройка: ${def.name} (${def.manh} чел.-ч, участок №${pid + 1}).`);
    return { ok: true, id: b.id };
  },
  speed(p, d) {
    const b = S.buildings.find((x) => x.id === d.id && x.o === p.id && (!x.done || x.up)); if (!b) return { ok: false, error: 'not_found' };
    const job = b.done ? b.up : b;   // ускоряем либо стройку, либо улучшение верфи
    const c = speedPrice(b);
    const bad = chargeCrown(p, c); if (bad) return bad;
    if (b.done) finishUpgrade(p, b); else { b.prog = b.manh; finishBuild(p, b); }
    plog(p, `⚡ Стройка ускорена ${paidTxt(p, c)}.`);
    return { ok: true };
  },
  // ── судоверфь и флот ──
  coast_report(p, d) { // клиент сообщает, какие участки у воды (геометрию берега знает только он)
    const ids = Array.isArray(d.ids) ? d.ids.map((x) => Math.floor(Number(x))).filter((x) => x >= 0 && x < LAND_N) : [];
    if (ids.length < 5 || ids.length > LAND_N) return { ok: false, error: 'bad_list' };
    if (S.coast && S.coastBy && !(ctx.isAdmin && ctx.isAdmin(p.id))) return { ok: true, kept: true };   // список уже есть; переписать может только тестер
    S.coast = Object.fromEntries(ids.map((x) => [x, 1])); S.coastBy = p.id; S.coastTs = now();
    return { ok: true, n: ids.length };
  },
  upgrade(p, d) {
    const b = S.buildings.find((x) => x.id === d.id && x.o === p.id && upDefs(x) && x.done); if (!b) return { ok: false, error: 'not_found' };
    if (b.up) return { ok: false, error: 'already' };
    if (busyBuilds(p) >= buildSlots(p)) return { ok: false, error: 'slots', max: buildSlots(p) };
    const next = (b.lvl || 1) + 1, def = upDefs(b)[next]; if (!def) return { ok: false, error: 'max_level' };
    const gate = upgradeGate(p, b, next); if (gate) return gate;
    if (def.tier && TIER_RANK[tierOf(b.pid)] < TIER_RANK[def.tier]) return { ok: false, error: 'tier', need: def.tier };
    const rest = {}; for (const r in def.cost) rest[r] = Math.max(0, def.cost[r] - ((b.fund || {})[r] || 0));   // уже внесённое в треугольнике засчитывается
    const lack = canPay(p, rest); if (lack) return { ok: false, error: 'no_res', res: lack };
    pay(p, rest); delete b.fund; b.up = { manh: def.manh, prog: 0, t0: now(), until: now() + UPGRADE_MS };
    plog(p, `🧱 ${BUILDS[b.kind].name}: начато улучшение до уровня ${next} «${def.name}» (стройка 24 ч, здание пока не работает).`);
    return { ok: true };
  },
  upfeed(p, d) { // Дрон 07.10: лорд стоит в треугольнике у постройки — со склада уходит по доле цены за раз
    const b = S.buildings.find((x) => x.id === d.id && x.o === p.id && upDefs(x) && x.done); if (!b) return { ok: false, error: 'not_found' };
    if (b.up) return { ok: false, error: 'already' };
    if (busyBuilds(p) >= buildSlots(p)) return { ok: false, error: 'slots', max: buildSlots(p) };
    const next = (b.lvl || 1) + 1, def = upDefs(b)[next]; if (!def) return { ok: false, error: 'max_level' };
    const gate = upgradeGate(p, b, next); if (gate) return gate;
    if (def.tier && TIER_RANK[tierOf(b.pid)] < TIER_RANK[def.tier]) return { ok: false, error: 'tier', need: def.tier };
    const fund = b.fund || (b.fund = {}), took = {}, rest = {}; let moved = 0, left = 0, lack = null;
    for (const r in def.cost) {
      const need = def.cost[r] - (fund[r] || 0); if (need <= 0) continue;
      const take = Math.max(0, Math.min(need, Math.ceil(def.cost[r] * UP_FEED_K), Math.floor(p.res[r] || 0)));
      if (take > 0) { p.res[r] -= take; fund[r] = (fund[r] || 0) + take; moved += take; took[r] = take; } else lack = lack || r;
      left += need - take; rest[r] = need - take;
    }
    if (left <= 0) {
      delete b.fund; b.up = { manh: def.manh, prog: 0, t0: now(), until: now() + UPGRADE_MS };
      plog(p, `🧱 ${BUILDS[b.kind].name}: ресурсы внесены, начато улучшение до уровня ${next} «${def.name}» (стройка 24 ч, здание пока не работает).`);
      return { ok: true, started: true, took };
    }
    if (!moved) return { ok: false, error: 'no_res', res: lack };
    return { ok: true, started: false, took, need: rest };
  },
  ship_build(p, d) {
    const pid = Math.floor(Number(d.pid)), type = String(d.type || ''), sh = SHIPS[type]; if (!sh) return { ok: false, error: 'bad_ship' };
    const l = S.land[pid]; if (!l || l.o !== p.id) return { ok: false, error: 'not_yours' };
    const lvl = shipyardLvl(pid); if (!lvl) return { ok: false, error: 'req', need: 'shipyard' };
    if (lvl < sh.lvl) return { ok: false, error: 'yard_level', need: sh.lvl };
    if (p.shipq.filter((q) => q.pid === pid).length >= SHIP_QUEUE_MAX) return { ok: false, error: 'queue_full', max: SHIP_QUEUE_MAX };
    const lack = canPay(p, sh.cost); if (lack) return { ok: false, error: 'no_res', res: lack };
    pay(p, sh.cost); p.shipq.push({ id: nid('q'), pid, type, manh: sh.manh, prog: 0 });
    plog(p, `⚓ Заложен корабль: ${sh.name} (верфь участка №${pid + 1}, ${sh.manh} чел.-ч).`);
    return { ok: true };
  },
  ship_cancel(p, d) {
    const i = p.shipq.findIndex((q) => q.id === d.id); if (i < 0) return { ok: false, error: 'not_found' };
    const q = p.shipq[i]; p.shipq.splice(i, 1);
    const c = SHIPS[q.type].cost; for (const r in c) p.res[r] += Math.floor(c[r] * 0.5);
    return { ok: true };
  },
  sea_raid(p, d) { return seaRaid(p, String(d.target || ''), d.units, d.ships); },
  sea_trade(p, d) { // заморская торговля: груз в трюмы, флот уходит и возвращается с Gold
    const res = String(d.res || ''), qty = Math.floor(Number(d.qty)); if (!RES.includes(res) || !(qty >= 1)) return { ok: false, error: 'bad_qty' };
    if (!perksOf(p).charter) return { ok: false, error: 'need_charter' };   // право возить товар за море (Олег 07.10)
    const fl = fleetOf(p, d.ships); if (fl.error) return { ok: false, error: fl.error };
    if (fl.range < SEA_TRADE_DIST) return { ok: false, error: 'too_far', need: SEA_TRADE_DIST };
    if (qty > fl.cargo) return { ok: false, error: 'no_cargo', max: fl.cargo };
    if ((p.res[res] || 0) < qty) return { ok: false, error: 'no_res', res };
    const day = new Date().toISOString().slice(0, 10); if (p.seaDay !== day) { p.seaDay = day; p.seaSold = 0; }
    const gold = Math.floor(REF_PRICE[res] * SEA_TRADE_K) * qty;
    if (p.seaSold + gold > SEA_TRADE_CAP_G) return { ok: false, error: 'npc_cap' };
    p.seaSold += gold; p.res[res] -= qty;
    for (const k in fl.ships) p.ships[k] -= fl.ships[k];
    const until = now() + SEA_TRADE_DIST * VOYAGE_MIN_PER_DIST * 60_000;
    p.voyages.push({ id: nid('v'), kind: 'trade', name: 'Заморский рынок', ships: fl.ships, res, qty, gold, start: now(), until });
    plog(p, `⛵ Флот ушёл за море с грузом: ${fmt(qty)} ${rr(res)}. Вернётся через ${SEA_TRADE_DIST * VOYAGE_MIN_PER_DIST} мин с ${fmt(gold)} G.`);
    return { ok: true, until };
  },
  demolish(p, d) {
    const i = S.buildings.findIndex((x) => x.id === d.id && x.o === p.id); if (i < 0) return { ok: false, error: 'not_found' };
    const b = S.buildings[i];
    if (b.virt) return { ok: false, error: 'estate_build' };   // Ратушу и добычу поместья сносят в самом мире, не здесь
    S.buildings.splice(i, 1);
    if (!b.done) { const c = buildCost(b.kind, b.pid); for (const r in c) p.res[r] += Math.floor(c[r] * 0.5); }   // отмена стройки — 50% возврат
    return { ok: true };
  },
  assign(p, d) { // { pid, job, n } — сколько работников на этой работе (свои вольные + наёмные NPC)
    const pid = Math.floor(Number(d.pid)), job = String(d.job || ''), n = Math.max(0, Math.floor(Number(d.n) || 0));
    if (!PARCELS[pid] || !canUse(p, pid)) return { ok: false, error: 'not_yours' };
    if (!JOBS[job]) return { ok: false, error: 'bad_job' };
    if (n > 0 && job !== 'build' && !jobAllowed(p.id, pid, job)) return { ok: false, error: 'job_locked' };
    const cur = (p.workers[pid] || {})[job] || 0;
    if (JOBS[job].max && n > JOBS[job].max * Math.max(1, countBuildOn(pid, JOBS[job].need))) return { ok: false, error: 'job_max' };
    const parcelW = workersOn(p, pid) - cur + n;
    const capW = parcelWorkerCap(p, pid);   // на участке работает не меньше людей, чем живёт в домах лорда на нём
    if (parcelW > capW) return { ok: false, error: 'parcel_workers', max: capW };
    const total = workersTotal(p) - cur + n;
    if (total > housing(p.id) + 0) return { ok: false, error: 'housing', max: housing(p.id) };
    p.workers[pid] = p.workers[pid] || {}; p.workers[pid][job] = n;
    if (!n) delete p.workers[pid][job];
    p.idle = Math.max(0, (p.free || 0) - workersTotal(p));
    return { ok: true };
  },
  recruit(p, d) {
    const k = String(d.unit || ''), u = UNITS[k], n = Math.max(1, Math.floor(Number(d.n) || 1));
    if (!u) return { ok: false, error: 'bad_unit' };
    if (p.era < u.era) return { ok: false, error: 'era', need: u.era };
    if (u.need && !countBuild(p.id, u.need)) return { ok: false, error: 'req', need: u.need };
    if (unitsTotal(p) + n > unitCap(p.id)) return { ok: false, error: 'unit_cap', max: unitCap(p.id) };
    const g = u.gold * n; if (p.gold < g) return { ok: false, error: 'no_gold', need: g };
    const cost = {}; for (const r in u.cost || {}) cost[r] = u.cost[r] * n;
    const lack = canPay(p, cost); if (lack) return { ok: false, error: 'no_res', res: lack };
    p.gold -= g; S.treasury.gold += g; pay(p, cost);
    p.units[k] = (p.units[k] || 0) + n;
    plog(p, `🛡️ Нанято: ${n} × ${u.name} за ${fmt(g)} G.`);
    return { ok: true };
  },
  disband(p, d) { const k = String(d.unit || ''), n = Math.max(1, Math.floor(Number(d.n) || 1)); if (!UNITS[k] || (p.units[k] || 0) < n) return { ok: false, error: 'no_units' }; p.units[k] -= n; return { ok: true }; },
  raid(p, d) { return raid(p, String(d.target || ''), d.units); },
  era(p) {
    const to = p.era + 1, e = ERAS[to]; if (!e) return { ok: false, error: 'max_era' };
    for (const r of e.req) if (!countBuild(p.id, r)) return { ok: false, error: 'req', need: r };
    if (e.oil && !myParcels(p.id).some((pid) => S.land[pid].oil)) return { ok: false, error: 'no_oil' };
    const c = crownPrice(e.ton), bad = chargeCrown(p, c); if (bad) return bad;
    p.era = to;
    plog(p, `📜 Грамота эпохи «${e.name}» получена ${paidTxt(p, c)}! Открыты новые постройки и войска.`);
    return { ok: true };
  },
  order(p, d) { return placeOrder(p, String(d.side || ''), String(d.res || ''), d.qty, d.price); },
  cancel(p, d) { return cancelOrder(p, String(d.id || '')); },
  npc(p, d) { return npcTrade(p, String(d.side || ''), String(d.res || ''), d.qty); },
  queue_join(p) {
    if (S.births.queue.includes(p.id)) return { ok: false, error: 'already' };
    S.births.queue.push(p.id); plog(p, `⏳ Вы в очереди нерождённых душ: место ${S.births.queue.length}.`); return { ok: true };
  },
  queue_leave(p) { S.births.queue = S.births.queue.filter((x) => x !== p.id); return { ok: true }; },
  cert_enter(p, d) {
    const c = S.births.certs.find((x) => x.id === d.id && x.holder === p.id && x.state === 'new'); if (!c) return { ok: false, error: 'not_found' };
    c.state = 'used'; p.citizen = true; p.bornAt = c.pid; plog(p, `🌅 Вы родились в поселении №${c.pid + 1}. Голым и с пустыми руками — удачи!`); return { ok: true, pid: c.pid };
  },
  cert_sell(p, d) {
    const c = S.births.certs.find((x) => x.id === d.id && x.holder === p.id && x.state === 'new'); if (!c) return { ok: false, error: 'not_found' };
    const price = Math.floor(Number(d.price)); if (!(price >= 1 && price <= 100000)) return { ok: false, error: 'bad_price' };
    c.state = 'sale'; c.price = price; plog(p, `🏷️ Грамота рождения выставлена за ${price} CROWN.`); return { ok: true };
  },
  cert_buy(p, d) {
    const c = S.births.certs.find((x) => x.id === d.id && x.state === 'sale'); if (!c) return { ok: false, error: 'not_found' };
    if (c.holder === p.id) return { ok: false, error: 'own' };
    if (p.crown < c.price) return { ok: false, error: 'no_crown', need: c.price };
    const seller = S.players[c.holder], lord = S.players[c.lord];
    p.crown -= c.price;
    const toSeller = Math.floor(c.price * 0.9), toLord = Math.floor(c.price * 0.05), burn = c.price - toSeller - toLord;
    if (seller) { seller.crown += toSeller; plog(seller, `💰 Грамота рождения продана за ${c.price} CROWN (вам ${toSeller}).`); }
    if (lord) { lord.crown += toLord; plog(lord, `👑 +${toLord} CROWN: продана грамота души, рождённой в вашем поселении.`); }
    S.treasury.burnedCrown += burn;
    c.holder = p.id; c.state = 'new'; c.until = now() + NL.CERT_HOURS * H;
    plog(p, `📜 Куплена грамота рождения за ${c.price} CROWN.`);
    return { ok: true };
  },
  contract_post(p, d) { // лорд нанимает живого игрока: эскроу сразу блокируется
    const wage = Math.floor(Number(d.wage)), hours = Math.floor(Number(d.hours));
    if (!(wage >= 1000 && wage <= 1_000_000) || !(hours >= 1 && hours <= 168)) return { ok: false, error: 'bad_terms' };
    const esc = wage * hours; if (p.gold < esc) return { ok: false, error: 'no_gold', need: esc };
    if (S.contracts.filter((c) => c.lord === p.id && (c.state === 'open' || c.state === 'active')).length >= 10) return { ok: false, error: 'too_many' };
    p.gold -= esc;
    S.contracts.push({ id: nid('k'), lord: p.id, wage, hours, escrow: esc, state: 'open', ts: now(), note: String(d.note || '').slice(0, 80) });
    plog(p, `📜 Вакансия: ${fmt(wage)} G/ч на ${hours} ч (заблокировано ${fmt(esc)} G).`); return { ok: true };
  },
  contract_accept(p, d) {
    const c = S.contracts.find((x) => x.id === d.id && x.state === 'open'); if (!c) return { ok: false, error: 'not_found' };
    if (c.lord === p.id) return { ok: false, error: 'own' };
    if (S.contracts.some((x) => x.state === 'active' && x.worker === p.id)) return { ok: false, error: 'busy' };
    c.state = 'active'; c.worker = p.id; c.start = now(); c.lastPay = now(); c.until = now() + c.hours * H;
    plog(p, `🤝 Вы наняты лордом ${S.players[c.lord]?.name}: ${fmt(c.wage)} G/ч. Всё, что сдаёте на склад, уходит ему.`);
    if (S.players[c.lord]) plog(S.players[c.lord], `🤝 ${p.name} принял вашу вакансию.`);
    return { ok: true };
  },
  contract_cancel(p, d) {
    const c = S.contracts.find((x) => x.id === d.id && (x.lord === p.id || x.worker === p.id) && (x.state === 'open' || x.state === 'active'));
    if (!c) return { ok: false, error: 'not_found' };
    tickContracts(now());
    if (c.state !== 'done') { c.state = 'done'; const lord = S.players[c.lord]; if (lord) { lord.gold += c.escrow; c.escrow = 0; } }
    return { ok: true };
  },
};
function countBuildOn(pid, kind) { return kind ? S.buildings.filter((b) => b.pid === pid && b.kind === kind && b.done).length : 1; }

// ═══════════════════════ ВЫДАЧА СОСТОЯНИЯ ═══════════════════════
function meView(p) {
  const t = now();
  const parcels = usableParcels(p).map((pid) => {
    const own = !!(S.land[pid] && S.land[pid].o === p.id), reg = PARCELS[pid].region;
    return {
      ...parcelView(pid), debt: own ? Math.round(S.land[pid].debt || 0) : 0, taxWeek: own ? Math.round(goldOfTon(S.land[pid].ton) * NL.TAX_WEEK * (S.land[pid].oil ? 2 : 1)) : 0,
      tenant: !own,   // поселенец: участок своего поместья на земле короля или другого лорда
      rent: (() => { const r = rentOf(p, pid); return r ? { pct: r.pct, to: r.to ? (S.players[r.to]?.name || 'Лорд') : null } : null; })(),
      th: thLvl(pid, p.id), transport: transportK(pid, p.id), workerCap: parcelWorkerCap(p, pid), maxB: TIERS[own ? S.land[pid].tier : 'hutor'].maxB,
      costs: Object.fromEntries(Object.keys(LEVELS).map((k) => [k, levelCost(k, 1, reg)])),
      builds: S.buildings.filter((b) => b.pid === pid && b.o === p.id).map((b) => {
        const defs = upDefs(b), lvl = b.lvl || 1, nx = defs && b.done ? defs[lvl + 1] : null, gate = nx && !b.up ? upgradeGate(p, b, lvl + 1) : null;
        return { id: b.id, kind: b.kind, done: !!b.done, prog: +(b.prog || 0).toFixed(2), manh: b.manh, virt: !!b.virt,
          ...(defs ? { lvl, lname: (defs[lvl] || {}).name || '', rate: (defs[lvl] || {}).rate || 0, house: (defs[lvl] || {}).house || 0,
            up: b.up ? { prog: +(b.up.prog || 0).toFixed(2), manh: b.up.manh, until: b.up.until || 0 } : null, fund: b.fund || null,
            next: nx ? { lvl: lvl + 1, name: nx.name, cost: nx.cost, rate: nx.rate || 0, house: nx.house || 0, lock: gate ? gate.error : null, need: gate ? gate.need : null } : null } : {}) };
      }),
      workers: p.workers[pid] || {},
      jobs: Object.keys(JOBS).filter((j) => j === 'build' || jobAllowed(p.id, pid, j)),
      yard: shipyardLvl(pid),
    };
  });
  const supNow = supK(supervisedFrac(p, t, t));
  const rates = zeroRes(); // выработка в час (оценка, без расхода сырья)
  for (const x of parcels) for (const j in x.workers) {
    if (j === 'build' || j === 'ship') continue; const job = JOBS[j], n = x.workers[j]; const parcel = PARCELS[x.id];
    let k = n * supNow; if (EXTRACT.has(j)) { k *= 0.8 + 0.1 * parcel.rich; if (job.resBonus) k *= job.resBonus[parcel.res] || (parcel.res2 && job.resBonus[parcel.res2] ? (job.resBonus[parcel.res2] + 1) / 2 : 1); }
    if (job.region) k *= transportK(x.id, p.id) * haulK(x.id);
    if (job.need === 'mine') k *= mineK(x.id);
    for (const r in job.out) rates[r] += job.out[r] * k;
    for (const r in job.inp || {}) rates[r] -= job.inp[r] * k;
  }
  // переработка: производство берёт сырьё со склада не быстрее своей мощности
  for (const b of S.buildings) {
    if (b.o !== p.id || !b.done || b.up || !PROD_OF[b.kind]) continue;
    const { raw, out } = REGIONS[PROD_OF[b.kind]], cap = prodRate(b);
    const q = (p.res[raw] || 0) > cap ? cap : Math.min(cap, Math.max(0, rates[raw]));   // запас есть — мощность полная; иначе столько, сколько приносят
    rates[raw] -= q; rates[out] += q;
  }
  for (const k in p.units) { const u = UNITS[k], n = p.units[k] || 0; for (const r in u.up) rates[r] -= u.up[r] * n; }
  const hired = Math.max(0, workersTotal(p) - Math.max(p.free || 0, housing(p.id)));
  let upGold = 0; for (const k in p.units) upGold += (UNITS[k].upGold || 0) * (p.units[k] || 0);
  return {
    id: p.id, name: p.name, gold: Math.floor(p.gold), crown: Math.floor(p.crown), res: Object.fromEntries(RES.map((r) => [r, Math.floor(p.res[r] || 0)])),
    rates: Object.fromEntries(RES.map((r) => [r, Math.round(rates[r])])), goldPerH: -Math.round(hired * NL.WAGE_NPC + upGold),
    units: p.units, unitCap: unitCap(p.id), era: p.era, pack: p.pack, voucher: p.voucher || null,
    housing: housing(p.id), workers: workersTotal(p), free: p.free || 0, hired,
    shieldUntil: p.shieldUntil > t ? p.shieldUntil : 0, newbieUntil: newbieShield(p, t) ? p.created + NL.NEWBIE_SHIELD_H * H : 0, faucetIn: Math.max(0, NL.FAUCET_CD_MS - (t - (p.faucetTs || 0))),
    dep: p.dep.hour === Math.floor(t / H) ? p.dep.got : {}, worth: Math.round(worth(p)),
    atk: power(p, 'atk'), def: Math.round(power(p, 'def') * defenseMult(p, false)), parcels, log: p.log.slice(0, 30),
    orders: S.market.orders.filter((o) => o.o === p.id),
    certs: S.births.certs.filter((c) => c.holder === p.id && (c.state === 'new' || c.state === 'sale')),
    queuePos: S.births.queue.indexOf(p.id) + 1,
    contracts: S.contracts.filter((c) => (c.lord === p.id || c.worker === p.id) && c.state !== 'done').map((c) => ({ ...c, lordName: S.players[c.lord]?.name, workerName: c.worker ? S.players[c.worker]?.name : null })),
    raidCd: Math.max(0, NL.RAID_CD_MS - (t - (p.raidTs || 0))),
    ships: p.ships, shipq: p.shipq.map((q) => ({ ...q, prog: +(q.prog || 0).toFixed(2) })), voyages: p.voyages,
    needCoast: !S.coast,   // сервер ещё не знает, какие участки у воды — клиент пришлёт список
    // платные удобства (Олег 07.10)
    domains: DOMAINS.filter((d) => domOwner(d.id) === p.id).map(domainView), rentGot: Math.round(p.rentGot || 0), rentPaid: Math.round(p.rentPaid || 0),
    tester: isTester(p), zbt: !isTester(p), supervised: supervisedFrac(p, t, t) > 0, supK: supK(supervisedFrac(p, t, t)),
    slots: buildSlots(p), slotsBusy: busyBuilds(p),
    perks: { stewardUntil: Math.max(0, perksOf(p).stewardUntil || 0) > t ? perksOf(p).stewardUntil : 0, guildUntil: (perksOf(p).guildUntil || 0) > t ? perksOf(p).guildUntil : 0,
      charter: !!perksOf(p).charter, slot3: !!perksOf(p).slot3, slot4: !!perksOf(p).slot4 },
    speed: Object.fromEntries(S.buildings.filter((b) => b.o === p.id && (!b.done || b.up)).map((b) => [b.id, speedPrice(b)])),
  };
}
function worldView(p) {
  const t = now();
  const lords = Object.values(S.players).map((x) => ({ id: x.id, name: x.name, worth: Math.round(worth(x)), era: x.era, parcels: myParcels(x.id).length,
    pow: Math.round(power(x, 'atk') + power(x, 'def')), shield: Math.max(x.shieldUntil > t ? x.shieldUntil : 0, newbieShield(x, t) ? x.created + NL.NEWBIE_SHIELD_H * H : 0) })).sort((a, b) => b.worth - a.worth).slice(0, 50);
  const tiers = {}; for (const k in TIERS) { let sold = 0; for (const pid in S.land) if (PARCELS[pid].tier === k) sold++; tiers[k] = { name: TIERS[k].name, total: TIER_TOTAL[k], sold, ton: +tierPriceTon(k).toFixed(3), crown: crownPrice(tierPriceTon(k)) }; }
  return {
    lords, tiers, camps: CAMPS.map((c) => ({ id: c.id, name: c.name, def: c.def, loot: c.loot, until: (S.camps[c.id] || {}).until > t ? S.camps[c.id].until : 0 })),
    raids: S.raids.slice(0, 25), treasury: { gold: Math.round(S.treasury.gold), burnedGold: Math.round(S.treasury.burnedGold), burnedCrown: Math.round(S.treasury.burnedCrown) },
    births: { total: S.births.total, queue: S.births.queue.length, perDay: (() => { let h = 0; for (const x of S.buildings) if (x.done && (x.kind === 'hut' || x.kind === 'stonehouse')) h++; return h ? +(NL.BIRTH_BASE_DAY + h * NL.BIRTH_HOUSE_DAY).toFixed(1) : 0; })() },
    certsForSale: S.births.certs.filter((c) => c.state === 'sale').map((c) => ({ id: c.id, price: c.price, pid: c.pid, seller: S.players[c.holder]?.name })),
    contracts: S.contracts.filter((c) => c.state === 'open').map((c) => ({ id: c.id, wage: c.wage, hours: c.hours, lordName: S.players[c.lord]?.name, note: c.note })),
    seaCamps: SEA_CAMPS.map((c) => ({ id: c.id, name: c.name, dist: c.dist, def: c.def, loot: c.loot, until: (S.camps[c.id] || {}).until > t ? S.camps[c.id].until : 0 })),
    domains: DOMAINS.map(domainView),
    oilVeins: S.oilVeins, season: { n: S.season.n, day: Math.floor((t - S.season.start) / (24 * H)) + 1, days: NL.SEASON_DAYS },
  };
}
const CATALOG = () => ({ cfg: { TON_GOLD: NL.TON_GOLD, TON_CROWN: NL.TON_CROWN, WAGE_NPC: NL.WAGE_NPC, MARKET_FEE: NL.MARKET_FEE, TAX_WEEK: NL.TAX_WEEK, SPEED_TON_PER_MANH: NL.SPEED_TON_PER_MANH, FAUCET_CD_MS: NL.FAUCET_CD_MS },
  res: RES, ref: REF_PRICE, tiers: TIERS, builds: BUILDS, jobs: Object.fromEntries(Object.entries(JOBS).map(([k, j]) => [k, { name: j.name, need: j.need, res: j.res, out: j.out, inp: j.inp }])),
  units: UNITS, eras: ERAS, packs: PACKS, shipyard: SHIPYARD, mine: MINE, ships: SHIPS,
  sea: { minPerDist: VOYAGE_MIN_PER_DIST, tradeK: SEA_TRADE_K, tradeDist: SEA_TRADE_DIST, queueMax: SHIP_QUEUE_MAX },
  perks: Object.fromEntries(Object.entries(PERKS).map(([k, d]) => [k, { name: d.name, hint: d.hint, need: d.need || null,
    crown: d.ton ? crownPrice(d.ton) : 0, day: d.day ? crownPrice(d.day) : 0, month: d.month ? crownPrice(d.month) : 0 }])),
  sup: { off: SUP_OFF, on: SUP_ON }, slotsBase: BUILD_SLOTS,
  conts: CONT_NAME, tax: { king: KING_TAX, min: TAX_MIN, max: TAX_MAX },
  regions: REGIONS, levels: LEVELS, core: CORE, haul: { perH: HAUL_PER_H, cart: CART_K, rail: RAIL_K }, th6Crown: TOWNHALL6_CROWN });

// ── постройки в 3D (Олег 05.10): общий список для мира — клиент ставит их на гектаре моделями из «Моделей» ──
// Запись: [id, участок, вид, готово 0/1, уровень, место на участке, владелец]. Место (slot) закрепляется за постройкой,
// чтобы после сноса соседней остальные не «переезжали». Версия — хэш списка: клиент шлёт свою и получает список только при изменении.
const NO_MODEL = new Set(['railway', 'walls']);
let bldView = null, bldViewT = 0;
function buildsPublic() {
  const t = now();
  if (bldView && t - bldViewT < 2000 && t >= bldViewT) return bldView;
  const used = {}; let ch = false;
  for (const b of S.buildings) if (b.slot != null) (used[b.pid] || (used[b.pid] = new Set())).add(b.slot);
  for (const b of S.buildings) {
    if (b.slot != null || NO_MODEL.has(b.kind) || b.virt) continue;   // virt — постройку уже показывает поместье
    const u = used[b.pid] || (used[b.pid] = new Set()); let n = 0; while (u.has(n)) n++;
    b.slot = n; u.add(n); ch = true;
  }
  if (ch) save();
  // 8-е поле — только у верфи: сколько лодок хозяина стоит у причала (Олег 06.10; в 3D рисуем не больше трёх).
  const nlb = S.buildings.filter((b) => b.slot != null && !b.virt).map((b) => { const r = [b.id, b.pid, b.kind, b.done ? 1 : 0, b.lvl || 1, b.slot, b.o]; if (b.kind === 'shipyard') { const sh = S.players[b.o]?.ships; r.push(Math.min(3, Math.max(0, Math.floor(sh?.boat || 0))), Math.min(2, Math.max(0, Math.floor(sh?.longboat || 0))), Math.min(1, Math.max(0, Math.floor(sh?.cog || 0))), Math.min(1, Math.max(0, Math.floor(sh?.carrack || 0))), Math.min(1, Math.max(0, Math.floor(sh?.caravel || 0)))); }
    // 13-е поле — до какого времени (сек) идёт улучшение (0 — не идёт); 14-е — сколько ещё внести до следующего уровня (треугольник у постройки).
    const defs = upDefs(b), nx = defs && b.done && !b.up ? defs[(b.lvl || 1) + 1] : null;
    if (b.up || nx) {
      while (r.length < 12) r.push(0);
      r.push(b.up ? Math.round((b.up.until || now() + UPGRADE_MS) / 1000) : 0);
      if (nx && (!nx.tier || TIER_RANK[tierOf(b.pid)] >= TIER_RANK[nx.tier])) { const need = {}; for (const k in nx.cost) need[k] = Math.max(0, nx.cost[k] - ((b.fund || {})[k] || 0)); r.push(need); }
    }
    return r; });
  const str = JSON.stringify(nlb); let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  bldView = { nlb, nlV: h.toString(36) + '.' + nlb.length }; bldViewT = t;
  return bldView;
}
/** Дрон 08.10 (14): квадрат лорда ставится только на продаваемых землях (владение без королевского месторождения). */
export function nlSquareOk(pid) { const p = PARCELS[pid], dm = p && p.dom >= 0 ? NL_GEO.domains[p.dom] : null; return !!dm && !dm.dep; }
export function nlBuilds(ver) { const v = buildsPublic(); return String(ver) === v.nlV ? {} : v; }

// ── поместье (Дрон 04.10) → экономика (Олег 07.10) ──
// Клиент сообщает, где стоит Ратуша его поместья и есть ли добыча и склад. Участок поместья становится «домом»
// игрока: там он строит как поселенец, даже если земля не его. Ратуша и добыча поместья уже стоят в мире,
// поэтому в экономике они появляются сами, первого уровня и бесплатно, и второй раз моделью не рисуются (virt).
function syncHome(p, e) {
  if (!e || typeof e !== 'object') { if (p.home) { p.home = null; save(); } return; }
  const pid = Math.floor(Number(e.pid)); if (!(pid >= 0 && pid < LAND_N) || isIsle(pid)) return;
  const prod = { mine: 'mine', saw: 'lumber', mill: 'mill' }[String(e.prod || '')] || null;
  const h = { pid, hall: !!e.hall, prod, wh: !!e.wh };
  if (JSON.stringify(h) !== JSON.stringify(p.home || null)) { p.home = h; save(); }
  const grant = (kind) => {
    const b = S.buildings.find((x) => x.o === p.id && x.pid === pid && x.kind === kind);
    if (b) { if (!b.virt) { b.virt = true; bldViewT = 0; save(); } return; }
    S.buildings.push({ id: nid('b'), o: p.id, pid, kind, manh: 0, prog: 0, done: true, lvl: 1, virt: true, ts: now(), doneTs: now() });
    plog(p, `🏛️ ${BUILDS[kind].name} вашего поместья на участке №${pid + 1} учтена в экономике: 1 уровень, улучшается в разделе «Стройка».`);
    bldViewT = 0; save();
  };
  if (h.hall) grant('townhall');
  if (h.hall && h.prod) grant(h.prod);
}

// ═══════════════════════ HTTP ═══════════════════════
const rate = new Map();
function limited(id) { const t = now(); const r = rate.get(id) || { t, n: 0 }; if (t - r.t > 1000 || t < r.t) { r.t = t; r.n = 0; } r.n++; rate.set(id, r); return r.n > 12; }
function tgName(initData) { try { const u = JSON.parse(new URLSearchParams(String(initData || '')).get('user') || '{}'); return String(u.username || u.first_name || 'Лорд').slice(0, 24); } catch (_) { return 'Лорд'; } }

export function nlInit(c) {
  ctx = c; FILE = c.dataDir + '/new-lands.json';
  load();
  // Перенос уже купленных гектаров (старый бесплатный тест) в Новые Земли — бесплатно, без долга.
  try {
    const old = c.getLand() || {};
    for (const k in old) {
      const pid = Number(k); if (S.land[pid] || !PARCELS[pid] || isIsle(pid)) continue;
      const o = String(old[k].o); player(o, old[k].n);
      S.land[pid] = { o, tier: PARCELS[pid].tier, ton: tierPriceTon(PARCELS[pid].tier), ts: old[k].ts || now(), debt: 0, overdueSince: 0, oil: false, migrated: true };
    }
  } catch (_) {}
  // Края теперь идут по материкам (07.10): производство, построенное по старому ресурсу гектара, становится
  // производством своего края с тем же уровнем, а носильщики переходят на сырьё края. Делается один раз.
  if (!S.geoV) {
    for (const b of S.buildings) {
      const parcel = PARCELS[b.pid]; if (!parcel || !PROD_OF[b.kind] || PROD_OF[b.kind] === parcel.region) continue;
      const to = REGIONS[parcel.region].prod;
      if (S.buildings.some((x) => x !== b && x.pid === b.pid && x.o === b.o && x.kind === to)) continue;
      const pl = S.players[b.o]; if (pl) plog(pl, `🗺️ Участок №${b.pid + 1} теперь в крае «${REGIONS[parcel.region].name}»: ${BUILDS[b.kind].name} стала постройкой «${BUILDS[to].name}» того же уровня.`);
      b.kind = to;
    }
    for (const id in S.players) {
      const w = S.players[id].workers || {};
      for (const pidS in w) {
        const parcel = PARCELS[Number(pidS)]; if (!parcel) continue; const mine = REGIONS[parcel.region].job;
        for (const j of ['wood', 'farm', 'iron']) if (j !== mine && w[pidS][j] > 0) { w[pidS][mine] = (w[pidS][mine] || 0) + w[pidS][j]; delete w[pidS][j]; }
      }
    }
    S.geoV = 1; save();
  }
  // Гектары как отдельная земля отменены (Олег 07.10): кто купил гектар до владений, получает всё владение, где он лежит.
  if (S.geoV < 2) {
    for (const k of Object.keys(S.land)) {
      const pid = Number(k), l = S.land[k], parcel = PARCELS[pid]; if (!parcel || l.dom != null || parcel.dom < 0) continue;
      const dm = DOMAINS[parcel.dom]; if (dm.dep || S.domains[dm.id]) continue;
      S.domains[dm.id] = { o: l.o, ts: now(), tax: TAX_DEF, price: 0, granted: true };
      for (const q of dm.pids) { if (!S.land[q]) S.land[q] = { o: l.o, tier: PARCELS[q].tier, ton: 0, ts: now(), debt: 0, overdueSince: 0, oil: false, dom: dm.id }; try { syncLandToWorld(q); } catch (_) {} }
      const pl = S.players[l.o]; if (pl) plog(pl, '🏰 Гектары отменены: вместо участка №' + (pid + 1) + ' вам передано всё владение «' + dm.name + '» (' + CONT_NAME[dm.region] + ').');
    }
    S.geoV = 2; save();
  }
  // Остров Нубов ничей (Олег 07.10): гектар острова снимается с владельца, его постройки переезжают в поместье
  // или на другую землю хозяина.
  if (S.geoV < 3) {
    for (const k of Object.keys(S.land)) {
      const pid = Number(k); if (!isIsle(pid)) continue;
      const o = S.land[k].o, pl = S.players[o];
      delete S.land[k];
      if (!pl) continue;
      const to = homePid(pl) >= 0 && !isIsle(homePid(pl)) ? homePid(pl) : (myParcels(o)[0] ?? -1);
      if (to >= 0) {
        const used = new Set(S.buildings.filter((b) => b.pid === to && b.slot != null).map((b) => b.slot));
        for (const b of S.buildings) if (b.pid === pid && b.o === o) { b.pid = to; if (b.slot != null) { if (used.has(b.slot)) delete b.slot; else used.add(b.slot); } }
        if (pl.workers && pl.workers[pid]) { if (!pl.workers[to]) pl.workers[to] = pl.workers[pid]; delete pl.workers[pid]; }
      }
      plog(pl, '🏝 Остров Нубов теперь ничья земля: участок №' + (pid + 1) + ' больше не ваш' + (to >= 0 ? ', постройки с него перенесены на участок №' + (to + 1) + '.' : '.'));
    }
    for (const id in S.players) { const pl = S.players[id]; if (pl.home && isIsle(pl.home.pid)) pl.home = null; }
    S.geoV = 3; save();
  }
  try { const old = c.getLand() || {}; for (const k in old) if (isIsle(Number(k))) c.setLandOwner(Number(k), null); } catch (_) {}
  setInterval(() => { try { tick(); } catch (e) { console.error('[nl] tick', e && e.stack); } }, NL.TICK_MS);
  setInterval(flush, 5000);
  process.on('SIGTERM', () => { try { flush(); } catch (_) {} });
  console.log(`[nl] Новые Земли: ${Object.keys(S.players).length} лордов, ${Object.keys(S.land).length} участков, ${S.buildings.length} построек`);
}

export function nlHttp(req, res) {
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  let body = '', dead = false;
  req.on('data', (ch) => { body += ch; if (body.length > 20000) { dead = true; try { req.destroy(); } catch (_) {} } });
  req.on('end', () => {
    if (dead) return;
    let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
    const id = ctx.auth(d.initData);
    if (!id) return json(403, { ok: false, error: 'auth' });
    if (ctx.isAllowed && !ctx.isAllowed(id)) return json(403, { ok: false, error: 'closed' });   // ЗБТ: только разработчики и игроки из списка
    if (limited(id)) return json(429, { ok: false, error: 'rate' });
    const p = player(id, tgName(d.initData));
    tickPlayer(p, now());
    p.seenTs = now();   // лорд в игре: клиент отмечается раз в минуту (/nl/ping) и при любом действии
    if (d.est !== undefined) { try { syncHome(p, d.est); } catch (e) { console.error('[nl] home', e && e.message); } }
    const path = (req.url || '').split('?')[0];
    try {
      if (path === '/nl/ping') return json(200, { ok: true });
      if (path === '/nl/me') return json(200, { ok: true, me: meView(p), ...(d.cat ? { cat: CATALOG() } : {}), ...(d.world ? { world: worldView(p) } : {}) });
      if (path === '/nl/world') return json(200, { ok: true, world: worldView(p) });
      if (path === '/nl/market') return json(200, { ok: true, book: bookView(String(d.res || 'wood')) });
      if (path === '/nl/parcels') return json(200, { ok: true, parcels: PARCELS.map((x) => { const l = S.land[x.id]; return [x.tier[0], l ? l.o : 0, l && l.oil ? 1 : 0]; }), tiers: worldView(p).tiers });
      if (path === '/nl/parcel') { const pid = Math.floor(Number(d.pid)); if (!(pid >= 0 && pid < LAND_N)) return json(400, { ok: false, error: 'bad_parcel' }); return json(200, { ok: true, parcel: { ...parcelView(pid), builds: S.buildings.filter((b) => b.pid === pid && b.done).map((b) => b.kind) } }); }
      if (path === '/nl/act') {
        const op = OPS[String(d.op || '')]; if (!op) return json(400, { ok: false, error: 'bad_op' });
        const r = op(p, d) || { ok: false };
        if (r.ok) { save(); bldViewT = 0; }
        console.log(`[nl] ${id} ${d.op} -> ${r.ok ? 'ok' : r.error}`);
        return json(200, { ...r, me: meView(p) });
      }
      return json(404, { ok: false, error: 'not_found' });
    } catch (e) { console.error('[nl] http', e && e.stack); return json(500, { ok: false, error: 'server' }); }
  });
}

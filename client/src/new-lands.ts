// «Новые Земли» — панель экономики открытого мира (СТЕЙДЖ, Олег 03.10.2026).
// Всё авторитетно на сервере (mp-server/new-lands.mjs, /mps/nl/*, подпись Telegram initData).
// Панель — обычный DOM поверх мира: 3D не нагружает, опрос сервера идёт только пока панель открыта.
// Деньги тестовые (Gold и CROWN стейджа), реальные балансы не затрагиваются.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { SCROLL_IMG, scrollIco } from './scroll-icon';
import { buildIco, shipIco, unitIco } from './build-thumb';
import { LAND_GEO } from './environment/land-geo';
import { hydraDevInfo, setHydraDev } from './kingdom-world';
type Res = Record<string, number>;
interface Build {
  id: string; kind: string; done: boolean; prog: number; manh: number; lvl?: number; up?: { prog: number; manh: number } | null;
  // уровни (Олег 07.10): название уровня, что он даёт, следующий уровень с ценой и причиной блокировки; virt — постройка поместья
  lname?: string; rate?: number; house?: number; virt?: boolean;
  next?: { lvl: number; name: string; cost: Res; rate: number; house: number; lock: string | null; need: number | null } | null;
}
/** Владение: несколько соседних гектаров одного материка, продаётся целиком (Олег 07.10). */
export interface Dom { id: number; name: string; region: string; regionName: string; dep?: boolean; haul?: number; tier: number; tierName: string; n: number; coast: boolean; price: number; free: number; owner: string | null; ownerName: string | null; tax: number; settlers: number }
interface MyParcel {
  id: number; res: string; res2: string | null; rich: number; tier: string; tierName: string; ton: number; crown: number;
  owner: string | null; ownerName: string | null; oil: boolean; debtDays: number; debt: number; taxWeek: number;
  builds: Build[]; workers: Record<string, number>; jobs: string[]; coast?: boolean; yard?: number;
  // регион и поселенец (Олег 07.10)
  region?: string; regionName?: string; cont?: string; contName?: string; domain?: Dom | null; rent?: { pct: number; to: string | null } | null; tenant?: boolean; th?: number; transport?: number; workerCap?: number; maxB?: number; costs?: Record<string, Res>;
}
interface Me {
  id: string; name: string; gold: number; crown: number; res: Res; rates: Res; goldPerH: number; units: Res; unitCap: number; era: number;
  pack: string | null; voucher: { tier: string; builds: string[] } | null; housing: number; workers: number; free: number; hired: number;
  shieldUntil: number; newbieUntil: number; faucetIn: number; dep: Res; worth: number; atk: number; def: number; parcels: MyParcel[];
  log: { t: number; text: string }[]; orders: any[]; certs: any[]; queuePos: number; contracts: any[]; raidCd: number;
  ships: Res; shipq: { id: string; pid: number; type: string; manh: number; prog: number }[]; voyages: any[]; needCoast?: boolean;
  // платные удобства (Олег 07.10)
  domains?: Dom[]; rentGot?: number; rentPaid?: number;
  tester?: boolean; zbt?: boolean; supervised?: boolean; supK?: number; slots?: number; slotsBusy?: number; speed?: Record<string, number>;
  perks?: { stewardUntil: number; guildUntil: number; charter: boolean; slot3: boolean; slot4: boolean };
}
interface Cat { cfg: any; res: string[]; ref: Res; tiers: any; builds: any; jobs: any; units: any; eras: any; packs: any; shipyard: any; ships: any; sea: any; mine?: any; perks?: any; sup?: { off: number; on: number }; slotsBase?: number; regions?: Record<string, { name: string; raw: string; out: string; prod: string; job: string }>; levels?: any; haul?: { perH: number; cart: number; rail: number } }
interface Deps {
  root: HTMLElement;                                  // куда вешать панель (#kg-ov)
  mpBase: () => string;                               // https://host/mps
  currentParcel: () => { id: number; ocean: boolean } | null;
  takeBackpack: () => Res;                            // забрать wood/stone/food/ore/fur из рюкзака героя (обнуляет)
  returnBackpack: (r: Res) => void;                   // вернуть то, что склад не принял (потолок в час)
  backpack: () => Res;
  coastParcels: () => number[];                       // номера участков у воды (геометрию берега знает только клиент)
  /** Поместье игрока (Ратуша в мире): на каком оно участке, есть ли добыча и склад. null — поместья нет. */
  estate?: () => { pid: number; hall: boolean; prod: string | null; wh: boolean } | null;
  /** Дрон 08.10: работники лорда в мире и их задачи (вкладка «Люди»). */
  workers?: () => { n: number; max: number; cost: number; gold: number; hall: boolean; sq: boolean; full: boolean; dep: { name: string; icon: string; dist: number } | null; prod: { name: string; raw: string; mat: string; matName: string } | null; jobs: (string | null)[]; status: string[]; tier: string[]; night: boolean; left: number; stock: number; pin: number; pout: number; mat: number; cap: number } | null;
  workerJob?: (i: number, job: string | null) => string;
  workerHire?: () => string;
  onLand: (land: Record<string, { o: string; n: string }>) => void;
  toast: (msg: string, good?: boolean) => void;
}

const RES_UI: Record<string, [string, string]> = {
  logs: ['🌲', 'Брёвна'], grain: ['🌾', 'Зерно'], ore: ['⛏️', 'Руда'],
  wood: ['🪵', 'Дерево'], stone: ['🪨', 'Камень'], food: ['🍖', 'Еда'], iron: ['⛓️', 'Железо'], fur: ['🦊', 'Пушнина'],
  coal: ['⚫', 'Уголь'], saltpeter: ['🧂', 'Селитра'], sulfur: ['🟡', 'Сера'], powder: ['💥', 'Порох'], steel: ['🔩', 'Сталь'],
  oil: ['🛢️', 'Нефть'], mazut: ['🟤', 'Мазут'], kerosene: ['🔥', 'Керосин'], gasoline: ['⛽', 'Бензин'],
};
const UNIT_ICON: Record<string, string> = { militia: '🗡️', archer: '🏹', knight: '🐎', musketeer: '🔫', cannon: '💣', steamram: '🚂', armoredcar: '🚙' };
const uIco = (k: string): string => unitIco(k, UNIT_ICON[k] || '');
const BUILD_ICON: Record<string, string> = {
  townhall: '🏛️', mill: '🌬️', hut: '🛖', stonehouse: '🏠', farm: '🌾', granary: '🏚️', lumber: '🪚', barn: '🐄', fort: '🏯', castle2: '🏰', citadel: '👑', walls: '🧱', mine: '⛏️',
  shipyard: '⚓', powdermill: '💥', foundry: '🔥', bastion: '🛡️', boiler: '♨️', steamsaw: '⚙️', steamhammer: '🔨', railway: '🛤️', oilpump: '🛢️', refinery: '🏭',
};
const ERR: Record<string, string> = {
  auth: 'Откройте игру через Telegram-бота — нужна подпись Telegram.', zbt_closed: 'В закрытом тесте это недоступно: землю берут в аренду, ресурсы добывают сами.', closed: 'Закрытый тест: доступ только по списку.', rate: 'Слишком часто, секунду…', no_gold: 'Не хватает Gold.', no_crown: 'Не хватает CROWN.',
  no_res: 'Не хватает ресурсов.', taken: 'Участок уже занят.', ocean: 'Это океан — не продаётся.', tier: 'Нужна земля выше рангом.', era: 'Нужна другая эпоха.',
  req: 'Сначала нужна другая постройка на этом участке.', no_oil: 'Нужна нефтяная жила на участке.', parcel_full: 'На участке нет места.',
  already: 'Уже построено (лимит на участке).', not_yours: 'Это не ваш участок.', housing: 'Не хватает жилья: стройте срубы и дома.',
  parcel_workers: 'На этом участке больше работников не поместится.', job_locked: 'Эта работа здесь недоступна.', job_max: 'Лимит работников на эту постройку.',
  unit_cap: 'Предел армии: стройте форт/замок.', cooldown: 'Подождите немного.', shield: 'У цели купол.', newbie: 'Цель — новичок под защитой.',
  bully: 'Нельзя нападать на того, кто вдвое слабее.', camp_empty: 'Лагерь разграблен, вернутся через час.', no_units: 'Выберите войска.',
  pack_taken: 'Пакет уже получен.', npc_cap: 'Казна сегодня больше не выкупает.', treasury_empty: 'В казне нет Gold.', bad_qty: 'Неверное количество.',
  too_many_orders: 'Слишком много заявок.', max_era: 'Это последняя эпоха.', busy: 'У вас уже есть работа.', own: 'Это ваше.', bad_terms: 'Неверные условия.',
  royal: 'Это королевское месторождение: оно общее и не продаётся.', isle: 'Остров Нубов ничей: земля здесь не продаётся.', domain_only: 'Земля продаётся целыми владениями: раздел «Земля».', bad_domain: 'Нет такого владения.', bad_tax: 'Оброк ставится от 1 до 50%.',
  net: 'Нет связи с сервером.', bad_parcel: 'Встаньте на участок суши.',
  no_coast: 'Судоверфь строится только на участке у воды.', max_level: 'Это максимальный уровень.', yard_level: 'Нужна верфь выше уровнем.',
  queue_full: 'Стапели заняты: очередь верфи полна.', no_ships: 'Выберите корабли (свободные, не в плавании).', too_far: 'Этим кораблям туда не дойти: мала дальность.',
  region: 'На этой земле такое производство не ставят.', need_townhall: 'Сначала улучшите ратушу.', need_crown_hold: 'Для этого уровня нужно держать CROWN.',
  estate_build: 'Это постройка вашего поместья: она стоит в мире, из панели её не снести.',
  slots: 'Все очереди стройки заняты: дождитесь окончания или откройте ещё одну в разделе «Удобства».',
  need_charter: 'Нужна торговая грамота: раздел «Удобства».', req_perk: 'Сначала нужно другое удобство.', bad_perk: 'Нет такого удобства.',
  no_seats: 'На кораблях не хватает мест для отряда.', no_cargo: 'Груз не помещается в трюмы.', bad_ship: 'Нет такого корабля.',
};
const SHIP_ICON: Record<string, string> = { boat: '🛶', longboat: '🚣', cog: '⛵', carrack: '🚢', caravel: '🏴‍☠️' };
// Олег 07.10: вместо эмодзи — мини-рендеры самих моделей (где модель есть)
const bIco = (k: string, lvl?: number): string => buildIco(k, BUILD_ICON[k] || '', lvl);
const sIco = (k: string): string => shipIco(k, SHIP_ICON[k] || '⛵');
const fmt = (n: number): string => Math.round(n).toLocaleString('ru-RU');
const big = (n: number): string => (n >= 1e9 ? `${+(n / 1e9).toFixed(2)} млрд` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)} млн` : fmt(n));
const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const ri = (r: string): string => (RES_UI[r] ?? ['•', r])[0];
const rn = (r: string): string => (RES_UI[r] ?? ['', r])[1];
const left = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} ч ${m} мин` : m ? `${m} мин ${s % 60} с` : `${s} с`; };
const initData = (): string => { try { return String((window as any).Telegram?.WebApp?.initData || ''); } catch { return ''; } };

// Олег 13.10 (12): значки вкладок — золотые рельефы «Ампир» вместо эмодзи.
const EI = (k: string): string => `<img class="nl-ei" src="assets/icons/empire/${k}.webp" alt="" draggable="false">`;
const TABS: [string, string][] = [['home', EI('home') + 'Обзор'], ['land', EI('land') + 'Земля'], ['build', EI('build') + 'Стройка'], ['people', EI('people') + 'Люди'], ['market', EI('market') + 'Рынок'],
  ['army', EI('army') + 'Армия'], ['fleet', EI('fleet') + 'Флот'], ['era', EI('era') + 'Эпохи'], ['perks', EI('perks') + 'Удобства'], ['log', EI('log') + 'Журнал']];

// Веер разделов (Олег 07.10: «не с одной кнопки-короны, разложи по разным кнопочкам»).
// Тап по короне раскрывает кнопки дугой вокруг неё, каждая открывает свой раздел панели.
// Порядок = важность: ближний ряд занимают первые в списке.
const FAN: [string, string, string][] = [
  ['build', '🏗️', 'Стройка'], ['people', '👷', 'Люди'], ['home', '🏛️', 'Склад'], ['land', '🗺️', 'Земля'], ['market', '⚖️', 'Рынок'],
  ['army', '⚔️', 'Армия'], ['fleet', '⚓', 'Флот'], ['era', SCROLL_IMG, 'Эпохи'], ['perks', '💎', 'Удобства'], ['log', '📖', 'Журнал'],
];
// Олег 13.10: «зачем так много кнопок игрокам» — кнопки открываются по мере развития, открытое остаётся открытым.
const GATE_KEY = 'surv:kw-unlock-v1';
const GATE_KEYS = ['nl:build', 'nl:people', 'nl:home', 'nl:land', 'nl:log', 'nl:market', 'nl:era', 'nl:perks', 'nl:army', 'nl:fleet', 'kg-daynight'];
const DOCK_MAX = 6;              // кнопок на экране, включая «Ещё»
const DOCK_ON = false;          // Олег 07.10 (2): «сверни все иконки как раньше в одну кнопку с Короной» — ряд кнопок выключен, разделы снова в веере короны
const FAN_R0 = 96;              // радиус ближнего ряда, px
const FAN_STEP = 72;            // шаг между рядами
const FAN_GAP = 62;             // место под одну кнопку на дуге
const FAN_EDGE = 130;           // ближе этого к краю экрана — считаем, что корона «у края»

export class NewLands {
  private el: HTMLDivElement;
  private fan: HTMLDivElement;
  private pingTimer = 0;
  private closeT = 0;
  private body!: HTMLDivElement;
  private me: Me | null = null;
  private cat: Cat | null = null;
  private world: any = null;
  private tab = 'home';
  private sel = -1;              // выбранный свой участок (стройка/люди)
  private selDom = -1;           // раскрытое владение в списке раздела «Земля»
  private dock!: HTMLDivElement; // постоянные кнопки разделов на экране игры
  private here: any = null;      // участок под ногами (с сервера)
  private mres = 'wood';
  private book: any = null;
  private raidTarget: string | null = null;
  private timer = 0;
  private busy = false;
  private lastWorld = 0;
  private coastSent = false;
  private seaTarget: string | null = null;   // выбранная морская цель или 'trade'
  private gate: { on: boolean; hall: boolean; free: boolean } | null = null;
  private gateOpen: Set<string> | null = null;
  private gateSig = '';

  constructor(private d: Deps) {
    injectStyle();
    this.el = document.createElement('div');
    this.el.id = 'nl-root';
    this.el.innerHTML = `<div class="nl-card">
      <div class="nl-head"><b>👑 Новые Земли</b><span class="nl-bal" id="nl-bal"></span><button class="nl-x" type="button">✕</button></div>
      <div class="nl-tabs">${TABS.map(([k, n]) => `<button type="button" data-t="${k}">${n}</button>`).join('')}</div>
      <div class="nl-body"></div>
      <div class="nl-foot">Тестовая экономика стейджа: Gold и CROWN ненастоящие.</div></div>`;
    this.body = this.el.querySelector('.nl-body') as HTMLDivElement;
    // Панель перехватывает касания — мир под ней не крутится.
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel', 'keydown']) this.el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'wheel' } as any);
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) this.close(); });
    this.el.querySelector('.nl-x')!.addEventListener('click', () => this.close());
    this.el.querySelectorAll<HTMLButtonElement>('.nl-tabs button').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.t || 'home')));
    this.body.addEventListener('click', (e) => this.onClick(e));
    d.root.appendChild(this.el);

    this.fan = document.createElement('div');
    this.fan.id = 'nl-fan';
    this.fan.innerHTML = FAN.map(([k, icon, name], i) =>
      `<button type="button" class="nl-fan-b" data-t="${k}" style="--i:${i}"><span class="nl-fan-i">${icon}</span><span class="nl-fan-n">${name}</span></button>`).join('');
    // «Лорд в игре»: раз в минуту отмечаемся на сервере, пока вкладка видима, — при лорде жители работают втрое быстрее.
    const ping = (): void => { if (!document.hidden && initData()) void this.post('/nl/ping').catch(() => { /* нет связи — не страшно */ }); };
    ping(); this.pingTimer = window.setInterval(ping, 60_000);
    for (const ev of ['pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel']) this.fan.addEventListener(ev, (e) => e.stopPropagation(), { passive: true } as any);
    this.fan.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.nl-fan-b');
      this.closeFan();
      if (b) { e.preventDefault(); this.open(b.dataset.t || 'home'); }
    });
    d.root.appendChild(this.fan);

    // Постоянные кнопки разделов: главные видны на экране всегда, остальные раскрывает «Ещё».
    this.dock = document.createElement('div');
    this.dock.id = 'nl-dock';
    for (const ev of ['pointermove', 'pointerup', 'touchstart', 'touchmove']) this.dock.addEventListener(ev, (e) => e.stopPropagation(), { passive: true } as any);
    this.dock.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.nl-dock-b');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.dataset.t === 'more') this.toggleFan(b); else { this.closeFan(); this.open(b.dataset.t || 'home'); }
    });
    d.root.appendChild(this.dock);
    this.layoutDock();
    window.addEventListener('resize', this.onResize);
    window.setTimeout(() => { void this.preload(); }, 3000);   // владения нужны карте мира ещё до открытия панели
  }

  private onResize = (): void => this.layoutDock();
  /** Тихо подгрузить мир (владения и лорды) — без сообщений об ошибке, если связи нет. */
  private async preload(): Promise<void> {
    if (this.world || !initData()) return;
    try { const r = await this.post('/nl/me', { cat: this.cat ? 0 : 1, world: 1 }); if (r.ok) { this.me = r.me; if (r.cat) this.cat = r.cat; if (r.world) { this.world = r.world; this.lastWorld = Date.now(); } this.applyGate(); } } catch { /* */ }
  }
  /** Сколько кнопок помещается между компасом и кнопкой выстрела, столько и показываем; остальные — в «Ещё». */
  private layoutDock(): void {
    if (!DOCK_ON) { this.dock.innerHTML = ''; return; }
    const W = window.innerWidth, H = window.innerHeight;
    const top = 232, bottom = H - 222, step = 60;
    const fit = Math.max(2, Math.min(DOCK_MAX, Math.floor((bottom - top) / step) + 1));
    const main = FAN.slice(0, fit - 1);
    this.dock.innerHTML = [...main, ['more', '⋯', 'Ещё'] as [string, string, string]].map(([k, icon, name], i) =>
      `<button type="button" class="nl-dock-b${k === 'more' ? ' more' : ''}" data-t="${k}" style="--i:${i}"><span class="nl-fan-i">${icon}</span><span class="nl-fan-n">${name}</span></button>`).join('');
    // дуга: центр окружности далеко справа за экраном, поэтому середина ряда выступает влево сильнее краёв
    const mid = (top + Math.min(bottom, top + (fit - 1) * step)) / 2, RAD = 300;
    this.dock.querySelectorAll<HTMLButtonElement>('.nl-dock-b').forEach((b, i) => {
      const y = mid + (i - (fit - 1) / 2) * step, dy = y - mid;
      const x = W - 38 - (Math.sqrt(RAD * RAD - dy * dy) - Math.sqrt(RAD * RAD - Math.pow((fit - 1) / 2 * step, 2)));
      b.style.left = `${x}px`; b.style.top = `${y}px`;
    });
    const inDock = new Set(main.map((x) => x[0]));
    this.fan.querySelectorAll<HTMLButtonElement>('.nl-fan-b').forEach((b) => b.classList.toggle('in-dock', inDock.has(b.dataset.t || '')));
  }
  private lastPlace = '';
  /** Название места под ногами для плашки в мире: владение или материк. Пустая строка — место то же, что в прошлый раз. */
  placeName(pid: number): string {
    const dom = LAND_GEO.dom[pid] ?? -1, reg = LAND_GEO.region[pid] || '';
    const name = dom >= 0 ? `«${LAND_GEO.domains[dom]!.name}»` : reg === 'kagun' ? '☠️ Кагун' : reg === 'isle' ? 'Остров Нубов' : 'Ничья земля';
    if (name === this.lastPlace) return '';
    this.lastPlace = name;
    return name;
  }
  /** Владение для карты мира (подпись и карточка). */
  domainInfo(id: number): Dom | null { return (this.world?.domains || []).find((d: Dom) => d.id === id) || null; }
  domainsAll(): Dom[] { return this.world?.domains || []; }
  /** С карты мира: открыть раздел «Земля» на выбранном владении. */
  openDomain(id: number): void { this.selDom = id; this.open('land'); }

  /** Олег 12.10: в веер короны складываются и кнопки мира (карта, рюкзак, питомец…), не только разделы Новых Земель. */
  fanAdd(el: HTMLElement): void { this.fan.appendChild(el); }
  isFanOpen(): boolean { return this.fan.classList.contains('open'); }
  closeFan(): void {
    if (this.isFanOpen()) this.d.root.querySelectorAll('.kg-fb.kg-newb').forEach((b) => b.classList.remove('kg-newb'));
    this.fan.classList.remove('open'); this.d.root.classList.remove('kg-fan-on');
  }
  /** Олег 13.10: что уже открыто игроку. on=false (разработчик выключил) — видно всё. hall — стоит Ратуша, free — квесты Острова Нубов пройдены. */
  setGate(g: { on: boolean; hall: boolean; free: boolean }): void { this.gate = g; this.applyGate(); }
  private applyGate(): void {
    const g = this.gate; if (!g) return;
    const me = this.me, root = this.d.root;
    let had = true;
    if (!this.gateOpen) {
      this.gateOpen = new Set(); had = false;
      try { const v = JSON.parse(localStorage.getItem(GATE_KEY) || 'null'); if (Array.isArray(v)) { this.gateOpen = new Set(v.map(String)); had = true; } } catch { /* */ }
    }
    const open = this.gateOpen, n0 = open.size;
    const builds = new Set<string>(); let coast = false;
    for (const p of me?.parcels || []) { if (p.coast) coast = true; for (const b of p.builds || []) if (b.done) builds.add(b.kind); }
    const any = (o?: Res): boolean => Object.values(o || {}).some((v) => v > 0);
    const era2 = (me?.era || 1) > 1;
    const hall = g.hall || builds.has('townhall') || (me?.parcels.length || 0) > 0;
    const prod = era2 || [...builds].some((k) => k !== 'townhall' && k !== 'hut');
    const rule: Record<string, boolean> = {
      'nl:build': hall, 'nl:people': hall, 'nl:home': hall, 'nl:land': hall, 'nl:log': hall,
      'nl:market': prod, 'nl:era': prod, 'nl:perks': prod,
      'nl:army': era2 || any(me?.units) || builds.has('fort') || (prod && (me?.gold || 0) >= 20000),
      'nl:fleet': era2 || any(me?.ships) || builds.has('shipyard') || (prod && coast),
      'kg-daynight': g.free || hall,
    };
    const fresh: string[] = [];
    for (const k of GATE_KEYS) if (rule[k] && !open.has(k)) { open.add(k); fresh.push(k); }
    if (open.size !== n0 || !had) { try { localStorage.setItem(GATE_KEY, JSON.stringify([...open])); } catch { /* */ } }
    const sig = `${g.on ? 1 : 0}|${[...open].join(',')}`;
    if (sig === this.gateSig) return;
    this.gateSig = sig;
    for (const k of GATE_KEYS) {
      const lock = g.on && !open.has(k), isNew = g.on && had && fresh.includes(k);
      const els = k.startsWith('nl:') ? root.querySelectorAll(`.nl-fan-b[data-t="${k.slice(3)}"],.nl-tabs button[data-t="${k.slice(3)}"]`) : root.querySelectorAll('#' + k);
      els.forEach((b) => { b.classList.toggle('kg-lock', lock); if (isNew && !b.closest('.nl-tabs')) b.classList.add('kg-newb'); });
    }
    if (g.on && had && fresh.length) root.querySelector('#kg-nl-btn')?.classList.add('kg-newb');
  }
  private tabLocked(k: string): boolean { return !!this.gate?.on && GATE_KEYS.includes('nl:' + k) && !this.gateOpen?.has('nl:' + k); }
  /** Раскрыть или свернуть веер разделов вокруг кнопки-короны. */
  toggleFan(anchor: HTMLElement): void {
    if (this.isFanOpen()) { this.closeFan(); return; }
    this.close();
    anchor.classList.remove('kg-newb');
    const r = anchor.getBoundingClientRect(), ax = r.left + r.width / 2, ay = r.top + r.height / 2;
    const W = window.innerWidth, H = window.innerHeight;
    // Куда раскрывать: от ближних краёв экрана внутрь. В углу — четверть круга, у края — полукруг.
    const nx = ax < FAN_EDGE ? 1 : ax > W - FAN_EDGE ? -1 : 0, ny = ay < FAN_EDGE ? 1 : ay > H - FAN_EDGE ? -1 : 0;
    const mid = nx || ny ? Math.atan2(ny, nx) : Math.PI / 2;
    const spread = nx && ny ? Math.PI / 2 : nx || ny ? Math.PI * 0.9 : Math.PI * 2;
    // Ряды заполняются по очереди: в ряд входит столько кнопок, сколько помещается на дуге без наложения.
    const full = spread > Math.PI * 1.9;
    const btns = Array.from(this.fan.querySelectorAll<HTMLButtonElement>('button')).filter((x) => !x.classList.contains('in-dock') && !x.classList.contains('kg-lock') && x.style.display !== 'none');
    // Олег 12.10: в веере теперь и кнопки мира (их больше 20) — место на дуге занимаем, только если оно целиком на экране,
    // дальние ряды в углу дают короткие дуги вдоль длинной стороны экрана.
    let placed = 0;
    for (let row = 0; placed < btns.length && row < 14; row++) {
      const rad = FAN_R0 + row * FAN_STEP;
      const n = Math.max(1, Math.floor((rad * spread) / FAN_GAP));
      for (let k = 0; k < n && placed < btns.length; k++) {
        const a = mid + (full ? (k / n) * spread : ((k + 0.5) / n - 0.5) * spread);
        const x = ax + Math.cos(a) * rad, y = ay + Math.sin(a) * rad;
        if (x < 34 || x > W - 34 || y < 34 || y > H - 44) continue;
        const b = btns[placed]!;
        b.style.left = `${x}px`; b.style.top = `${y}px`;
        b.style.setProperty('--dx', `${ax - x}px`); b.style.setProperty('--dy', `${ay - y}px`);
        b.style.setProperty('--i', String(placed));
        placed++;
      }
    }
    for (; placed < btns.length; placed++) { const b = btns[placed]!; b.style.left = `${34 + (placed % 10) * 62}px`; b.style.top = '40px'; }
    this.fan.classList.add('open'); this.d.root.classList.add('kg-fan-on');   // Олег 13.10 (22): вынесенные кнопки видны только при раскрытом веере
  }

  isOpen(): boolean { return this.el.classList.contains('open'); }
  /** Дрон 13.10: геймпад листает вкладки панели (левый стик влево/вправо) и прокручивает раздел (вверх/вниз). */
  padTab(dir: number): void {
    let i = Math.max(0, TABS.findIndex((x) => x[0] === this.tab)), k = this.tab;
    for (let n = 0; n < TABS.length; n++) { i = (i + dir + TABS.length) % TABS.length; k = TABS[i]![0]; if (!this.tabLocked(k)) break; }
    this.show(k);
    this.el.querySelector(`.nl-tabs button[data-t="${k}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  padScroll(dy: number): void { this.body.scrollTop += dy; }
  open(tab?: string): void {
    this.closeFan();
    if (this.closeT) { clearTimeout(this.closeT); this.closeT = 0; }   // открыли заново, пока панель ещё уезжала
    this.el.classList.remove('closing');
    this.el.classList.add('open');
    if (tab) this.tab = tab;
    void this.load(true);
    if (!this.timer) this.timer = window.setInterval(() => { if (this.isOpen() && !document.hidden) void this.load(false); }, 4000);
    this.render();
  }
  /** Тап по плашке участка в мире — сразу вкладка «Земля» с этим участком. */
  openParcel(): void { this.here = null; this.open('land'); void this.loadHere(); }
  close(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = 0; }
    if (!this.isOpen() || this.el.classList.contains('closing')) return;
    // Мягкое закрытие: панель уезжает вниз, затем скрывается (Олег 07.10: «чтобы всё всплывало мягко и плавно»).
    this.el.classList.add('closing');
    this.closeT = window.setTimeout(() => { this.closeT = 0; this.el.classList.remove('open', 'closing'); }, 190);
  }
  destroy(): void { this.close(); this.closeFan(); if (this.pingTimer) clearInterval(this.pingTimer); window.removeEventListener('resize', this.onResize); this.el.remove(); this.fan.remove(); this.dock.remove(); }

  // ───────── сеть ─────────
  private async post(path: string, body: Record<string, unknown> = {}): Promise<any> {
    const r = await fetch(`${this.d.mpBase()}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData: initData(), ...body }) });
    return r.json();
  }
  /** Дрон 07.10: лорд стоит в треугольнике у постройки — сервер списывает очередную долю цены улучшения. */
  async feedUpgrade(id: string): Promise<any> {
    try {
      const r = await this.post('/nl/act', { op: 'upfeed', id });
      if (r && r.me) { this.me = r.me; this.applyGate(); if (this.isOpen()) this.render(); }
      return r;
    } catch { return null; }
  }
  private async load(full: boolean): Promise<void> {
    try {
      const wantWorld = full || Date.now() - this.lastWorld > 15000;
      // Поместье (Ратуша в мире) сообщаем серверу: его участок — «дом» поселенца, а Ратуша и добыча учитываются в экономике.
      const est = this.d.estate ? this.d.estate() : undefined;
      const r = await this.post('/nl/me', { cat: this.cat ? 0 : 1, world: wantWorld ? 1 : 0, ...(est !== undefined ? { est } : {}) });
      if (!r.ok) { this.fail(r.error); return; }
      this.me = r.me; if (r.cat) this.cat = r.cat; if (r.world) { this.world = r.world; this.lastWorld = Date.now(); }
      if (this.me!.needCoast && !this.coastSent) {   // сервер ещё не знает берег — присылаем список один раз
        const ids = this.d.coastParcels();
        if (ids.length >= 5) { this.coastSent = true; void this.post('/nl/act', { op: 'coast_report', ids }).catch(() => { this.coastSent = false; }); }
      }
      if (this.tab === 'market') await this.loadBook();
      if (this.tab === 'land' && !this.here) await this.loadHere();
      this.render(full);   // фоновое обновление не сбивает ввод числа
    } catch { this.fail('net'); }
  }
  private async loadBook(): Promise<void> { try { const r = await this.post('/nl/market', { res: this.mres }); if (r.ok) this.book = r.book; } catch { /* */ } }
  private async loadHere(): Promise<void> {
    const c = this.d.currentParcel();
    if (!c) { this.here = { none: true }; this.render(); return; }
    try { const r = await this.post('/nl/parcel', { pid: c.id }); this.here = r.ok ? { ...r.parcel, ocean: c.ocean } : { none: true }; } catch { this.here = { none: true }; }
    this.render();
  }
  private async act(op: string, extra: Record<string, unknown> = {}, okMsg?: string): Promise<any> {
    if (this.busy) return null;
    this.busy = true;
    try {
      const r = await this.post('/nl/act', { op, ...extra });
      if (r.me) this.me = r.me;
      if (r.ok) { if (okMsg) this.d.toast(okMsg, true); }
      else this.fail(r.error, r);
      if (op === 'domain_buy' && r.ok) { this.lastWorld = 0; void this.load(true); }
      if ((op === 'land_buy' || op === 'domain_buy') && r.ok) { this.here = null; void this.loadHere(); void this.syncLand(); }
      this.render();
      return r;
    } catch { this.fail('net'); return null; } finally { this.busy = false; }
  }
  private fail(code: string, r?: any): void {
    let m = ERR[code] || code;
    if (r?.need && code === 'no_crown') m += ` Нужно ${fmt(r.need)} CROWN.`;
    if (r?.need && code === 'no_gold') m += ` Нужно ${fmt(r.need)} G.`;
    if (r?.res && code === 'no_res') m = `Не хватает: ${rn(r.res)}.`;
    if (r?.need && code === 'req') m = `Сначала постройте: ${this.cat?.builds[r.need]?.name || r.need}.`;
    if (r?.need && code === 'tier') m = `Нужна земля: ${this.cat?.tiers[r.need]?.name || r.need}.`;
    if (r?.max != null && (code === 'housing' || code === 'parcel_workers' || code === 'unit_cap')) m += ` Предел: ${r.max}.`;
    if (r?.need != null && code === 'yard_level') m = `Нужна судоверфь ${r.need} уровня.`;
    if (r?.need != null && code === 'too_far') m += ` Нужна дальность ${r.need}.`;
    if (r?.max != null && code === 'no_seats') m += ` Мест: ${r.max}.`;
    if (r?.max != null && code === 'no_cargo') m += ` Трюм: ${fmt(r.max)}.`;
    if (r?.max != null && code === 'slots') m += ` Сейчас очередей: ${r.max}.`;
    if (r?.need != null && code === 'need_townhall') m = `Нужна ратуша ${r.need} уровня.`;
    if (r?.need != null && code === 'need_crown_hold') m = `Для этого уровня нужно держать ${fmt(r.need)} CROWN.`;
    if (r?.need && code === 'region') m = `На этой земле ставят другое производство: ${this.cat?.builds[r.need]?.name || r.need}.`;
    if (r?.wait) m += ` Через ${left(r.wait)}.`;
    this.d.toast(m);
  }
  /** После покупки земли — обновить владельцев в 3D (границы/пилюля). */
  private async syncLand(): Promise<void> {
    try {
      const r = await this.post('/nl/parcels');
      if (!r.ok) return;
      const land: Record<string, { o: string; n: string }> = {};
      const names: Record<string, string> = {}; for (const l of this.world?.lords || []) names[l.id] = l.name;
      r.parcels.forEach((x: any, i: number) => { if (x[1]) land[String(i)] = { o: String(x[1]), n: names[x[1]] || (String(x[1]) === this.me?.id ? this.me!.name : 'Лорд') }; });
      this.d.onLand(land);
    } catch { /* */ }
  }

  // ───────── отрисовка ─────────
  private show(t: string): void {
    this.tab = t; this.raidTarget = null; this.seaTarget = null;
    this.body.classList.remove('nl-swap'); void this.body.offsetWidth; this.body.classList.add('nl-swap');   // плавная смена раздела
    if (t === 'market') void this.loadBook().then(() => this.render());
    if (t === 'land') { this.here = null; void this.loadHere(); }
    this.render();
    void this.load(false).then(() => this.render());   // свежие данные сразу при смене вкладки, не ждём 4 с
  }
  private render(force = true): void {
    if (!this.isOpen()) return;
    if (force && document.activeElement instanceof HTMLInputElement && this.body.contains(document.activeElement)) document.activeElement.blur();
    this.el.querySelectorAll<HTMLButtonElement>('.nl-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === this.tab));
    const bal = this.el.querySelector('#nl-bal') as HTMLElement;
    if (this.me) bal.innerHTML = `🪙 ${fmt(this.me.gold)} <i>·</i> 👑 ${fmt(this.me.crown)}`;
    if (!this.me || !this.cat) { this.body.innerHTML = '<div class="nl-empty">Загрузка…</div>'; return; }
    this.applyGate();
    if (!this.me.parcels.some((p) => p.id === this.sel)) this.sel = this.me.parcels[0]?.id ?? -1;   // новый/потерянный участок
    const keep = this.body.scrollTop;
    const focus = document.activeElement instanceof HTMLInputElement && this.body.contains(document.activeElement) ? (document.activeElement as HTMLInputElement) : null;
    if (focus) return;   // игрок вводит число — не перерисовываем под пальцем
    if (!force && (this.raidTarget || this.seaTarget)) return;   // открыта форма отправки — фоновое обновление не сбрасывает введённое
    const TAB_FN: Record<string, () => string> = {
      home: () => this.tab_home(), land: () => this.tab_land(), build: () => this.tab_build(), people: () => this.tab_people(), market: () => this.tab_market(),
      army: () => this.tab_army(), fleet: () => this.tab_fleet(), era: () => this.tab_era(), souls: () => this.tab_souls(), log: () => this.tab_log(),
      perks: () => this.tab_perks(),
    };
    this.body.innerHTML = (TAB_FN[this.tab] ?? TAB_FN.home!)();
    this.body.scrollTop = keep;
  }
  private resRow(cost: Res, have?: Res): string {
    return Object.entries(cost).map(([r, v]) => `<span class="nl-c${have && (have[r] || 0) < v ? ' bad' : ''}">${ri(r)} ${fmt(v)}</span>`).join(' ');
  }
  private parcelPicker(): string {
    const me = this.me!;
    if (!me.parcels.length) return `<div class="nl-empty">У вас пока нет земли. Откройте «🗺️ Земля» и займите участок.</div>`;
    return `<div class="nl-chips">${me.parcels.map((p) => `<button type="button" class="nl-chip${p.id === this.sel ? ' on' : ''}" data-a="sel" data-v="${p.id}">${p.domain ? esc(p.domain.name) + ' · ' : ''}двор ${me.parcels.filter((x) => x.id <= p.id && (x.domain?.id ?? -1) === (p.domain?.id ?? -1)).length}${p.tenant ? ' (поселенец)' : ''}${p.coast ? ' 🌊' : ''}${p.oil ? ' 🛢️' : ''}</button>`).join('')}</div>`;
  }

  // Раздел «Удобства» (Олег 07.10): за что тратится CROWN. Половина каждого платежа сгорает; тестерам бесплатно.
  private tab_perks(): string {
    const me = this.me!, cat = this.cat!, t = Date.now();
    const pk = me.perks || ({} as NonNullable<Me['perks']>), defs: Record<string, any> = cat.perks || {};
    const price = (c: number): string => (me.tester ? 'бесплатно' : `${fmt(c)} CROWN`);
    const until = (ts: number): string => (ts > t ? `<small class="nl-ok">действует ещё ${left(ts - t)}</small>` : '');
    const card = (k: string, state: string, btns: string): string => {
      const d = defs[k]; if (!d) return '';
      return `<div class="nl-li"><span><b>${esc(d.name)}</b> <small>${esc(d.hint || '')}</small></span>${state}<div class="nl-row">${btns}</div></div>`;
    };
    const once = (k: string): string => {
      const d = defs[k]; if (!d) return '';
      const have = !!(pk as any)[k], lock = d.need && !(pk as any)[d.need];
      return card(k, have ? '<small class="nl-ok">✓ куплено навсегда</small>' : '',
        have ? '' : lock ? `<small class="nl-lock">🔒 сначала «${esc(defs[d.need]?.name || d.need)}»</small>` : `<button type="button" class="nl-btn sm ok" data-a="perk" data-v="${k}">Купить · ${price(d.crown)}</button>`);
    };
    const sup = cat.sup || { off: 0.5, on: 1.5 };
    // Дрон 10.10 (стейдж): разработчикам — число HydraNFT для проверки всех свечений оружия (инструмент, только по-русски).
    const hy = hydraDevInfo();
    const hyBtn = (v: string, txt: string, on = false): string => `<button type="button" class="nl-btn sm${on ? ' ok' : ''}" data-a="hydra" data-v="${v}">${txt}</button>`;
    const dev = !hy ? '' : `<div class="nl-box"><h4>🐉 Свечение оружия (разработчикам)</h4>
        <p>HydraNFT: <b>${hy.n} / ${hy.max}</b> · ${hy.tier ? `свечение ${hy.tier} из 10 «${esc(hy.fx)}»` : 'без свечения'}${hy.test ? ' · <small class="nl-lock">тестовое число</small>' : ''}</p>
        <div class="nl-row">${hyBtn('d-10', '−10')}${hyBtn('d-1', '−1')}${hyBtn('d1', '+1', true)}${hyBtn('d10', '+10', true)}${hy.test ? hyBtn('reset', 'Вернуть своё') : ''}</div>
        <div class="nl-row" style="flex-wrap:wrap">${hyBtn('0', '0', hy.n === 0)}${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => hyBtn(String(i * 10), String(i * 10), hy.tier === i)).join('')}</div>
        <p class="nl-dim">Каждые 10 NFT — следующее свечение. Видно на оружии в Открытом мире и в оружейной. Число влияет и на бонусы NFT (+1% за штуку).</p></div>`;
    return `<div class="nl-note">${me.supervised ? '👁️ Жители под присмотром: работают в полную силу.' : '😴 Вас нет рядом и управляющего нет: жители работают втрое медленнее.'}
        ${me.tester ? ' Вы тестер: всё в этом разделе бесплатно.' : ' Половина каждого платежа сгорает.'}</div>
      <div class="nl-box"><h4>⏱️ Время</h4><div class="nl-list">
        ${card('steward', until(pk.stewardUntil || 0) || `<small class="nl-dim">Без лорда выработка ×${sup.off}, с лордом или управляющим ×${sup.on}.</small>`,
          `<button type="button" class="nl-btn sm ok" data-a="perk" data-v="steward:day">Сутки · ${price(defs.steward?.day || 0)}</button><button type="button" class="nl-btn sm ok" data-a="perk" data-v="steward:month">30 дней · ${price(defs.steward?.month || 0)}</button>`)}
        ${once('slot3')}${once('slot4')}
      </div><p class="nl-dim">Очереди стройки: занято ${me.slotsBusy ?? 0} из ${me.slots ?? 2}. Ускорить конкретную стройку можно в разделе «Стройка».</p></div>
      <div class="nl-box"><h4>⚖️ Торговля</h4><div class="nl-list">
        ${once('charter')}
        ${card('guild', until(pk.guildUntil || 0), `<button type="button" class="nl-btn sm ok" data-a="perk" data-v="guild:month">30 дней · ${price(defs.guild?.month || 0)}</button>`)}
      </div></div>${dev}`;
  }

  private tab_home(): string {
    const me = this.me!, cat = this.cat!, t = Date.now();
    const packs = !me.pack && !me.zbt ? `<div class="nl-box hl"><h4>🎁 Стартовый пакет гражданина Crownville</h4><p>Выберите один раз (на стейдже — любой, на проде — по PvP-лиге Crownville).</p>
      <div class="nl-grid3">${Object.entries(cat.packs).map(([k, p]: [string, any]) => `<button type="button" class="nl-btn" data-a="pack" data-v="${k}"><b>${esc(p.name)}</b><small>${esc(cat.tiers[p.tier].name)} бесплатно · ${p.builds.map((b: string) => bIco(b)).join('')} ${Object.entries(p.units).map(([u, n]) => `${uIco(u)}×${n}`).join(' ')}</small></button>`).join('')}</div></div>` : '';
    const voucher = me.voucher ? `<div class="nl-box hl">🎟️ Пакет ждёт: займите свободный участок типа <b>${esc(cat.tiers[me.voucher.tier].name)}</b> во вкладке «Земля» — бесплатно.</div>` : '';
    const shield = me.shieldUntil ? `🛡️ Купол ещё ${left(me.shieldUntil - t)}` : me.newbieUntil ? `🐣 Защита новичка ${left(me.newbieUntil - t)}` : '';
    const stock = cat.res.filter((r) => me.res[r] || me.rates[r]).map((r) => {
      const rate = me.rates[r] || 0;
      return `<div class="nl-res"><span>${ri(r)} ${rn(r)}</span><b>${fmt(me.res[r] || 0)}</b><em class="${rate > 0 ? 'up' : rate < 0 ? 'dn' : ''}">${rate ? (rate > 0 ? '+' : '') + fmt(rate) + '/ч' : ''}</em></div>`;
    }).join('') || '<div class="nl-empty">Склад пуст. Поставьте работников.</div>';
    const w = this.world;
    return `${packs}${voucher}
      <div class="nl-stats">
        <div><small>Состояние</small><b>${fmt(me.worth)} G</b></div>
        <div><small>Эпоха</small><b>${me.era}. ${me.era === 1 ? 'Средневековье' : esc(cat.eras[me.era]?.name || '')}</b></div>
        <div><small>Работники / жильё</small><b>${me.workers} / ${me.housing}</b></div>
        <div><small>Армия ⚔ / 🛡</small><b>${fmt(me.atk)} / ${fmt(me.def)}</b></div>
        <div><small>Gold в час</small><b class="${me.goldPerH < 0 ? 'dn' : ''}">${me.goldPerH ? fmt(me.goldPerH) : '0'}</b></div>
        <div><small>Земли</small><b>${me.parcels.length}</b></div>
      </div>
      ${shield ? `<div class="nl-note">${shield}</div>` : ''}
      ${me.supervised != null ? `<div class="nl-note">${me.supervised ? '👁️ Жители под присмотром лорда: выработка полная.' : '😴 Без присмотра жители работают втрое медленнее. Управляющий — в разделе «Удобства».'}</div>` : ''}
      <div class="nl-box"><h4>📦 Склад королевства</h4><div class="nl-reslist">${stock}</div></div>
      ${me.zbt ? '' : `<div class="nl-box"><h4>🧪 Тест</h4><button type="button" class="nl-btn" data-a="faucet" ${me.faucetIn > 0 ? 'disabled' : ''}>${me.faucetIn > 0 ? `Пополнение через ${left(me.faucetIn)}` : `+${fmt(3_000_000)} G, +600 CROWN, +2000 ресурсов`}</button></div>`}
      ${w ? `<div class="nl-box"><h4>🌍 Мир</h4><p>Сезон ${w.season.n}, день ${w.season.day} из ${w.season.days} · казна ${fmt(w.treasury.gold)} G · сгорело ${fmt(w.treasury.burnedGold)} G и ${fmt(w.treasury.burnedCrown)} CROWN · нефтяных жил ${w.oilVeins}/100</p>
        <div class="nl-list">${w.lords.slice(0, 10).map((l: any, i: number) => `<div class="nl-li"><span>${i + 1}. ${esc(l.name)}${l.id === me.id ? ' (вы)' : ''}</span><small>${fmt(l.worth)} G · эпоха ${l.era} · земель ${l.parcels}</small></div>`).join('')}</div></div>` : ''}`;
  }

  private tab_land(): string {
    const me = this.me!, cat = this.cat!, h = this.here;
    let here = '<div class="nl-empty">Определяем участок под ногами…</div>';
    if (h?.none) here = '<div class="nl-empty">Вы не на суше (или карта ещё грузится). Выйдите на материк, встаньте на участок и откройте эту вкладку.</div>';
    else if (h?.ocean) here = '<div class="nl-empty">🌊 Океан — не продаётся.</div>';
    void cat;
    // Владения (Олег 07.10): земля продаётся целыми владениями за Gold; у кого земли нет, тот ставит Ратушу
    // на земле короля или лорда и платит оброк.
    const doms: Dom[] = this.world?.domains || [];
    const priceTxt = (d: Dom): string => (me.tester ? 'бесплатно для тестера' : `${big(d.price)} G`);
    const domRow = (d: Dom): string => {
      const open = d.id === this.selDom, mine = d.owner === me.id;
      return `<div class="nl-dom${open ? ' open' : ''}${mine ? ' mine' : ''}"><button type="button" class="nl-dom-h" data-a="dsel" data-v="${d.id}">
          <span><b>${esc(d.name)}</b>${d.coast ? ' 🌊' : ''}</span><small>${d.dep ? '👑 королевское' : d.owner ? `👑 ${esc(mine ? 'ваше' : d.ownerName || 'Лорд')}` : big(d.price) + ' G'}</small></button>
        ${open ? `<div class="nl-dom-b"><p class="nl-dim">${d.dep ? 'Месторождение в центре материка: здесь всё сырьё края. Не продаётся, добывать может каждый — придите сюда героем или отправьте носильщиков.' : `${esc(d.tierName)} · дворов: ${d.n} · поселенцев: ${d.settlers} · оброк ${d.tax}% · носильщики ×${d.haul || 1}${d.coast ? ' · выход к морю' : ''}`}</p>
          ${d.owner || d.dep || me.zbt ? '' : `<button type="button" class="nl-btn ok" data-a="dbuy" data-v="${d.id}">Купить владение · ${priceTxt(d)}</button>`}</div>` : ''}</div>`;
    };
    if (h && !h.none && !h.ocean) {
      const d: Dom | null = h.domain || null;
      const head = `<h4>📍 ${d ? '«' + esc(d.name) + '»' : 'Вы здесь'}${h.contName ? ' · ' + esc(h.contName) : ''}${h.coast ? ' · 🌊 у воды' : ''}</h4>`;
      let bodyTxt: string;
      if (h.cont === 'kagun') bodyTxt = '<p>☠️ Кагун. Земля здесь не продаётся: сюда приходят за добычей и заданиями.</p>';
      else if (h.cont === 'isle') bodyTxt = '<p>🏝 Остров Нубов. Ничья земля: не продаётся и не относится ни к одному материку.</p>';
      else if (!d) bodyTxt = '<p class="nl-dim">Это место не входит ни в одно владение.</p>';
      else if (d.dep) bodyTxt = '<p>👑 Королевское месторождение: всё сырьё этого материка здесь. Не продаётся. Встаньте в светящееся кольцо — сырьё пойдёт в рюкзак.</p>';
      else bodyTxt = `<p>${esc(d.tierName)} · дворов: ${d.n} · носильщики ×${d.haul || 1}</p>
        <p class="nl-dim">${d.owner ? `👑 Лорд: ${esc(d.owner === me.id ? 'вы' : d.ownerName || 'Лорд')} · оброк с поселенцев ${d.tax}%` : `Земля короля · десятина ${d.tax}% · цена владения ${big(d.price)} G`}</p>
        ${d.owner || me.zbt ? '' : `<button type="button" class="nl-btn ok" data-a="dbuy" data-v="${d.id}">Купить владение · ${priceTxt(d)}</button>`}
        ${d.owner === me.id ? '' : '<p class="nl-dim">Без своей земли можно поселиться здесь: поставьте Ратушу свитком из сумки и стройте рядом с ней. С готового ресурса удерживается оброк.</p>'}`;
      here = `<div class="nl-box hl">${head}${bodyTxt}
        <p class="nl-dim">${(h.builds || []).map((b: string) => bIco(b)).join(' ')}</p>
        <button type="button" class="nl-btn sm" data-a="here">↻ Обновить (я перешёл)</button></div>`;
    }
    const myDoms = me.domains || [];
    const mineBox = myDoms.length ? `<div class="nl-box"><h4>👑 Мои владения</h4>${myDoms.map((d) => `<div class="nl-card2"><b>«${esc(d.name)}» · ${esc(d.regionName)}</b>
        <small>гектаров: ${d.n} · поселенцев: ${d.settlers}</small>
        <div class="nl-job"><span>Оброк с поселенцев</span><div class="nl-step"><button type="button" data-a="dtax" data-v="${d.id}" data-n="${Math.max(1, d.tax - 5)}">−</button><b>${d.tax}%</b><button type="button" data-a="dtax" data-v="${d.id}" data-n="${Math.min(50, d.tax + 5)}">+</button></div></div></div>`).join('')}
        <p class="nl-dim">Получено оброка на ${fmt(me.rentGot || 0)} G. Высокий оброк отпугивает поселенцев, низкий привлекает.</p></div>` : '';
    const REG_HEAD: Record<string, string> = { bor: '🌲 Лабия · дерево', niva: '🌾 Солярия · еда', kryazh: '⛏️ Понтолас · железо' };
    const listBox = doms.length ? `<div class="nl-box"><h4>🗺️ Владения трёх материков</h4>
        <p class="nl-dim">Владение покупают целиком. Чем ближе к сердцу края, тем оно дороже. Свободно: ${doms.filter((d) => !d.owner).length} из ${doms.length}.</p>
        ${Object.keys(REG_HEAD).map((r) => `<h5 class="nl-reg">${REG_HEAD[r]}</h5>${doms.filter((d) => d.region === r).map(domRow).join('')}`).join('')}
        <h5 class="nl-reg">☠️ Кагун</h5><p class="nl-dim">Четвёртый материк. Земли на продажу нет: поход за редкими ресурсами и к Сормагу.</p></div>` : '<div class="nl-empty">Загружаем владения…</div>';
    return `${here}${mineBox}${listBox}
      ${me.parcels.some((p) => p.tenant) ? `<div class="nl-box"><h4>🏡 Я поселенец</h4>${me.parcels.filter((p) => p.tenant).map((p) => `<p>${p.domain ? `Владение «${esc(p.domain.name)}»` : esc(p.contName || '')} · оброк ${p.rent ? p.rent.pct : 0}% ${p.rent && p.rent.to ? 'лорду ' + esc(p.rent.to) : 'королю'}</p>`).join('')}<p class="nl-dim">Отдано оброка на ${fmt(me.rentPaid || 0)} G.</p></div>` : ''}`;
  }

  private tab_build(): string {
    const me = this.me!, cat = this.cat!;
    const p = me.parcels.find((x) => x.id === this.sel);
    if (!p) return this.parcelPicker();
    const doneKinds = new Set(p.builds.filter((b) => b.done).map((b) => b.kind));
    const rank: Record<string, number> = { hutor: 0, nadel: 1, county: 2 };
    const speedC = (b: Build): number => Math.max(1, Math.ceil((b.manh - b.prog) * cat.cfg.SPEED_TON_PER_MANH * cat.cfg.TON_CROWN));
    // Цену ускорения считает сервер (у улучшений она по уровню); тестерам бесплатно.
    const speedTxt = (b: Build): string => (me.tester ? 'бесплатно' : `${fmt(me.speed?.[b.id] ?? speedC(b))} CROWN`);
    const builders = 1 + (p.workers.build || 0);
    const cur = p.builds.map((b) => {
      const d = cat.builds[b.kind];
      // Олег 07.10: уровни у ратуши, дома и производств (у шахты были с 06.10). Что даёт уровень и сколько стоит
      // следующий, считает сервер (b.next): цена зависит от региона участка, потолок задаёт ратуша.
      if (b.done && b.kind !== 'shipyard' && b.lvl != null && b.lname != null) {
        const gives = (rate?: number, house?: number): string => (rate ? `переработка ${fmt(rate)} в час` : house ? `жителей ${house}` : '');
        const head = `<div class="nl-li"><span>${bIco(b.kind, b.lvl)} ${esc(d.name)} · уровень ${b.lvl} «${esc(b.lname)}»${b.virt ? ' <small>(поместье)</small>' : ''}</span><small>${gives(b.rate, b.house) || (b.kind === 'townhall' ? 'задаёт потолок остальным постройкам' : 'готово')}</small></div>`;
        if (b.up) return head + `<div class="nl-li"><span>Улучшение до ур. ${b.lvl + 1} <small>${(b.up.prog / b.up.manh * 100).toFixed(0)}% · идёт сутки, постройка пока не работает</small></span><div class="nl-prog"><i style="width:${(b.up.prog / b.up.manh * 100).toFixed(1)}%"></i></div>
          <div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ Закончить сейчас · ${speedTxt(b)}</button></div></div>`;
        const nx = b.next; if (!nx) return head;
        const lock = nx.lock === 'need_townhall' ? `нужна ратуша ${nx.need} уровня` : nx.lock === 'need_crown_hold' ? `нужно держать ${fmt(nx.need || 0)} CROWN` : nx.lock ? 'недоступно' : '';
        return head + `<div class="nl-li${lock ? ' off' : ''}"><span>⬆️ Ур. ${nx.lvl} «${esc(nx.name)}» <small>${gives(nx.rate, nx.house)}</small></span><small>${this.resRow(nx.cost, me.res)}</small>
          ${lock ? `<small class="nl-lock">🔒 ${esc(lock)}</small>` : `<button type="button" class="nl-btn sm ok" data-a="yup" data-v="${b.id}">Улучшить</button>`}</div>`;
      }
      if (b.done) return `<div class="nl-li"><span>${bIco(b.kind, b.kind === 'shipyard' ? b.lvl || 1 : 0)} ${esc(d.name)}${b.kind === 'shipyard' ? ` · уровень ${b.lvl || 1} «${esc(cat.shipyard[b.lvl || 1].name)}»` : ''}</span><small>${b.kind === 'shipyard' ? 'улучшение и корабли — во вкладке «⚓ Флот»' : 'готово'}</small></div>`;
      const pct = b.prog / b.manh * 100, eta = (b.manh - b.prog) / builders * 3600_000;
      return `<div class="nl-li"><span>${bIco(b.kind)} ${esc(d.name)} <small>${pct.toFixed(0)}% · ещё ~${left(eta)} (${builders} строит.)</small></span>
        <div class="nl-prog"><i style="width:${pct.toFixed(1)}%"></i></div>
        <div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ ${speedTxt(b)}</button><button type="button" class="nl-btn sm" data-a="demolish" data-v="${b.id}">✖ отмена (−50%)</button></div></div>`;
    }).join('');
    const myTier = p.tenant ? 'hutor' : p.tier;   // поселенец на чужой земле строит как на хуторе
    const avail = Object.entries(cat.builds).filter(([k, d]: [string, any]) => !(d.region && p.region && d.region !== p.region) && !(k === 'townhall' && p.th)).map(([k, d]: [string, any]) => {
      let lock = '';
      const cost: Res = p.costs?.[k] ?? d.cost;   // у построек с уровнями цена зависит от региона участка
      if (k !== 'townhall' && !p.th) lock = 'сначала поставьте ратушу';
      else if (rank[myTier]! < rank[d.tier]!) lock = `нужна земля «${cat.tiers[d.tier].name}»`;
      else if (me.era < d.era) lock = `эпоха ${d.era}`;
      else if ((d.req || []).some((r: string) => !doneKinds.has(r))) lock = 'нужно: ' + d.req.filter((r: string) => !doneKinds.has(r)).map((r: string) => cat.builds[r].name).join(', ');
      else if (d.oil && !p.oil) lock = 'нужна нефтяная жила';
      else if (d.coast && !p.coast) lock = 'только на участке у воды';
      return `<div class="nl-li${lock ? ' off' : ''}"><span>${bIco(k)} <b>${esc(d.name)}</b> <small>${d.manh} чел.-ч${d.house ? ` · жильё +${d.house}` : ''}${d.def ? ` · оборона ×${d.def}` : ''}</small></span>
        <small>${Object.keys(cost).length ? this.resRow(cost, me.res) : 'бесплатно'}</small>${lock ? `<small class="nl-lock">🔒 ${esc(lock)}</small>` : `<button type="button" class="nl-btn sm ok" data-a="build" data-v="${k}">Строить</button>`}</div>`;
    }).join('');
    const reg = cat.regions?.[p.region || ''];
    const regNote = reg ? `<div class="nl-note">${p.tenant ? '🏠 Вы поселенец на этом участке: строите рядом со своей Ратушей. ' : ''}📍 ${esc(reg.name)}: жители носят ${ri(reg.raw)} ${rn(reg.raw).toLowerCase()}, ${esc(cat.builds[reg.prod]?.name || '').toLowerCase()} делает из него ${ri(reg.out)} ${rn(reg.out).toLowerCase()}. Остальное готовое привозят с других земель.${(p.transport || 1) > 1 ? ` Перевозка ×${p.transport}.` : ''}</div>` : '';
    return `${this.parcelPicker()}${regNote}
      <div class="nl-box"><h4>На участке №${p.id + 1} (${p.builds.length}/${p.maxB ?? cat.tiers[p.tier].maxB})</h4>${cur || '<div class="nl-empty">Пусто.</div>'}
      <p class="nl-dim">Стройку ведёт ваша семья (1 строитель) + работники на работе «Стройка» во вкладке «Люди». Ускорение — ${cat.cfg.SPEED_TON_PER_MANH} TON-экв. (${Math.round(cat.cfg.SPEED_TON_PER_MANH * cat.cfg.TON_CROWN)} CROWN) за человеко-час; половина CROWN сгорает.</p></div>
      <div class="nl-box"><h4>Построить</h4><div class="nl-list">${avail}</div></div>`;
  }

  // Дрон 08.10: «Люди» — вкладка на каждого работника и выбор его задачи; прежние работы участка и найм игроков убраны.
  private wsel = 0;
  private tab_people(): string {
    const w = this.d.workers?.() ?? null;
    if (!w) return '<div class="nl-empty">Работники появятся в Открытом мире.</div>';
    const hire = w.n < w.max ? `<div class="nl-box"><div class="nl-row"><span>Разблокировать купленного работника · ${fmt(w.cost)} G с баланса золота 🪙 (на балансе ${fmt(w.gold)}; золото при себе 👛 не считается)</span>
      <button type="button" class="nl-btn ok" data-a="whire"${w.hall ? '' : ' disabled'}>👷 Разблокировать</button></div>${w.hall ? '' : '<p class="nl-dim">Разблокировка открывается после установки квадрата.</p>'}</div>` : '';
    if (!w.n) return `<div class="nl-empty">Работников пока нет.</div>${hire}`;
    // Дрон 08.10 (8): работники привязаны к квадрату — пока он не установлен, их нет
    if (!w.hall && w.sq && !w.status.some((s) => s.startsWith('Носит') || s.startsWith('Ночь'))) return `<div class="nl-empty">Квадрат не установлен: работников нет. Поставьте квадрат (сумка 🎒), и ваши работники (${w.n}) появятся у него.</div>`;
    const B = w.sq ? 'квадрат' : 'Ратуша', toB = w.sq ? 'на квадрат' : 'в Ратушу', atB = w.sq ? 'на квадрате' : 'в Ратуше', ofB = w.sq ? 'квадрата' : 'Ратуши';
    const mineTo = w.prod ? `на переработку (${esc(w.prod.name)})` : toB;
    if (this.wsel >= w.n) this.wsel = 0;
    const i = this.wsel, job = w.jobs[i];
    const tabs = Array.from({ length: w.n }, (_, k) => `<button type="button" class="nl-chip${k === i ? ' on' : ''}" data-a="wsel" data-v="${k}">👷 Работник ${k + 1}</button>`).join('');
    const opt = (j: string, title: string, sub: string, ok: boolean) => `<div class="nl-li${ok ? '' : ' off'}"><span><b>${title}</b></span><small>${sub}</small>
      <button type="button" class="nl-btn sm${job === j ? ' ok' : ''}" data-a="wjob" data-v="${j}"${ok ? '' : ' disabled'}>${job === j ? '✅ Выполняет' : 'Отправить'}</button></div>`;
    const noHall = 'Нужен квадрат: без него носить некуда.';
    const noProd = `Нужна постройка переработки у ${ofB} (ставится из сумки).`;
    return `<div class="nl-chips">${tabs}</div>
      <div class="nl-box"><h4>👷 Работник ${i + 1} · ${esc(w.tier[i] || '')}</h4><div class="nl-note">${esc(w.status[i] || '')}</div><p class="nl-dim">${w.night ? '🌙 Ночь: работники спят.' : '☀️ Работники трудятся только днём, ночью спят.'}${w.left > 0 ? ` <b>${w.night ? 'Спать ещё' : 'Работать ещё'}: ${left(w.left * 1000)}</b>` : ''}</p><div class="nl-list">
        ${opt('mine', '⛏️ Идёт на добычу ресурсов', !w.hall ? noHall : w.dep ? `Месторождение короля «${esc(w.dep.name)}» ${w.dep.icon}, до ${ofB} ${fmt(w.dep.dist)} м. Добывает, несёт в руках ${mineTo} и идёт снова.` : `Идёт на месторождение короля, добывает, несёт в руках ${mineTo} и идёт снова.`, w.hall)}
        ${opt('feed', `📦 Идёт ${toB} за ресурсами для переработки`, !w.hall ? noHall : w.prod ? `Берёт ${atB} сырьё ${w.prod.raw} и несёт на переработку (${esc(w.prod.name)}).` : noProd, w.hall && !!w.prod)}
        ${opt('take', '🏭 Идёт на переработку за готовым материалом', !w.hall ? noHall : w.prod ? `Забирает готовое (${esc(w.prod.matName)} ${w.prod.mat}) и несёт ${toB}: там оно сразу зачисляется на баланс.` : noProd, w.hall && !!w.prod)}
        </div>${job ? '<button type="button" class="nl-btn sm" data-a="wjob" data-v="">Снять с задачи</button>' : ''}</div>
      ${w.prod ? `<div class="nl-box"><h4>🏭 ${esc(w.prod.name)}</h4><div class="nl-list">
        <div class="nl-li"><span>Сырьё: ${B} ${w.prod.raw}</span><small>${fmt(w.stock)}</small></div>
        <div class="nl-li"><span>Квадрат сырья ${w.prod.raw}</span><small>${fmt(w.pin)} / ${fmt(w.cap)}</small></div>${w.full ? '<div class="nl-note">Переработка заполнена: квадрат сырьё не принимает, работники стоят и ждут.</div>' : ''}
        <div class="nl-li"><span>Квадрат готового ${w.prod.mat}</span><small>${fmt(w.pout)} / ${fmt(w.cap)}</small></div>
        <div class="nl-li"><span>${esc(w.prod.matName)} на балансе ${w.prod.mat}</span><small>${fmt(w.mat)}</small></div></div></div>` : ''}
      ${hire}`;
  }

  private tab_market(): string {
    const me = this.me!, cat = this.cat!, b = this.book;
    const chips = `<div class="nl-chips">${cat.res.map((r) => `<button type="button" class="nl-chip${r === this.mres ? ' on' : ''}" data-a="mres" data-v="${r}">${ri(r)} ${rn(r)}</button>`).join('')}</div>`;
    if (!b || b.res !== this.mres) return chips + '<div class="nl-empty">Загрузка стакана…</div>';
    const lv = (a: any[], cls: string): string => a.length ? a.map((x) => `<div class="nl-ob ${cls}"><span>${fmt(x.price)}</span><b>${fmt(x.qty)}</b></div>`).join('') : '<div class="nl-dim">—</div>';
    const mine = me.orders.filter((o) => o.res === this.mres).map((o) => `<div class="nl-li"><span>${o.side === 'sell' ? 'Продаю' : 'Покупаю'} ${fmt(o.qty)} × ${fmt(o.price)} G</span><button type="button" class="nl-btn sm" data-a="ocancel" data-v="${o.id}">Снять</button></div>`).join('');
    return `${chips}
      <div class="nl-note">${ri(this.mres)} У вас ${fmt(me.res[this.mres] || 0)} · опорная цена ${fmt(b.ref)} G · казна покупает по ${fmt(b.npcBuy)}, продаёт по ${fmt(b.npcSell)}</div>
      <div class="nl-book"><div><h5>Продают</h5>${lv(b.asks, 'ask')}</div><div><h5>Покупают</h5>${lv(b.bids, 'bid')}</div></div>
      <div class="nl-box"><h4>Заявка игрокам</h4><div class="nl-form"><input id="nl-mq" type="number" min="1" value="100" placeholder="кол-во"><input id="nl-mp" type="number" min="1" value="${b.ref}" placeholder="цена G">
        <button type="button" class="nl-btn ok" data-a="osell">Продать</button><button type="button" class="nl-btn" data-a="obuy">Купить</button></div>
        <p class="nl-dim">Комиссия ${Math.round(cat.cfg.MARKET_FEE * 100)}% с продавца сгорает (с 5+ сегментами железной дороги — 3%). Gold покупателя и товар продавца блокируются до сделки.</p>${mine}</div>
      <div class="nl-box"><h4>🏛️ Казна (коридор цен)</h4><div class="nl-form"><input id="nl-nq" type="number" min="1" value="100">
        <button type="button" class="nl-btn" data-a="nsell">Продать казне</button><button type="button" class="nl-btn" data-a="nbuy">Купить у казны</button></div>
        <p class="nl-dim">Казна не печатает Gold: выкупает только на то, что собрала налогами и зарплатами, и не больше 20 млн G в сутки с игрока.</p></div>
      <div class="nl-box"><h4>Последние сделки</h4>${b.trades.length ? b.trades.map((x: any) => `<div class="nl-li"><span>${fmt(x.q)} × ${fmt(x.px)} G</span><small>${new Date(x.t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</small></div>`).join('') : '<div class="nl-dim">Пока нет.</div>'}</div>`;
  }

  private tab_army(): string {
    const me = this.me!, cat = this.cat!, w = this.world, t = Date.now();
    const total = Object.values(me.units).reduce((a, b) => a + (b || 0), 0);
    const units = Object.entries(cat.units).map(([k, u]: [string, any]) => {
      const lock = me.era < u.era ? `эпоха ${u.era}` : '';
      const up = Object.entries(u.up || {}).map(([r, v]) => `${ri(r)}${v}`).join(' ') + (u.upGold ? ` 🪙${u.upGold}` : '');
      return `<div class="nl-li${lock ? ' off' : ''}"><span>${uIco(k)} <b>${esc(u.name)}</b> ×${me.units[k] || 0} <small>⚔${u.atk} 🛡${u.def}${u.ammo ? ' · за бой ' + Object.entries(u.ammo).map(([r, v]) => `${ri(r)}${v}`).join('') : ''}${u.siege ? ' · по стенам ×' + u.siege : ''}${u.ram ? ' · ломает ворота' : ''}</small></span>
        <small>${fmt(u.gold)} G${u.cost ? ' + ' + this.resRow(u.cost) : ''} · содержание ${up || '—'}/ч${u.need ? ' · нужен форт' : ''}</small>
        ${lock ? `<small class="nl-lock">🔒 ${lock}</small>` : `<div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="rec" data-v="${k}" data-n="1">+1</button><button type="button" class="nl-btn sm ok" data-a="rec" data-v="${k}" data-n="5">+5</button><button type="button" class="nl-btn sm ok" data-a="rec" data-v="${k}" data-n="20">+20</button></div>`}</div>`;
    }).join('');
    let raidBox = '';
    if (this.raidTarget) {
      const camp = w?.camps.find((c: any) => c.id === this.raidTarget), lord = w?.lords.find((l: any) => l.id === this.raidTarget);
      raidBox = `<div class="nl-box hl"><h4>⚔️ Набег на «${esc(camp ? camp.name : lord?.name || '?')}»</h4>
        ${Object.entries(me.units).filter(([, n]) => n > 0).map(([k, n]) => `<div class="nl-li"><span>${uIco(k)} ${esc(cat.units[k].name)} (есть ${n})</span><input class="nl-rin" data-u="${k}" type="number" min="0" max="${n}" value="${n}"></div>`).join('') || '<div class="nl-empty">Нет войск.</div>'}
        <div class="nl-row"><button type="button" class="nl-btn ok" data-a="go">В бой!</button><button type="button" class="nl-btn" data-a="nogo">Отмена</button></div>
        <p class="nl-dim">Победитель уносит до 20% незащищённого склада (амбары защищают), 10% добычи сгорает. Юниты гибнут навсегда. Мушкеты и пушки тратят порох.</p></div>`;
    }
    const camps = (w?.camps || []).map((c: any) => `<div class="nl-li${c.until > t ? ' off' : ''}"><span>🏕️ <b>${esc(c.name)}</b> <small>оборона ${fmt(c.def)}</small></span>
      <small>добыча: ${this.resRow(c.loot)}</small>${c.until > t ? `<small class="nl-lock">разграблен, ещё ${left(c.until - t)}</small>` : `<button type="button" class="nl-btn sm" data-a="target" data-v="${c.id}">Напасть</button>`}</div>`).join('');
    const lords = (w?.lords || []).filter((l: any) => l.id !== me.id && l.parcels > 0).map((l: any) => `<div class="nl-li${l.shield > t ? ' off' : ''}"><span>🏰 <b>${esc(l.name)}</b> <small>сила ${fmt(l.pow)} · эпоха ${l.era}</small></span>
      ${l.shield > t ? `<small class="nl-lock">🛡️ купол ${left(l.shield - t)}</small>` : `<button type="button" class="nl-btn sm" data-a="target" data-v="${l.id}">Напасть</button>`}</div>`).join('');
    const log = (w?.raids || []).slice(0, 10).map((r: any) => `<div class="nl-li"><span>${r.win ? '⚔️' : '🛡️'} ${esc(r.an)} → ${esc(r.dn)}: ${r.win ? 'победа' : 'отбито'}</span><small>${fmt(r.A)} против ${fmt(r.D)}${Object.keys(r.loot || {}).length ? ' · ' + this.resRow(r.loot) : ''}</small></div>`).join('');
    return `${raidBox}<div class="nl-note">Армия ${total}/${me.unitCap} · атака ${fmt(me.atk)} · оборона ${fmt(me.def)} (со стенами и замком)${me.raidCd > 0 ? ` · следующий набег через ${left(me.raidCd)}` : ''}</div>
      <div class="nl-box"><h4>Войска</h4><div class="nl-list">${units}</div><p class="nl-dim">Без еды (или Gold рыцарям) войска дезертируют. Предел армии растёт с фортом, замком II и цитаделью.</p></div>
      <div class="nl-box"><h4>Цели</h4><div class="nl-list">${camps}${lords}</div><p class="nl-dim">Нельзя нападать на того, кто вдвое слабее, если он не напал первым. После обороны — купол 8 ч.</p></div>
      ${log ? `<div class="nl-box"><h4>Хроника набегов</h4><div class="nl-list">${log}</div></div>` : ''}`;
  }

  /** Судоверфи и флот (Олег 04.10): верфь 1–5 уровня на участке у воды, корабли от лодки до каравеллы, плавания. */
  private tab_fleet(): string {
    const me = this.me!, cat = this.cat!, w = this.world, t = Date.now();
    const rank: Record<string, number> = { hutor: 0, nadel: 1, county: 2 };
    const speedC = (manh: number, prog: number): number => Math.max(1, Math.ceil((manh - prog) * cat.cfg.SPEED_TON_PER_MANH * cat.cfg.TON_CROWN));
    const shipLine = (k: string, s: any): string => `${sIco(k)} <b>${esc(s.name)}</b> <small>мест ${s.seats} · дальность ${s.range >= 99 ? 'любая' : s.range} · трюм ${fmt(s.cargo)}</small>`;
    const coastal = me.parcels.filter((p) => p.coast);
    // 1) верфи по участкам
    const yards = me.parcels.filter((p) => p.coast || p.yard).map((p) => {
      const b = p.builds.find((x) => x.kind === 'shipyard');
      if (!b) return `<div class="nl-box"><h4>№${p.id + 1} · ${esc(p.tierName)} 🌊</h4><p class="nl-dim">Верфи нет. ${this.resRow(cat.shipyard[1].cost, me.res)} · ${cat.shipyard[1].manh} чел.-ч</p>
        <button type="button" class="nl-btn ok" data-a="ybuild" data-v="${p.id}">Построить лодочный сарай (ур. 1)</button></div>`;
      if (!b.done) return `<div class="nl-box"><h4>№${p.id + 1} · судоверфь строится</h4><div class="nl-prog"><i style="width:${(b.prog / b.manh * 100).toFixed(1)}%"></i></div>
        <button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ ${speedC(b.manh, b.prog)} CROWN</button></div>`;
      const lvl = b.lvl || 1, next = cat.shipyard[lvl + 1];
      let up = '';
      if (b.up) up = `<div class="nl-li"><span>Улучшение до ур. ${lvl + 1} <small>${(b.up.prog / b.up.manh * 100).toFixed(0)}%</small></span><div class="nl-prog"><i style="width:${(b.up.prog / b.up.manh * 100).toFixed(1)}%"></i></div>
        <button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ ${speedC(b.up.manh, b.up.prog)} CROWN</button></div>`;
      else if (next) {
        const lock = rank[p.tier]! < rank[next.tier]! ? `нужна земля «${cat.tiers[next.tier].name}»` : '';
        up = `<div class="nl-li${lock ? ' off' : ''}"><span>⬆️ Ур. ${lvl + 1} «${esc(next.name)}» → ${esc(cat.ships[next.ship].name)} <small>${next.manh} чел.-ч</small></span><small>${this.resRow(next.cost, me.res)}</small>
          ${lock ? `<small class="nl-lock">🔒 ${esc(lock)}</small>` : `<button type="button" class="nl-btn sm ok" data-a="yup" data-v="${b.id}">Улучшить</button>`}</div>`;
      } else up = '<div class="nl-li done"><span>Максимальный уровень</span></div>';
      const q = me.shipq.filter((x) => x.pid === p.id).map((x, i) => `<div class="nl-li"><span>${sIco(x.type)} ${esc(cat.ships[x.type].name)} <small>${i === 0 ? `${(x.prog / x.manh * 100).toFixed(0)}% · ещё ~${left((x.manh - x.prog) / (1 + (p.workers.ship || 0)) * 3600_000)}` : 'в очереди'}</small></span>
        ${i === 0 ? `<div class="nl-prog"><i style="width:${(x.prog / x.manh * 100).toFixed(1)}%"></i></div>` : ''}<button type="button" class="nl-btn sm" data-a="scancel" data-v="${x.id}">✖ отмена (−50%)</button></div>`).join('');
      const canBuild = Object.entries(cat.ships).map(([k, s]: [string, any]) => {
        const lock = s.lvl > lvl ? `верфь ${s.lvl} ур.` : '';
        return `<div class="nl-li${lock ? ' off' : ''}"><span>${shipLine(k, s)}</span><small>${this.resRow(s.cost, me.res)} · ${s.manh} чел.-ч</small>
          ${lock ? `<small class="nl-lock">🔒 ${lock}</small>` : `<button type="button" class="nl-btn sm ok" data-a="sbuild" data-v="${k}" data-p="${p.id}">Заложить</button>`}</div>`;
      }).join('');
      return `<div class="nl-box"><h4>⚓ №${p.id + 1} · ур. ${lvl} «${esc(cat.shipyard[lvl].name)}»</h4><div class="nl-list">${up}${q}</div>
        <h5 style="margin-top:8px">Заложить корабль (стапели ${me.shipq.filter((x) => x.pid === p.id).length}/${cat.sea.queueMax}, корабелов ${p.workers.ship || 0})</h5><div class="nl-list">${canBuild}</div></div>`;
    }).join('');
    // 2) флот и плавания
    const fleet = Object.entries(cat.ships).filter(([k]) => (me.ships[k] || 0) > 0).map(([k, s]: [string, any]) => `<div class="nl-li"><span>${shipLine(k, s)}</span><small>в порту: ×${me.ships[k]}</small></div>`).join('');
    const away = me.voyages.map((v) => `<div class="nl-li"><span>⛵ ${esc(v.name)}: ${Object.entries(v.ships).map(([k, n]) => `${sIco(k)}×${n}`).join(' ')}</span>
      <small>${v.kind === 'trade' ? `везут ${fmt(v.qty)} ${rn(v.res)} → ${fmt(v.gold)} G · ` : ''}вернутся через ${left(v.until - t)}</small></div>`).join('');
    // 3) отправка
    let sendBox = '';
    if (this.seaTarget) {
      const camp = w?.seaCamps?.find((c: any) => c.id === this.seaTarget);
      const shipsIn = Object.entries(me.ships).filter(([, n]) => n > 0).map(([k, n]) => `<div class="nl-li"><span>${sIco(k)} ${esc(cat.ships[k].name)} (в порту ${n})</span><input class="nl-sin" data-s="${k}" type="number" min="0" max="${n}" value="${n}"></div>`).join('') || '<div class="nl-empty">Нет свободных кораблей.</div>';
      if (camp) sendBox = `<div class="nl-box hl"><h4>⚔️ Морской набег: «${esc(camp.name)}» (дальность ${camp.dist})</h4><h5>Корабли</h5>${shipsIn}
        <h5 style="margin-top:6px">Отряд</h5>${Object.entries(me.units).filter(([, n]) => n > 0).map(([k, n]) => `<div class="nl-li"><span>${uIco(k)} ${esc(cat.units[k].name)} (есть ${n})</span><input class="nl-rin" data-u="${k}" type="number" min="0" max="${n}" value="0"></div>`).join('') || '<div class="nl-empty">Нет войск — наймите во вкладке «Армия».</div>'}
        <div class="nl-row"><button type="button" class="nl-btn ok" data-a="sgo">Отплыть!</button><button type="button" class="nl-btn" data-a="snogo">Отмена</button></div>
        <p class="nl-dim">Дальность флота считается по самому «короткому» кораблю. Мест должно хватить на весь отряд. Добыча ограничена трюмом. Флот вернётся через ${camp.dist * cat.sea.minPerDist} мин.</p></div>`;
      else sendBox = `<div class="nl-box hl"><h4>💰 Заморский рынок (дальность ${cat.sea.tradeDist})</h4><h5>Корабли</h5>${shipsIn}
        <div class="nl-chips">${cat.res.filter((r) => (me.res[r] || 0) > 0).map((r) => `<button type="button" class="nl-chip${r === this.mres ? ' on' : ''}" data-a="sres" data-v="${r}">${ri(r)} ${rn(r)} ${fmt(me.res[r] || 0)}</button>`).join('')}</div>
        <div class="nl-form"><input id="nl-sq" type="number" min="1" value="${Math.min(1000, me.res[this.mres] || 0)}" placeholder="сколько"><button type="button" class="nl-btn ok" data-a="sgo">Отправить груз</button><button type="button" class="nl-btn" data-a="snogo">Отмена</button></div>
        <p class="nl-dim">Заморские купцы платят ${Math.round(cat.sea.tradeK * 100)}% опорной цены (казна — только 70%): ${ri(this.mres)} ${fmt(cat.ref[this.mres]! * cat.sea.tradeK)} G за штуку. Груз ограничен трюмами. Gold придёт, когда флот вернётся, через ${cat.sea.tradeDist * cat.sea.minPerDist} мин.</p></div>`;
    }
    const camps = (w?.seaCamps || []).map((c: any) => `<div class="nl-li${c.until > t ? ' off' : ''}"><span>🏝️ <b>${esc(c.name)}</b> <small>дальность ${c.dist} · оборона ${fmt(c.def)}</small></span><small>добыча: ${this.resRow(c.loot)}</small>
      ${c.until > t ? `<small class="nl-lock">разграблен, ещё ${left(c.until - t)}</small>` : `<button type="button" class="nl-btn sm" data-a="starget" data-v="${c.id}">Морской набег</button>`}</div>`).join('');
    return `${sendBox}
      ${coastal.length || yards ? '' : '<div class="nl-box hl">🌊 Судоверфь можно строить только на участке у воды. У вас пока нет прибрежной земли: ищите участки с пометкой «у воды» во вкладке «Земля».</div>'}
      ${yards}
      <div class="nl-box"><h4>Флот</h4><div class="nl-list">${fleet || '<div class="nl-empty">Кораблей в порту нет.</div>'}${away}</div></div>
      <div class="nl-box"><h4>Плавания</h4><div class="nl-list">${camps}<div class="nl-li"><span>💰 <b>Заморский рынок</b> <small>дальность ${cat.sea.tradeDist}</small></span><small>продать ресурсы на ${Math.round(cat.sea.tradeK * 100)}% опорной цены</small>
        <button type="button" class="nl-btn sm" data-a="starget" data-v="trade">Отправить груз</button></div></div>
        <p class="nl-dim">Лодка возит двоих и только на отмель рядом. Чем выше верфь, тем дальше ходят корабли: каравелла дойдёт куда угодно.</p></div>`;
  }

  private tab_era(): string {
    const me = this.me!, cat = this.cat!;
    const have = new Set<string>(); for (const p of me.parcels) for (const b of p.builds) if (b.done) have.add(b.kind);
    const oil = me.parcels.some((p) => p.oil);
    const rows = [1, 2, 3, 4].map((n) => {
      const e = cat.eras[n], cur = me.era >= n;
      const opens: Record<number, string> = { 1: 'дерево, камень, железо, мечи, луки, замки', 2: 'пороховая мельница, литейня, бастионы, мушкетёры, пушки', 3: 'сталь, паровой котёл, лесопилка и молот на пару, железная дорога, паровой таран', 4: 'нефтекачка, НПЗ, мазут/керосин/бензин, броневики' };
      const req = e ? e.req.map((r: string) => `${have.has(r) ? '✅' : '⬜'} ${esc(cat.builds[r].name)}`).join(' ') + (e.oil ? ` ${oil ? '✅' : '⬜'} нефтяная жила` : '') : '';
      const next = n === me.era + 1;
      return `<div class="nl-li${cur ? ' done' : next ? '' : ' off'}"><span><b>${n}. ${n === 1 ? 'Средневековье' : esc(e.name)}</b> ${cur ? '✅' : ''}</span><small>${opens[n]}</small>
        ${e && !cur ? `<small>${req} · грамота ${Math.ceil(e.ton * cat.cfg.TON_CROWN)} CROWN (≈${e.ton} TON)</small>` : ''}
        ${next ? `<button type="button" class="nl-btn ok" data-a="era">Получить грамоту эпохи</button>` : ''}</div>`;
    }).join('');
    return `<div class="nl-box"><h4>🏭 Промышленная революция</h4><p class="nl-dim">Гномы MiningCrown копают глубоко под землёй. Постройте шахту на наделе или графстве — гномы могут докопаться до нефти (на стейдже ~25% участков, до 100 жил за сезон). Кто первым поставит нефтекачку и НПЗ, тот получит пушки и броневики.</p>
      <div class="nl-list">${rows}</div><p class="nl-dim">Половина CROWN за грамоты сгорает.</p></div>`;
  }

  private tab_souls(): string {
    const me = this.me!, w = this.world;
    const certs = me.certs.map((c) => `<div class="nl-li"><span>${SCROLL_IMG} Грамота рождения · поселение №${c.pid + 1}</span><small>${c.state === 'sale' ? `на продаже за ${fmt(c.price)} CROWN` : `осталось ${left(c.until - Date.now())}`}</small>
      ${c.state === 'new' ? `<div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="center" data-v="${c.id}">Войти в мир</button><input id="nl-cp-${c.id}" type="number" min="1" value="450"><button type="button" class="nl-btn sm" data-a="csell" data-v="${c.id}">Продать</button></div>` : ''}</div>`).join('');
    const sale = (w?.certsForSale || []).map((c: any) => `<div class="nl-li"><span>${SCROLL_IMG} Поселение №${c.pid + 1} · ${esc(c.seller || '')}</span><small>${fmt(c.price)} CROWN</small><button type="button" class="nl-btn sm ok" data-a="cbuy" data-v="${c.id}">Купить</button></div>`).join('');
    return `<div class="nl-box"><h4>👶 Рождаемость</h4><p>Сейчас ≈ <b>${w?.births.perDay ?? 0}</b> рождений в сутки · всего родилось ${w?.births.total ?? 0} · в очереди ${w?.births.queue ?? 0}</p>
      <p class="nl-dim">Мир даёт 30 рождений в сутки + 2% на каждый жилой дом (сруб/каменный дом, если на складе есть еда). Если очередь нерождённых душ пуста — в поселении появляется вольный житель: бесплатный работник лорда.</p></div>
      <div class="nl-box"><h4>⏳ Очередь нерождённых душ</h4><p>${me.queuePos ? `Вы в очереди: место ${me.queuePos}.` : 'Вы гражданин и можете играть сразу. Встать в очередь можно для теста механики.'}</p>
        <button type="button" class="nl-btn" data-a="${me.queuePos ? 'qleave' : 'qjoin'}">${me.queuePos ? 'Выйти из очереди' : 'Встать в очередь (тест)'}</button></div>
      ${certs ? `<div class="nl-box hl"><h4>Мои грамоты</h4><div class="nl-list">${certs}</div><p class="nl-dim">72 часа: войти в мир или продать место. Продавец получает 90%, 5% сгорает, 5% — лорду поселения.</p></div>` : ''}
      <div class="nl-box"><h4>Рынок грамот рождения</h4>${sale || '<div class="nl-dim">Пока никто не продаёт.</div>'}</div>`;
  }

  private tab_log(): string {
    return `<div class="nl-box"><div class="nl-list">${this.me!.log.map((l) => `<div class="nl-li"><span>${scrollIco(esc(l.text))}</span><small>${new Date(l.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></div>`).join('') || '<div class="nl-empty">Пусто.</div>'}</div></div>`;
  }

  // ───────── действия ─────────
  private num(id: string, def = 0): number { const v = Number((this.body.querySelector('#' + id) as HTMLInputElement | null)?.value); return Number.isFinite(v) && v > 0 ? Math.floor(v) : def; }
  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!b || (b as HTMLButtonElement).disabled) return;
    const a = b.dataset.a!, v = b.dataset.v || '', n = Number(b.dataset.n || 0);
    switch (a) {
      case 'sel': this.sel = Number(v); this.render(); break;
      case 'hydra': { const cur = hydraDevInfo()?.n ?? 0; setHydraDev(v === 'reset' ? null : v[0] === 'd' ? cur + Number(v.slice(1)) : Number(v)); this.render(); break; }
      case 'perk': { const [perk, term] = v.split(':'); void this.act('perk_buy', { perk, term: term || '' }, 'Готово!'); break; }
      case 'pack': void this.act('pack', { pack: v }, 'Пакет получен!'); break;
      case 'faucet': void this.act('faucet', {}, 'Тестовое пополнение зачислено'); break;
      case 'deposit': void this.deposit(); break;
      case 'here': this.here = null; void this.loadHere(); break;
      case 'dsel': this.selDom = this.selDom === Number(v) ? -1 : Number(v); this.render(); break;
      case 'dbuy': void this.act('domain_buy', { dom: Number(v) }, 'Владение ваше!'); break;
      case 'dtax': if (n >= 1) void this.act('domain_tax', { dom: Number(v), tax: n }); break;
      case 'buy': { const c = this.d.currentParcel(); void this.act('land_buy', { pid: Number(v), ocean: !!c?.ocean }, `Участок №${Number(v) + 1} ваш!`); break; }
      case 'build': void this.act('build', { pid: this.sel, kind: v }, 'Стройка начата'); break;
      case 'speed': void this.act('speed', { id: v }, 'Готово!'); break;
      case 'demolish': void this.act('demolish', { id: v }); break;
      case 'job': if (n >= 0) void this.act('assign', { pid: this.sel, job: v, n }); break;
      case 'wsel': this.wsel = Number(v) || 0; this.render(); break;
      case 'wjob': { const err = this.d.workerJob?.(this.wsel, v || null) || ''; if (err) this.d.toast(err); this.render(); break; }
      case 'whire': { const err = this.d.workerHire?.() || ''; if (err) this.d.toast(err); else this.wsel = Math.max(0, (this.d.workers?.()?.n || 1) - 1); this.render(); break; }
      case 'kpost': void this.act('contract_post', { wage: this.num('nl-kw', 50000), hours: this.num('nl-kh', 8) }, 'Вакансия открыта'); break;
      case 'kaccept': void this.act('contract_accept', { id: v }, 'Вы наняты'); break;
      case 'kcancel': void this.act('contract_cancel', { id: v }); break;
      case 'mres': this.mres = v; this.book = null; this.render(); void this.loadBook().then(() => this.render()); break;
      case 'osell': case 'obuy': void this.act('order', { side: a === 'osell' ? 'sell' : 'buy', res: this.mres, qty: this.num('nl-mq'), price: this.num('nl-mp') }, 'Заявка принята').then(() => this.loadBook().then(() => this.render())); break;
      case 'ocancel': void this.act('cancel', { id: v }).then(() => this.loadBook().then(() => this.render())); break;
      case 'nsell': case 'nbuy': void this.act('npc', { side: a === 'nsell' ? 'sell' : 'buy', res: this.mres, qty: this.num('nl-nq') }, 'Сделка с казной'); break;
      case 'rec': void this.act('recruit', { unit: v, n }, 'Нанято'); break;
      case 'target': this.raidTarget = v; this.render(); this.body.scrollTop = 0; break;
      case 'nogo': this.raidTarget = null; this.render(); break;
      case 'go': void this.goRaid(); break;
      case 'era': void this.act('era', {}, 'Новая эпоха!'); break;
      case 'qjoin': void this.act('queue_join'); break;
      case 'qleave': void this.act('queue_leave'); break;
      case 'center': void this.act('cert_enter', { id: v }, 'Добро пожаловать в мир'); break;
      case 'csell': void this.act('cert_sell', { id: v, price: this.num('nl-cp-' + v, 450) }, 'Выставлено'); break;
      case 'cbuy': void this.act('cert_buy', { id: v }, 'Грамота куплена'); break;
      // ── судоверфь и флот ──
      case 'ybuild': void this.act('build', { pid: Number(v), kind: 'shipyard' }, 'Судоверфь заложена'); break;
      case 'yup': void this.act('upgrade', { id: v }, 'Улучшение начато'); break;
      case 'sbuild': void this.act('ship_build', { pid: Number(b.dataset.p), type: v }, 'Корабль заложен'); break;
      case 'scancel': void this.act('ship_cancel', { id: v }); break;
      case 'starget': this.seaTarget = v; this.render(); this.body.scrollTop = 0; break;
      case 'snogo': this.seaTarget = null; this.render(); break;
      case 'sres': this.mres = v; this.render(); break;
      case 'sgo': void this.goSea(); break;
    }
  }
  private async goSea(): Promise<void> {
    const ships: Res = {}, units: Res = {};
    this.body.querySelectorAll<HTMLInputElement>('.nl-sin').forEach((i) => { const n = Math.floor(Number(i.value) || 0); if (n > 0) ships[i.dataset.s!] = n; });
    this.body.querySelectorAll<HTMLInputElement>('.nl-rin').forEach((i) => { const n = Math.floor(Number(i.value) || 0); if (n > 0) units[i.dataset.u!] = n; });
    const target = this.seaTarget; if (!target) return;
    if (target === 'trade') {
      const r = await this.act('sea_trade', { res: this.mres, qty: this.num('nl-sq'), ships }, 'Флот ушёл за море');
      if (r?.ok) { this.seaTarget = null; this.render(); }
      return;
    }
    const r = await this.act('sea_raid', { target, units, ships });
    if (r?.ok) {
      this.seaTarget = null;
      const x = r.raid; const loot = Object.entries(x.loot || {}).map(([k, v]) => `${ri(k)}${fmt(v as number)}`).join(' ');
      this.d.toast(x.win ? `Победа на море! ${loot || ''}` : `Отбиты: ${fmt(x.A)} против ${fmt(x.D)}`, x.win);
      this.lastWorld = 0; void this.load(false);
    }
  }
  private async deposit(): Promise<void> {
    const items = this.d.takeBackpack();
    if (!Object.values(items).some((x) => x > 0)) { this.d.toast('Рюкзак пуст: натаскайте ресурсы в мире.'); return; }
    const r = await this.act('deposit', { items });
    if (!r || !r.ok) { this.d.returnBackpack(items); return; }
    if (r.back && Object.keys(r.back).length) { this.d.returnBackpack(r.back); this.d.toast('Часть не принята: лимит сдачи в этот час. Остаток вернулся в рюкзак.'); }
    else this.d.toast('Сдано на склад', true);
  }
  private async goRaid(): Promise<void> {
    const units: Res = {};
    this.body.querySelectorAll<HTMLInputElement>('.nl-rin').forEach((i) => { const n = Math.floor(Number(i.value) || 0); if (n > 0) units[i.dataset.u!] = n; });
    const target = this.raidTarget; this.raidTarget = null;
    const r = await this.act('raid', { target, units });
    if (r?.ok) {
      const x = r.raid; const loot = Object.entries(x.loot || {}).map(([k, v]) => `${ri(k)}${fmt(v as number)}`).join(' ');
      this.d.toast(x.win ? `Победа! ${loot || ''}` : `Отбиты: ${fmt(x.A)} против ${fmt(x.D)}`, x.win);
      this.lastWorld = 0; void this.load(false);
    }
  }
}

function injectStyle(): void {
  if (document.getElementById('nl-style')) return;
  const s = document.createElement('style'); s.id = 'nl-style';
  s.textContent = `
  #nl-root .nl-ok{color:#8fe3a0}
  #kg-ov .kg-lock{display:none!important}
  #kg-ov .kg-newb{box-shadow:0 0 0 2px #ffd34d,0 0 14px #ffd34d!important}
  /* Постоянные кнопки разделов на экране игры — дугой у правого края (Олег 07.10: «не через одну корону»). */
  ${DOCK_ON ? '#kg-nl-btn{display:none!important}' : ''}
  #nl-dock{position:absolute;left:0;top:0;width:0;height:0;z-index:3;pointer-events:none}
  .kg-mapping #nl-dock{display:none}
  #nl-dock .nl-dock-b{position:absolute;width:50px;height:50px;margin:-25px 0 0 -25px;padding:0;border-radius:50%;border:2px solid #ffd166;cursor:pointer;pointer-events:auto;touch-action:manipulation;
    background:radial-gradient(circle at 35% 28%,#6a4f26,#2a1e0d 72%);box-shadow:0 4px 10px rgba(0,0,0,.55),inset 0 -4px 8px rgba(0,0,0,.4),0 0 0 3px rgba(20,14,6,.55);
    display:flex;align-items:center;justify-content:center;color:#f3ead6;animation:nl-dock-in .5s cubic-bezier(.2,.9,.3,1.2) both;animation-delay:calc(var(--i,0)*70ms + .35s);transition:transform .14s ease,filter .14s ease}
  #nl-dock .nl-dock-b:active{transform:scale(.9);filter:brightness(1.3)}
  #nl-dock .nl-dock-b.more{border-color:#cdb98a;background:radial-gradient(circle at 35% 28%,#4d473c,#1f1b14 72%)}
  #nl-dock .nl-fan-i{font-size:23px;line-height:1;pointer-events:none}
  #nl-dock .nl-fan-n{position:absolute;right:100%;top:50%;transform:translateY(-50%);margin-right:6px;font:800 10.5px/1 system-ui,sans-serif;white-space:nowrap;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;pointer-events:none}
  @keyframes nl-dock-in{from{opacity:0;transform:translateX(46px) scale(.5)}to{opacity:1;transform:none}}
  @media (prefers-reduced-motion:reduce){#nl-dock .nl-dock-b{animation:none}}
  #nl-fan .nl-fan-b.in-dock{display:none}
  #nl-root .nl-reg{margin:12px 0 6px;font:800 13px/1.2 system-ui,sans-serif;color:#ffd166}
  #nl-root .nl-dom{border:1px solid rgba(255,209,102,.22);border-radius:10px;margin-bottom:6px;overflow:hidden;background:rgba(255,255,255,.03)}
  #nl-root .nl-dom.mine{border-color:#ffd166;background:rgba(255,209,102,.1)}
  #nl-root .nl-dom-h{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;padding:10px 12px;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
  #nl-root .nl-dom-h small{opacity:.85;white-space:nowrap}
  #nl-root .nl-dom-b{padding:0 12px 10px;animation:nl-dom-open .2s ease both}
  @keyframes nl-dom-open{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
  #nl-fan{position:fixed;inset:0;z-index:79;display:none;background:rgba(6,5,3,.38)}
  #nl-fan.open{display:block}
  #nl-fan .nl-fan-b{position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;padding:0;border-radius:50%;border:2px solid #ffd166;cursor:pointer;
    background:radial-gradient(circle at 35% 28%,#6a4f26,#2a1e0d 72%);box-shadow:0 4px 10px rgba(0,0,0,.6),inset 0 -4px 8px rgba(0,0,0,.4),0 0 0 3px rgba(20,14,6,.7);
    display:flex;align-items:center;justify-content:center;color:#f3ead6;animation:nl-fan-in .26s cubic-bezier(.2,.9,.3,1.25) both;animation-delay:calc(var(--i,0)*22ms)}
  #nl-fan .nl-fan-b:active{filter:brightness(1.25)}
  #nl-fan .nl-fan-i{font-size:25px;line-height:1;pointer-events:none}
  #nl-fan .nl-fan-n{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;font:800 10.5px/1 system-ui,sans-serif;white-space:nowrap;color:#fff;
    text-shadow:0 1px 3px #000,0 0 6px #000;pointer-events:none}
  @keyframes nl-fan-in{from{transform:translate(var(--dx,0),var(--dy,0)) scale(.3);opacity:0}to{transform:none;opacity:1}}
  @media (prefers-reduced-motion:reduce){#nl-fan .nl-fan-b{animation:none}}
  #nl-root{position:fixed;inset:0;z-index:80;display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.35);font-family:inherit;color:#f3ead6}
  #nl-root.open{display:flex;animation:nl-dim-in .22s ease-out both}
  #nl-root.open .nl-card{animation:nl-card-in .28s cubic-bezier(.2,.85,.25,1) both}
  #nl-root.closing{animation:nl-dim-out .19s ease-in both}
  #nl-root.closing .nl-card{animation:nl-card-out .19s ease-in both}
  #nl-root .nl-body.nl-swap{animation:nl-swap-in .2s ease-out both}
  #nl-root .nl-btn,#nl-root .nl-chip,#nl-root .nl-tabs button{transition:transform .12s ease,filter .12s ease,background-color .15s ease}
  #nl-root .nl-btn:active,#nl-root .nl-chip:active,#nl-root .nl-tabs button:active{transform:scale(.95);filter:brightness(1.15)}
  @keyframes nl-dim-in{from{background:rgba(0,0,0,0)}to{background:rgba(0,0,0,.35)}}
  @keyframes nl-dim-out{from{background:rgba(0,0,0,.35)}to{background:rgba(0,0,0,0)}}
  @keyframes nl-card-in{from{transform:translateY(28px) scale(.985);opacity:0}to{transform:none;opacity:1}}
  @keyframes nl-card-out{from{transform:none;opacity:1}to{transform:translateY(24px);opacity:0}}
  @keyframes nl-swap-in{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}
  @media (prefers-reduced-motion:reduce){#nl-root.open,#nl-root.open .nl-card,#nl-root.closing,#nl-root.closing .nl-card,#nl-root .nl-body.nl-swap{animation:none}}
  #nl-root .nl-card{width:min(640px,100vw);height:min(86vh,860px);display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(36,28,16,.97),rgba(18,14,9,.98));
    border:1px solid rgba(255,209,102,.35);border-bottom:0;border-radius:18px 18px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.5);overflow:hidden}
  @media (min-width:700px){#nl-root{align-items:center}#nl-root .nl-card{border-radius:18px;border-bottom:1px solid rgba(255,209,102,.35)}}
  #nl-root .nl-head{display:flex;align-items:center;gap:10px;padding:12px 14px 8px}
  #nl-root .nl-head>b{font-size:17px;color:#ffd166;letter-spacing:.3px;white-space:nowrap}
  #nl-root .nl-bal{flex:1;text-align:right;font-weight:800;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #nl-root .nl-bal i{opacity:.4;font-style:normal}
  #nl-root .nl-x{flex:none;width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.3);color:#fff;font-size:15px;cursor:pointer}
  #nl-root .nl-tabs{display:flex;gap:6px;overflow-x:auto;padding:0 12px 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
  #nl-root .nl-tabs::-webkit-scrollbar{display:none}
  #nl-root .nl-tabs button{flex:none;border:1px solid rgba(255,209,102,.25);background:rgba(255,255,255,.04);color:#f3ead6;border-radius:20px;padding:7px 11px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
  #nl-root .nl-tabs button.on{background:linear-gradient(180deg,#ffd166,#e0a93a);color:#2a1d05;border-color:transparent}
  #nl-root .nl-body{flex:1;overflow-y:auto;padding:4px 12px 12px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
  #nl-root .nl-foot{padding:6px 12px calc(6px + env(safe-area-inset-bottom));font-size:11px;opacity:.55;text-align:center}
  #nl-root .nl-box{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:10px 12px;margin:8px 0}
  #nl-root .nl-box.hl{border-color:rgba(255,209,102,.45);background:rgba(255,209,102,.07)}
  #nl-root h4{margin:0 0 6px;font-size:14px;color:#ffd166}
  #nl-root h5{margin:0 0 4px;font-size:12px;opacity:.7}
  #nl-root p{margin:4px 0;font-size:13px;line-height:1.35}
  #nl-root .nl-dim{opacity:.62;font-size:12px}
  #nl-root .nl-empty{opacity:.6;font-size:13px;padding:10px 2px}
  #nl-root .nl-note{font-size:12.5px;background:rgba(126,231,135,.08);border:1px solid rgba(126,231,135,.25);border-radius:10px;padding:7px 10px;margin:8px 0}
  #nl-root .nl-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}
  #nl-root .nl-stats>div{background:rgba(0,0,0,.25);border-radius:10px;padding:7px 8px;min-width:0}
  #nl-root .nl-stats small{display:block;font-size:10.5px;opacity:.6}
  #nl-root .nl-stats b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
  #nl-root .nl-reslist{display:grid;grid-template-columns:repeat(2,1fr);gap:5px}
  #nl-root .nl-res{display:flex;flex-direction:column;background:rgba(0,0,0,.22);border-radius:9px;padding:6px 8px;font-size:12px}
  #nl-root .nl-res b{font-size:14px}
  #nl-root .up{color:#7ee787} #nl-root .dn{color:#ff8b7a}
  #nl-root .nl-res em{font-style:normal;font-size:11px}
  #nl-root .nl-list{display:flex;flex-direction:column;gap:5px}
  #nl-root .nl-li{display:flex;flex-direction:column;gap:3px;background:rgba(0,0,0,.2);border-radius:10px;padding:8px 10px;font-size:13px}
  #nl-root .nl-li small{font-size:11.5px;opacity:.8}
  #nl-root .nl-li.off{opacity:.55}
  #nl-root .nl-li.done{border-left:3px solid #7ee787}
  #nl-root .nl-lock{color:#ffb86b;opacity:1!important}
  #nl-root .nl-c{white-space:nowrap}
  #nl-root .nl-c.bad{color:#ff8b7a}
  #nl-root .nl-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  #nl-root .nl-btn{border:0;border-radius:10px;padding:9px 12px;font-weight:800;font-size:13px;cursor:pointer;background:rgba(255,255,255,.1);color:#fff}
  #nl-root .nl-btn.ok{background:linear-gradient(180deg,#ffd166,#e0a93a);color:#2a1d05}
  #nl-root .nl-btn.sm{padding:6px 10px;font-size:12px;align-self:flex-start}
  #nl-root .nl-btn:disabled{opacity:.45}
  #nl-root .nl-btn:active{transform:scale(.97)}
  #nl-root .nl-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  #nl-root .nl-grid3 .nl-btn{display:flex;flex-direction:column;gap:3px;text-align:left}
  #nl-root .nl-grid3 small{font-weight:600;font-size:11px;opacity:.85}
  #nl-root .nl-chips{display:flex;gap:5px;overflow-x:auto;padding:6px 0 2px;scrollbar-width:none}
  #nl-root .nl-chips::-webkit-scrollbar{display:none}
  #nl-root .nl-chip{flex:none;border:1px solid rgba(255,255,255,.15);background:rgba(0,0,0,.25);color:#f3ead6;border-radius:16px;padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
  #nl-root .nl-chip.on{border-color:#ffd166;color:#ffd166}
  #nl-root .nl-step{display:flex;align-items:center;gap:8px;align-self:flex-start}
  #nl-root .nl-step button{width:36px;height:32px;border-radius:9px;border:0;background:rgba(255,255,255,.12);color:#fff;font-size:18px;font-weight:900;cursor:pointer}
  #nl-root .nl-step b{min-width:22px;text-align:center;font-size:15px}
  #nl-root .nl-form{display:flex;gap:6px;flex-wrap:wrap}
  #nl-root input{width:96px;min-width:0;flex:1 1 80px;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.2);border-radius:9px;color:#fff;padding:8px;font-size:14px}
  #nl-root .nl-rin,#nl-root .nl-sin{flex:none;width:80px;align-self:flex-start}
  #nl-root .nl-prog{height:6px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden}
  #nl-root .nl-prog i{display:block;height:100%;background:linear-gradient(90deg,#e0a93a,#ffd166)}
  #nl-root .nl-book{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0}
  #nl-root .nl-book>div{background:rgba(0,0,0,.22);border-radius:10px;padding:6px 8px}
  #nl-root .nl-ob{display:flex;justify-content:space-between;font-size:12.5px;padding:2px 0}
  #nl-root .nl-ob.ask span{color:#ff8b7a} #nl-root .nl-ob.bid span{color:#7ee787}
  @media (max-width:420px){#nl-root .nl-grid3{grid-template-columns:1fr}#nl-root .nl-stats{grid-template-columns:repeat(2,1fr)}}
  /* Олег 13.10 (8): панель Новых Земель открывается по центру, как остальные окна мира, в том же стиле «Ампир». */
  #nl-root{align-items:center}
  #nl-root .nl-card{width:min(640px,96vw);height:min(86vh,860px);background:linear-gradient(180deg,rgba(40,29,16,.97),rgba(19,14,8,.98));border:1px solid #c9a24a;border-radius:8px;
    box-shadow:inset 0 0 0 3px rgba(16,11,6,.92),inset 0 0 0 4px rgba(201,162,74,.5),0 10px 34px rgba(0,0,0,.62)}
  @media (min-width:700px){#nl-root .nl-card{border-radius:8px;border-bottom:1px solid #c9a24a}}
  #nl-root .nl-head{margin:0 10px;padding:14px 4px 8px;background:linear-gradient(90deg,rgba(201,162,74,0),#c9a24a 18%,#f4dc92 50%,#c9a24a 82%,rgba(201,162,74,0)) bottom/100% 1px no-repeat}
  #nl-root .nl-head>b,#nl-root h4{font-family:Georgia,'Times New Roman',serif;font-weight:700;letter-spacing:.05em;color:#f1d58a}
  #nl-root .nl-x{border:1px solid rgba(201,162,74,.55);border-radius:6px;color:#f1d58a}
  #nl-root .nl-tabs{padding-top:8px}
  #nl-root .nl-tabs button{border-radius:6px;border-color:rgba(201,162,74,.5)}
  #nl-root .nl-tabs button.on{background:linear-gradient(180deg,#f4dc92,#c9912e);border-color:#f4dc92}
  #nl-root .nl-box{border-radius:6px;border-color:rgba(201,162,74,.22);background:rgba(0,0,0,.2)}
  #nl-root .nl-foot{padding-bottom:10px}
  #nl-root .nl-tabs button{display:inline-flex;align-items:center;gap:6px;padding:5px 11px 5px 5px;font-family:Georgia,'Times New Roman',serif}
  #nl-root .nl-ei{width:26px;height:26px;border-radius:50%;flex:none;box-shadow:0 0 0 1px #c9a24a;pointer-events:none;-webkit-user-drag:none}
  /* Олег 13.10 (14): панель Новых Земель — те же шрифты (Philosopher, заголовки Forum), золотые уголки и виньетка под заголовком, что у остальных окон мира. */
  #nl-root,#nl-root *{font-family:'Philosopher',Georgia,'Times New Roman',serif!important}
  #nl-root .nl-head>b,#nl-root h4{font-family:'Forum',Georgia,'Times New Roman',serif!important;font-weight:400;letter-spacing:.07em}
  #nl-root .nl-head>b{font-size:20px}
  #nl-root h4{font-size:16px}
  #nl-root .nl-card{background:url(assets/icons/empire/orn-tl.webp) left 3px top 3px/38px no-repeat,url(assets/icons/empire/orn-tr.webp) right 3px top 3px/38px no-repeat,url(assets/icons/empire/orn-bl.webp) left 3px bottom 3px/38px no-repeat,url(assets/icons/empire/orn-br.webp) right 3px bottom 3px/38px no-repeat,
    linear-gradient(180deg,rgba(44,31,17,.84),rgba(19,14,8,.93)),#1c140b url(assets/icons/empire/wood.webp) center/cover no-repeat}
  #nl-root .nl-head{margin:0 16px;padding:16px 4px 20px;background:url(assets/icons/empire/orn-div.webp) center bottom/190px auto no-repeat}
  `;
  document.head.appendChild(s);
}

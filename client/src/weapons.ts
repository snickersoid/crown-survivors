import type { ModelKey } from './assets/models';
import { SPECIAL } from './systems/upgrades';
import { t } from './i18n';


/**
 * Каталог оружия для «Оружейной» (магазин-витрина).
 * Это реальные оружейные модели, уже загруженные в игру (см. assets/models.ts),
 * которые можно предлагать игрокам как товар в слот оружия.
 * ЦЕНЫ НАМЕРЕННО НЕ ЗАДАНЫ — витрина для согласования ассортимента.
 */
/** Оружие со своей текстурой (Meshy): ТОП-«золото» его НЕ перекрашивает — остаётся только свечение. */
export const OWN_LOOK_WEAPONS = new Set<ModelKey>(['bow-eldritch']);

export interface WeaponDef {
  id: string;
  name: string;
  icon: string;            // эмодзи-иконка для карточки
  model: ModelKey;         // 3D-модель оружия в игре
  classId: string;         // герой класса (heroes.ts id), для которого это оружие «родное»
  className: string;       // отображаемое имя класса
  blurb: string;
  golden?: boolean;        // ТОП-награда: при надевании оружие светится огненно-золотым
  price?: number;          // цена в Gold (Crownville). undefined = цена не задана
  /** на СТЕЙДЖЕ выдаётся бесплатно (тест), на проде — за price. */
  stageFree?: boolean;
}

/**
 * Формат ценника для карточек магазина.
 * ≥1 млн → «10 млн»; меньше → «10 000» (за игру для скилов).
 */
export function priceLabel(price: number): string {
  if (price >= 1_000_000) {
    const m = price / 1_000_000;
    return t('w.priceMln', { n: Number.isInteger(m) ? m : m.toFixed(1) });
  }
  return price.toLocaleString('ru-RU');
}

export const WEAPONS: WeaponDef[] = [
  {
    id: 'sword',
    name: t('w.sword.name'),
    icon: '⚔️',
    model: 'sword',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.sword.blurb'),
    price: 10000000,
  },
  {
    id: 'axe',
    name: t('w.axe.name'),
    icon: '🪓',
    model: 'axe',
    classId: 'paladin',
    className: t('w.cls-barbarian'),
    blurb: t('w.axe.blurb'),
    price: 10000000,
  },
  {
    id: 'bow',
    name: t('w.bow.name'),
    icon: '🏹',
    model: 'bow',
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.bow.blurb'),
    price: 10000000,
  },
  // СТЕЙДЖ (задача Олега 2026-09-28): скачанный 3D-лук «Wooden Recurve Bow» (Meshy LFrHSA).
  // Купил и надел в инвентаре → лук в ЛЕВОМ кулаке Стража/Берегини (в оружейной и в бою).
  // Олег 28.09: в продаже и на ПРОДЕ; карточка — только наше 3D-превью (без эмодзи-заглушки);
  // на СТЕЙДЖЕ покупается бесплатно (stageFree).
  {
    id: 'bowforest',
    name: t('w.bowforest.name'),
    icon: '',
    model: 'bow-forest' as ModelKey,
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.bowforest.blurb'),
    price: 10000000,
    stageFree: true,
  },
  {
    id: 'staff',
    name: t('w.staff.name'),
    icon: '🔮',
    model: 'staff',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.staff.blurb'),
    price: 10000000,
  },
  // --- Новый арсенал (докачанные модели KayKit) ---
  {
    id: 'sword2h',
    name: t('w.sword2h.name'),
    icon: '🗡️',
    model: 'sword2h',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.sword2h.blurb'),
    price: 30000000,
  },
  {
    id: 'shield',
    name: t('w.shield.name'),
    icon: '🛡️',
    model: 'shield',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.shield.blurb'),
    price: 18000000,
  },
  {
    id: 'axe2h',
    name: t('w.axe2h.name'),
    icon: '🪓',
    model: 'axe2h',
    classId: 'paladin',
    className: t('w.cls-barbarian'),
    blurb: t('w.axe2h.blurb'),
    price: 30000000,
  },
  {
    id: 'crossbow',
    name: t('w.crossbow.name'),
    icon: '🎯',
    model: 'crossbow',
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.crossbow.blurb'),
    price: 35000000,
  },
  {
    id: 'dagger',
    name: t('w.dagger.name'),
    icon: '🔪',
    model: 'dagger',
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.dagger.blurb'),
    price: 25000000,
  },
  {
    id: 'wand',
    name: t('w.wand.name'),
    icon: '✨',
    model: 'wand',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.wand.blurb'),
    price: 20000000,
  },
  {
    id: 'spellbook',
    name: t('w.spellbook.name'),
    icon: '📖',
    model: 'spellbook',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.spellbook.blurb'),
    price: 28000000,
  },
  {
    id: 'staff2',
    name: t('w.staff2.name'),
    icon: '🪄',
    model: 'staff2',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.staff2.blurb'),
    price: 35000000,
  },
  // --- ТОП-награды турнира (огненно-золотые, выдаются вручную победителям) ---
  {
    id: 'topsword',
    name: t('w.topsword.name'),
    icon: '🌟',
    model: 'sword2h',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.topsword.blurb'),
    price: 500000000,
    golden: true,
  },
  {
    id: 'topbow',
    name: t('w.topbow.name'),
    icon: '🌟',
    // СТЕЙДЖ (Дрон 03.10): вместо KayKit-лука — «Eldritch Longbow» (Meshy), в родной расцветке.
    model: ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/mps/' ? 'bow-eldritch' : 'bow',
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.topbow.blurb'),
    price: 500000000,
    golden: true,
  },
];

/** Оружие, «родное» для героя (по классу). */
export function weaponForHero(heroId: string): WeaponDef | undefined {
  return WEAPONS.find((w) => w.classId === heroId);
}

/**
 * Скилы как товар для «Оружейной».
 * Каталог строится из классовых спец-прокачек (systems/upgrades.ts SPECIAL) —
 * тех самых способностей, что выпадают при лвл-апе. Здесь они выставлены
 * витриной по классам (цены/покупка — следующий этап, как и у оружия).
 */
export interface SkillDef {
  id: string;
  name: string;
  icon: string;
  classId: string;
  className: string;
  blurb: string;
  price?: number;          // цена в Gold за скил на ОДНУ игру
}

/** Цена скила: разовая покупка на одну игру. */
export const SKILL_PRICE = 10_000;

const CLASS_NAMES: Record<string, string> = {
  knight: t('w.cls-knight'),
  paladin: t('w.cls-barbarian'),
  archer: t('w.cls-archer'),
  mage: t('w.cls-mage'),
};

export const SKILLS: SkillDef[] = Object.entries(SPECIAL).flatMap(([classId, ups]) =>
  ups.map((u) => ({
    id: u.id,
    name: u.title,
    icon: u.icon,
    classId,
    className: CLASS_NAMES[classId] ?? classId,
    blurb: u.description,
    price: SKILL_PRICE,
  })),
);

/** Скилы, «родные» для героя (по классу). */
export function skillsForHero(heroId: string): SkillDef[] {
  return SKILLS.filter((s) => s.classId === heroId);
}

/**
 * Скины (косметика) как товар для «Оружейной».
 * Это реальные образы-текстуры из библиотеки KayKit Adventurers
 * (assets/kaykit/adv/*_texture.png), уже лежащие в public/ — их можно
 * надеть на риг любого класса как альтернативный внешний вид.
 * `tex` — файл текстуры в библиотеке (пруф, что скин реально есть).
 * ЦЕНЫ НАМЕРЕННО НЕ ЗАДАНЫ — витрина для согласования ассортимента.
 */
export interface SkinDef {
  id: string;
  name: string;
  icon: string;
  classId: string;         // герой класса, для которого этот образ «родной»
  className: string;
  blurb: string;
  tex: string;             // путь к текстуре образа в библиотеке ('' — если у модели своя вшитая расцветка)
  model?: ModelKey;        // боевая 3D-модель образа (в бою/для превью, если нет previewModel)
  price?: number;          // цена в Gold (Crownville). undefined = цена не задана
  // --- Расширенный «скин-облик» со своей 3D-моделью (напр. Страж Леса): скин может
  //     переопределять модель/риг/оружие героя. Пусто у обычных текстур-скинов. ---
  previewModel?: ModelKey; // СТАТИЧНАЯ модель для оружейной/экрана выбора (боевая = model)
  scale?: number;          // масштаб модели скина, если отличается от героя
  weapon?: ModelKey;       // оружие в руке для этого облика
  weaponHand?: 'left' | 'right';
  weaponScale?: number;
  weaponRot?: [number, number, number];
  archerRig?: boolean;     // процедурная поза стрельбы из лука (Страж Леса)
  noTint?: boolean;        // не накладывать классовую тонировку (у меша своя расцветка)
  anyClass?: boolean;      // Дрон 02.10 (стейдж): облик-скин надевается на тело любого класса
  weaponRotBy?: Record<string, [number, number, number]>;   // хват оружия по классу героя (у облика свой скелет кисти)
}

export const SKINS: SkinDef[] = [
  // --- Рыцарь ---
  {
    id: 'skin-knight-steel', name: t('w.skin-knight-steel.name'), icon: '🛡️',
    classId: 'knight', className: t('w.cls-knight'), tex: 'assets/kaykit/adv/knight_texture.png',
    model: 'adv-knight',
    blurb: t('w.skin-knight-steel.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-knight-rogue', name: t('w.skin-knight-rogue.name'), icon: '🗡️',
    classId: 'knight', className: t('w.cls-knight'), tex: 'assets/kaykit/adv/rogue_texture.png',
    model: 'adv-rogue',
    blurb: t('w.skin-knight-rogue.blurb'),
    price: 6000000,
  },
  // --- Варвар ---
  {
    id: 'skin-barb-berserk', name: t('w.skin-barb-berserk.name'), icon: '🪓',
    classId: 'paladin', className: t('w.cls-barbarian'), tex: 'assets/kaykit/adv/barbarian_texture.png',
    model: 'adv-barbarian',
    blurb: t('w.skin-barb-berserk.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-barb-druid', name: t('w.skin-barb-druid.name'), icon: '🌿',
    classId: 'paladin', className: t('w.cls-barbarian'), tex: 'assets/kaykit/adv/druid_texture.png',
    blurb: t('w.skin-barb-druid.blurb'),
    price: 7000000,
  },
  // --- Лучник ---
  {
    // Страж Леса — премиум-облик лучника (кастомная 3D-модель, Meshy). Покупка ТОЛЬКО за
    // монету #Crown (Gold). В ОРУЖЕЙНОЙ/на экране выбора — СТАТИЧНЫЙ меш (стоит), в АРЕНЕ —
    // анимированный ригнутый меш с луком в левой руке; геймплей-числа = как у стокового лучника.
    id: 'skin-arch-forest', name: t('w.skin-arch-forest.name'), icon: '🌲',
    classId: 'archer', className: t('w.cls-archer'), tex: '',
    model: 'forest-warden-anim',      // бой: анимированный риг
    previewModel: 'forest-warden',    // оружейная: статичная модель
    blurb: t('w.skin-arch-forest.blurb'),
    price: 30000000,
    scale: 1.58,
    weapon: 'bow', weaponHand: 'left', weaponScale: 0.45, weaponRot: [90, 0, 180], // как на стейдже: Y=0 — плоскостью к камере, Z=180 рогами к телу (28.09)
    archerRig: true, noTint: true,
  },
  {
    // Берегиня Леса (Олег 28.09) — женский облик лучника, ПРОД-скин как Страж Леса: тот же
    // скелет/лук в левой руке/поза стрельбы; в оружейной статичная, в боях ригнутая; цена = Стражу.
    id: 'skin-arch-beregina', name: t('w.skin-arch-beregina.name'), icon: '🌿',
    classId: 'archer', className: t('w.cls-archer'), tex: '',
    model: 'beregina-anim',           // бой: анимированный риг
    previewModel: 'beregina',         // оружейная: статичная модель
    blurb: t('w.skin-arch-beregina.blurb'),
    price: 30000000,
    scale: 1.58,
    weapon: 'bow', weaponHand: 'left', weaponScale: 0.45, weaponRot: [90, 0, 180],
    archerRig: true, noTint: true,
  },
  {
    id: 'skin-arch-ranger', name: t('w.skin-arch-ranger.name'), icon: '🏹',
    classId: 'archer', className: t('w.cls-archer'), tex: 'assets/kaykit/adv/ranger_texture.png',
    model: 'adv-ranger',
    blurb: t('w.skin-arch-ranger.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-arch-druid', name: t('w.skin-arch-druid.name'), icon: '🌲',
    classId: 'archer', className: t('w.cls-archer'), tex: 'assets/kaykit/adv/druid_texture.png',
    blurb: t('w.skin-arch-druid.blurb'),
    price: 7000000,
  },
  // --- Маг ---
  {
    id: 'skin-mage-arch', name: t('w.skin-mage-arch.name'), icon: '🔮',
    classId: 'mage', className: t('w.cls-mage'), tex: 'assets/kaykit/adv/mage_texture.png',
    model: 'adv-mage',
    blurb: t('w.skin-mage-arch.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-mage-druid', name: t('w.skin-mage-druid.name'), icon: '🍃',
    classId: 'mage', className: t('w.cls-mage'), tex: 'assets/kaykit/adv/druid_texture.png',
    blurb: t('w.skin-mage-druid.blurb'),
    price: 7000000,
  },
];

/** Скины, «родные» для героя (по классу). */
export function skinsForHero(heroId: string): SkinDef[] {
  return SKINS.filter((s) => s.classId === heroId);
}

/**
 * Броня (доспехи) как товар для «Оружейной».
 * В библиотеке KayKit НЕТ отдельных моделей брони (шлем/латы/поножи как
 * самостоятельные предметы) — броня «вшита» в модели персонажей submesh'ами
 * (Body/Helmet/Cape/…). Поэтому здесь выставлены реальные КОМПЛЕКТЫ брони по
 * классам — те самые бронированные модели, что уже загружены в игру
 * (assets/models.ts: adv-*), плюс круглый щит как отдельный защитный предмет.
 * Живое 3D-превью показывает реальную модель. Цены не заданы (витрина).
 */
export interface ArmorDef {
  id: string;
  name: string;
  icon: string;
  model: ModelKey;         // реальная 3D-модель брони/бронированного бойца
  classId: string;         // герой класса, для которого комплект «родной»
  className: string;
  blurb: string;
  fiery?: boolean;         // ТОП-награда: при надевании боец горит огненно-фиолетовым
  price?: number;          // цена в Gold (Crownville). undefined = цена не задана
  anyClass?: boolean;      // надевает любой герой (не только classId)
  back?: boolean;          // носится на спине: модель крепится к торсу поверх бойца
}

const IS_STAGE_W = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/mps/';

/** Дрон 10.10 (11, стейдж): убранное оружие → чем заменено у тех, кто его купил или носил. */
export const WPN_MOVED: Record<string, string> = IS_STAGE_W ? { sword: 'sword2h' } : {};
/** Дрон 10.10 (11, стейдж): луки и посохи — двуручные, щит с ними не надеть. Аргумент — модель оружия. */
export const noShieldWeapon = (model: string | null | undefined): boolean => IS_STAGE_W && !!model && /bow|staff/.test(model);
/** Дрон 10.10 (14, стейдж): двуручный меч и щит вместе не носят — надел щит, меч снимается (и наоборот). */
export const twoHandSwordWeapon = (model: string | null | undefined): boolean => IS_STAGE_W && (model === 'sword2h' || model === 'sword-steel');

// Дрон 02.10 (СТЕЙДЖ): прежние герои — скины-облики, надеваемые на тело (Мужчина/Женщина) любого
// класса. Риг/хват/оружие остаются от класса (скелеты Meshy одинаковые), меняется только модель.
if (IS_STAGE_W) {
  for (const s of SKINS) if (s.id === 'skin-arch-forest' || s.id === 'skin-arch-beregina') s.anyClass = true;
  const look = (id: string, nameKey: string, icon: string, classId: string, cls: string, model: ModelKey, previewModel: ModelKey): SkinDef => ({
    id, name: t(nameKey), icon, classId, className: t(cls), tex: '', model, previewModel,
    blurb: t('w.skin-body.blurb'), price: 30000000, scale: 1.58, noTint: true, anyClass: true,
  });
  SKINS.push(
    look('skin-body-commander', 'h.knight.name_sc', '🛡️', 'knight', 'w.cls-knight', 'commander-anim', 'commander'),
    look('skin-body-crownguard', 'h.paladin.name_cg', '🪓', 'paladin', 'w.cls-barbarian', 'crown-guard-anim', 'crown-guard'),
    look('skin-body-regent', 'h.mage.name_mr', '🔮', 'mage', 'w.cls-mage', 'regent-anim', 'regent'),
    look('skin-body-witch', 'h.mage.name_f', '🧙', 'mage', 'w.cls-mage', 'witch-anim', 'witch'),
    // Дрон 08.10: «Король» (Meshy M3MkVH) — только набор короля, не продаётся. Родной риг Meshy (руки в стороны) →
    // свой хват по классам: пересчёт из BODY_WEAPON_ROT.m по плоскости ладони (на устройстве не сверено).
    { ...look('skin-king', 'k.sk_king', '👑', 'knight', 'w.cls-knight', 'king-anim', 'king-anim'), price: undefined, blurb: t('k.sk_king_b'),
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
    // Олег 13.10: «Воин» (Meshy z8ivMp) — только пак «Основатель», не продаётся. Тот же родной риг Meshy, что у короля → хват тот же.
    { ...look('skin-warrior', 'k.sk_king', '⚔️', 'knight', 'w.cls-knight', 'warrior-anim', 'warrior-anim'), name: 'Воин', price: undefined, blurb: 'Облик из стартер-пака «Основатель».',
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
    // Олег 13.10: облик пака «Всадник» (Meshy «The Assassin») — только этот пак. Хват оружия пока как у короля, на устройстве не сверен.
    { ...look('skin-rider', 'k.sk_king', '🧥', 'knight', 'w.cls-knight', 'rider-anim', 'rider-anim'), name: 'Всадник', price: undefined, blurb: 'Облик из стартер-пака «Всадник».',
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
  );
}

export const ARMORS: ArmorDef[] = [
  // СТЕЙДЖ (Олег 30.09): щит-рюкзак Паладина (Meshy 8tNGbj) — любой герой носит на спине.
  ...(IS_STAGE_W ? [{
    id: 'armor-paladin-shield', name: t('w.armor-paladin-shield.name'), icon: '🛡️',
    model: 'shield-paladin' as ModelKey, classId: 'any', className: t('w.cls-any'),
    blurb: t('w.armor-paladin-shield.blurb'),
    price: 10000000, anyClass: true, back: true,
  }] : []),
  // --- Рыцарь ---
  {
    id: 'armor-knight-plate', name: t('w.armor-knight-plate.name'), icon: '🛡️',
    model: 'adv-knight', classId: 'knight', className: t('w.cls-knight'),
    blurb: t('w.armor-knight-plate.blurb'),
    price: 20000000,
  },
  {
    id: 'armor-knight-shield', name: t('w.armor-knight-shield.name'), icon: '⛨',
    model: 'shield', classId: 'knight', className: t('w.cls-knight'),
    blurb: t('w.armor-knight-shield.blurb'),
    price: 10000000,
  },
  // --- Варвар ---
  {
    id: 'armor-barb-fur', name: t('w.armor-barb-fur.name'), icon: '🐻',
    model: 'adv-barbarian', classId: 'paladin', className: t('w.cls-barbarian'),
    blurb: t('w.armor-barb-fur.blurb'),
    price: 18000000,
  },
  // --- Лучник ---
  {
    id: 'armor-arch-ranger', name: t('w.armor-arch-ranger.name'), icon: '🏹',
    model: 'adv-ranger', classId: 'archer', className: t('w.cls-archer'),
    blurb: t('w.armor-arch-ranger.blurb'),
    price: 18000000,
  },
  {
    id: 'armor-arch-leather', name: t('w.armor-arch-leather.name'), icon: '🦊',
    model: 'adv-rogue', classId: 'archer', className: t('w.cls-archer'),
    blurb: t('w.armor-arch-leather.blurb'),
    price: 15000000,
  },
  // --- Маг ---
  {
    id: 'armor-mage-robe', name: t('w.armor-mage-robe.name'), icon: '🧙',
    model: 'adv-mage', classId: 'mage', className: t('w.cls-mage'),
    blurb: t('w.armor-mage-robe.blurb'),
    price: 20000000,
  },
  // --- ТОП-награды (огненно-фиолетовые, выдаются вручную) ---
  {
    id: 'toparmor-knight', name: t('w.toparmor-knight.name'), icon: '🔮',
    model: 'adv-knight', classId: 'knight', className: t('w.cls-knight'), fiery: true,
    blurb: t('w.toparmor-knight.blurb'),
    price: 500000000,
  },
  {
    id: 'toparmor-archer', name: t('w.toparmor-archer.name'), icon: '🔮',
    model: 'adv-ranger', classId: 'archer', className: t('w.cls-archer'), fiery: true,
    blurb: t('w.toparmor-archer.blurb'),
    price: 500000000,
  },
];

// Дрон 09.10 (СТЕЙДЖ): классов нет — есть только тело (Мужчина/Женщина) и скины-облики на нём.
// Комплекты брони убраны совсем: в «Щитах» остаются только щиты, их носит любой. Текстурные
// KayKit-скины классов на тело не ложатся — тоже убраны. Из описаний вычищены упоминания классов
// (у оружия это последняя фраза описания во всех языках).
if (IS_STAGE_W) {
  for (let i = ARMORS.length - 1; i >= 0; i--) {
    const a = ARMORS[i]!;
    if (a.back || a.model.startsWith('shield')) a.anyClass = true; else ARMORS.splice(i, 1);
  }
  for (let i = SKINS.length - 1; i >= 0; i--) {
    const s = SKINS[i]!;
    if (!s.anyClass) SKINS.splice(i, 1);
    else if (s.id === 'skin-arch-forest' || s.id === 'skin-arch-beregina') s.blurb = t('w.skin-body.blurb');
  }
  // Дрон 10.10 (11): NFT-меч один и он двуручный — одноручного меча в игре нет (у кого был, тому засчитан двуручный: WPN_MOVED).
  for (let i = WEAPONS.length - 1; i >= 0; i--) if (WPN_MOVED[WEAPONS[i]!.id]) WEAPONS.splice(i, 1);
  // Дрон 10.10 (16): стальной двуручный меч без своих эффектов — свечение дают только HydraNFT (ярусы WPN_FX).
  WEAPONS.splice(WEAPONS.findIndex((x) => x.id === 'sword2h') + 1, 0, {
    id: 'steelsword', name: t('w.steelsword.name'), icon: '', model: 'sword-steel', classId: 'knight',
    className: t('w.cls-knight'), blurb: t('w.steelsword.blurb'), price: 30000000, stageFree: true,
  });
  // Дрон 10.10 (17): новый одноручный меч — в одной руке, со щитом носить можно; своих эффектов нет (только ярусы HydraNFT).
  WEAPONS.splice(WEAPONS.findIndex((x) => x.id === 'steelsword') + 1, 0, {
    id: 'sword1h', name: t('w.sword1h.name'), icon: '', model: 'sword-1h', classId: 'knight',
    className: t('w.cls-knight'), blurb: t('w.sword1h.blurb'), price: 10000000, stageFree: true,
  });
  const CLS_BLURB = new Set(['sword', 'axe', 'bow', 'staff', 'sword2h', 'shield', 'staff2', 'topsword', 'topbow']);   // Дрон 13.10: оружие плюсов не даёт — у ТОП-оружия строка с процентами убрана
  for (const w of WEAPONS) {
    if (!CLS_BLURB.has(w.id)) continue;
    const parts = w.blurb.split(/(?<=[.。।!])\s*/).filter(Boolean);
    if (parts.length > 1) w.blurb = parts.slice(0, -1).join(' ');
  }
}

/** Броня, «родная» для героя (по классу). */
export function armorsForHero(heroId: string): ArmorDef[] {
  return ARMORS.filter((a) => a.classId === heroId || a.anyClass);
}

/**
 * Дрон 05.10 (стейдж): облики питомца (ишака) Открытого мира — раздел «Питомец» оружейной.
 * `skin` — значение surv:kw-gear.skin (null — ишак по умолчанию, всегда свой); `basil` — облик-карточка
 * Василиска: не продаётся, даётся за Ратушу 5 ур. Купленное лежит в surv:owned по id, как всё в оружейной.
 * Имена/описания — ключи i18n (k.json).
 */
export interface PetSkinDef {
  id: string;
  skin: 'stallion' | 'royal' | 'king' | null;
  basil?: boolean;
  icon: string;
  nameKey: string;
  blurbKey: string;
  model: ModelKey;
  price?: number;
}
export const PET_SKINS: PetSkinDef[] = [
  { id: 'petskin-donkey', skin: null, icon: '🐎', nameKey: 'k.hs_default', blurbKey: 'k.ps_donkey_b', model: 'pet-donkey' },
  { id: 'petskin-stallion', skin: 'stallion', icon: '🐴', nameKey: 'k.ps_stallion', blurbKey: 'k.ps_stallion_b', model: 'pet-stallion', price: 5_000_000 },
  { id: 'petskin-royal', skin: 'royal', icon: '🏇', nameKey: 'k.ps_royal', blurbKey: 'k.ps_royal_b', model: 'pet-royal', price: 7_000_000 },
  { id: 'petskin-king', skin: 'king', icon: '👑', nameKey: 'k.ps_king', blurbKey: 'k.ps_king_b', model: 'pet-king' },   // только набор короля
  { id: 'petskin-basilisk', skin: null, basil: true, icon: '🐉', nameKey: 'k.basil', blurbKey: 'k.ps_basil_b', model: 'pet-basilisk' },
];

/**
 * Дрон 08.10 (стейдж): набор короля с пресейла. Оружейная короля, конь короля и облик «Король» доступны только его
 * покупателям. Пресейл идёт в другом проекте (@NewCrownLandsBot), поэтому список — по Telegram id, как ТОП-оружие:
 * новый покупатель = id сюда.
 */
export const KING_PACK_IDS = new Set<string>(['446223925', '<ADMIN_TG_ID>']);   // Дрон, Олег (12.10 — тест пака на стейдже)
export const KING_PACK_ITEMS = new Set<string>(['room-king', 'petskin-king', 'skin-king']);
export function hasKingPack(): boolean {
  try { if ((window as unknown as { __zbtPack?: string | null }).__zbtPack === 'king') return true; } catch { /* */ }   // купил пак «Король» в боте
  try { return KING_PACK_IDS.has(String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || '')); } catch { return false; }
}
/** Предмет из набора короля, а набора у игрока нет. */
/** Облик воина — только у купивших пак «Основатель» (список сервера либо Алексей, у которого он куплен). */
export function hasFounderPack(): boolean {
  try {
    if ((window as unknown as { __zbtPack?: string | null }).__zbtPack === 'founder') return true;
    return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || '') === '<ADMIN_TG_ID>';
  } catch { return false; }
}
/** Олег 13.10: реликтовые NFT Crownville 1.0 видны и в Новых Землях — у кого меч-реликт, у того двуручный NFT-меч,
 *  у кого щит-реликт — щит. Кто чем владеет, отдаёт сервер (mp-data/zbt-relics.json → /kingdoms/access → window.__zbtRelic). */
export const relicItems = (): string[] => {
  try {
    const r = (window as unknown as { __zbtRelic?: string[] }).__zbtRelic || [];
    return [...(r.includes('sword') ? ['sword2h'] : []), ...(r.includes('shield') ? ['armor-paladin-shield'] : [])];
  } catch { return []; }
};
/** Дрон 13.10 (10): всем в ЗБТ со старта свои одноручный меч, лук и посох (без списков id: кто вошёл в мир, у того они есть). */
export const zbtItems = (): string[] => (IS_STAGE_W ? ['sword1h', 'bow', 'staff'] : []);
const hasRiderPack = (): boolean => { try { return (window as unknown as { __zbtPack?: string | null }).__zbtPack === 'rider'; } catch { return false; } };
export const kingLocked = (id: string): boolean => (KING_PACK_ITEMS.has(id) && !hasKingPack()) || (id === 'skin-warrior' && !hasFounderPack()) || (id === 'skin-rider' && !hasRiderPack());

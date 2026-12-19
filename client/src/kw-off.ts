/**
 * Олег 03.12.2026: встроенный Открытый мир Survivors (kingdoms.ts, kingdom-world.ts, new-lands.ts и всё, что тянут
 * только они) ОТКЛЮЧЁН и в бандл не собирается. Настоящий открытый мир — К2.0 «Новые Земли» (@NewCrownLandsBot):
 * на него ведут плитки входного экрана через buildGameLink. Код мира лежит на диске нетронутым; чтобы вернуть —
 * в game.ts и main.ts снова импортировать из './kingdoms' и './kingdom-world' вместо './kw-off'.
 * Здесь только заглушки с теми же типами (import type в бандл не попадает).
 */
import type * as KW from './kingdom-world';
import type * as KG from './kingdoms';
import { buildGameLink, refCode } from './refs';
import { openGameLink } from './game-links';

export { installTextureDiet } from './texture-diet';
export type { KwHero } from './kingdom-world';

/** Вместо входа во встроенный мир — переход в «Новые Земли» (К2.0). */
export const openKingdoms = ((_hero?: unknown): void => { openGameLink(buildGameLink('lands', refCode())); }) as unknown as typeof KG.openKingdoms;
export const closeKingdoms = ((): void => { /* мира нет */ }) as unknown as typeof KG.closeKingdoms;
export const setKwRelook = ((_fn: unknown): void => { /* мира нет */ }) as unknown as typeof KG.setKwRelook;
export const isKingdomAllowed = ((_uid: unknown): boolean => false) as unknown as typeof KG.isKingdomAllowed;
export const loadAccess = (async (_uid: string) => ({ allowed: false, dev: false })) as unknown as typeof KG.loadAccess;

/** Свечение оружия по HydraNFT в оружейной — эффект мира, без мира его нет. */
export const hydraWpnGlow = ((): null => null) as unknown as typeof KW.hydraWpnGlow;
/** Эффекты коня мира — не вызывается (armoryHorseGlow выходит раньше), заглушка только для типов. */
export const horseFxDef = ((_skin: unknown) => { throw new Error('open world disabled'); }) as unknown as typeof KW.horseFxDef;
export const noobSkinLocked = ((): boolean => false) as unknown as typeof KW.noobSkinLocked;

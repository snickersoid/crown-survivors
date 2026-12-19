/** Олег 12.10: набор подземелья Meshy HpoA2z «Stone Dungeon Asset Pack», разобранный на отдельные предметы
 *  (assets/models/dk/dk_<номер>.glb, иконки assets/thumbs/dk_<номер>.png, пайплайн /tmp/kit). Номер = номер куска исходной модели. */
const DK_CATS: Record<string, number[]> = {
  torch: [86, 58, 74, 82, 65],
  barrel: [83, 72], crate: [51], bucket: [62],
  lantern: [48, 56], chain: [39, 52, 59, 60, 33],
  bench: [0, 2, 3, 9, 30], shelf: [73], rack: [45],
  plank: [4, 5, 6, 29, 77], iron: [21, 27, 28, 35, 42, 43],
  wall: [25, 36, 26, 64], arch: [1, 22], door: [53, 75],
  pillar: [67, 88, 24, 57], rune: [79, 78, 87],
  step: [50], slab: [18, 19, 20, 31, 37, 44],
  stone: [7, 8, 10, 11, 34, 41, 49, 54, 66, 80, 85],
};
export const DK_ITEMS: { key: string; cat: string; n: number }[] =
  Object.entries(DK_CATS).flatMap(([cat, ids]) => ids.map((id, i) => ({ key: 'dk_' + id, cat, n: ids.length > 1 ? i + 1 : 0 })));
export const isDk = (key: string): boolean => key.startsWith('dk_');
export const dkUrl = (key: string): string => `assets/models/dk/${key}.glb`;
/** Название предмета: слово вида (k.dk-<вид>) + номер, если их несколько. */
export function dkLabel(key: string, tr: (k: string) => string): string {
  const it = DK_ITEMS.find((d) => d.key === key);
  return it ? tr('k.dk-' + it.cat) + (it.n ? ' ' + it.n : '') : key;
}
export const DK_TORCH = dkUrl('dk_86');        // факел в землю (руины Кагуна)
export const DK_SCONCE = dkUrl('dk_65');       // факел на стенной скобе (пещера)

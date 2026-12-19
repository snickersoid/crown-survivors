/**
 * Шапка профиля (Олег 03.12.2026): макет A «Королевский герб» (Олег выбрал из трёх; B и C убраны).
 * Здесь только короткая запись голды в плашке.
 */

/** Голда в плашке — коротко (10,56 M / 250 K), полное число в подсказке: длинные числа не влезали в плашку. */
function compactGold(): void {
  const el = document.getElementById('pc-gold');
  if (!el) return;
  const fix = (): void => {
    const txt = el.textContent || '';
    if (el.dataset.short === txt) return;
    const n = Number(txt.replace(/[^\d]/g, ''));
    if (!/\d/.test(txt) || !Number.isFinite(n) || n < 100000) return;
    const s = n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 2).replace('.', ',')} M` : `${Math.round(n / 1e3)} K`;
    el.title = txt;
    el.dataset.short = s;
    el.textContent = s;
  };
  new MutationObserver(fix).observe(el, { childList: true, characterData: true, subtree: true });
  fix();
}

export function initProfileSkin(): void {
  try { compactGold(); } catch { /* */ }
}

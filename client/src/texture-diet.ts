// 03.12.2026: installTextureDiet copied verbatim from kingdom-world.ts (lines 140-195) so the game no longer bundles the built-in Open World.
import * as pc from 'playcanvas';

/** Щадящая загрузка (Дрон 30.09): каждая загруженная текстура ужимается до maxDim и хранится как холст.
 *  VRAM в 4 раза меньше (1024→512), а после WEBGL_CONTEXT_LOST PlayCanvas перезаливает её из холста
 *  (картинка из blob-URL в Safari к тому моменту уже отозвана → раньше модели становились чёрными). */
export function installTextureDiet(app: pc.Application, maxDim: number, hqDim = maxDim, lean = false): void {
  const shrink = (tex: pc.Texture | null | undefined): void => {
    try {
      if (!tex || (tex as unknown as { _dieted?: boolean })._dieted) return;
      const src = tex.getSource() as unknown as CanvasImageSource & { width?: number; height?: number } | null;
      if (!src || !(src instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) || src instanceof HTMLCanvasElement)) return;
      const w = Number(src.width) || 0, h = Number(src.height) || 0;
      if (!w || !h) return;
      // hqDim — потолок для больших (>1024) текстур: HQ-фигуры оружейной 2048 остаются чётче боевых.
      const k = Math.min(1, (Math.max(w, h) > 1024 ? hqDim : maxDim) / Math.max(w, h));
      // Уже холст нужного размера (Safari: снят в installBlobImageFix) — второй раз не копируем.
      if (k === 1 && src instanceof HTMLCanvasElement) { (tex as unknown as { _dieted?: boolean })._dieted = true; return; }
      const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
      const cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d');
      if (!cx) return;
      cx.drawImage(src, 0, 0, cw, ch);
      (tex as unknown as { _dieted?: boolean })._dieted = true;
      tex.setSource(cv);
      if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) src.close();
    } catch { /* оставляем как есть */ }
  };
  app.assets.on('load', (asset: pc.Asset) => {
    if (asset.type === 'texture') shrink(asset.resource as pc.Texture);
    else if (asset.type === 'container') {
      const texs = (asset.resource as unknown as { textures?: pc.Asset[] } | null)?.textures || [];
      // Дрон 11.10 «iPhone 13 mini перезагружается»: на iPhone у моделей мира остаётся только цвет (и свечение) —
      // карты нормалей/металла/затенения снимаем и удаляем (около четверти всех текстур мира). Металл без карты
      // давал бы чёрные пятна, поэтому материал делаем матовым.
      if (lean) {
        try {
          const mats = ((asset.resource as unknown as { materials?: pc.Asset[] } | null)?.materials || []).map((a) => a.resource as pc.StandardMaterial).filter(Boolean);
          const keep = new Set<pc.Texture>(), drop = new Set<pc.Texture>();
          for (const m of mats) for (const t of [m.diffuseMap, m.emissiveMap, m.opacityMap]) if (t) keep.add(t);
          for (const m of mats) {
            let ch = false;
            for (const k of ['normalMap', 'metalnessMap', 'glossMap', 'aoMap'] as const) {
              const t = m[k];
              if (!t) continue;
              if (k === 'metalnessMap') m.metalness = 0;
              m[k] = null; ch = true;
              if (!keep.has(t)) drop.add(t);
            }
            if (ch) m.update();
          }
          for (const t of drop) { (t as unknown as { _dieted?: boolean })._dieted = true; t.destroy(); }
        } catch { /* оставляем как есть */ }
      }
      for (const ta of texs) { const t = ta.resource as pc.Texture | null; if (t && (t as unknown as { device?: unknown }).device) shrink(t); }
    }
  });
}

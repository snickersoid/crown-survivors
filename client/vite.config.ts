import { defineConfig } from 'vite';

const base = process.env.VITE_BASE ?? '/';
const origin = process.env.VITE_ORIGIN ?? 'https://test.crownville.online';

export default defineConfig({
  base,
  // @ton/core / @tonconnect deps expect a Node-ish global + Buffer in the browser bundle.
  // __ASSET_VER__ = a per-build stamp appended to public image URLs, so Telegram's aggressive
  // webview cache always refetches medals/icons after a redeploy (static names cache forever).
  define: { global: 'globalThis', __ASSET_VER__: JSON.stringify(String(Date.now())) },
  plugins: [
    {
      // The TON Connect manifest must carry ABSOLUTE, REACHABLE url + iconUrl that match the
      // deployment path (/survivors/ vs /survivors-stage/). A hardcoded static file broke the
      // wallet on stage (icon 404 → invalid manifest → the button did nothing). Generate it per
      // build from base + origin so both envs get a valid manifest and icon.
      name: 'tonconnect-manifest',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'tonconnect-manifest.json',
          source: JSON.stringify({
            url: origin + base,
            name: 'Crownville Survivors',
            iconUrl: origin + base + 'icon.png',
          }, null, 2),
        });
      },
    },
  ],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,   // Олег 30.09: карта исходников 10 МБ наружу не нужна
  },
});

// Рендер витрин паков в высоком разрешении: node packshot.mjs <pack> [shot=wide|face] [yaw-json]
import pw from '/root/projects/kwork-crm/node_modules/playwright/index.js';
const pack = process.argv[2] || 'king', shot = process.argv[3] || 'wide', yaw = process.argv[4] || '{}';
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const W = shot === 'face' ? 1600 : 2420, H = shot === 'face' ? 1600 : 1668;
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); else if (/кости|скелет/.test(m.text())) console.log('  ' + m.text().slice(0, 400)); }); p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://127.0.0.1:8765/render.html?pack=${pack}&shot=${shot}&yaw=${encodeURIComponent(yaw)}`, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__done === true, null, { timeout: 300000 });
await p.waitForTimeout(500);
await p.screenshot({ path: `/tmp/packshots/out/${pack}-${shot}.png` });
console.log(pack, shot, 'готово', errs.length ? 'ошибки: ' + errs.join(' | ') : '');
await b.close();

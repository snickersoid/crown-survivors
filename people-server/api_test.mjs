// Проверка сервера друзей со своей тестовой парой ключей. node api_test.mjs  (server.mjs рядом)
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const hex = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ppl-')), FILE = path.join(dir, 'p.json'), PORT = 28999;
const extra = {}; const kids = []; process.on('exit', () => kids.forEach((k) => k.kill()));
const start = async () => {
  const c = spawn(process.execPath, [new URL('server.mjs', import.meta.url).pathname], { env: { DATA_FILE: FILE, PORT, BOT_IDS: '111,222', TG_PUBKEY_HEX: hex, ...extra }, stdio: 'inherit' }); kids.push(c);
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${PORT}/health`); return c; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error('не стартовал');
};
const sign = (u, { bot = '222', at = Date.now() / 1000 | 0 } = {}) => {
  const p = { auth_date: String(at), query_id: 'q', user: JSON.stringify(u) };
  const body = Object.entries(p).map(([k, v]) => k + '=' + v).sort().join('\n');
  return new URLSearchParams({ ...p, hash: 'x', signature: crypto.sign(null, Buffer.from(bot + ':WebAppData\n' + body), privateKey).toString('base64url') }).toString();
};
const U = (id, n, un) => ({ id, first_name: n, username: un, photo_url: 'https://t.me/i/userpic/320/x.jpg' });
const A = U(1001, 'Аня', 'anya_t'), B = U(1002, 'Боб', 'bob_test'), C = U(1003, '<img src=x>', '');
const post = async (body) => { const r = await fetch(`http://127.0.0.1:${PORT}/x`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }); return [r.status, await r.json()]; };
const go = async (u, act = 'sync', x = {}) => (await post({ initData: sign(u), act, ...x }))[1];
let c = await start();
try {
  assert.equal((await post({ initData: sign(A, { bot: '333' }) }))[0], 403);
  assert.equal((await post({ initData: sign(A).replace('1001', '1002') }))[0], 403);
  assert.equal((await post({ initData: sign(A, { at: Date.now() / 1000 - 3 * 86400 | 0 }) }))[0], 403);
  assert.equal((await post({}))[0], 403); assert.equal((await post('{'))[0], 400); assert.equal((await post('null'))[0], 403);
  let a = await go(A); assert.deepEqual([a.friends, a.req, a.people], [[], [], []]);
  let b = await go(B); const pa = b.people[0].p; assert.equal(b.people[0].on, true);
  assert.ok(!JSON.stringify(b).includes('1001') && !JSON.stringify(b).includes('anya_t'), 'ID и username незнакомым не отдаём');
  a = await go(A); const pb = a.people[0].p;
  a = await go(A, 'add', { p: pb }); assert.equal(a.people[0].s, 'out'); assert.equal(a.friends.length, 0);
  b = await go(B); assert.equal(b.req.length, 1); assert.equal(b.people.length, 0); assert.ok(!b.req[0].un);
  b = await go(B, 'decline', { p: pa }); assert.equal(b.req.length, 0); assert.equal(b.people.length, 0);
  await go(A, 'cancel', { p: pb }); await go(A, 'add', { p: pb }); b = await go(B); assert.equal(b.req.length, 0, 'после отказа не надоедает');
  await go(A, 'cancel', { p: pb });
  const cc = await go(C); assert.equal(cc.people.length, 2);
  const pc = (await go(A)).people.find((x) => x.p !== pb).p;
  await go(A, 'add', { p: pc }); const c2 = await go(C, 'add', { p: pa }); assert.equal(c2.friends[0].un, 'anya_t'); assert.equal(c2.friends[0].s, 'f');
  a = await go(A); assert.equal(a.friends.length, 1);
  await go(C, 'play', { game: 'rubezh' }); a = await go(A); assert.equal(a.friends[0].g, 'rubezh'); assert.equal(a.friends[0].on, true);
  assert.deepEqual((await go(C)).me.op, ['rubezh']); await go(C, 'play', { game: 'cards', bot: 1 }); await go(C, 'play', { game: 'rubezh' }); assert.deepEqual((await go(C)).me.op, ['rubezh'], 'открыл чат бота: это не вход в игру'); assert.ok(!JSON.stringify((await go(A)).friends).includes('"op"'), 'чужой список игр не отдаём');
  await go(C, 'hide', { on: true }); b = await go(B); assert.ok(!b.people.some((x) => x.p === pc), 'скрытый не виден'); assert.equal((await go(A)).friends.length, 1, 'другу виден');
  b = await go(B, 'sync', { ref: '1003' }); assert.ok(!b.people.some((x) => x.inv), 'скрытый не виден и как пригласивший');
  const D = U(1004, 'Дан', 'dan_test'); const d = await go(D, 'sync', { ref: '1002' }); assert.equal(d.people[0].p, pb); assert.equal(d.people[0].inv, 1);
  assert.equal((await go(A, 'add', { p: pa })).error, 'who'); assert.equal((await go(A, 'add', { p: 'zzz' })).error, 'who'); assert.equal((await go(A, 'add', { p: '__proto__' })).error, 'who');
  const t0 = performance.now(); await Promise.all(Array.from({ length: 300 }, (_, i) => go(U(5000 + i, 'N' + i, '')))); console.log('300 входов', Math.round(performance.now() - t0), 'мс');
  // герой: свой сервер с выдуманными профилями; запасной вход: заглушка MemberRewards
  fs.mkdirSync(dir + '/k/profiles', { recursive: true });
  const prof = (id, k) => fs.writeFileSync(dir + '/k/profiles/' + id + '.json', JSON.stringify({ keys: Object.fromEntries(Object.entries(k).map(([a, v]) => [a, { v, t: 1 }])) }));
  prof(1001, { 'surv:mainHero': 'knight', 'surv:body': 'm', 'surv:equip:knight': '{"skin":"skin-king"}', 'surv:owned': '["petskin-royal","skin-king","skin-rider"]' }); prof(1002, { 'surv:body': 'f' });
  fs.writeFileSync(dir + '/k/event-skins.json', JSON.stringify({ 1001: [{ s: 'skin-snow' }] }));
  const hx = () => execFileSync(process.execPath, [new URL('../heroes/hero-export.mjs', import.meta.url).pathname], { env: { DATA: dir + '/k', OUT: dir + '/h.json' } }); hx();
  const mr = (await import('node:http')).createServer((q, s) => { let b = ''; q.on('data', (x) => { b += x; }); q.on('end', () => { s.statusCode = JSON.parse(b).initData.includes('good') ? 200 : 401; s.end('{}'); }); }).listen(28997);
  c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r));
  Object.assign(extra, { HERO_FILE: dir + '/h.json', MR_AUTH: 'http://127.0.0.1:28997' }); c = await start();
  a = await go(A); assert.equal(a.me.h, 'skin-king'); assert.deepEqual(a.me.own.sort(), ['skin-king', 'skin-rider', 'skin-snow']); assert.equal(a.people.find((x) => x.p === pb)?.h ?? 'body-f', 'body-f');
  assert.equal((await go(D)).me.h, '');
  prof(1001, { 'surv:mainHero': 'knight', 'surv:equip:knight': '{"skin":"skin-rider"}' }); await new Promise((r) => setTimeout(r, 20)); hx(); assert.equal((await go(A)).me.h, 'skin-rider', 'сменил облик в игре');
  fs.writeFileSync(dir + '/k/profiles/1001.json', '{"ke'); hx(); assert.equal((await go(A)).me.h, 'skin-rider', 'битый файл профиля');
  const alien = (q) => new URLSearchParams({ auth_date: String(Date.now() / 1000 | 0), query_id: q, user: JSON.stringify(U(1009, 'Ева', 'eva_test')), hash: 'a'.repeat(64) }).toString();
  assert.equal((await post({ initData: alien('good') }))[0], 200); assert.equal((await post({ initData: alien('bad') }))[0], 403);
  mr.close(); mr.closeAllConnections?.();
  // онлайн из игр: 7001 на витрине ни разу не был
  const T = Date.now(), on = (o) => { fs.writeFileSync(dir + '/on.json', JSON.stringify(o)); const t = new Date(Date.now() + Math.random() * 1e6); fs.utimesSync(dir + '/on.json', t, t); };
  on({ 7001: { n: 'Longname', ph: '/uploads/a.png', g: 'basilisk', at: T }, 7002: { n: 'Old', ph: '', g: 'cards', at: T - 20 * 60e3 }, 1002: { n: 'x', ph: '', g: 'lands', at: T } });
  c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); extra.ONLINE_FILE = dir + '/on.json'; c = await start();
  a = await go(A); const gh = a.people.find((x) => x.n === 'Lon**e'); assert.ok(gh, 'имя с маской'); assert.deepEqual([gh.g, gh.on, gh.s, gh.ph], ['basilisk', true, '', 'https://crownville.online/uploads/a.png']);
  assert.ok(!a.people.some((x) => x.n === '**' || x.n.startsWith('Old')), 'давно ушедшего нет'); assert.ok(!JSON.stringify(a).includes('Longname') && !JSON.stringify(a).includes('7001'));
  assert.equal(a.people.find((x) => x.p === pb).g, 'lands', 'у знакомых витрине виден настоящий онлайн'); assert.equal(a.people.find((x) => x.p === pb).n, 'Боб');
  assert.deepEqual([a.cnt.basilisk, a.cnt.lands, a.cnt.cards], [1, 1, undefined]);
  a = await go(A, 'add', { p: gh.p }); assert.equal(a.people.find((x) => x.p === gh.p).s, 'out');
  const E = U(7001, 'Егор', 'egor_t'); const e = await go(E); assert.deepEqual(e.me.op, ['basilisk'], 'играл раньше: бот не нужен'); assert.equal(e.req.length, 1, 'заявка дождалась первого захода'); assert.equal(e.req[0].n, 'Аня');
  await go(E, 'add', { p: e.req[0].p }); a = await go(A); const ef = a.friends.find((x) => x.p === gh.p); assert.deepEqual([ef.n, ef.g], ['Егор', 'basilisk']); await go(A, 'remove', { p: gh.p });
  on(Object.fromEntries(Array.from({ length: 150 }, (_, i) => [8000 + i, { n: 'P' + i + 'abc', ph: '', g: 'crownville', at: T }]))); a = await go(A); assert.equal(a.people.length, 120, 'не больше 120'); assert.equal(a.cnt.crownville, 150, 'цифра полная'); on({});
  c.kill('SIGTERM'); await new Promise((r) => c.once('exit', r)); c = await start();
  a = await go(A); assert.equal(a.friends.length, 1, 'после перезапуска друзья на месте'); assert.deepEqual(a.cnt, { rubezh: 1 }, 'ушёл с витрины в игру: считается, остальных нет'); assert.equal(a.people.length, 120, 'все в сети, но не больше 120');
  a = await go(A, 'remove', { p: pc }); assert.equal(a.friends.length, 0); assert.equal((await go(C)).friends.length, 0);
  console.log('API OK');
} finally { c.kill(); fs.rmSync(dir, { recursive: true, force: true }); }

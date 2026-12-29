// PEOPLE-2912: кто сейчас на витрине Crownville и друзья. Без зависимостей, данные в одном JSON.
// Вход: подпись Telegram initData (Ed25519, открытый ключ Telegram, токен бота не нужен).
// Наружу Telegram ID не отдаём: у каждого случайный код p. @username видят только друзья.
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';

const FILE = process.env.DATA_FILE || '/data/people.json';
const PORT = Number(process.env.PORT || 8080);
const BOTS = String(process.env.BOT_IDS || '').split(',').map((x) => x.trim()).filter(Boolean);
const PUB = process.env.TG_PUBKEY_HEX || '<HEX_REDACTED>';
const KEY = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(PUB, 'hex')]), format: 'der', type: 'spki' });
const AUTH_TTL = 2 * 86400;         // с: столько живёт открытая страница
const ONLINE = 75e3;                // мс: страница отмечается раз в 30 с
const INGAME = 15 * 60e3;           // мс: ушёл с витрины в игру
const RECENT = 14 * 86400e3;        // мс: дольше незнакомым не показываем
const ROW = 30, MAX_FRIENDS = 500, MAX_ADD_DAY = 50;

let db = { u: {} };
if (fs.existsSync(FILE)) db = JSON.parse(fs.readFileSync(FILE, 'utf8'));   // битый файл: падаем, а не стираем друзей пустой базой
const byP = new Map(Object.entries(db.u).map(([id, u]) => [u.p, id]));
let dirty = false;
function save() {
  if (!dirty) return;
  dirty = false;
  try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); }
  catch (e) { dirty = true; console.error('save', e.message); }
}
setInterval(save, 5000);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { save(); process.exit(0); });

// Облик героя из Кроунвиля 2.0: файл готовит hero-export.mjs на сервере 136. Файла нет: герой без облика.
const HERO_FILE = process.env.HERO_FILE || '';
let heroes = new Map(), heroT = 0;    // id -> { h, own }
function loadHeroes() {
  if (!HERO_FILE) return;
  try { const t = fs.statSync(HERO_FILE).mtimeMs; if (t !== heroT) { heroes = new Map(Object.entries(JSON.parse(fs.readFileSync(HERO_FILE, 'utf8')))); heroT = t; } } catch (e) { if (e.code !== 'ENOENT') console.error('hero', e.message); }
}
// Бота нет в BOT_IDS: спрашиваем MemberRewards, он сверяет ту же подпись своими ключами ботов витрины.
const MR_AUTH = process.env.MR_AUTH || '';
const mrSeen = new Map();             // подпись -> { ok, till }
let ways = {};              // сколько входов каким путём, без имён: видно, принимают ли основной бот
setInterval(() => { if (Object.keys(ways).length) { console.log('входы', JSON.stringify(ways)); ways = {}; } }, 60e3).unref();
async function authAny(initData) {
  const tu = auth(initData); if (tu || !MR_AUTH) return tu;
  try {
    const p = new URLSearchParams(String(initData || '')), k = p.get('hash') || '', u = JSON.parse(p.get('user') || '{}');
    if (!/^[0-9a-f]{64}$/.test(k) || !/^\d{3,20}$/.test(String(u.id || '')) || u.is_bot || !(Date.now() / 1000 - Number(p.get('auth_date')) < AUTH_TTL)) return null;
    const key = crypto.createHash('sha256').update(String(initData)).digest('hex'), c = mrSeen.get(key);
    if (c && c.till > Date.now()) return c.ok ? u : null;
    const r = await fetch(MR_AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData, ref: '' }), signal: AbortSignal.timeout(4000) });
    if (mrSeen.size > 5000) mrSeen.clear();
    mrSeen.set(key, { ok: r.status === 200, till: Date.now() + (r.status === 200 ? 3600e3 : 60e3) });
    return r.status === 200 ? u : null;
  } catch { return null; }
}

function auth(initData) {
  try {
    const p = new URLSearchParams(String(initData || ''));
    const age = Date.now() / 1000 - Number(p.get('auth_date') || 0);
    const sig = p.get('signature');
    if (!sig || !(age < AUTH_TTL) || age < -300) return null;
    const body = [...p].filter(([k]) => k !== 'hash' && k !== 'signature').map(([k, v]) => k + '=' + v).sort().join('\n');
    const sb = Buffer.from(sig, 'base64url');
    if (!BOTS.some((b) => crypto.verify(null, Buffer.from(b + ':WebAppData\n' + body), KEY, sb))) return null;
    const u = JSON.parse(p.get('user') || '{}');
    return /^\d{3,20}$/.test(String(u.id || '')) && !u.is_bot ? u : null;
  } catch { return null; }
}

const clean = (s, n) => [...String(s || '').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, n).join('');
function photo(s) {
  try { const u = new URL(String(s || '')); return u.protocol === 'https:' && /(^|\.)(t\.me|telegram\.org|telesco\.pe|telegram-cdn\.org)$/.test(u.hostname) && u.href.length < 400 ? u.href : ''; } catch { return ''; }
}
function touch(tu, now) {
  const id = String(tu.id);
  let u = db.u[id];
  if (!u) { u = db.u[id] = { p: crypto.randomBytes(8).toString('hex'), fr: [], in: [], out: [], no: [] }; byP.set(u.p, id); }
  u.n = clean(`${tu.first_name || ''} ${tu.last_name || ''}`, 40) || clean(tu.username, 40) || '?';
  u.un = /^\w{3,32}$/.test(tu.username || '') ? tu.username : '';
  u.ph = photo(tu.photo_url);
  u.seen = now;
  dirty = true;
  return [id, u];
}
const drop = (a, x) => { const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); };
const put = (a, x) => { if (!a.includes(x)) a.push(x); };

function view(me, id, now) {
  const u = db.u[id], f = me.fr.includes(id);
  const here = now - u.seen < ONLINE;
  const game = u.g && u.gt >= u.seen - 5000 && now - u.gt < INGAME ? u.g : '';
  const s = f ? 'f' : me.in.includes(id) ? 'in' : me.out.includes(id) ? 'out' : '';
  return { p: u.p, n: u.n, ph: u.ph, h: heroes.get(id)?.h || '', on: here || !!game, g: game, ago: Math.max(0, Math.floor((now - u.seen) / 60000)), s, ...(f && u.un ? { un: u.un } : {}) };
}
function state(id, me, now, ref) {
  const V = (x) => view(me, x, now), sort = (a, b) => (b.on - a.on) || (a.ago - b.ago);
  const known = new Set([id, ...me.fr, ...me.in]);
  const people = Object.entries(db.u).filter(([x, u]) => !known.has(x) && !u.hide && !me.no.includes(x) && now - u.seen < RECENT)
    .sort((a, b) => b[1].seen - a[1].seen).slice(0, 200).map(([x]) => ({ ...V(x), ...(x === ref ? { inv: 1 } : {}) }))
    .sort((a, b) => ((b.inv || 0) - (a.inv || 0)) || sort(a, b)).slice(0, ROW);
  return { ok: true, me: { h: heroes.get(id)?.h || '', own: heroes.get(id)?.own || [] }, hide: !!me.hide, friends: me.fr.map(V).sort(sort), req: me.in.map(V), people };
}

function act(tu, d, now) {
  const [id, me] = touch(tu, now);
  const a = String(d.act || 'sync');
  if (a === 'play') { me.g = /^[a-z0-9_-]{2,24}$/.test(d.game || '') ? d.game : ''; me.gt = now; return { ok: true }; }
  if (a === 'hide') me.hide = d.on ? 1 : 0;
  if (['add', 'decline', 'cancel', 'remove'].includes(a)) {
    const o = byP.get(String(d.p || '')), he = o && db.u[o];
    if (!he || o === id) return { ok: false, error: 'who' };
    if (a === 'add' && !me.fr.includes(o)) {
      drop(me.no, o);
      if (me.in.includes(o) || he.out.includes(id)) {          // встречная заявка: сразу друзья
        if (me.fr.length >= MAX_FRIENDS || he.fr.length >= MAX_FRIENDS) return { ok: false, error: 'limit' };
        for (const [x, y] of [[me, o], [he, id]]) { drop(x.in, y); drop(x.out, y); put(x.fr, y); }
      } else if (!me.out.includes(o)) {
        const day = Math.floor(now / 86400e3);
        if (me.ad !== day) { me.ad = day; me.ac = 0; }
        if (me.ac >= MAX_ADD_DAY) return { ok: false, error: 'limit' };
        me.ac++;
        put(me.out, o);
        if (!he.no.includes(id)) put(he.in, id);               // отклонённый раньше не надоедает снова
      }
    }
    if (a === 'decline' && me.in.includes(o)) { drop(me.in, o); put(me.no, o); }
    if (a === 'cancel') { drop(me.out, o); drop(he.in, id); }
    if (a === 'remove') { drop(me.fr, o); drop(he.fr, id); }
  }
  loadHeroes();
  return state(id, me, now, /^\d{3,20}$/.test(String(d.ref || '')) ? String(d.ref) : '');
}

http.createServer((req, res) => {
  const out = (c, o) => { res.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (req.url === '/health') return out(200, { ok: true, users: Object.keys(db.u).length });
  if (req.method !== 'POST') return out(405, { ok: false });
  const buf = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > 16384) req.destroy(); else buf.push(c); });
  req.on('end', async () => {
    try {
      let d; try { d = JSON.parse(Buffer.concat(buf).toString('utf8')) || {}; } catch { return out(400, { ok: false, error: 'json' }); }
      const tu = await authAny(d.initData);
      if (d.act === 'sync' || !d.act) { const w = tu ? (auth(d.initData) ? 'ключ' : 'MemberRewards') : d.initData ? 'отказ' : 'не Telegram'; ways[w] = (ways[w] || 0) + 1; }
      if (!tu) return out(403, { ok: false, error: 'auth' });
      out(200, act(tu, d, Date.now()));
    } catch (e) { console.error(e); if (!res.headersSent) out(500, { ok: false }); }
  });
}).listen(PORT, () => console.log('people on', PORT, 'users', byP.size));

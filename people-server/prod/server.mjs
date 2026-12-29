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
const ROW = 30, MAX_LIVE = 120, MAX_FRIENDS = 500, MAX_ADD_DAY = 50;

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
// ONLINE-2912: кто играет в наших играх. Файл раз в минуту пишет online-collect.mjs. На витрине человек мог ещё не быть:
// заводим ему пустую карточку (x), заявка дождётся первого захода. Незнакомым его имя видно с маской, как в рейтингах Crownville.
const ONLINE_FILE = process.env.ONLINE_FILE || '';
const LIVE = 11 * 60e3;               // мс: столько после последнего движения человек считается в игре
let live = new Map(), liveT = 0;      // id -> { n, ph, g, at }
function loadLive() {
  if (!ONLINE_FILE) return;
  try { const t = fs.statSync(ONLINE_FILE).mtimeMs; if (t === liveT) return; live = new Map(Object.entries(JSON.parse(fs.readFileSync(ONLINE_FILE, 'utf8')))); liveT = t; } catch (e) { if (e.code !== 'ENOENT') console.error('online', e.message); return; }
  for (const [id, o] of live) {
    let u = db.u[id];
    if (!u) { u = db.u[id] = { p: crypto.randomBytes(8).toString('hex'), n: '', un: '', ph: '', fr: [], in: [], out: [], no: [], seen: 0, x: 1 }; byP.set(u.p, id); dirty = true; }
    const n = clean(o.n, 40), ph = photo(o.ph);
    if (u.x && ((n && n !== u.n) || (ph && ph !== u.ph))) { u.n = n || u.n; u.ph = ph || u.ph; dirty = true; }
    if (!(u.la >= o.at)) { u.la = o.at; dirty = true; }
    if (/^[a-z0-9_-]{2,24}$/.test(o.g || '')) opened(u, o.g);
  }
}
const playing = (id, now) => { const o = live.get(id); return o && now - o.at < LIVE ? o.g : ''; };
const opened = (u, g) => { u.op ||= []; if (!u.op.includes(g) && u.op.length < 40) { u.op.push(g); dirty = true; } };   // где человек уже бывал: туда витрина ведёт сразу, минуя бота
const mask = (n) => { const c = [...(n || 'Traveler')]; return c.length <= 3 ? c[0] + '**' : c.slice(0, 3).join('') + '**' + c.at(-1); };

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
  if (/^\/uploads\/[\w./-]{1,200}$/.test(s || '') && !s.includes('..')) return 'https://crownville.online' + s;   // портрет из Crownville
  try { const u = new URL(String(s || '')); return u.protocol === 'https:' && /(^|\.)(t\.me|telegram\.org|telesco\.pe|telegram-cdn\.org)$/.test(u.hostname) && u.href.length < 400 ? u.href : ''; } catch { return ''; }
}
function touch(tu, now) {
  const id = String(tu.id);
  let u = db.u[id];
  if (!u) { u = db.u[id] = { p: crypto.randomBytes(8).toString('hex'), fr: [], in: [], out: [], no: [] }; byP.set(u.p, id); }
  u.n = clean(`${tu.first_name || ''} ${tu.last_name || ''}`, 40) || clean(tu.username, 40) || '?';
  u.un = /^\w{3,32}$/.test(tu.username || '') ? tu.username : '';
  u.ph = photo(tu.photo_url);
  u.seen = now; delete u.x;
  dirty = true;
  return [id, u];
}
const drop = (a, x) => { const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); };
const put = (a, x) => { if (!a.includes(x)) a.push(x); };

const gameOf = (id, u, now) => playing(id, now) || (u.g && u.gt >= u.seen - 5000 && now - u.gt < INGAME ? u.g : '');
function view(me, id, now) {
  const u = db.u[id], f = me.fr.includes(id);
  const here = now - u.seen < ONLINE;
  const game = gameOf(id, u, now);
  const s = f ? 'f' : me.in.includes(id) ? 'in' : me.out.includes(id) ? 'out' : '';
  return { p: u.p, n: u.x && !f ? mask(u.n) : u.n || '?', ph: u.ph, h: heroes.get(id)?.h || '', on: here || !!game, g: game, ago: Math.max(0, Math.floor((now - Math.max(u.seen, u.la || 0)) / 60000)), s, ...(f && u.un ? { un: u.un } : {}) };
}
function state(id, me, now, ref) {
  const V = (x) => view(me, x, now), sort = (a, b) => (b.on - a.on) || (a.ago - b.ago);
  const known = new Set([id, ...me.fr, ...me.in]);
  const last = (u) => Math.max(u.seen, u.la || 0);
  const all = Object.entries(db.u).filter(([x, u]) => !known.has(x) && !u.hide && !me.no.includes(x) && (now - u.seen < RECENT || playing(x, now)))
    .sort((a, b) => last(b[1]) - last(a[1])).slice(0, 300).map(([x]) => ({ ...V(x), ...(x === ref ? { inv: 1 } : {}) }))
    .sort((a, b) => ((b.inv || 0) - (a.inv || 0)) || sort(a, b));
  const cnt = {};   // сколько людей сейчас в каждой игре: те же, кого человек видит в списке
  for (const [x, u] of Object.entries(db.u)) if (x !== id && (me.fr.includes(x) || me.in.includes(x) || (!u.hide && !me.no.includes(x)))) { const g = gameOf(x, u, now); if (g) cnt[g] = (cnt[g] || 0) + 1; }
  const people = all.filter((m, i) => i < ROW || (m.on && i < MAX_LIVE));   // все, кто в сети, и до ROW недавних
  return { ok: true, me: { h: heroes.get(id)?.h || '', own: heroes.get(id)?.own || [], op: me.op || [] }, cnt, hide: !!me.hide, friends: me.fr.map(V).sort(sort), req: me.in.map(V), people };
}

function act(tu, d, now) {
  loadLive();
  const [id, me] = touch(tu, now);
  const a = String(d.act || 'sync');
  if (a === 'play') { me.g = /^[a-z0-9_-]{2,24}$/.test(d.game || '') ? d.game : ''; me.gt = now; if (me.g && !d.bot) opened(me, me.g); return { ok: true }; }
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

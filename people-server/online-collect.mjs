// ONLINE-2912 (сервер 89): кто сейчас играет в игры экосистемы -> people-server/online/online.json для сервера друзей.
// Игры НЕ трогаем: только чтение (базы в режиме read-only, файлы, время изменения профилей). Серверы 46 и 136 читаем по ssh.
// Touch My Heart намеренно не подключён: там люди в сети анонимны. Кто скрыл своё королевство в Crownville, не попадает сюда вовсе.
// Файл: { tgid: { n: имя, ph: фото, g: игра, at: мс } }. Одна игра не ответила: берём остальные, её людей держим по прошлому файлу до истечения окна.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const OUT = process.env.OUT || '/root/projects/crownville/survivors/people-server/online/online.json';
const WIN = 10 * 60;                 // с: дольше без движения = не в сети
const now = Date.now();
const RO = 'PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=5000"';
const psql = (box, db) => `docker exec -i ${box} sh -c '${RO} psql -U "\${POSTGRES_USER:-postgres}" -d ${db || '"$POSTGRES_DB"'} -At'`;
function run(cmd, input, host) {
  return new Promise((ok) => {
    const p = host ? spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=6', 'root@' + host, cmd]) : spawn('sh', ['-c', cmd]);
    let o = '', e = ''; const t = setTimeout(() => p.kill('SIGKILL'), 20000);
    p.stdout.on('data', (c) => { o += c; }); p.stderr.on('data', (c) => { e += c; }); p.on('error', () => ok(null)); p.stdin.on('error', () => { /* */ });
    p.on('close', (c) => { clearTimeout(t); if (c) console.error((host || 'local') + ' код ' + c, e.slice(0, 160)); ok(c ? null : o); });
    p.stdin.end(input || '');
  });
}
// строка ответа: JSON [игра, id, имя, фото, секунды]; ["hide", id]: человек скрылся
const J = (g, id, n, ph, at) => `json_build_array('${g}',${id},${n},${ph},${at})`;
const K1 = `select ${J('crownville', 'id', "coalesce(nullif(data->>'displayName',''),data->>'username','')", "coalesce(data->>'avatarUrl','')", "(data->>'lastActiveAt')::bigint")} from players where data->>'lastActiveAt' ~ '^[0-9]+$' and (data->>'lastActiveAt')::bigint > extract(epoch from now())-${WIN};
select json_build_array('hide',tid) from kingdom_views where hidden;`;
const BSK = `select ${J('basilisk', 'id', "coalesce(nullif(data->>'eggsName',''),data->>'username','')", "''", "(data->>'lastSeenAt')::numeric::bigint")} from players where data->>'lastSeenAt' ~ '^[0-9.]+$' and (data->>'lastSeenAt')::numeric > extract(epoch from now())-${WIN} and coalesce(data->>'banned','') <> 'true';`;
const RBZ = `select ${J('rubezh', 'r.tid', "coalesce(max(p.name),'')", "''", 'extract(epoch from max(greatest(r.started_at,r.finished_at)))::bigint')} from rubezh_runs r left join rubezh_players p on p.tid=r.tid where greatest(r.started_at,r.finished_at) > now()-interval '${WIN} seconds' group by r.tid;`;
const node = (js) => `node -e '${js}'`;
const CARDS = node(`const f=require("fs"),D="/root/projects/crowncards/data/",s=JSON.parse(f.readFileSync(D+"rt-seen.json")),n=Date.now()/1000,a=Object.entries(s).filter(([,t])=>n-t<${WIN});if(a.length){const p=JSON.parse(f.readFileSync(D+"players.json")).players||{};for(const [i,t] of a)console.log(JSON.stringify(["cards",i,(p[i]||{}).name||"","",t]))}`);
const K2 = node(`const f=require("fs"),D="/root/projects/crownlands-world/mp-data/",n=Date.now(),a=[];for(const x of f.readdirSync(D+"profiles")){const m=/^([0-9]+)[.]json$/.exec(x);if(!m)continue;const t=f.statSync(D+"profiles/"+x).mtimeMs;if(n-t<${WIN * 1000})a.push([m[1],t])}if(a.length){const p=JSON.parse(f.readFileSync(D+"kingdoms.json")).players||{};for(const [i,t] of a)console.log(JSON.stringify(["lands",i,(p[i]||{}).name||"","",Math.floor(t/1000)]))}`);
const SRC = process.env.TEST_CMD ? [[['crownville'], process.env.TEST_CMD]] : [
  [['crownville'], psql('crownville-db-prod'), K1, '<SERVER_IP>'],
  [['cards'], CARDS, '', '<SERVER_IP>'],
  [['basilisk'], psql('basilisk-db'), BSK],
  [['lands'], K2, '', '<SERVER_IP>'],
  [['rubezh'], psql('rubezh-game-pg', 'rubezh'), RBZ, '<SERVER_IP>'],
];
const HID = OUT.replace(/[^/]+$/, 'hidden.json');
const js = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const old = js(OUT, {}), u = {}; let hidden = new Set(), hidOk = false; const count = {};
const add = (id, x) => { if (!u[id] || u[id].at < x.at) u[id] = { ...x, n: x.n || u[id]?.n || '', ph: x.ph || u[id]?.ph || '' }; else { u[id].n ||= x.n; u[id].ph ||= x.ph; } };
await Promise.all(SRC.map(async ([[g], cmd, input, host]) => {
  const r = await run(cmd, input, host);
  if (r === null) { count[g] = 'нет ответа'; for (const [id, x] of Object.entries(old)) if (x.g === g && now - x.at < WIN * 1000) add(id, x); return; }
  if (g === 'crownville') hidOk = true;
  count[g] = 0;
  for (const l of r.split('\n')) {
    let a; try { a = JSON.parse(l); } catch { continue; }
    if (!/^\d{3,20}$/.test(String(a?.[1]))) continue;
    if (a[0] === 'hide') { hidden.add(String(a[1])); continue; }
    count[g]++; add(String(a[1]), { n: String(a[2] || '').slice(0, 60), ph: String(a[3] || '').slice(0, 300), g: a[0], at: Math.min(now, Number(a[4]) * 1000) });
  }
}));
if (hidOk) fs.writeFileSync(HID, JSON.stringify([...hidden])); else hidden = new Set(js(HID, []));   // 46 не ответил: скрытые остаются скрытыми
for (const id of hidden) delete u[id];
fs.writeFileSync(OUT + '.tmp', JSON.stringify(u), { mode: 0o640 }); fs.chmodSync(OUT + '.tmp', 0o640); try { fs.chownSync(OUT + '.tmp', 0, 1000); } catch { /* тест не от root */ }
fs.renameSync(OUT + '.tmp', OUT);
if (process.env.LOG || Object.values(count).includes('нет ответа')) console.log('в сети', Object.keys(u).length, JSON.stringify(count), 'скрыто', hidden.size, Date.now() - now, 'мс');

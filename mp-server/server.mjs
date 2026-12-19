// Crownville Survivors — MP relay (мульти-комнаты: главная 'main' + кастом-бои по коду с параметрами).
import { WebSocketServer } from 'ws';
import http from 'http';
import fs from 'fs';
import crypto from 'crypto';
import { goldSyncEnabled, getPlayer, adjustGold, getCommander, getHeroStats } from './crown-gold.mjs';
import { initEnemySim, stepEnemySim, serializeEnemies, applyEnemyHit, clearEnemySim, setPlayerCombat } from './enemy-sim.mjs';
import { initBots, stepBots, serializeBots, aliveBots, clearBots } from './enemy-sim.mjs';

const PORT = Number(process.env.PORT || 3080);
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || 100);
const ROOM_CAP = Number(process.env.ROOM_CAP || 100); // жёсткий потолок вместимости кольца
const START_MIN = Number(process.env.START_MIN || 2);
const LOBBY_SECS = Number(process.env.LOBBY_SECS || 30);
const TICK_MS = Number(process.env.TICK_MS || 100);
const NET_TICK_MS = process.env.SERVER_ENEMIES === 1 ? 50 : TICK_MS; // серверный бой = 20 Гц (Э3)
const ECONOMY = process.env.ECONOMY === '1';
const SERVER_ENEMIES = process.env.SERVER_ENEMIES === '1';
const ENTRY = Number(process.env.ENTRY_COINS || 1000);
const KILL_REWARD = Number(process.env.KILL_REWARD || 500);
const START_BALANCE = Number(process.env.START_BALANCE || 10000);
const COINS_FILE = process.env.COINS_FILE || '/data/coins.json';
const WIN_SPLIT = [0.5, 0.3, 0.2];
function splitFor(room) {
  if (!room.custom) return WIN_SPLIT;                 // Королевская битва — топ-3
  const n = room.participants || room.players.size;   // реальные участники
  const w = Math.min(Math.max(1, room.winners || 1), Math.max(1, n)); // призовых мест, не больше участников
  if (w <= 1) return [1];
  if (w === 2) return [0.6, 0.4];
  return WIN_SPLIT;
}
const END_RESET_MS = Number(process.env.END_RESET_MS || 12000);
const ADMIN_IDS = String(process.env.SURVIVORS_ADMIN_ID || '<ADMIN_TG_ID>,<ADMIN_TG_ID>,446223925').split(',').map(s => s.trim()).filter(Boolean); const ADMIN_ID = ADMIN_IDS[0];
const VOICE_URL = process.env.VOICE_URL || 'http://crownville-voice:3090';
const AUTO_LOBBY_MS = Number(process.env.AUTO_LOBBY_SECS || 30) * 1000; // главная: набор игроков
const FULL_START_MS = Number(process.env.FULL_START_SECS || 5) * 1000;  // полный набор -> старт через 5с
const QUICK_START_MS = Number(process.env.QUICK_START_SECS || 15) * 1000; // кворум -> быстрый старт
const QUICK_MIN = Number(process.env.QUICK_MIN || 4); // сколько оплативших для быстрого старта
const BOT_FILL_MIN = Number(process.env.BOT_FILL_MIN || 5); // добивать ботами только до этого числа тел (5+ живых -> без ботов)
const BOT_ENTRY = Number(process.env.BOT_ENTRY || 100);                 // бот вкладывает в пул 100, не entry
const CUSTOM_GRACE_MS = Number(process.env.CUSTOM_GRACE_MS || 300000);  // пустая кастом-комната живёт ещё 5 мин (инвайт)

// ── Турнир по пропускам (Королевская битва) ─────────────────────────────────
// Отдельная комната, вход ТОЛЬКО по валидному пропуску. Пропусков ровно
// TOURNEY_PER_CLAN на клан → «максимум N человек от клана» обеспечивается
// самой раздачей (дефицит пропусков), доп. проверки клан-БД не нужны.
const TOURNEY_CODE = String(process.env.TOURNEY_CODE || 'ROYAL');
const TOURNEY_ENTRY = Number(process.env.TOURNEY_ENTRY || 0);        // 0 = вход бесплатный, пропуск и есть билет
const TOURNEY_PER_CLAN = Number(process.env.TOURNEY_PER_CLAN || 5);  // сколько пропусков на клан (=макс. людей от клана)
let TOURNEY_START = Number(process.env.TOURNEY_START || 0);          // epoch ms; 0 = старт вручную (админ жмёт «Начать»)
const PASS_FILE = process.env.PASS_FILE || '/data/tourney-passes.json';
let PASSES = {}; // code(UPPER) -> { clan, usedBy }
function loadPasses() {
  try { const j = JSON.parse(fs.readFileSync(PASS_FILE, 'utf8')); PASSES = (j && j.passes) || {}; if (j && j.startAt && !process.env.TOURNEY_START) TOURNEY_START = Number(j.startAt) || TOURNEY_START; }
  catch (_) { PASSES = {}; }
}
function savePasses() { try { fs.writeFileSync(PASS_FILE, JSON.stringify({ passes: PASSES, startAt: TOURNEY_START }, null, 0)); } catch (e) { console.error('[mp] savePasses', e && e.message); } }

// ── Недельный зачёт кланов по киллам (турнир по пропускам) ─────────────────────
const CLAN_SCORE_FILE = process.env.CLAN_SCORE_FILE || (PASS_FILE.replace(/[^/]+$/, '') + 'tourney-clan-scores.json');
function weekKey(ts) {
  const d = new Date(ts != null ? ts : Date.now());
  const dow = (d.getUTCDay() + 6) % 7; // 0 = понедельник
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow));
  return mon.toISOString().slice(0, 10); // YYYY-MM-DD (понедельник недели, UTC)
}
let CLAN_SCORES = { week: weekKey(), scores: {} };
try { const j = JSON.parse(fs.readFileSync(CLAN_SCORE_FILE, 'utf8')); if (j && j.week && j.scores) CLAN_SCORES = j; } catch (_) {}
function saveClanScores() { try { fs.mkdirSync(CLAN_SCORE_FILE.replace(/\/[^/]+$/, ''), { recursive: true }); fs.writeFileSync(CLAN_SCORE_FILE, JSON.stringify(CLAN_SCORES, null, 0)); } catch (e) { console.error('[mp] saveClanScores', e && e.message); } }
// Начислить очки (киллы) кланам по итогам матча турнира. Смена недели -> авто-сброс.
function accrueClanScores(room) {
  if (!room || !room.tourney) return;
  const wk = weekKey();
  if (CLAN_SCORES.week !== wk) CLAN_SCORES = { week: wk, scores: {} };
  for (const p of room.players.values()) {
    if (!p.inMatch || !p.clan) continue;
    const sc = CLAN_SCORES.scores[p.clan] || (CLAN_SCORES.scores[p.clan] = { kills: 0, matches: 0, wins: 0 });
    sc.kills += (p.kills || 0);
    sc.matches += 1;
    if (p.place === 1) sc.wins += 1;
  }
  saveClanScores();
  const top = Object.entries(CLAN_SCORES.scores).sort((a, b) => b[1].kills - a[1].kills)[0];
  console.log('[mp] clan-score week=' + wk + (top ? ' leader=' + top[0] + ' ' + top[1].kills + 'k' : ''));
}
function clanBoard() {
  const wk = weekKey();
  const cur = (CLAN_SCORES.week === wk) ? CLAN_SCORES.scores : {};
  return { week: wk, board: Object.entries(cur).map(([clan, sc]) => ({ clan, kills: sc.kills, matches: sc.matches, wins: sc.wins })).sort((a, b) => b.kills - a.kills) };
}
loadPasses();
console.log('[mp] tourney: code=' + TOURNEY_CODE + ' passes=' + Object.keys(PASSES).length + ' start=' + (TOURNEY_START ? new Date(TOURNEY_START).toISOString() : 'manual'));
// Проверка пропуска: валиден и не занят другим tg-id (первый вход привязывает).
function checkPass(pass, id) {
  const key = String(pass || '').trim().toUpperCase();
  const rec = PASSES[key];
  if (!rec) return { ok: false, err: 'badpass' };
  if (rec.usedBy && String(rec.usedBy) !== String(id || '')) return { ok: false, err: 'taken' };
  return { ok: true, rec, key };
}

let coins = {};
try { coins = JSON.parse(fs.readFileSync(COINS_FILE, 'utf8')); } catch (_) { coins = {}; }
let coinsDirty = false;
function getBal(id) { if (id && !(id in coins)) { coins[id] = START_BALANCE; coinsDirty = true; } return id ? coins[id] : 0; }
function addBal(id, d) { if (!id) return 0; coins[id] = getBal(id) + d; coinsDirty = true; return coins[id]; }
setInterval(() => { if (!coinsDirty) return; try { fs.mkdirSync(COINS_FILE.replace(/\/[^/]+$/, ''), { recursive: true }); fs.writeFileSync(COINS_FILE, JSON.stringify(coins)); coinsDirty = false; } catch (_) {} }, 3000);

// P2P-рынок голды: заявки на продажу голды за TON. Выплату TON проводит владелец
// вручную (реальный TON — жёсткий стоп на автовыплату). Здесь только очередь заявок.
const P2P_FILE = process.env.P2P_FILE || '/data/p2p-orders.json';
let p2pOrders = [];
try { p2pOrders = JSON.parse(fs.readFileSync(P2P_FILE, 'utf8')); } catch (_) { p2pOrders = []; }

// --- Параметры P2P-рынка (задача Олега 2026-08-25) ---
// Базовая цена 0.000001 TON за 1 голду, коридор ±20% (маркет-мейкер держит цену),
// комиссия 1% с КАЖДОЙ стороны сделки, маркет-мейкер = аккаунт Олега.
const P2P_BASE_PRICE = Number(process.env.P2P_BASE_PRICE || 0.000001); // TON за 1 голду
const P2P_FEE = Number(process.env.P2P_FEE || 0.01);                   // 1% с каждой стороны
const P2P_CORRIDOR = Number(process.env.P2P_CORRIDOR || 0.20);         // держим цену в ±20%
const P2P_MM_ID = String(process.env.P2P_MM_ID || '<ADMIN_TG_ID>');        // маркет-мейкер (Олег)
const P2P_MARKET_FILE = process.env.P2P_MARKET_FILE || '/data/p2p-market.json';
const P2P_ENABLED = String(process.env.P2P_ENABLED || '0') === '1'; // P2P рынок отключён (Олег 27.08): оставляем только магазин голды
let p2pMarket = { price: P2P_BASE_PRICE, base: P2P_BASE_PRICE, updated: Date.now() };
try { p2pMarket = { ...p2pMarket, ...JSON.parse(fs.readFileSync(P2P_MARKET_FILE, 'utf8')) }; } catch (_) {}
function p2pClamp(p) { const b = p2pMarket.base || P2P_BASE_PRICE; return Math.min(b * (1 + P2P_CORRIDOR), Math.max(b * (1 - P2P_CORRIDOR), p)); }
function p2pMarketInfo() {
  const b = p2pMarket.base || P2P_BASE_PRICE;
  return { price: p2pClamp(p2pMarket.price || b), base: b, min: b * (1 - P2P_CORRIDOR), max: b * (1 + P2P_CORRIDOR), fee: P2P_FEE, corridor: P2P_CORRIDOR, mm: P2P_MM_ID };
}
function p2pNudge(dir) { // dir<0 продажа давит цену вниз, dir>0 покупка вверх; всё внутри коридора
  p2pMarket.price = p2pClamp((p2pMarket.price || P2P_BASE_PRICE) * (1 + dir * 0.002));
  p2pMarket.updated = Date.now();
  try { fs.writeFileSync(P2P_MARKET_FILE, JSON.stringify(p2pMarket)); } catch (_) {}
}
// Цена ордера: игрок может указать свою (конкурирует в очереди по выгодной цене),
// но держим её в коридоре ±20%. Пусто/невалидно — берём текущую рыночную.
function p2pOrderPrice(raw) {
  const p = Number(raw);
  if (p > 0 && isFinite(p)) return p2pClamp(p);
  return p2pMarketInfo().price;
}
let p2pSeq = p2pOrders.length;
function p2pOid() { p2pSeq++; return 'o' + Date.now().toString(36) + '_' + p2pSeq.toString(36); }
// Открытые (pending) ордера для стакана. addr/tg-id наружу НЕ отдаём — только флаги «мой»/«ММ».
function p2pOpenOrders(me) {
  return p2pOrders.filter((o) => o.status === 'pending').map((o) => ({
    oid: o.oid || null, side: o.side, amount: o.amount, price: o.price,
    gross: o.gross, net: o.net, ts: o.ts, mm: !!o.mm, mine: !!(me && String(o.id) === me),
  }));
}

// --- Маркет-мейкер (аккаунт Олега) держит ценовой коридор ---
// Вместо надписи «коридор ±20%» рынок держит ММ: две стоящие котировки —
// покупка голды на нижней границе и продажа на верхней. Торгует голдой/TON
// с аккаунта P2P_MM_ID (Олег). Реальный TON НЕ двигается кодом — сеттл, как и
// у обычных ордеров, ручной (жёсткий стоп на вывод средств). Управляется env P2P_MM_*.
const P2P_MM_ON = String(process.env.P2P_MM_ON || '1') === '1';
const P2P_MM_GOLD = Math.floor(Number(process.env.P2P_MM_GOLD || 500000)); // объём каждой котировки ММ
const P2P_MM_ADDR = String(process.env.P2P_MM_ADDR || '').slice(0, 80);     // кошелёк ММ (Олег), для сеттла
function p2pEnsureMMQuotes() {
  if (!P2P_MM_ON || !(P2P_MM_GOLD > 0)) return;
  const info = p2pMarketInfo();
  const want = [
    { side: 'sell', price: info.max }, // ММ продаёт голду на верхней границе коридора
    { side: 'buy', price: info.min },  // ММ покупает голду на нижней границе коридора
  ];
  let changed = false;
  for (const w of want) {
    const gross = P2P_MM_GOLD * w.price;
    const fee = gross * P2P_FEE;
    const net = w.side === 'sell' ? gross - fee : gross + fee;
    let o = p2pOrders.find((x) => x.mm && x.side === w.side && x.status === 'pending');
    if (!o) {
      p2pOrders.push({ oid: p2pOid(), id: P2P_MM_ID, addr: P2P_MM_ADDR, mm: true, side: w.side,
        amount: P2P_MM_GOLD, price: w.price, gross, fee, net, ts: Date.now(), status: 'pending' });
      changed = true;
    } else if (o.price !== w.price || o.amount !== P2P_MM_GOLD) {
      o.price = w.price; o.amount = P2P_MM_GOLD; o.gross = gross; o.fee = fee; o.net = net;
      changed = true;
    }
  }
  if (changed) { try { fs.writeFileSync(P2P_FILE, JSON.stringify(p2pOrders, null, 2)); } catch (_) {} }
}

// --- Внутренний TON-баланс (ИГРОВОЙ, НЕ реальный вывод средств). ---
// Это игровые «внутренние TON»: просто числа в файле, которые переходят между
// игроками при сеттле P2P (покупатель -> продавец). Реального перевода/вывода
// средств тут НЕТ — вывод реального TON по-прежнему жёсткий стоп. Внутренний
// баланс пополняется из УЖЕ сделанных игроком ончейн-депозитов на пресейл-кошелёк
// (считаем их сервером через toncenter — только ЧТЕНИЕ) и/или ручным грантом владельца.
const TON_FILE = process.env.TON_FILE || '/data/ton-balances.json';
const P2P_PRESALE_ADDR = String(process.env.P2P_PRESALE_ADDR || 'UQA1_pxFVwvd4qI2P14jwBrm6TnpuAbBbKCPpaZrAVnpvEyh');
const TON_FROM_DEPOSITS = String(process.env.TON_FROM_DEPOSITS || '0') === '1'; // кредитовать внутр. TON из ЛЮБЫХ ончейн-депозитов (ВЫКЛ по умолчанию — это давало ошибочные пополнения: реф-покупки/голда-топапы капали как TON)
const TON_TOPUPS_ON = String(process.env.TON_TOPUPS_ON || '1') === '1'; // кредитовать внутр. TON из ЯВНЫХ TON-пополнений (маркер «TON deposit», кнопка «Пополнить внутренний TON»)
let tonLedger = { bal: {}, dep: {}, top: {} }; // bal: внутренний баланс; dep: зачтённые общие депозиты (legacy); top: зачтённые явные TON-пополнения
try { const j = JSON.parse(fs.readFileSync(TON_FILE, 'utf8')); if (j && typeof j === 'object') tonLedger = { bal: j.bal || {}, dep: j.dep || {}, top: j.top || {} }; } catch (_) {}
function tonSave() { try { fs.writeFileSync(TON_FILE, JSON.stringify(tonLedger)); } catch (_) {} }
function tonBalOf(id) { return Math.max(0, Number(tonLedger.bal[String(id)] || 0)); }
function tonCredit(id, amt) { id = String(id); if (!(amt > 0)) return tonBalOf(id); tonLedger.bal[id] = tonBalOf(id) + Number(amt); tonSave(); return tonLedger.bal[id]; }
function tonCharge(id, amt) { id = String(id); if (!(amt > 0)) return true; if (tonBalOf(id) < amt - 1e-9) return false; tonLedger.bal[id] = tonBalOf(id) - Number(amt); tonSave(); return true; }

// Суммарные ончейн-пополнения игрока (TON) на пресейл-кошелёк — ТОЛЬКО ЧТЕНИЕ (не трогаем средства).
async function onchainDepositedTon(id) {
  id = String(id || ''); if (!id || id === '0') return null;
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const marker = new RegExp('Buyer\\s+(?:@\\S+\\s+)?' + esc + '(?:\\D|$)'); // id как ПОКУПАТЕЛЬ, не реферал
  let total = 0, found = false, lt = '', hash = '';
  try {
    for (let page = 0; page < 4; page++) {
      let url = 'https://toncenter.com/api/v2/getTransactions?address=' + encodeURIComponent(P2P_PRESALE_ADDR) + '&limit=50&archival=true';
      if (lt && hash) url += '&lt=' + encodeURIComponent(lt) + '&hash=' + encodeURIComponent(hash);
      const r = await fetch(url); const j = await r.json();
      const list = (j && j.ok && Array.isArray(j.result)) ? j.result : [];
      if (!list.length) break;
      for (const tx of list) { const msg = tx?.in_msg?.message || ''; if (marker.test(msg)) { total += (Number(tx.in_msg?.value) || 0) / 1e9; found = true; } }
      if (list.length < 50) break;
      const last = list[list.length - 1]; lt = String(last?.transaction_id?.lt || ''); hash = String(last?.transaction_id?.hash || '');
      if (!lt || !hash) break;
    }
  } catch (_) { return found ? total : null; }
  return total;
}
// Зачесть ПРИРОСТ ончейн-депозитов игрока во внутренний TON-баланс. Идемпотентно по dep:
// повторный вызов кредитует только новую разницу, старое не дублируется.
async function tonSyncDeposits(id) {
  id = String(id || ''); if (!id) return 0;
  if (!TON_FROM_DEPOSITS) return tonBalOf(id);
  let dep = null; try { dep = await onchainDepositedTon(id); } catch (_) { dep = null; }
  if (dep == null) return tonBalOf(id); // сеть недоступна — оставляем баланс как есть
  const seen = Number(tonLedger.dep[id] || 0);
  if (dep > seen + 1e-9) { tonLedger.bal[id] = tonBalOf(id) + (dep - seen); tonLedger.dep[id] = dep; tonSave(); }
  return tonBalOf(id);
}

// Сумма ЯВНЫХ TON-пополнений игрока (кнопка «Пополнить внутренний TON») на пресейл-кошелёк.
// Отдельный маркер «TON deposit» (НЕ голда-топап «topup», НЕ реферал «Ref», НЕ пресейл «Tier»,
// НЕ «P2P unlock») — id стоит как ПОКУПАТЕЛЬ. Так исключены ошибочные зачёты чужих/иных операций.
async function onchainTonTopups(id) {
  id = String(id || ''); if (!id || id === '0') return null;
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const marker = new RegExp('TON deposit\\..*Buyer\\s+(?:@\\S+\\s+)?' + esc + '(?:\\D|$)');
  let total = 0, found = false, lt = '', hash = '';
  try {
    for (let page = 0; page < 4; page++) {
      let url = 'https://toncenter.com/api/v2/getTransactions?address=' + encodeURIComponent(P2P_PRESALE_ADDR) + '&limit=50&archival=true';
      if (lt && hash) url += '&lt=' + encodeURIComponent(lt) + '&hash=' + encodeURIComponent(hash);
      const r = await fetch(url); const j = await r.json();
      const list = (j && j.ok && Array.isArray(j.result)) ? j.result : [];
      if (!list.length) break;
      for (const tx of list) { const msg = tx?.in_msg?.message || ''; if (marker.test(msg)) { total += (Number(tx.in_msg?.value) || 0) / 1e9; found = true; } }
      if (list.length < 50) break;
      const last = list[list.length - 1]; lt = String(last?.transaction_id?.lt || ''); hash = String(last?.transaction_id?.hash || '');
      if (!lt || !hash) break;
    }
  } catch (_) { return found ? total : null; }
  return total;
}
// Зачесть ПРИРОСТ явных TON-пополнений во внутренний баланс. Идемпотентно по top:
// повторный вызов кредитует только новую разницу. Своя учётная ячейка (top) — не пересекается с legacy dep.
async function tonSyncTopups(id) {
  id = String(id || ''); if (!id) return tonBalOf(id);
  if (!TON_TOPUPS_ON) return tonBalOf(id);
  let dep = null; try { dep = await onchainTonTopups(id); } catch (_) { dep = null; }
  if (dep == null) return tonBalOf(id); // сеть недоступна — оставляем баланс как есть
  tonLedger.top = tonLedger.top || {};
  const seen = Number(tonLedger.top[id] || 0);
  if (dep > seen + 1e-9) { tonLedger.bal[id] = tonBalOf(id) + (dep - seen); tonLedger.top[id] = dep; tonSave(); }
  return tonBalOf(id);
}
// Единая синхронизация внутр. TON перед операциями: legacy-депозиты (по умолч. выключены) + явные TON-пополнения.
async function tonSync(id) { await tonSyncDeposits(id); return await tonSyncTopups(id); }

// --- Единая голда с Crownville (Вариант А). Флаг CROWNVILLE_GOLD_SYNC=1. ---
const SYNC = goldSyncEnabled();
console.log('[mp] gold sync = ' + (SYNC ? 'ON -> Crownville (mainGold)' : 'off (local coins.json)'));
// Прочитать баланс: при SYNC — из Crownville (кэшируем в coins для фолбэка); иначе локально.
async function balOf(id) {
  if (!id) return 0;
  if (SYNC) {
    const p = await getPlayer(id);
    if (p === null) { if (!(id in coins)) { coins[id] = 0; coinsDirty = true; } return coins[id]; }
    if (p.exists) { coins[id] = p.mainGold; coinsDirty = true; return p.mainGold; }
    return getBal(id);
  }
  return getBal(id);
}
// Списать entry: при SYNC — debit из main-баланса Crownville. Возвращает { ok, bal, err }.
async function chargeEntry(id, amount, reason = 'survivors_entry') {
  if (SYNC) {
    if (!id) return { ok: false, bal: 0 };
    const r = await adjustGold(id, -amount, reason);
    if (r.ok) { coins[id] = r.gold; coinsDirty = true; return { ok: true, bal: r.gold }; }
    if (r.error === 'insufficient_gold') return { ok: false, bal: (r.gold != null ? r.gold : await balOf(id)), err: 'insufficient_gold' };
    if (r.error === 'player_not_found') { const bal = getBal(id); if (bal < amount) return { ok: false, bal }; addBal(id, -amount); return { ok: true, bal: getBal(id) }; }
    return { ok: false, bal: (id in coins) ? coins[id] : 0, err: r.error || 'network' };
  }
  const bal = getBal(id);
  if (!id || bal < amount) return { ok: false, bal };
  addBal(id, -amount);
  return { ok: true, bal: getBal(id) };
}
// Начислить (награда/возврат): при SYNC — grant в Crownville. Возвращает новый баланс.
async function credit(id, amount, reason) {
  if (amount <= 0) return await balOf(id);
  if (SYNC && id) {
    const r = await adjustGold(id, amount, reason || 'survivors_reward');
    if (r.ok) { coins[id] = r.gold; coinsDirty = true; return r.gold; }
    return addBal(id, amount);
  }
  return addBal(id, amount);
}

let nextPid = 1;
let mainSeq = 0; // счётчик инстансов main
const rooms = new Map(); // code -> room

function randCode() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }
function makeRoom(code, opts) {
  opts = opts || {};
  return {
    code, players: new Map(), status: 'lobby', startAt: 0,
    seed: Math.floor(Math.random() * 1e9), pool: 0, paidIds: new Set(), lobbyTimer: null, endResetTimer: null,
    mobs: opts.mobs !== false,
    maxPlayers: Math.max(2, Math.min(ROOM_CAP, Number(opts.maxPlayers) || MAX_PLAYERS)),
    entry: opts.entry != null ? Math.max(0, Number(opts.entry)) : ENTRY,
    winners: Math.max(1, Math.min(3, Number(opts.winners) || 1)),
    creatorId: opts.creatorId || ADMIN_ID,
    custom: code !== 'main',
  };
}
function resetRoom(room) {
  if (room.lobbyTimer) { clearTimeout(room.lobbyTimer); room.lobbyTimer = null; }
  if (room.tourneyTimer) { clearTimeout(room.tourneyTimer); room.tourneyTimer = null; }
  if (room.endResetTimer) { clearTimeout(room.endResetTimer); room.endResetTimer = null; }
  room.status = 'lobby'; room.pool = 0; room.paidIds = new Set();
  room.seed = Math.floor(Math.random() * 1e9); room.startAt = 0; room.startMode = null;
  for (const p of room.players.values()) { p.inMatch = false; p.alive = true; p.paid = false; p.place = 0; p.rewarded = false; p.lastHitBy = undefined; p.lastHitAt = undefined; p.hp = p.maxHp || 100; }
  console.log('[mp] ROOM ' + room.code + ' reset -> lobby');
}
function openRoom(code, opts) {
  const key = code || 'main';
  let room = rooms.get(key);
  if (!room) { room = makeRoom(key, opts || (key === 'main' ? {} : null)); if (key === 'main' || opts) rooms.set(key, room); else return null; }
  if (room && room.graceTimer) { clearTimeout(room.graceTimer); room.graceTimer = null; }
  if (room.status === 'ended') resetRoom(room);
  return room;
}

function roster(room) { return [...room.players.values()].map((p) => ({ pid: p.pid, id: p.id, name: p.name, hero: p.hero, photo: p.photo, paid: !!p.paid, real: true })); }
function send(ws, obj) { try { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch (_) {} }
function broadcast(room, obj, exceptPid) { const s = JSON.stringify(obj); for (const p of room.players.values()) { if (p.pid === exceptPid) continue; try { if (p.ws.readyState === 1) p.ws.send(s); } catch (_) {} } }
function aliveReal(room) { return [...room.players.values()].filter((p) => p.inMatch && p.alive).length; }
function readyCount(room) { return ECONOMY ? [...room.players.values()].filter((p) => p.paid).length : room.players.size; }
function poolMsg(room) { return { t: 'pool', pool: room.pool, entry: room.entry, ready: readyCount(room), players: roster(room) }; }
function isStarter(room, id) { return String(id) === String(room.creatorId) || ADMIN_IDS.includes(String(id)); }

function startMatch(room, force) {
  if (room.status !== 'lobby') return;
  // Кто-то жмёт «Оплатить» прямо на нуле таймера — дебет голды в полёте (сетевой await).
  // Не стартуем сейчас, чтобы не выкинуть плательщика: держим лобби ещё ~1.5с (только авто-старт).
  if (force === 'auto' && ECONOMY && [...room.players.values()].some((p) => p.paying)) {
    if (room.lobbyTimer) clearTimeout(room.lobbyTimer);
    room.startAt = Date.now() + 1500; room.startMode = 'auto';
    room.lobbyTimer = setTimeout(() => startMatch(room, 'auto'), 1500);
    broadcast(room, { t: 'lobby', startInMs: 1500, players: roster(room) });
    return;
  }
  if (force && readyCount(room) < 1) return;
  if (!force && readyCount(room) < START_MIN) { if (room.lobbyTimer) { clearTimeout(room.lobbyTimer); room.lobbyTimer = null; } broadcast(room, { t: 'lobby', startInMs: 0, players: roster(room) }); return; }
  if (room.lobbyTimer) { clearTimeout(room.lobbyTimer); room.lobbyTimer = null; }
  if (ECONOMY) for (const [pid, p] of [...room.players]) if (!p.paid) { send(p.ws, { t: 'kicked', reason: 'unpaid' }); room.players.delete(pid); }
  room.status = 'active';
  if (room.code === 'main') { rooms.delete('main'); room.code = 'main#' + (++mainSeq); room.instance = true; rooms.set(room.code, room); console.log('[mp] main match detached -> ' + room.code + '; fresh main lobby open'); }
  room.participants = room.players.size;
  for (const p of room.players.values()) { p.inMatch = true; p.alive = true; p.place = 0; p.rewarded = false; p.hp = p.maxHp || 100; }
  room.startMode = null;
  const botFill = room.custom ? 0 : Math.max(0, BOT_FILL_MIN - room.players.size); // кастом — без ботов; главная — добивка лишь до минимума
  if (ECONOMY) { room.pool += botFill * BOT_ENTRY; room.pool = Math.min(room.pool, room.maxPlayers * room.entry); }
  room.startPool = room.pool; // база для сплита призов (не плывёт по мере выплат)
  const srvEnemies = SERVER_ENEMIES && !!room.mobs;
  room.srvCombat = srvEnemies;
  if (srvEnemies) { try { initEnemySim(room, Date.now()); } catch (e) { console.error('[esim] init', e.message); } }
  if (srvEnemies) { room.replay = { id: room.code + ':' + Date.now(), startMs: Date.now(), acc: 999, frames: [], roster: roster(room) }; }
  if (srvEnemies) { try { initBots(room, botFill, Date.now()); } catch (e) { console.error('[bots] init', e.message); } }
  broadcast(room, { t: 'start', seed: room.seed, botFill, players: roster(room), pool: room.pool, mobs: room.mobs, maxPlayers: room.maxPlayers, participants: room.players.size, winners: room.winners, srvEnemies, replayId: room.replay ? room.replay.id : null });
  console.log('[mp] START ' + room.code + ': ' + room.players.size + ' real + ' + botFill + ' bots, pool=' + room.pool + ', mobs=' + room.mobs);
  if (VOICE_URL) {
    room.matchId = room.code + '_' + (room.matchNum = (room.matchNum || 0) + 1);
    fetch(VOICE_URL + '/create?match=' + room.matchId).then((r) => r.json()).then((j) => { if (j && j.ok && j.link) { room.voiceLink = j.link; broadcast(room, { t: 'voice', url: j.link }); } }).catch(() => {});
  }
}
function scheduleAuto(room) {
  if (room.status !== 'lobby') return;
  const ready = readyCount(room);
  if (ready < 1) {
    if (room.lobbyTimer) { clearTimeout(room.lobbyTimer); room.lobbyTimer = null; }
    room.startAt = 0; room.startMode = null;
    broadcast(room, { t: 'lobby', startInMs: 0, players: roster(room) });
    return;
  }
  // чем больше оплативших — тем раньше старт; таймер только сокращается, не удлиняется
  const delay = ready >= room.maxPlayers ? FULL_START_MS : (ready >= QUICK_MIN ? QUICK_START_MS : AUTO_LOBBY_MS);
  const target = Date.now() + delay;
  const stale = !room.startAt || room.startAt <= Date.now();
  if (!room.lobbyTimer || stale || target < room.startAt) {
    if (room.lobbyTimer) clearTimeout(room.lobbyTimer);
    room.startAt = target; room.startMode = 'auto';
    room.lobbyTimer = setTimeout(() => startMatch(room, 'auto'), Math.max(50, delay));
  }
  broadcast(room, { t: 'lobby', startInMs: Math.max(0, room.startAt - Date.now()), players: roster(room) });
}
function maybeStart(room) {
  if (room.status !== 'lobby') return;
  if (room.code === 'main') { scheduleAuto(room); return; }
  broadcast(room, { t: 'lobby', startInMs: 0, players: roster(room) });
}

function endIfDone(room) {
  if (room.status !== 'active') return;
  const _srvBR = !!room.bots;
  const _end = _srvBR ? ((aliveReal(room) + aliveBots(room)) <= 3 || aliveReal(room) <= 0) : (aliveReal(room) <= 1);
  if (_end) {
    room.status = 'ended';
    try { clearEnemySim(room); } catch (e) { /* */ }
    try { clearBots(room); } catch (e) { /* */ }
    // Выжившие (топ-3) не умирали -> place=0. Назначаем им места 1..k по киллам,
    // иначе при сплите приза каждый получил бы place=1 (50%) = переплата пула.
    const _alive = [...room.players.values()].filter((p) => p.inMatch && p.alive).sort((a, b) => (b.kills || 0) - (a.kills || 0));
    _alive.forEach((p, i) => { p.place = i + 1; });
    const ranked = [...room.players.values()].filter((p) => p.inMatch).sort((a, b) => (b.alive - a.alive) || (a.place - b.place));
    const results = ranked.map((r, i) => ({ pid: r.pid, name: r.name, place: i + 1 }));
    try { accrueClanScores(room); } catch (e) { console.error('[mp] accrueClanScores', e && e.message); }
    let replayId = null;
    if (room.replay && room.replay.frames.length > 5) {
      replayId = room.replay.id;
      replays.set(replayId, { id: replayId, roster: room.replay.roster, results, frames: room.replay.frames, at: Date.now() });
      while (replays.size > REPLAY_KEEP) { const k = replays.keys().next().value; replays.delete(k); }
    }
    room.replay = null;
    for (const p of room.players.values()) send(p.ws, { t: 'end', results, coins: getBal(p.id), replayId });
    console.log('[mp] END ' + room.code);
    if (VOICE_URL && room.matchId) { fetch(VOICE_URL + '/end?match=' + room.matchId).catch(() => {}); room.matchId = null; room.voiceLink = null; }
    if (room.endResetTimer) clearTimeout(room.endResetTimer);
    room.endResetTimer = setTimeout(() => { if (room.instance) { rooms.delete(room.code); console.log('[mp] instance ' + room.code + ' removed after end'); return; } resetRoom(room); broadcast(room, poolMsg(room)); broadcast(room, { t: 'lobby', startInMs: 0, players: roster(room) }); }, END_RESET_MS);
  }
}

// ===================== КОРОЛЕВСТВА (закрытый прототип общего мира) =====================
// Общий персистентный мир: сетка тайлов-территорий, постройка/апгрейд замков, набеги между
// лордами. Доступ ТОЛЬКО по allowlist (Олег + Заря) — сервер авторитетно гейтит все запросы.
// Отдельная внутриигровая валюта «золото королевства» — НЕ трогает реальную CS-голду/TON.
// Персист — JSON рядом с coins.json. Правки безопасны: изолированный модуль, room/match не задет.
const KG_DIR = COINS_FILE.replace(/\/[^/]+$/, '');
const KG_FILE = process.env.KINGDOMS_FILE || (KG_DIR + '/kingdoms.json');
// Заря пока без Telegram-id — добавить сюда её id (или через env KINGDOMS_ALLOW="<ADMIN_TG_ID>,<zarya>").
// 446223925 — Дрон (открыт доступ на стейдж, задача Олега 2026-09-23).
// Олег 13.10 (2): играет как игрок ЗБТ (покупатель из zbt-players.json) — из разработчиков убран; вернуть — добавить id обратно.
const KG_ALLOW = String(process.env.KINGDOMS_ALLOW || '446223925').split(',').map(s => s.trim()).filter(Boolean);
const KG_W = 7, KG_H = 7, KG_MAXLVL = 5;
const KG_START_GOLD = 1500;
const KG_CLAIM = 200, KG_BUILD = 300, KG_RAID = 100, KG_RAID_CD = 20000;
function kgUpgradeCost(l) { return (l + 1) * 400; }
// ЗБТ: KG_ALLOW — разработчики (им всё). Игроки ЗБТ — список zbt-players.json рядом с данными (перечитывается сам,
// без перезапуска) + env KINGDOMS_PLAYERS. Игрок только играет: без «Моделей», без бесплатного, без покупки земли.
const KG_PLAYERS_ENV = String(process.env.KINGDOMS_PLAYERS || '').split(',').map(s => s.trim()).filter(Boolean);
const KG_PLAYERS_FILE = process.env.KINGDOMS_PLAYERS_FILE || (KG_DIR + '/zbt-players.json');
// Файл — { "<tg id>": "<пак>" } (wanderer | rider | founder | king; паки не складываются — пишется старший) или просто список id.
let kgPlayersSet = new Set(KG_PLAYERS_ENV), kgPlayersAt = 0, kgPlayersMt = -1, kgPacks = {};
const KG_PACK_IDS = ['wanderer', 'rider', 'founder', 'king'];
function kgPackOf(id) { kgPlayers(); const p = kgPacks[String(id)]; return KG_PACK_IDS.includes(p) ? p : null; }
function kgPlayers() {
  const t = Date.now(); if (t - kgPlayersAt < 5000) return kgPlayersSet; kgPlayersAt = t;
  let mt = 0; try { mt = fs.statSync(KG_PLAYERS_FILE).mtimeMs; } catch (_) {}
  if (mt === kgPlayersMt) return kgPlayersSet;
  kgPlayersMt = mt;
  if (!mt) { kgPlayersSet = new Set(KG_PLAYERS_ENV); kgPacks = {}; return kgPlayersSet; }
  try { const v = JSON.parse(fs.readFileSync(KG_PLAYERS_FILE, 'utf8')); const ids = Array.isArray(v) ? v : Object.keys(v || {}); kgPacks = Array.isArray(v) ? {} : Object.fromEntries(Object.entries(v || {}).map(([k, p]) => [String(k).trim(), String(p || '')])); kgPlayersSet = new Set([...KG_PLAYERS_ENV, ...ids.map((x) => String(x).trim()).filter((x) => /^\d{3,20}$/.test(x))]); console.log('[zbt] игроков в списке: ' + kgPlayersSet.size); }
  catch (e) { console.error('[zbt] список игроков не прочитан, действует прежний:', e && e.message); }
  return kgPlayersSet;
}
// Реликтовые NFT Crownville 1.0 (Олег 13.10): файл zbt-relics.json — { "<tg id>": ["sword"|"shield", ...] }, перечитывается сам.
const KG_RELICS_FILE = process.env.KINGDOMS_RELICS_FILE || (KG_DIR + '/zbt-relics.json');
let kgRelics = {}, kgRelicsAt = 0, kgRelicsMt = -1;
function kgRelicOf(id) {
  const t = Date.now();
  if (t - kgRelicsAt >= 5000) {
    kgRelicsAt = t;
    let mt = 0; try { mt = fs.statSync(KG_RELICS_FILE).mtimeMs; } catch (_) {}
    if (mt !== kgRelicsMt) {
      kgRelicsMt = mt;
      if (!mt) kgRelics = {};
      else { try { const v = JSON.parse(fs.readFileSync(KG_RELICS_FILE, 'utf8')); if (v && typeof v === 'object') { kgRelics = v; console.log('[zbt] держателей реликтов: ' + Object.keys(v).length); } } catch (e) { console.error('[zbt] список реликтов не прочитан, действует прежний:', e && e.message); } }
    }
  }
  const r = kgRelics[String(id)];
  return Array.isArray(r) ? r.filter((x) => x === 'sword' || x === 'shield') : [];
}
function kgDev(id) { return KG_ALLOW.includes(String(id)); }
function kgAllowed(id) { return kgDev(id) || kgPlayers().has(String(id)); }

let kgWorld = null;
function kgLoad() {
  if (kgWorld) return kgWorld;
  try { kgWorld = JSON.parse(fs.readFileSync(KG_FILE, 'utf8')); } catch (_) { kgWorld = null; }
  if (!kgWorld || !Array.isArray(kgWorld.tiles) || kgWorld.tiles.length !== KG_W * KG_H) {
    kgWorld = { w: KG_W, h: KG_H, tiles: Array.from({ length: KG_W * KG_H }, () => ({ o: null, l: 0, n: '' })), players: {}, builds: [], updated: Date.now() };
  }
  if (!kgWorld.players) kgWorld.players = {};
  if (!Array.isArray(kgWorld.builds)) kgWorld.builds = [];   // персистентные постройки общего мира
  return kgWorld;
}
// Олег 30.09 (стресс-тест): общий потолок 3000 с вытеснением сносил ЧУЖИЕ постройки. Теперь лимит на игрока,
// а общий потолок — жёсткий (новые не принимаются), старые никогда не удаляются.
const KG_BUILD_MAX = 60000;
const KG_BUILD_PER_PLAYER = 600;
// Применить операцию с постройкой (add/update/remove/clear). Постройки видны всем и переживают перезаход.
// Олег 12.10: постройка на шаре — точка (d, единичный вектор) и поворот (q, кватернион); по ним её видят все лорды.
function kgBuildSphere(rec, b) {
  const ok = (a, n) => Array.isArray(a) && a.length === n && a.every((v) => Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 1.001);
  if (ok(b.d, 3)) rec.d = b.d.map((v) => Math.round(Number(v) * 1e5) / 1e5);
  if (ok(b.q, 4)) rec.q = b.q.map((v) => Math.round(Number(v) * 1e4) / 1e4);
}
function kgBuild(id, op, b) {
  const w = kgLoad(); b = b || {};
  if (op === 'add') {
    const bid = String(b.bid || '');
    if (!bid) return { ok: false, error: 'bad_build' };
    const rec = {
      bid, o: String(id), kind: String(b.kind || 'model').slice(0, 16), key: String(b.key || '').slice(0, 48),
      x: Number(b.x) || 0, z: Number(b.z) || 0, yaw: Number(b.yaw) || 0,
      s: Math.max(0.1, Math.min(10, Number(b.s) || 1)),
    };
    kgBuildSphere(rec, b);
    const i = w.builds.findIndex((x) => x.bid === bid);
    if (i >= 0) w.builds[i] = rec;
    else {
      let mine = 0; for (const x of w.builds) if (x.o === rec.o) mine++;
      if (mine >= KG_BUILD_PER_PLAYER) return { ok: false, error: 'build_limit' };
      if (w.builds.length >= KG_BUILD_MAX) return { ok: false, error: 'world_full' };
      w.builds.push(rec);
    }
    kgBuildsBump('add', rec); kgSave(); return { ok: true };
  }
  if (op === 'update') {
    const i = w.builds.findIndex((x) => x.bid === String(b.bid || ''));
    if (i < 0) return { ok: false, error: 'not_found' };
    const r = w.builds[i];
    if (b.x != null) r.x = Number(b.x) || 0;
    if (b.z != null) r.z = Number(b.z) || 0;
    if (b.yaw != null) r.yaw = Number(b.yaw) || 0;
    if (b.s != null) r.s = Math.max(0.1, Math.min(10, Number(b.s) || 1));
    kgBuildSphere(r, b);
    kgBuildsBump('add', r); kgSave(); return { ok: true };
  }
  if (op === 'remove') {
    const bid = String(b.bid || '');
    const i = w.builds.findIndex((x) => x.bid === bid);
    if (i >= 0) { w.builds.splice(i, 1); kgBuildsBump('rm', { bid }); kgSave(); }
    return { ok: true };
  }
  // Олег 12.10: «очистить» убирает только свои постройки — чужие теперь видны всем и не должны пропадать.
  if (op === 'clear') {
    const mine = w.builds.filter((x) => x.o === String(id));
    if (mine.length) { w.builds = w.builds.filter((x) => x.o !== String(id)); for (const x of mine) kgBuildsBump('rm', { bid: x.bid }); kgSave(); }
    return { ok: true };
  }
  return { ok: false, error: 'bad_op' };
}
// Версия списка построек: /kingdoms/state отдаёт постройки только если у клиента старая версия.
// Журнал изменений построек (в памяти, последние 20000): клиенту с версией bv шлём только изменения после неё.
const kgBuildLog = [];
const kgBuildView = (b) => ({ bid: b.bid, kind: b.kind, key: b.key, x: b.x, z: b.z, yaw: b.yaw, s: b.s, o: b.o, ...(b.d ? { d: b.d, q: b.q } : {}) });
function kgBuildsBump(op, b) {
  const w = kgLoad(); w.buildsV = (Number(w.buildsV) || 0) + 1;
  kgBuildLog.push({ v: w.buildsV, op, b: b ? kgBuildView(b) : null });
  if (kgBuildLog.length > 20000) kgBuildLog.splice(0, kgBuildLog.length - 20000);
}
let kgDirty = false;
function kgSave() { kgDirty = true; if (kgWorld) kgWorld.updated = Date.now(); }
setInterval(() => { if (!kgDirty || !kgWorld) return; try { fs.mkdirSync(KG_DIR, { recursive: true }); fs.writeFileSync(KG_FILE, JSON.stringify(kgWorld)); kgDirty = false; } catch (_) {} }, 3000);

function kgPlayer(id, name) {
  const w = kgLoad(); let p = w.players[id];
  if (!p) { p = w.players[id] = { name: name || 'Лорд', gold: KG_START_GOLD, ts: Date.now(), raidTs: 0 }; kgSave(); }
  if (name && p.name !== name) { p.name = name; kgSave(); }
  return p;
}
// Олег 12.10: пассивный доход с клеток старого прототипа «Королевств» (+1 и +4 за уровень клетки в минуту) выключен — золото только из игры.
const KG_PASSIVE_INCOME = false;
function kgIncomeRate(id) { if (!KG_PASSIVE_INCOME) return 0; const w = kgLoad(); let r = 0; for (const t of w.tiles) if (t.o != null && String(t.o) === String(id)) r += 1 + t.l * 4; return r; }
// Живое присутствие: лорды видят друг друга в одном мире (async, без привязки по времени).
// Позицию храним в игроке (эфемерно, на диск не жмём — фильтруем по свежести seen).
const KG_ONLINE_MS = 15000;
// Шар-планета (стейдж, Олег 28.09): поза 3D (x,y,z + «вперёд» f), модель героя m, когда стрелял
// (shotAgo, с), свой купол (с TTL, переживает выход) и список, кого лорд пускает под купол (allow).
const kgNum = (v, lim = 1e6) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-lim, Math.min(lim, n)) : 0; };
// Олег 30.09 (стресс-тест): раньше каждый ответ содержал ВСЕХ игроков (107 КБ при 500) — сервер упирался в ~420 зап/с.
// Теперь: индекс онлайн-игроков + радиус видимости + потолок ближайших.
const KG_VIEW_R = 900, KG_VIEW_MAX = 60;
const kgOnlineIds = new Set();
function kgPose(id, name, x, z, yaw, d) {
  const p = kgPlayer(id, name);
  kgOnlineIds.add(String(id));
  p.x = Number(x) || 0; p.z = Number(z) || 0; p.yaw = Number(yaw) || 0; p.seen = Date.now();
  d = d || {};
  if (d.y != null) {
    p.y = kgNum(d.y);
    p.f = [kgNum(d.fx, 2), kgNum(d.fy, 2), kgNum(d.fz, 2)];
    p.m = String(d.m || '').slice(0, 40);
    p.shotAt = Date.now() - Math.max(0, Math.min(3600, Number(d.shotAgo) || 3600)) * 1000;
    if (Array.isArray(d.allow)) { const a = d.allow.map((v) => String(v).slice(0, 20)).filter(Boolean).slice(0, 30); if (JSON.stringify(a) !== JSON.stringify(p.allow || [])) { p.allow = a; kgSave(); } }
    // Лошадь без седока (Дрон 29.09): направление/«вперёд»/уровень — видна всем, эфемерно.
    const h = d.h;
    p.h = (h && typeof h === 'object' && Array.isArray(h.d) && h.d.length === 3 && Array.isArray(h.f) && h.f.length === 3)
      ? { d: h.d.map((v) => kgNum(v, 4)), f: h.f.map((v) => kgNum(v, 4)), l: Math.max(1, Math.min(9999, Math.floor(Number(h.l) || 1))),
          r: h.r ? 1 : 0, dn: h.dn ? 1 : 0, hp: Math.max(0, Math.round(kgNum(h.hp, 1e5))), mx: Math.max(1, Math.round(kgNum(h.mx, 1e5)) || 1), df: Math.max(0, Math.round(kgNum(h.df, 1e4))), bs: h.bs ? 1 : 0,
          sn: h.sn === 'stallion' || h.sn === 'royal' || h.sn === 'king' ? h.sn : 0 } : null;   // Дрон 05.10: облик ишака виден всем
    // Дрон 04.10: визуальные эффекты видны всем — надетое (оружие в руке, броня на спине, горение HydraNFT)
    // и выстрелы/взмахи (sh: [время клиента, тип, направление]) — эфемерно, только картинка, урон не считается.
    const g = d.g;
    p.g = (g && typeof g === 'object') ? {
      w: g.w ? String(g.w).slice(0, 40) : null, ws: Math.max(0.01, Math.min(20, Number(g.ws) || 1)),
      wr: Array.isArray(g.wr) && g.wr.length === 3 ? g.wr.map((v) => kgNum(v, 360)) : [0, 0, 0], wg: kgNum(g.wg, 5), lh: g.lh ? 1 : 0,
      b: g.b ? String(g.b).slice(0, 40) : null, hy: Math.max(0, Math.min(100, Math.floor(Number(g.hy) || 0))), bow: g.bow ? 1 : 0, rg: g.rg ? 1 : 0 } : null;
    if (Array.isArray(d.sh) && d.sh.length) {
      const now = Date.now();
      const keep = (p.sh || []).filter((s) => now - s.at < 3000);
      for (const s of d.sh.slice(0, 8)) {
        if (!Array.isArray(s) || s.length !== 5) continue;
        keep.push({ at: now, s: [kgNum(s[0], 1e14), String(s[1]).slice(0, 1), kgNum(s[2], 2), kgNum(s[3], 2), kgNum(s[4], 2)] });
      }
      p.sh = keep.slice(-16);
    }
    // Дрон 29.09 (PvP): здоровье лорда — видно атакующему.
    p.hp = Math.max(0, Math.round(kgNum(d.hp, 1e5))); p.mhp = Math.max(1, Math.round(kgNum(d.mhp, 1e5)) || 1);
    const dm = d.dome;
    if (dm && typeof dm === 'object' && Number(dm.exp) > Date.now()) {
      const nd = { defId: String(dm.defId || '').slice(0, 24), x: kgNum(dm.x), y: kgNum(dm.y), z: kgNum(dm.z), s: Math.max(0.1, Math.min(10, Number(dm.s) || 1)), exp: Math.min(Number(dm.exp), Date.now() + 48 * 3600 * 1000) };
      if (JSON.stringify(nd) !== JSON.stringify(p.dome || null)) { p.dome = nd; kgSave(); }
    } else if (d.dome === null && p.dome) { p.dome = null; kgSave(); }
    // Дрон 04.10: квадрат-склад Острова Нубов виден всем (и когда хозяин офлайн) — направление на шаре, персист.
    if (Array.isArray(d.np) && d.np.length === 3 && d.np.every((v) => Number.isFinite(Number(v)))) {
      const np = d.np.map((v) => Math.round(kgNum(v, 1) * 1e5) / 1e5);
      if (JSON.stringify(np) !== JSON.stringify(p.np || null)) { p.np = np; kgSave(); }
    } else if (d.np === null && p.np) { delete p.np; kgSave(); }
  }
}
function kgOthers(id) {
  const w = kgLoad(); const now = Date.now(); const out = [];
  const me = w.players[String(id)];
  const my = me && me.y != null ? [Number(me.x) || 0, Number(me.y) || 0, Number(me.z) || 0] : null;
  const near = [];
  for (const pid of kgOnlineIds) {
    const p = w.players[pid];
    if (!p || !p.seen || now - p.seen > KG_ONLINE_MS) { kgOnlineIds.delete(pid); continue; }
    if (pid === String(id)) continue;
    let d2 = 0;
    if (my && p.y != null) {
      const dx = (p.x || 0) - my[0], dy = (p.y || 0) - my[1], dz = (p.z || 0) - my[2];
      d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > KG_VIEW_R * KG_VIEW_R) continue;
    }
    near.push([d2, pid]);
  }
  if (near.length > KG_VIEW_MAX) { near.sort((a, b) => a[0] - b[0]); near.length = KG_VIEW_MAX; }
  for (const [, pid] of near) {
    const p = w.players[pid];
    const o = { id: String(pid), name: p.name || 'Лорд', x: p.x || 0, z: p.z || 0, yaw: p.yaw || 0 };
    if (p.y != null) { o.y = p.y; o.f = p.f || [0, 0, 1]; o.m = p.m || ''; o.shotAgo = Math.round((now - (p.shotAt || 0)) / 1000); o.allow = p.allow || []; o.h = p.h || null; o.hp = p.hp; o.mhp = p.mhp; if (p.g) o.g = p.g; if (p.sh && p.sh.length) { const sh = p.sh.filter((s) => now - s.at < 3000).map((s) => s.s); if (sh.length) o.sh = sh; } }
    out.push(o);
  }
  return out;
}
// Купола всех лордов на шаре (и офлайн — купол держится по времени) + их allow-списки.
function kgDomes(id) {
  const w = kgLoad(); const now = Date.now(); const out = [];
  const me = id != null ? w.players[String(id)] : null;
  const my = me && me.y != null ? [Number(me.x) || 0, Number(me.y) || 0, Number(me.z) || 0] : null;
  const R2 = (KG_VIEW_R + 200) * (KG_VIEW_R + 200);
  for (const pid in w.players) {
    const p = w.players[pid];
    if (!p || !p.dome || !(p.dome.exp > now)) continue;
    if (my && String(pid) !== String(id)) {
      const dx = (p.dome.x || 0) - my[0], dy = (p.dome.y || 0) - my[1], dz = (p.dome.z || 0) - my[2];
      if (dx * dx + dy * dy + dz * dz > R2) continue;
    }
    out.push({ o: String(pid), ...p.dome, allow: p.allow || [] });
  }
  return out;
}
// Квадраты-склады Острова Нубов всех лордов (кроме своего) с ником хозяина — только тем, кто рядом с островом.
const KG_PLOT_R = 500, KG_PLOT_MAX = 150;
function kgPlots(id) {
  const w = kgLoad(); const out = [];
  const me = w.players[String(id)];
  if (!me || me.y == null) return out;
  const l = Math.hypot(Number(me.x) || 0, Number(me.y) || 0, Number(me.z) || 0);
  if (l < 1) return out;
  const cosR = Math.cos(KG_PLOT_R / l);
  for (const pid in w.players) {
    const p = w.players[pid];
    if (!p || !Array.isArray(p.np) || pid === String(id)) continue;
    if ((p.np[0] * me.x + p.np[1] * me.y + p.np[2] * me.z) / l < cosR) continue;
    out.push({ o: String(pid), n: p.name || 'Лорд', d: p.np });
    if (out.length >= KG_PLOT_MAX) break;
  }
  return out;
}
// Дрон 04.10 (2): поместья видны всем — Ратуша (направление на шаре, поворот, уровень), добыча и склад; персист в игроке.
// Ратуша занимает землю вокруг себя (радиус растёт с уровнем): чужая Ратуша в занятой земле не принимается (esBad).
// Список отдаётся целиком, только когда у клиента старая версия (w.estV), — Ратуши на карте мира видят все.
const KG_EST_MAX = 500, KG_PLANET_R = 2400;
const kgEstR = (lv, s) => s ? 50 : 60 + 20 * Math.max(1, Math.min(6, Math.floor(Number(lv) || 1)));   // Дрон 08.10 (13): территория квадрата — круг 50 м
// Дрон 08.10 (15): участок квадрата бывает гибкой формы — 32 радиуса (м) по кругу в касательном базисе центра (как tangentBasis на клиенте).
// Между участками обязателен проход в клетку (4 м); площадь гибкого участка не больше круга 50 м.
const KG_SQ_N = 32, KG_SQ_RMAX = 80, KG_SQ_CELL = 4;
const kgSqShape = (f) => Array.isArray(f) && f.length === KG_SQ_N && f.every((v) => Number.isFinite(Number(v)) && v >= 0 && v <= KG_SQ_RMAX)
  && f.reduce((s, v) => s + v * v, 0) <= 50 * 50 * KG_SQ_N * 1.02 ? f.map((v) => Math.floor(Number(v))) : null;
function kgEstBasis(h) {
  let t1 = [-h[0] * h[1], 1 - h[1] * h[1], -h[2] * h[1]];
  if (t1[0] * t1[0] + t1[1] * t1[1] + t1[2] * t1[2] < 1e-4) t1 = [1 - h[0] * h[0], -h[1] * h[0], -h[2] * h[0]];
  const l = Math.hypot(t1[0], t1[1], t1[2]) || 1; t1 = t1.map((v) => v / l);
  return [t1, [h[1] * t1[2] - h[2] * t1[1], h[2] * t1[0] - h[0] * t1[2], h[0] * t1[1] - h[1] * t1[0]]];
}
/** Радиус занятой земли поместья в сторону точки d (единичный вектор). */
function kgEstRAt(es, d) {
  if (!es.f) return kgEstR(es.lv, es.s);
  const [t1, t2] = kgEstBasis(es.h);
  const a = Math.atan2(d[0] * t2[0] + d[1] * t2[1] + d[2] * t2[2], d[0] * t1[0] + d[1] * t1[1] + d[2] * t1[2]);
  const x = ((a / (Math.PI * 2)) % 1 + 1) % 1 * KG_SQ_N, i = Math.floor(x) % KG_SQ_N, k = x - Math.floor(x);
  return es.f[i] * (1 - k) + es.f[(i + 1) % KG_SQ_N] * k;
}
/** Точки границы поместья (единичные векторы) — для проверки, не залезло ли оно на соседа. */
function kgEstRim(es) {
  const [t1, t2] = kgEstBasis(es.h), out = [];
  for (let i = 0; i < KG_SQ_N; i++) {
    const a = i / KG_SQ_N * Math.PI * 2, g = (es.f ? es.f[i] : kgEstR(es.lv, es.s)) / KG_PLANET_R, c = Math.cos(a), s = Math.sin(a);
    out.push([0, 1, 2].map((j) => es.h[j] * Math.cos(g) + (t1[j] * c + t2[j] * s) * Math.sin(g)));
  }
  return out;
}
const kgArc = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * KG_PLANET_R;
/** Пересекаются ли два поместья (с учётом прохода, если хотя бы одно — гибкий участок). */
function kgEstClash(a, b) {
  const gap = kgArc(a.h, b.h);
  if (!a.f && !b.f) return gap < kgEstR(a.lv, a.s) + kgEstR(b.lv, b.s) - 1;
  if (gap > KG_SQ_RMAX * 2 + 200) return false;
  const need = KG_SQ_CELL - 2.5;   // клиент шагает лучами по 2 м — допуск на шаг
  if (gap < kgEstRAt(a, b.h) + need || gap < kgEstRAt(b, a.h) + need) return true;
  for (const [x, y] of [[a, b], [b, a]]) for (const p of kgEstRim(x)) if (kgArc(p, y.h) < kgEstRAt(y, p) + need) return true;
  return false;
}
const kgV3 = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(Number(v))) ? a.map((v) => Math.round(kgNum(v, 1) * 1e5) / 1e5) : null;
function kgEstClean(e) {
  if (!e || typeof e !== 'object') return null;
  const h = kgV3(e.h); if (!h) return null;
  const out = { h, lv: Math.max(1, Math.min(6, Math.floor(Number(e.lv) || 1))) };
  if (e.s) out.s = 1;
  if (e.s) { const f = kgSqShape(e.f); if (f) out.f = f; }
  if (e.s && Number.isInteger(e.pd) && e.pd >= 0 && e.pd < KG_LAND_N) out.pd = e.pd;   // гектар, на котором стоит квадрат   // Дрон 08.10 (6): у лорда не Ратуша, а выкупленный квадрат
  if (Array.isArray(e.q) && e.q.length === 4 && e.q.every((v) => Number.isFinite(Number(v)))) out.q = e.q.map((v) => Math.round(kgNum(v, 1) * 1e4) / 1e4);
  const p = kgV3(e.p); if (p && ['mine', 'saw', 'mill'].includes(e.pk)) { out.p = p; out.pk = e.pk; out.py = Math.round(kgNum(e.py, 1e4)); }
  const wh = kgV3(e.w); if (wh) { out.w = wh; out.wy = Math.round(kgNum(e.wy, 1e4)); }
  return out;
}
/** Записать поместье игрока. false — Ратуша встала в чужую занятую землю (не принята). */
function kgEstSet(id, raw) {
  const w = kgLoad(); const p = w.players[String(id)]; if (!p) return true;
  const es = kgEstClean(raw);
  if (JSON.stringify(es) === JSON.stringify(p.es || null)) return true;
  if (es && es.s && es.pd != null && nlMod && !nlMod.nlSquareOk(es.pd)) return false;   // Дрон 08.10 (14): квадрат только на продаваемых землях
  if (es && (!p.es || JSON.stringify(es.h) !== JSON.stringify(p.es.h))) {
    for (const pid in w.players) {
      const o = w.players[pid];
      if (!o || !o.es || pid === String(id)) continue;
      if (kgEstClash(es, o.es)) return false;
    }
  }
  if (es) p.es = es; else delete p.es;
  w.estV = (Number(w.estV) || 0) + 1; kgSave();
  return true;
}
function kgEsts(id) {
  const w = kgLoad(); const out = [];
  for (const pid in w.players) {
    const p = w.players[pid];
    if (!p || !p.es || pid === String(id)) continue;
    out.push({ o: String(pid), n: p.name || 'Лорд', ...p.es });
    if (out.length >= KG_EST_MAX) break;
  }
  return { ests: out, esV: Number(w.estV) || 0 };
}
// Чат лордов (эфемерно, в памяти): входящие по получателю, забираются вместе с /kingdoms/pos.
const kgInbox = new Map();
function kgChat(from, name, to, text) {
  to = String(to || ''); text = String(text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
  if (!to || !text || to === String(from)) return false;
  const q = kgInbox.get(to) || [];
  q.push({ from: String(from), name: String(name || 'Лорд').slice(0, 24), text, ts: Date.now() });
  while (q.length > 40) q.shift();
  kgInbox.set(to, q);
  return true;
}
// Дрон 29.09 (PvP): попадания по другому лорду/его лошади — очередь жертве, забирается с /kingdoms/pos.
const kgHitQ = new Map();
function kgHits(from, name, list) {
  if (!Array.isArray(list)) return;
  for (const x of list.slice(0, 12)) {
    const to = String((x && x.to) || '');
    if (!to || to === String(from)) continue;
    const q = kgHitQ.get(to) || [];
    q.push({ from: String(from), name: String(name || 'Лорд').slice(0, 24), k: x.k === 'h' ? 'h' : 'l', dmg: Math.max(1, Math.min(2000, Math.round(Number(x.dmg) || 1))), crit: x.crit ? 1 : 0 });
    while (q.length > 60) q.shift();
    kgHitQ.set(to, q);
  }
}
// Дрон 10.10: тело павшего лорда лежит 10 минут, в нём золото из его кошеля — забрать может любой (и сам хозяин).
// Эфемерно, в памяти. Выдача золота держится в очереди, пока клиент не подтвердит (ca), — не теряется при обрыве ответа.
const KG_CORPSE_MS = 10 * 60 * 1000, KG_CORPSE_LOOT_R = 14;
const kgCorpses = new Map();      // id тела -> { id, o, n, d:[x,y,z], g, m, until }
const kgCorpseGrant = new Map();  // id лорда -> [{ id, g }]
function kgCorpseSweep() { const now = Date.now(); for (const [k, c] of kgCorpses) if (c.until <= now) kgCorpses.delete(k); }
function kgCorpseAdd(o, name, cp) {
  if (!cp || typeof cp !== 'object' || !Array.isArray(cp.d) || cp.d.length !== 3) return null;
  const k = Math.floor(Number(cp.k) || 0), d = cp.d.map(Number);
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!k || !(len > 0.5) || !d.every(Number.isFinite)) return k || null;
  const id = String(o) + ':' + k;
  kgCorpseSweep();
  if (!kgCorpses.has(id)) {
    for (const [ck, c] of kgCorpses) if (c.o === String(o) && c.g <= 0) kgCorpses.delete(ck);   // пустые прежние тела того же лорда не копим
    kgCorpses.set(id, { id, o: String(o), n: String(name || 'Лорд').slice(0, 24), d: d.map((v) => Math.round(v / len * 1e5) / 1e5),
      g: Math.max(0, Math.min(1e9, Math.floor(Number(cp.g) || 0))), m: String(cp.m || '').slice(0, 40), until: Date.now() + KG_CORPSE_MS * (Number(cp.x) === 2 ? 2 : 1) });   // x:2 — умение «Бережливый»
  }
  return k;
}
function kgCorpseLoot(id, cid, d) {
  kgCorpseSweep();
  const c = kgCorpses.get(String(cid || ''));
  if (!c || c.g <= 0) return;
  const len = Math.hypot(Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0);
  if (!(len > 1)) return;
  const dot = (d.x * c.d[0] + d.y * c.d[1] + d.z * c.d[2]) / len;
  if (Math.acos(Math.max(-1, Math.min(1, dot))) * KG_PLANET_R > KG_CORPSE_LOOT_R) return;
  const q = kgCorpseGrant.get(String(id)) || [];
  q.push({ id: c.id, g: c.g });
  kgCorpseGrant.set(String(id), q);
  c.g = 0;
}
function kgCorpseAck(id, list) {
  const q = kgCorpseGrant.get(String(id));
  if (!q || !Array.isArray(list)) return;
  const done = new Set(list.slice(0, 40).map(String));
  const rest = q.filter((x) => !done.has(x.id));
  if (rest.length) kgCorpseGrant.set(String(id), rest); else kgCorpseGrant.delete(String(id));
}
function kgCorpseView(id, d) {
  const out = {};
  if (d.cp) { const k = kgCorpseAdd(id, d.name, d.cp); if (k) out.cpOk = k; }
  if (d.ca) kgCorpseAck(id, d.ca);
  if (d.cl) kgCorpseLoot(id, d.cl, d);
  kgCorpseSweep();
  const now = Date.now();
  out.cps = [...kgCorpses.values()].slice(-60).map((c) => ({ id: c.id, o: c.o, n: c.n, d: c.d, g: c.g, m: c.m, t: c.until - now }));
  const q = kgCorpseGrant.get(String(id));
  if (q && q.length) out.cg = q.slice(0, 20);
  return out;
}
function kgTakeHits(id) { const q = kgHitQ.get(String(id)); if (!q || !q.length) return []; kgHitQ.delete(String(id)); return q; }
// Тёмные земли (Олег 03.10): Сурмаг — общий запас ХП на всех лордов. Клиенты шлют свой урон с /kingdoms/pos (sm),
// сервер восстанавливает ХП по времени: четверо лучших героев не перебивают восстановление, пятеро прокачанных — да.
const KG_SM_MAX = 12000, KG_SM_REGEN = 330, KG_SM_RESPAWN = 30 * 60 * 1000, KG_SM_HIT_MAX = 400;
// Дрон 10.10: бить можно толпой, но награда и опыт — одному: тому, кто нанёс больше урона (dmg по игрокам, top — победитель).
const kgSm = { hp: KG_SM_MAX, at: Date.now(), deadUntil: 0, dmg: new Map(), top: '' };
function kgSurmag(dmg, id) {
  const now = Date.now();
  if (kgSm.deadUntil) {
    if (now < kgSm.deadUntil) return { hp: 0, max: KG_SM_MAX, dead: kgSm.deadUntil - now, win: kgSm.top === String(id) };
    kgSm.deadUntil = 0; kgSm.hp = KG_SM_MAX; kgSm.at = now; kgSm.top = '';
  }
  kgSm.hp = Math.min(KG_SM_MAX, kgSm.hp + KG_SM_REGEN * (now - kgSm.at) / 1000); kgSm.at = now;
  if (kgSm.hp >= KG_SM_MAX) kgSm.dmg.clear();   // отлечился полностью — счёт урона заново
  const n = Math.max(0, Math.min(KG_SM_HIT_MAX, Number(dmg) || 0));
  if (n > 0) {
    kgSm.hp -= n;
    kgSm.dmg.set(String(id), (kgSm.dmg.get(String(id)) || 0) + n);
    if (kgSm.hp <= 0) {
      kgSm.hp = 0; kgSm.deadUntil = now + KG_SM_RESPAWN;
      let best = 0; kgSm.top = '';
      for (const [k, v] of kgSm.dmg) if (v > best) { best = v; kgSm.top = k; }
      kgSm.dmg.clear();
      return { hp: 0, max: KG_SM_MAX, dead: KG_SM_RESPAWN, win: kgSm.top === String(id) };
    }
  }
  return { hp: Math.round(kgSm.hp), max: KG_SM_MAX, dead: 0 };
}
// Дрон 10.10 (4): монстры планеты общие для всех лордов. Клиенты шлют свой урон (mb: [ключ, урон, макс. жизни, добил]),
// сервер копит урон по игрокам; на смерти лучший по урону получает win — добыча и опыт только ему.
// Запись живёт, пока идёт бой: минута без ударов — монстр отлечился; убитый виден всем 20 с.
const kgMobs = new Map(); let kgMobF = Date.now();
function kgMobHits(list, id) {
  const now = Date.now(); id = String(id);
  for (const [k, m] of kgMobs) if (m.dead ? now - m.dead > 20000 : now - m.at > 60000) kgMobs.delete(k);
  if (Array.isArray(list)) for (const r of list.slice(0, 16)) {
    if (!Array.isArray(r)) continue;
    const k = String(r[0] || '').slice(0, 16), n = Math.max(0, Math.min(5000, Number(r[1]) || 0)), max = Math.max(1, Math.min(1e6, Number(r[2]) || 1));
    if (!k || !(n > 0 || r[3])) continue;
    let m = kgMobs.get(k);
    if (m && m.dead) continue;   // уже убит — опоздавший урон не в счёт
    if (!m) { if (kgMobs.size > 2000) continue; m = { hp: max, at: now, dmg: new Map(), dead: 0, top: '', f: ++kgMobF }; kgMobs.set(k, m); }
    m.at = now; m.hp -= n; m.dmg.set(id, (m.dmg.get(id) || 0) + n);
    if (m.hp <= 0 || r[3]) {
      m.hp = 0; m.dead = now;
      let best = 0; for (const [p, v] of m.dmg) if (v > best) { best = v; m.top = p; }
      m.dmg.clear();
    }
  }
  const out = {};
  for (const [k, m] of kgMobs) out[k] = [Math.round(m.hp), m.dead ? 1 : 0, m.dead && m.top === id ? 1 : 0, m.f];
  return out;
}
function kgTakeInbox(id) { const q = kgInbox.get(String(id)); if (!q || !q.length) return []; kgInbox.delete(String(id)); return q; }
// Гектары планеты (Олег 29.09): владельцы участков { [pid]: { o, n, ts, price } } + версия landV.
// Геометрию/цену считает клиент детерминированно; сервер держит владение и не даёт купить дешевле 1 млрд.
const KG_LAND_N = 320, KG_LAND_MIN = 1e9, KG_LAND_MAX = 2e10;
function kgLand() { const w = kgLoad(); if (!w.land || typeof w.land !== 'object') w.land = {}; if (!Number.isFinite(w.landV)) w.landV = 1; return w; }
function kgLandView() { const w = kgLand(); const tx = w.landTax || {}; const out = {}; for (const k in w.land) { const r = w.land[k]; out[k] = { o: r.o, n: (w.players[r.o] && w.players[r.o].name) || r.n || 'Лорд', ...(tx[k] ? { t: tx[k] } : {}) }; } return { land: out, landV: w.landV }; }
// Дрон 04.10: налог с дохода чужих ратуш на участке. Ничья земля — земля короля, 10%; владелец ставит свои 1–50%.
// Ставки лежат отдельно от w.land (записи владения переписывают «Новые Земли»); доля копится владельцу в w.taxDue
// и уходит ему со следующим /kingdoms/pos, доля короля — в w.kingTax.
const KG_TAX_MIN = 1, KG_TAX_MAX = 70, KG_TAX_RES = ['wood', 'ore', 'food'];
function kgLandTax(id, pid, pct) {
  const w = kgLand(); pid = Math.floor(Number(pid)); pct = Math.round(Number(pct));
  const r = w.land[pid];
  if (!r || String(r.o) !== String(id)) return { ok: false, error: 'not_owner' };
  if (!(pct >= KG_TAX_MIN && pct <= KG_TAX_MAX)) return { ok: false, error: 'bad_tax' };
  if (!w.landTax || typeof w.landTax !== 'object') w.landTax = {};
  w.landTax[pid] = pct; w.landV++; kgSave();
  return { ok: true };
}
// Дрон 08.10 (11): лорд земли убирает чужой квадрат со своего участка. Хозяин квадрата узнаёт об этом в ответе на позу
// (evict) и сам снимает квадрат, сохранив ресурсы; пока он не подтвердил (es:null, np:null), его квадрат не принимается.
function kgEvict(id, name, pid, target) {
  const w = kgLand(); pid = Math.floor(Number(pid)); target = String(target || '');
  const r = w.land[pid];
  if (!r || String(r.o) !== String(id)) return { ok: false, error: 'not_owner' };
  const tp = target !== String(id) ? w.players[target] : null;
  if (!tp || !tp.es || !tp.es.s || (tp.es.pd != null && tp.es.pd !== pid)) return { ok: false, error: 'no_square' };
  tp.evict = { n: String(name || 'Лорд').slice(0, 24) };
  delete tp.es; delete tp.np;
  w.estV = (Number(w.estV) || 0) + 1; kgSave();
  return { ok: true };
}
function kgTaxPay(id, tx) {
  if (!tx || typeof tx !== 'object' || !tx.r || typeof tx.r !== 'object') return false;
  const w = kgLand(); const pid = Math.floor(Number(tx.p));
  if (!(pid >= 0 && pid < KG_LAND_N)) return false;
  const own = w.land[pid] ? String(w.land[pid].o) : '';
  // Дрон 08.10 (5): tx.k — десятина королю с добычи на его месторождениях (берётся и со своей земли)
  if (tx.k && typeof tx.k === 'object') {
    const kb = w.kingTax && typeof w.kingTax === 'object' ? w.kingTax : (w.kingTax = {}); let any = false;
    for (const k of KG_TAX_RES) { const n = Math.min(1e6, Math.max(0, Math.floor(Number(tx.k[k]) || 0))); if (n) { kb[k] = (kb[k] || 0) + n; any = true; } }
    if (any && own === String(id)) kgSave();
  }
  if (own === String(id)) return true;   // своя земля — налога за переработку нет
  let box;
  if (own) { if (!w.taxDue || typeof w.taxDue !== 'object') w.taxDue = {}; box = w.taxDue[own] || (w.taxDue[own] = {}); }
  else box = w.kingTax && typeof w.kingTax === 'object' ? w.kingTax : (w.kingTax = {});
  for (const k of KG_TAX_RES) { const n = Math.min(1e6, Math.max(0, Math.floor(Number(tx.r[k]) || 0))); if (n) box[k] = (box[k] || 0) + n; }
  kgSave();
  return true;
}
function kgTaxTake(id) {
  const w = kgLoad(); const box = w.taxDue && w.taxDue[String(id)];
  if (!box) return null;
  delete w.taxDue[String(id)]; kgSave();
  return KG_TAX_RES.some((k) => box[k] > 0) ? box : null;
}
async function kgLandBuy(id, name, pid, price) {
  const w = kgLand(); pid = Math.floor(Number(pid)); price = Math.floor(Number(price));
  if (!(pid >= 0 && pid < KG_LAND_N)) return { ok: false, error: 'bad_parcel' };
  if (!(price >= KG_LAND_MIN && price <= KG_LAND_MAX)) return { ok: false, error: 'bad_price' };
  if (w.land[pid]) return { ok: false, error: 'taken' };
  let bal;
  // Стейдж (ECONOMY=0) — тестовая покупка без списания, как бесплатный магазин стейджа.
  if (ECONOMY) {
    const r = await chargeEntry(id, price, 'kw_land_' + pid);
    if (!r.ok) return { ok: false, error: r.err || 'insufficient_gold', bal: r.bal };
    bal = r.bal;
    if (w.land[pid]) { await credit(id, price, 'kw_land_refund'); return { ok: false, error: 'taken' }; }
  }
  w.land[pid] = { o: String(id), n: String(name || 'Лорд').slice(0, 24), ts: Date.now(), price };
  w.landV++; kgSave();
  return { ok: true, bal };
}
function kgAccrue(id) {
  const w = kgLoad(); const p = w.players[id]; if (!p) return;
  const now = Date.now(); const dtMin = (now - (p.ts || now)) / 60000;
  if (dtMin > 0) { p.gold = Math.floor((p.gold || 0) + kgIncomeRate(id) * dtMin); p.ts = now; kgSave(); }
}
function kgAdj(idx) {
  const x = idx % KG_W, y = (idx / KG_W) | 0; const out = [];
  if (x > 0) out.push(idx - 1); if (x < KG_W - 1) out.push(idx + 1);
  if (y > 0) out.push(idx - KG_W); if (y < KG_H - 1) out.push(idx + KG_W);
  return out;
}
function kgOwnsAny(id) { return kgLoad().tiles.some(t => t.o != null && String(t.o) === String(id)); }
// Постройки для клиента: ничего (версия совпала) / только изменения (журнал) / полный список.
function kgBuildsPart(w, bv) {
  const cur = Number(w.buildsV) || 0, have = bv == null || bv === '' ? NaN : Number(bv);
  if (Number.isFinite(have)) {
    if (have === cur) return {};
    if (have < cur && kgBuildLog.length && have >= kgBuildLog[0].v - 1) {
      let i = kgBuildLog.length; while (i > 0 && kgBuildLog[i - 1].v > have) i--;
      return { buildsDelta: kgBuildLog.slice(i).map((e) => ({ op: e.op, b: e.b })) };
    }
  }
  return { builds: (w.builds || []).map(kgBuildView) };
}
function kgSnapshot(id, bv) {
  const w = kgLoad(); kgAccrue(id); const p = kgPlayer(id);
  return {
    w: w.w, h: w.h, maxLvl: KG_MAXLVL,
    tiles: w.tiles.map(t => ({ o: t.o, l: t.l, n: t.n || '' })),
    me: { id: String(id), name: p.name, gold: Math.floor(p.gold || 0), rate: kgIncomeRate(id), raidCd: Math.max(0, KG_RAID_CD - (Date.now() - (p.raidTs || 0))) },
    others: kgOthers(id),
    buildsV: Number(w.buildsV) || 0,
    ...kgBuildsPart(w, bv),
    costs: { claim: KG_CLAIM, build: KG_BUILD, raid: KG_RAID, upgradeBase: 400 },
  };
}
function kgAct(id, name, action, tileRaw) {
  const w = kgLoad(); kgAccrue(id); const p = kgPlayer(id, name);
  const idx = Number(tileRaw);
  if (!(idx >= 0 && idx < w.tiles.length)) return { ok: false, error: 'bad_tile' };
  const t = w.tiles[idx];
  const mine = t.o != null && String(t.o) === String(id);
  if (action === 'claim') {
    if (t.o != null) return { ok: false, error: mine ? 'already_yours' : 'occupied' };
    const first = !kgOwnsAny(id);
    if (!first && !kgAdj(idx).some(i => w.tiles[i].o != null && String(w.tiles[i].o) === String(id))) return { ok: false, error: 'not_adjacent' };
    if (p.gold < KG_CLAIM) return { ok: false, error: 'no_gold' };
    p.gold -= KG_CLAIM; t.o = String(id); t.l = 0; t.n = p.name; kgSave();
    return { ok: true, msg: 'Территория присоединена к твоему королевству.' };
  }
  if (action === 'build') {
    if (!mine) return { ok: false, error: 'not_yours' };
    if (t.l >= 1) return { ok: false, error: 'has_castle' };
    if (p.gold < KG_BUILD) return { ok: false, error: 'no_gold' };
    p.gold -= KG_BUILD; t.l = 1; kgSave();
    return { ok: true, msg: 'Замок построен (ур. 1).' };
  }
  if (action === 'upgrade') {
    if (!mine) return { ok: false, error: 'not_yours' };
    if (t.l < 1) return { ok: false, error: 'no_castle' };
    if (t.l >= KG_MAXLVL) return { ok: false, error: 'max_level' };
    const c = kgUpgradeCost(t.l);
    if (p.gold < c) return { ok: false, error: 'no_gold' };
    p.gold -= c; t.l += 1; kgSave();
    return { ok: true, msg: 'Замок улучшен до ур. ' + t.l + '.' };
  }
  if (action === 'raid') {
    if (mine) return { ok: false, error: 'own_tile' };
    if (t.o == null) return { ok: false, error: 'empty' };
    if (Date.now() - (p.raidTs || 0) < KG_RAID_CD) return { ok: false, error: 'cooldown' };
    const adjMine = kgAdj(idx).filter(i => w.tiles[i].o != null && String(w.tiles[i].o) === String(id));
    if (!adjMine.length) return { ok: false, error: 'not_adjacent' };
    if (p.gold < KG_RAID) return { ok: false, error: 'no_gold' };
    p.gold -= KG_RAID; p.raidTs = Date.now();
    const atk = adjMine.reduce((mx, i) => Math.max(mx, w.tiles[i].l), 0) + 1 + Math.random() * 2;
    const def = t.l + Math.random() * 2;
    const defenderId = t.o;
    if (atk > def) {
      if (defenderId != null) kgAccrue(defenderId); // добираем доход прежнему владельцу до потери
      const loot = 80 + t.l * 60; p.gold += loot;
      t.o = String(id); t.l = Math.max(0, t.l - 1); t.n = p.name; kgSave();
      return { ok: true, win: true, msg: 'Набег успешен! Территория захвачена, добыча +' + loot + ' золота.' };
    }
    if (t.l > 0) t.l = Math.max(0, t.l - 1); // защитники устояли, но стены повреждены
    kgSave();
    return { ok: true, win: false, msg: 'Набег отбит. Стены врага повреждены.' };
  }
  return { ok: false, error: 'bad_action' };
}
// =======================================================================================

// --- Gold topup crediting: "Survivors topup" TON -> gold, idempotent by tx hash. ---
const GOLD_PER_TON = Number(process.env.GOLD_PER_TON || 1000000);
let CV_API_RATE = process.env.CROWNVILLE_API || '';
while (CV_API_RATE.endsWith('/')) CV_API_RATE = CV_API_RATE.slice(0, -1);
const RATE_CACHE_FILE = process.env.RATE_CACHE_FILE || '/data/gold-rate-cache.json';
let rateCache = { goldPerTon: 0 };
try { rateCache = JSON.parse(fs.readFileSync(RATE_CACHE_FILE, 'utf8')) || { goldPerTon: 0 }; } catch (_) {}
async function currentGoldPerTon() {
  if (CV_API_RATE) {
    try {
      const r = await fetch(CV_API_RATE + '/gold-rate');
      const j = await r.json();
      if (j && j.ok && Number(j.goldPerTon) > 0) {
        rateCache = { goldPerTon: Number(j.goldPerTon), ts: Date.now() };
        try { fs.writeFileSync(RATE_CACHE_FILE, JSON.stringify(rateCache)); } catch (_) {}
        return rateCache.goldPerTon;
      }
    } catch (_) {}
  }
  if (Number(rateCache.goldPerTon) > 0) return rateCache.goldPerTon;
  return GOLD_PER_TON;
}
const TOPUP_LEDGER_FILE = process.env.TOPUP_LEDGER_FILE || '/data/topup-ledger.json';
const TONCENTER_KEY = process.env.TONCENTER_API_KEY || '';
let topupSeen = {};
try { topupSeen = JSON.parse(fs.readFileSync(TOPUP_LEDGER_FILE, 'utf8')) || {}; } catch (_) { topupSeen = {}; }
function topupSave() { try { fs.writeFileSync(TOPUP_LEDGER_FILE, JSON.stringify(topupSeen)); } catch (_) {} }
const TOPUP_RX = /Crownville Survivors topup\. Buyer\s+(?:@\S+\s+)?(\d+)\./;
async function tcGet(url) {
  for (let a = 0; a < 4; a++) {
    try {
      const u = url + (TONCENTER_KEY ? '&api_key=' + TONCENTER_KEY : '');
      const r = await fetch(u);
      if (r.status === 429) { await new Promise((x) => setTimeout(x, 1500 * (a + 1))); continue; }
      return await r.json();
    } catch (_) { await new Promise((x) => setTimeout(x, 1000 * (a + 1))); }
  }
  return null;
}
async function pollGoldTopups() {
  try {
    let lt = '', hash = '';
    for (let page = 0; page < 6; page++) {
      let url = 'https://toncenter.com/api/v2/getTransactions?address=' + encodeURIComponent(P2P_PRESALE_ADDR) + '&limit=50&archival=true';
      if (lt && hash) url += '&lt=' + encodeURIComponent(lt) + '&hash=' + encodeURIComponent(hash);
      const j = await tcGet(url);
      const list = (j && j.ok && Array.isArray(j.result)) ? j.result : [];
      if (!list.length) break;
      let touched = false;
      for (const tx of list) {
        const txh = String((tx && tx.transaction_id && tx.transaction_id.hash) || '');
        if (!txh || topupSeen[txh]) continue;
        const msg = (tx && tx.in_msg && tx.in_msg.message) || '';
        const m = msg.match(TOPUP_RX);
        if (!m) continue;
        const buyerId = m[1];
        const tonVal = (Number(tx.in_msg && tx.in_msg.value) || 0) / 1e9;
        if (!(tonVal > 0)) { topupSeen[txh] = true; touched = true; continue; }
        const gpt = await currentGoldPerTon();
        const gold = Math.round(tonVal * gpt);
        try {
          const r = await adjustGold(buyerId, gold, 'Survivors topup ' + tonVal.toFixed(3) + ' TON');
          if (r && r.ok) {
            coins[buyerId] = r.gold; coinsDirty = true;
            topupSeen[txh] = true; touched = true;
            console.log('[mp] TOPUP +' + gold + ' gold -> ' + buyerId + ' (' + tonVal.toFixed(3) + ' TON, bal ' + r.gold + ', tx ' + txh.slice(0, 8) + ')');
          } else { console.warn('[mp] topup credit not ok ' + buyerId + ' (retry next cycle)'); }
        } catch (e) { console.warn('[mp] topup credit err ' + buyerId, e.message); }
      }
      if (touched) topupSave();
      if (list.length < 50) break;
      const last = list[list.length - 1]; lt = String((last.transaction_id && last.transaction_id.lt) || ''); hash = String((last.transaction_id && last.transaction_id.hash) || '');
      if (!lt || !hash) break;
    }
  } catch (e) { console.warn('[mp] topup poll', e.message); }
}
setInterval(() => { pollGoldTopups().catch(() => {}); }, 45000);
setTimeout(() => { pollGoldTopups().catch(() => {}); }, 6000);

const replays = new Map(); // id -> { id, roster, results, frames, at }
const REPLAY_KEEP = 8;

// ── CrownPay: голда за TON через токен CROWN (владелец, 11.09.2026). Только CROWNPAY_ALLOW.
// Счёт выставляет хаб Crown Miner (комментарий «CP surv q<qid> #<tgid>»), за GRAM платформа
// покупает CROWN на DeDust, 50% сжигает и зовёт наш /crownpay/fulfil → голда по курсу goldPerTon. ──
const CROWNPAY_KEY = String(process.env.CROWNPAY_KEY || '');
const CROWNPAY_ALLOW = new Set(String(process.env.CROWNPAY_ALLOW || '<ADMIN_TG_ID>,<ADMIN_TG_ID>,446223925').split(',').map((s) => s.trim()).filter(Boolean));
const cpAllowed = (id) => CROWNPAY_ALLOW.has('*') || CROWNPAY_ALLOW.has(String(id));   // '*' = всем (раскатка 14.09)
const CROWNPAY_HUB = String(process.env.CROWNPAY_HUB || 'https://test.crownville.online/cmapi').replace(/\/$/, '');
const CROWNPAY_CALLBACK = String(process.env.CROWNPAY_CALLBACK || 'https://test.crownville.online/mp/crownpay/fulfil');
const CROWNPAY_FILE = process.env.CROWNPAY_FILE || '/data/crownpay.json';
let cpState = { pending: {}, done: {} };
try { cpState = Object.assign(cpState, JSON.parse(fs.readFileSync(CROWNPAY_FILE, 'utf8'))); } catch (_) {}
function cpSave() { try { fs.writeFileSync(CROWNPAY_FILE, JSON.stringify(cpState)); } catch (e) { console.warn('[crownpay] save', e.message); } }
let cpRate = { v: 0, ts: 0 };
async function cpGetRate() {
  if (Date.now() - cpRate.ts < 60000 && cpRate.v > 0) return cpRate.v;
  try { const r = await fetch(CROWNPAY_HUB + '/api/crownpay/rate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); const j = await r.json(); if (j && j.ok && Number(j.crownPerGram) > 0) cpRate = { v: Number(j.crownPerGram), ts: Date.now() }; }
  catch (e) { console.warn('[crownpay] rate', e.message); }
  return cpRate.v;
}
function cpReadBody(req) { return new Promise((resolve) => { let body = ''; req.on('data', (c) => { body += c; if (body.length > 8192) { try { req.destroy(); } catch (_) {} } }); req.on('end', () => { let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {} resolve(d); }); }); }
function cpJson(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); }
async function crownpayHttp(req, res) {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/crownpay/info') {
    const id = String(u.searchParams.get('id') || ''); const on = !!CROWNPAY_KEY && cpAllowed(id);
    return cpJson(res, 200, { ok: true, enabled: on, rate: on ? await cpGetRate() : 0, goldPerTon: on ? await currentGoldPerTon() : 0 });
  }
  if (req.method === 'POST' && u.pathname === '/crownpay/quote') {
    const d = await cpReadBody(req); const id = String(d.id || ''); const ton = +Number(d.ton || 0).toFixed(4); const pay = d.pay === 'crown' ? 'crown' : 'gram';
    if (!CROWNPAY_KEY || !cpAllowed(id)) return cpJson(res, 403, { ok: false, error: 'crownpay_off' });
    if (!(ton >= 0.1) || ton > 500) return cpJson(res, 400, { ok: false, error: 'bad_amount' });
    try {
      const r = await fetch(CROWNPAY_HUB + '/api/crownpay/quote', { method: 'POST', headers: { 'content-type': 'application/json', 'x-crownpay-key': CROWNPAY_KEY }, body: JSON.stringify({ game: 'surv', uid: id, gram: ton, kind: 'topup', id: 'gold', title: 'Survivors: голда за ' + ton + ' TON', pay, wallet: String(d.wallet || ''), callback: CROWNPAY_CALLBACK }) });
      const q = await r.json();
      if (!q || !q.ok) return cpJson(res, 502, { ok: false, error: (q && q.error) || 'hub_failed', detail: q && q.detail });
      cpState.pending[q.qid] = { uid: id, ton, crown: q.crown, pay, at: Date.now() }; cpSave();
      console.log('[crownpay] счёт ' + q.qid + ' ' + id + ' голда за ' + ton + ' TON / ' + q.crown + ' CROWN (' + pay + ')');
      return cpJson(res, 200, { ok: true, qid: q.qid, gram: ton, crown: q.crown, rate: q.rate, pay, to: q.to, amount: q.amount, payload: q.payload, comment: q.comment });
    } catch (e) { return cpJson(res, 502, { ok: false, error: 'hub_unreachable', detail: e.message }); }
  }
  if (req.method === 'POST' && u.pathname === '/crownpay/fulfil') {
    if (!CROWNPAY_KEY || String(req.headers['x-crownpay-key'] || '') !== CROWNPAY_KEY) return cpJson(res, 403, { ok: false, error: 'forbidden' });
    const b = await cpReadBody(req); const qid = String(b.qid || ''), uid = String(b.uid || ''), ton = +Number(b.gram || 0).toFixed(4);
    if (!qid || !/^\d{5,}$/.test(uid) || !(ton > 0)) return cpJson(res, 400, { ok: false, error: 'bad_body' });
    if (cpState.done[qid]) return cpJson(res, 200, { ok: true, dup: true });
    const gpt = await currentGoldPerTon(); const gold = Math.round(ton * gpt);
    const r = await adjustGold(uid, gold, 'CrownPay topup ' + ton + ' TON', 'cp:' + qid);
    if (!r || !r.ok) return cpJson(res, 502, { ok: false, error: (r && r.error) || 'gold_sync_failed' });   // хаб повторит через 30 с
    coins[uid] = r.gold; coinsDirty = true;
    cpState.done[qid] = { uid, ton, gold, crown: Number(b.crown) || 0, payIn: b.payIn, paid: b.paid, at: Date.now() }; delete cpState.pending[qid]; cpSave();
    console.log('[crownpay] ✅ ' + uid + ' оплатил ' + b.paid + ' ' + String(b.payIn || '').toUpperCase() + ' по счёту ' + qid + ' → +' + gold + ' голды (bal ' + r.gold + ')');
    return cpJson(res, 200, { ok: true, credited: gold, gold: r.gold });
  }
  if (u.pathname === '/crownpay/status') {
    const qid = String(u.searchParams.get('qid') || ''); const d = cpState.done[qid];
    if (d) return cpJson(res, 200, { ok: true, paid: true, gold: d.gold, balance: coins[d.uid] });
    if (cpState.pending[qid]) return cpJson(res, 200, { ok: true, paid: false });
    return cpJson(res, 404, { ok: false, error: 'unknown' });
  }
  return cpJson(res, 404, { ok: false, error: 'not_found' });
}
// ── Профиль игрока (Дрон 03.10): один аккаунт на всех устройствах. Прогресс, который клиент держал
// в localStorage (покупки, экипировка, Открытый мир), хранится здесь по Telegram ID: /data/profiles/<id>.json.
// Каждый ключ — { v: строка|null, t: мс последнего изменения }; побеждает более поздняя запись.
// Запись/чтение — только с подписью Telegram (Ed25519, публичный ключ Telegram — токен бота не нужен).
const PROFILE_DIR = process.env.PROFILE_DIR || (COINS_FILE.replace(/\/[^/]+$/, '') + '/profiles');
const PROFILE_BOT_IDS = String(process.env.PROFILE_BOT_IDS || '8895618585,8944887746').split(',').map((x) => x.trim()).filter(Boolean);
const PROFILE_BOT_TOKEN = process.env.PROFILE_BOT_TOKEN || '';   // необязательно: проверка по HMAC, если подписи Ed25519 нет
const PROFILE_KEY_RE = /^(surv:|kw_)[\w:.\-]{1,60}$/;
const PROFILE_MAX_KEYS = 300, PROFILE_MAX_VAL = 200000, PROFILE_MAX_BODY = 1500000, PROFILE_AUTH_TTL = 7 * 86400;
const TG_PUBKEY = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(process.env.TG_PUBKEY_HEX || '<HEX_REDACTED>', 'hex')]), format: 'der', type: 'spki' });
/** Проверяет Telegram initData, возвращает id пользователя или '' . */
function profileAuth(initData) {
  try {
    const p = new URLSearchParams(String(initData || ''));
    const lines = []; for (const [k, v] of p) if (k !== 'hash' && k !== 'signature') lines.push(k + '=' + v);
    lines.sort();
    const age = Date.now() / 1000 - Number(p.get('auth_date') || 0);
    if (!(age < PROFILE_AUTH_TTL)) return '';
    let ok = false;
    const sig = p.get('signature');
    if (sig) { const sb = Buffer.from(sig, 'base64url'); for (const bot of PROFILE_BOT_IDS) { if (crypto.verify(null, Buffer.from(bot + ':WebAppData\n' + lines.join('\n')), TG_PUBKEY, sb)) { ok = true; break; } } }
    if (!ok && PROFILE_BOT_TOKEN && p.get('hash')) {
      const sk = crypto.createHmac('sha256', 'WebAppData').update(PROFILE_BOT_TOKEN).digest();
      ok = crypto.createHmac('sha256', sk).update(lines.join('\n')).digest('hex') === p.get('hash');
    }
    if (!ok) return '';
    const id = String(JSON.parse(p.get('user') || '{}').id || '');
    return /^\d{3,20}$/.test(id) ? id : '';
  } catch (_) { return ''; }
}
function profileLoad(id) { try { const o = JSON.parse(fs.readFileSync(PROFILE_DIR + '/' + id + '.json', 'utf8')); return o && o.keys && typeof o.keys === 'object' ? o : { keys: {} }; } catch (_) { return { keys: {} }; } }
/** Вливает присланные ключи (новее — побеждает). Возвращает число принятых. */
function profileMerge(prof, set, now) {
  let n = 0;
  for (const [k, e] of Object.entries(set && typeof set === 'object' ? set : {})) {
    if (!PROFILE_KEY_RE.test(k) || !e || typeof e !== 'object') continue;
    const v = e.v === null ? null : typeof e.v === 'string' && e.v.length <= PROFILE_MAX_VAL ? e.v : undefined;
    const t = Math.min(Math.floor(Number(e.t) || 0), now + 60000);
    if (v === undefined || !(t > 0)) continue;
    const cur = prof.keys[k];
    if (cur && cur.t >= t) continue;
    if (!cur && Object.keys(prof.keys).length >= PROFILE_MAX_KEYS) continue;
    prof.keys[k] = { v, t }; n++;
  }
  return n;
}
function profileHttp(req, res) {
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  let body = '', dead = false;
  req.on('data', (c) => { body += c; if (body.length > PROFILE_MAX_BODY) { dead = true; try { req.destroy(); } catch (_) {} } });
  req.on('end', () => {
    if (dead) return;
    let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
    const id = profileAuth(d.initData);
    if (!id) { console.warn('[profile] auth failed'); return json(403, { ok: false, error: 'auth' }); }
    const now = Date.now();
    const prof = profileLoad(id);
    const n = profileMerge(prof, d.set, now);
    if (n) {
      prof.upd = now;
      try { fs.mkdirSync(PROFILE_DIR, { recursive: true }); const f = PROFILE_DIR + '/' + id + '.json'; fs.writeFileSync(f + '.tmp', JSON.stringify(prof)); fs.renameSync(f + '.tmp', f); }
      catch (e) { console.error('[profile] save', e && e.message); return json(500, { ok: false, error: 'save' }); }
    }
    json(200, { ok: true, now, saved: n, ...(d.ret === 0 ? {} : { keys: prof.keys }) });
  });
}
// «Новые Земли» — экономика открытого мира (СТЕЙДЖ, Олег 03.10). Только при NL_ENABLED=1: прод модуль не грузит.
// Авторизация — подпись Telegram initData (profileAuth), а не id из тела. Деньги тестовые.
let nlMod = null;
if (process.env.NL_ENABLED === '1') {
  try {
    nlMod = await import('./new-lands.mjs');
    nlMod.nlInit({
      dataDir: KG_DIR, auth: profileAuth, isAdmin: (id) => kgDev(id), isAllowed: (id) => kgAllowed(id),
      getLand: () => kgLand().land,
      setLandOwner: (pid, rec) => { const w = kgLand(); if (rec) w.land[pid] = rec; else delete w.land[pid]; w.landV++; kgSave(); },
    });
  } catch (e) { console.error('[nl] init failed', e && e.stack); nlMod = null; }
}
const server = http.createServer(async (req, res) => {
  if (req.url === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (nlMod && req.method === 'POST' && req.url && req.url.startsWith('/nl/')) { nlMod.nlHttp(req, res); return; }
  if (req.method === 'POST' && req.url === '/profile/sync') { profileHttp(req, res); return; }
  if (req.url && req.url.startsWith('/crownpay/')) { crownpayHttp(req, res).catch((e) => { try { cpJson(res, 500, { ok: false, error: e.message }); } catch (_) {} }); return; }
  // ЗБТ: кто этот id — разработчик, игрок или посторонний (клиент решает, что показать; сервер гейтит сам).
  if (req.url && req.url.startsWith('/kingdoms/access')) {
    let id = ''; try { id = String(new URL(req.url, 'http://x').searchParams.get('id') || ''); } catch (_) {}
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ allowed: kgAllowed(id), dev: kgDev(id), pack: kgPackOf(id), relic: kgRelicOf(id) })); return;
  }
  // Королевства: состояние мира для лорда (за allowlist). ?id=<tgId>&name=<имя>.
  if (req.url && req.url.startsWith('/kingdoms/state')) {
    let id = '', name = '', bv = null;
    try { const u = new URL(req.url, 'http://x'); id = String(u.searchParams.get('id') || ''); name = String(u.searchParams.get('name') || '').slice(0, 24); bv = u.searchParams.get('bv'); } catch (_) {}
    if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
    kgPlayer(id, name);
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(kgSnapshot(id, bv))); return;
  }
  // Королевства: присутствие лорда — шлём позицию, получаем других онлайн-лордов.
  // Тело { id, name, x, z, yaw }. Лёгкий канал (эфемерно, без записи на диск).
  if (req.method === 'POST' && req.url === '/kingdoms/pos') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      let evict = null;
      { const ep = kgLoad().players[id];
        if (ep && ep.evict) { if (d.y != null && d.es === null && d.np === null) { delete ep.evict; kgSave(); } else { evict = ep.evict; delete d.es; delete d.np; } } }
      kgPose(id, String(d.name || '').slice(0, 24), d.x, d.z, d.yaw, d);
      const planet = d.y != null;
      if (planet) kgHits(id, String(d.name || ''), d.hits);
      const txOk = planet && d.tx ? kgTaxPay(id, d.tx) : false;
      const taxIn = planet ? kgTaxTake(id) : null;
      const landUpd = planet && Number(d.landV) !== kgLand().landV ? kgLandView() : {};
      const esBad = planet && d.es !== undefined ? !kgEstSet(id, d.es) : false;
      const estUpd = planet && d.esV != null && Number(d.esV) !== (Number(kgLoad().estV) || 0) ? kgEsts(id) : {};
      let nlUpd = {}; if (planet && nlMod && d.nlV != null) { try { nlUpd = nlMod.nlBuilds(d.nlV); } catch (_) {} }   // постройки «Новых Земель» в 3D (Олег 05.10)
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, others: kgOthers(id), ...(planet ? { domes: kgDomes(id), plots: kgPlots(id), msgs: kgTakeInbox(id), hits: kgTakeHits(id), ...(d.sm != null ? { sm: kgSurmag(d.sm, id) } : {}), ...(d.mb != null ? { mb: kgMobHits(d.mb, id) } : {}), ...(txOk ? { txOk: true } : {}), ...(taxIn ? { taxIn } : {}), ...landUpd, ...estUpd, ...nlUpd, ...(esBad ? { esBad: true } : {}), ...(evict && planet ? { evict } : {}), ...(d.cps ? kgCorpseView(id, d) : {}) } : {}) }));
    });
    return;
  }
  // Королевства (шар): сообщение другому лорду. Тело { id, name, to, text }.
  if (req.method === 'POST' && req.url === '/kingdoms/chat') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      const ok = kgChat(id, String(d.name || ''), d.to, d.text);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok }));
    });
    return;
  }
  // Королевства (шар): покупка гектара. Тело { id, name, op:'buy', p, price }.
  if (req.method === 'POST' && req.url === '/kingdoms/land') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', async () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      // Дрон 04.10: владелец ставит налог с ратуш на своём участке (1–50%). Тело { id, op:'tax', p, tax }.
      if (d.op === 'tax') {
        const r = kgLandTax(id, d.p, d.tax);
        console.log('[mp] LAND tax p=' + d.p + ' by "' + id + '" tax=' + d.tax + ' -> ' + (r.ok ? 'ok' : 'fail ' + r.error));
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ...r, ...kgLandView() })); return;
      }
      if (d.op === 'evict') {
        const r = kgEvict(id, d.name, d.p, d.o);
        console.log('[mp] LAND evict p=' + d.p + ' by "' + id + '" target=' + d.o + ' -> ' + (r.ok ? 'ok' : 'fail ' + r.error));
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ...r, ...kgLandView() })); return;
      }
      // С Новыми Землями земля покупается только через /nl (за CROWN, с подписью Telegram).
      if (nlMod) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'use_nl', ...kgLandView() })); return; }
      const name = String(d.name || '').slice(0, 24);
      kgPlayer(id, name);
      let r; try { r = d.op === 'buy' ? await kgLandBuy(id, name, d.p, d.price) : { ok: false, error: 'bad_op' }; } catch (e) { r = { ok: false, error: 'server' }; }
      console.log('[mp] LAND ' + String(d.op) + ' p=' + d.p + ' by "' + id + '" price=' + d.price + ' -> ' + (r.ok ? 'ok' : 'fail ' + r.error));
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ...r, ...kgLandView() }));
    });
    return;
  }
  // Королевства: действие лорда (claim/build/upgrade/raid). Тело { id, name, action, tile }.
  if (req.method === 'POST' && req.url === '/kingdoms/act') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      const r = kgAct(id, String(d.name || '').slice(0, 24), String(d.action || ''), d.tile);
      console.log('[mp] KINGDOMS ' + String(d.action || '') + ' id="' + id + '" tile=' + d.tile + ' -> ' + (r.ok ? 'ok' : 'fail ' + r.error));
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ...r, state: kgSnapshot(id) }));
    });
    return;
  }
  // Королевства: постройки общего мира (add/update/remove/clear). Тело { id, name, op, build }.
  // Персистятся в kingdoms.json → переживают перезаход и видны всем лордам.
  if (req.method === 'POST' && req.url === '/kingdoms/build') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      if (!kgDev(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'forbidden' })); return; }   // «Модели» — только разработчикам
      kgPlayer(id, String(d.name || '').slice(0, 24));
      const r = kgBuild(id, String(d.op || ''), d.build);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(r));
    });
    return;
  }
  if (req.url && req.url.startsWith('/replay/')) {
    const id = decodeURIComponent(req.url.slice('/replay/'.length));
    let r = replays.get(id);
    if (!r) { for (const rm of rooms.values()) { if (rm.replay && rm.replay.id === id) { r = { id, roster: rm.replay.roster, results: [], frames: rm.replay.frames, live: true }; break; } } }
    if (!r) { res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'not_found' })); return; }
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(r)); return;
  }
  if (req.url === '/tourney/leaderboard') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(clanBoard())); return; }
  if (req.url && req.url.startsWith('/balance/')) { const id = decodeURIComponent(req.url.slice('/balance/'.length)); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id, coins: await balOf(id), entry: ENTRY, economy: ECONOMY })); return; }
  // Текущее состояние P2P-рынка: цена, коридор держит маркет-мейкер, комиссия 1%.
  if (req.url === '/p2p/market') { p2pEnsureMMQuotes(); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(p2pMarketInfo())); return; }
  // Стакан открытых ордеров (очередь заявок). ?me=<id> помечает свои ордера флагом mine.
  if (req.url && req.url.startsWith('/p2p/orders')) {
    let me = ''; try { me = String(new URL(req.url, 'http://x').searchParams.get('me') || ''); } catch (_) {}
    p2pEnsureMMQuotes(); // подставляем/освежаем котировки ММ, держащие коридор
    const orders = p2pOpenOrders(me);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ orders, count: orders.length, market: p2pMarketInfo() }));
    return;
  }
  // Внутренний (игровой) TON-баланс игрока. ?id=<id>. Подтягивает ончейн-депозиты во внутр. баланс.
  if (req.url && req.url.startsWith('/p2p/ton')) {
    let id = ''; try { id = String(new URL(req.url, 'http://x').searchParams.get('id') || ''); } catch (_) {}
    let bal = 0; try { bal = await tonSync(id); } catch (_) { bal = tonBalOf(id); }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id, ton: bal }));
    return;
  }
  // Покупка товара в Оружейной за голду: списываем цену с баланса (при SYNC — из Crownville).
  // Тело JSON: { id, item, price }. Возвращает { ok, bal, error }.
  if (req.method === 'POST' && req.url === '/buy') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', async () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      const item = String(d.item || '').slice(0, 64);
      const price = Math.floor(Number(d.price) || 0);
      if (!id || !item || !(price > 0) || price > 1e12) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_request' })); return; }
      let r; try { r = await chargeEntry(id, price, 'survivors_shop'); } catch (_) { r = { ok: false, bal: 0, err: 'server' }; }
      console.log('[mp] BUY ' + item + ' by "' + id + '" price=' + price + ' -> ' + (r.ok ? 'ok bal=' + r.bal : 'fail ' + (r.err || 'insufficient')));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: !!r.ok, bal: r.bal, error: r.ok ? undefined : (r.err || 'insufficient_gold') }));
    });
    return;
  }
  // P2P-рынок: заявка на продажу голды за TON. Тело { id, amount, addr }.
  // Голду НЕ списываем — выплату TON и списание голды проводит владелец при сеттле.
  if (!P2P_ENABLED && req.method === 'POST' && req.url && req.url.startsWith('/p2p/')) { res.writeHead(410, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'p2p_disabled' })); return; }
  if (req.method === 'POST' && req.url === '/p2p/sell') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', async () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      const amount = Math.floor(Number(d.amount) || 0);
      const addr = String(d.addr || '').slice(0, 80);
      if (!id || !addr || !(amount > 0) || amount > 1e12) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_request' })); return; }
      // Резервируем (эскроу) голду сразу при создании ордера: списываем с баланса,
      // чтобы нельзя было продать голду, которой нет, и чтобы списание было видно игроку.
      // Возврат — при отмене ордера (/p2p/cancel). Реальный TON по-прежнему платится вручную.
      const charge = await chargeEntry(id, amount, 'survivors_p2p_sell_hold');
      if (!charge.ok) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'insufficient_gold', bal: charge.bal || 0 })); return; }
      const bal = charge.bal; // новый баланс после резерва
      // Цена ордера: своя (в коридоре ±20%) либо текущая рыночная + комиссия 1% с продавца.
      const price = p2pOrderPrice(d.price);
      const gross = amount * price;      // TON до комиссии
      const fee = gross * P2P_FEE;       // комиссия 1% с продавца
      const net = gross - fee;           // TON к выплате продавцу
      const oid = p2pOid();
      try { p2pOrders.push({ oid, id, amount, addr, price, gross, fee, net, side: 'sell', reserved: true, ts: Date.now(), status: 'pending' }); fs.writeFileSync(P2P_FILE, JSON.stringify(p2pOrders, null, 2)); } catch (_) {}
      p2pNudge(-1); // продажа давит цену вниз (в пределах коридора)
      console.log('[mp] P2P SELL order by "' + id + '" amount=' + amount + ' price=' + price + ' net=' + net + ' addr=' + addr + ' (pending, gold reserved, bal=' + bal + ')');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, oid, bal, price, gross, fee, net, feeRate: P2P_FEE }));
    });
    return;
  }
  // P2P-рынок: заявка на ПОКУПКУ голды за TON. Тело { id, amount, addr }.
  // Голду НЕ начисляем — оплату TON и зачисление голды проводит владелец при сеттле.
  if (req.method === 'POST' && req.url === '/p2p/buy') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', async () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      const amount = Math.floor(Number(d.amount) || 0);
      const addr = String(d.addr || '').slice(0, 80);
      if (!id || !addr || !(amount > 0) || amount > 1e12) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_request' })); return; }
      // Цена ордера: своя (в коридоре ±20%) либо текущая рыночная + комиссия 1% с покупателя.
      const price = p2pOrderPrice(d.price);
      const gross = amount * price;      // TON за голду по курсу
      const fee = gross * P2P_FEE;       // комиссия 1% с покупателя
      const net = gross + fee;           // TON к оплате покупателем (с комиссией)
      // Эскроу внутреннего TON: покупатель РЕЗЕРВИРУЕТ net при создании ордера (зеркало
      // эскроу голды на sell). Иначе можно выставить buy-ордер без TON, и сеттл падал бы
      // «у покупателя не хватает TON». Возврат — при отмене ордера (/p2p/cancel).
      let bbal = 0; try { bbal = await tonSync(id); } catch (_) { bbal = tonBalOf(id); }
      if (bbal < net - 1e-9 || !tonCharge(id, net)) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'insufficient_ton', need: net, have: tonBalOf(id) }));
        return;
      }
      const oid = p2pOid();
      try { p2pOrders.push({ oid, id, amount, addr, price, gross, fee, net, side: 'buy', reserved: true, ts: Date.now(), status: 'pending' }); fs.writeFileSync(P2P_FILE, JSON.stringify(p2pOrders, null, 2)); } catch (_) {}
      p2pNudge(1); // покупка толкает цену вверх (в пределах коридора)
      console.log('[mp] P2P BUY order by "' + id + '" amount=' + amount + ' price=' + price + ' pay=' + net + ' addr=' + addr + ' (pending, TON reserved, ton=' + tonBalOf(id) + ')');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, oid, price, gross, fee, net, feeRate: P2P_FEE, ton: tonBalOf(id) }));
    });
    return;
  }
  // P2P-рынок: отмена своего pending-ордера. Тело { id, oid }. TON не двигаем.
  if (req.method === 'POST' && req.url === '/p2p/cancel') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', async () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      const oid = String(d.oid || '');
      const o = p2pOrders.find((x) => x.oid === oid && String(x.id) === id && x.status === 'pending');
      if (!o) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'not_found' })); return; }
      o.status = 'cancelled'; o.cancelledTs = Date.now();
      // Возврат эскроу: sell — зарезервированная голда, buy — зарезервированный внутр. TON.
      let bal; let ton;
      if (o.reserved && o.side === 'sell' && Number(o.amount) > 0) {
        o.reserved = false;
        try { bal = await credit(id, Math.floor(Number(o.amount)), 'survivors_p2p_sell_refund'); } catch (_) {}
      } else if (o.reserved && o.side === 'buy' && Number(o.net) > 0) {
        o.reserved = false;
        ton = tonCredit(id, Number(o.net));
      }
      try { fs.writeFileSync(P2P_FILE, JSON.stringify(p2pOrders, null, 2)); } catch (_) {}
      console.log('[mp] P2P CANCEL order ' + oid + ' by "' + id + '"' + (bal != null ? ' (gold refunded, bal=' + bal + ')' : '') + (ton != null ? ' (TON refunded, ton=' + ton + ')' : ''));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, bal, ton }));
    });
    return;
  }
  // P2P-рынок: СЕТТЛ ордера по нажатию «Продать»/«Купить» на чужой карточке.
  // Тело { id, oid }. id — тот, кто нажал: продавец (для buy-ордера) или покупатель (для sell).
  // Двигаются ВНУТРЕННИЕ балансы: внутренний TON покупатель -> продавец, голда продавец -> покупатель.
  // Реального вывода/перевода TON тут НЕТ (жёсткий стоп) — только игровой внутренний баланс.
  if (req.method === 'POST' && req.url === '/p2p/settle') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', async () => {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const actor = String(d.id || '');
      const oid = String(d.oid || '');
      const o = p2pOrders.find((x) => x.oid === oid && x.status === 'pending');
      if (!actor || !o) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'not_found' })); return; }
      if (String(o.id) === actor) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'own_order' })); return; }
      // ММ-котировки НЕ сеттлятся: они создаются без эскроу (ни голды, ни внутр. TON),
      // поэтому их сеттл рисовал бы актив из воздуха — MM-sell эмитировал голду покупателю
      // (у ММ-продавца ничего не списывалось), MM-buy эмитировал внутр. TON продавцу.
      // ММ существует лишь чтобы держать ценовой коридор в стакане. Реальная авто-торговля
      // ММ со средствами владельца — отдельный этап (жёсткий стоп, нужно решение владельца).
      if (o.mm) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'mm_order' })); return; }
      const amount = Math.floor(Number(o.amount) || 0);
      const price = Number(o.price) || 0;
      if (!(amount > 0) || !(price > 0)) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_order' })); return; }
      const gross = amount * price;
      const fee = gross * P2P_FEE;
      const buyerPays = gross + fee;   // покупатель платит цену + 1%
      const sellerGets = gross - fee;  // продавец получает цену − 1% (комиссия 1% с каждой стороны)
      const isBuyOrder = o.side === 'buy';
      // Для buy-ордера покупает ВЛАДЕЛЕЦ ордера, а актор (нажавший «Продать») — продавец.
      // Для sell-ордера продаёт владелец (голда в эскроу), а актор («Купить») — покупатель.
      const buyer = isBuyOrder ? String(o.id) : actor;
      const seller = isBuyOrder ? actor : String(o.id);
      // 1) Внутренний TON покупателя.
      //    Для buy-ордера TON УЖЕ зарезервирован при создании (эскроу) — повторно не проверяем/не списываем.
      //    Для sell-ордера покупатель (актор) платит сейчас — подтягиваем депозиты и проверяем достаточность.
      if (!isBuyOrder) {
        let bbal = 0; try { bbal = await tonSync(buyer); } catch (_) { bbal = tonBalOf(buyer); }
        if (bbal < buyerPays - 1e-9) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'buyer_insufficient_ton', need: buyerPays, have: bbal })); return; }
      }
      // 2) Голда продавца -> покупателю. Для sell-ордера голда УЖЕ в эскроу (reserved при создании),
      //    поэтому у продавца её повторно НЕ списываем; для buy-ордера списываем сейчас.
      if (isBuyOrder) {
        let ch; try { ch = await chargeEntry(seller, amount, 'survivors_p2p_settle_sell'); } catch (_) { ch = { ok: false, bal: 0 }; }
        if (!ch.ok) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'seller_insufficient_gold', bal: ch.bal || 0 })); return; }
      }
      // 3) Внутренний TON: для sell — списываем у покупателя (пред-проверено); для buy — уже в эскроу
      //    (списан при создании ордера), поэтому НЕ трогаем. Продавцу начисляем sellerGets в обоих случаях.
      if (!isBuyOrder && !tonCharge(buyer, buyerPays)) {
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'buyer_insufficient_ton' })); return;
      }
      tonCredit(seller, sellerGets);
      // 4) Голда покупателю (для sell — из эскроу продавца; для buy — только что списанная у продавца).
      let buyerGold = 0; try { buyerGold = await credit(buyer, amount, 'survivors_p2p_settle_buy'); } catch (_) {}
      if (o.reserved) o.reserved = false;
      o.status = 'filled'; o.filledTs = Date.now(); o.filledBy = actor;
      o.settle = { buyer, seller, amount, gross, fee, buyerPays, sellerGets };
      try { fs.writeFileSync(P2P_FILE, JSON.stringify(p2pOrders, null, 2)); } catch (_) {}
      p2pNudge(isBuyOrder ? 1 : -1);
      console.log('[mp] P2P SETTLE oid=' + oid + ' side=' + o.side + ' buyer=' + buyer + ' seller=' + seller + ' gold=' + amount + ' buyerPays=' + buyerPays.toFixed(6) + ' sellerGets=' + sellerGets.toFixed(6) + ' (внутр. TON)');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, side: o.side, amount, buyerPays, sellerGets, sellerTon: tonBalOf(seller), buyerTon: tonBalOf(buyer), buyerGold }));
    });
    return;
  }
  // Прокачка Supreme Commander в Crownville -> отражается на рыцаре CS.
  if (req.url && req.url.startsWith('/commander/')) { const id = decodeURIComponent(req.url.slice('/commander/'.length)); let c = null; try { c = await getCommander(id); } catch (_) {} res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id, commander: c })); return; }
  // Полные параметры героев Crownville -> экран «Параметры» + NFT-реликт/подсветка.
  if (req.url && req.url.startsWith('/herostats/')) { const id = decodeURIComponent(req.url.slice('/herostats/'.length)); let s = null; try { s = await getHeroStats(id); } catch (_) {} res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id, stats: s })); return; }
  res.writeHead(200, { 'content-type': 'text/plain' }); res.end('Crownville Survivors MP relay. rooms=' + rooms.size + ' economy=' + ECONOMY);
});
const wss = new WebSocketServer({ server });
// Heartbeat: пингуем клиентов, мёртвые (без pong) — terminate (сработает close -> удалит игрока).
setInterval(() => { wss.clients.forEach((c) => { if (c.isAlive === false) { try { c.terminate(); } catch (_) {} return; } c.isAlive = false; try { c.ping(); } catch (_) {} }); }, 25000);

wss.on('connection', (ws) => {
  ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; });
  let room = null; let self = null;

  ws.on('message', async (buf) => {
    let m; try { m = JSON.parse(String(buf)); } catch (_) { return; }

    if (m.t === 'createroom') {
      const jid = String(m.id || '');
      const code = randCode();
      const r = makeRoom(code, { mobs: m.mobs, maxPlayers: m.maxPlayers, entry: m.entry, winners: m.winners, creatorId: jid || ADMIN_ID });
      rooms.set(code, r);
      console.log('[mp] CREATEROOM ' + code + ' by "' + jid + '" mobs=' + r.mobs + ' max=' + r.maxPlayers + ' entry=' + r.entry);
      send(ws, { t: 'roomcreated', code, mobs: r.mobs, maxPlayers: r.maxPlayers, entry: r.entry });
      return;
    }

    if (m.t === 'join') {
      const code = String(m.room || 'main');
      // Турнир по пропускам: вход в комнату TOURNEY_CODE только с валидным пропуском.
      let tourneyPass = null;
      if (code === TOURNEY_CODE) {
        const pc = checkPass(m.pass, m.id);
        if (!pc.ok) { send(ws, { t: 'nopass', error: pc.err }); return; }
        tourneyPass = pc;
        // комната турнира — кастомного типа: без ботов, топ-3 сплит, вместимость = число пропусков
        room = openRoom(TOURNEY_CODE, { entry: TOURNEY_ENTRY, winners: 3, mobs: true, creatorId: ADMIN_ID, maxPlayers: Math.max(2, Object.keys(PASSES).length || MAX_PLAYERS) });
        room.tourney = true;
        // запланированный старт (если задан): один таймер на комнату
        if (TOURNEY_START > 0 && !room.tourneyTimer && room.status === 'lobby') {
          const wait = TOURNEY_START - Date.now();
          room.startAt = TOURNEY_START;
          if (wait <= 0) startMatch(room, true);
          else room.tourneyTimer = setTimeout(() => startMatch(room, true), Math.min(wait, 2 ** 31 - 1));
        }
      } else {
        room = openRoom(code);
      }
      if (!room) { send(ws, { t: 'roomgone', code }); room = openRoom('main'); } // кастомная не найдена -> в главную
      const jid = String(m.id || '');
      for (const [pid, p] of [...room.players]) { if (p.ws !== ws && p.ws.readyState !== 1) { room.players.delete(pid); broadcast(room, { t: 'player_left', pid }); } } // чистим призраков (мёртвые ws)
      if (jid) for (const [pid, p] of [...room.players]) { if (p.id === jid) { p.dedup = true; room.players.delete(pid); try { if (p.ws !== ws && p.ws.readyState === 1) p.ws.close(); } catch (_) {} broadcast(room, { t: 'player_left', pid }); } }
      // Пропуск = билет: в турнире игрок сразу «оплачен» (без списания голды), первый вход привязывает пропуск к id.
      if (tourneyPass) { if (!tourneyPass.rec.usedBy) { tourneyPass.rec.usedBy = jid; savePasses(); console.log('[mp] PASS ' + tourneyPass.key + ' (' + tourneyPass.rec.clan + ') -> id="' + jid + '"'); } if (jid) room.paidIds.add(jid); }
      const alreadyPaid = (jid && room.paidIds.has(jid)) || !!tourneyPass;
      const paid = !ECONOMY ? true : !!alreadyPaid;
      self = { pid: nextPid++, id: jid, name: String(m.name || 'Player').slice(0, 24), hero: String(m.hero || 'knight'), photo: String(m.photo || ''), ws, x: 0, z: 0, yaw: 0, hp: 100, maxHp: 100, anim: '', alive: true, place: 0, paid, rewarded: false, inMatch: false, clan: (tourneyPass && tourneyPass.rec) ? tourneyPass.rec.clan : null };
      room.players.set(self.pid, self);
      const jbal = await balOf(jid);
      send(ws, { t: 'joined', roomCode: room.code, self: self.pid, players: roster(room), status: room.status, coins: jbal, entry: room.entry, economy: ECONOMY, pool: room.pool, admin: isStarter(room, jid), custom: room.custom, mobs: room.mobs, maxPlayers: room.maxPlayers, tourney: !!room.tourney, startAt: room.tourney ? (room.startAt || 0) : undefined, clan: tourneyPass ? tourneyPass.rec.clan : undefined });
      broadcast(room, { t: 'player_join', player: { pid: self.pid, id: self.id, name: self.name, hero: self.hero, photo: self.photo, paid: !!paid, real: true } }, self.pid);
      console.log('[mp] JOIN room=' + room.code + ' pid=' + self.pid + ' id="' + jid + '" status=' + room.status + ' paid=' + paid);
      broadcast(room, poolMsg(room));
      // Турнир стартует по расписанию/по кнопке админа — авто-стартом по числу игроков НЕ запускаем.
      if (room.status === 'lobby' && !room.tourney) maybeStart(room);
      else if (room.status === 'lobby' && room.tourney) broadcast(room, { t: 'lobby', startInMs: room.startAt ? Math.max(0, room.startAt - Date.now()) : 0, players: roster(room), tourney: true });
      else { send(ws, { t: 'lobby', startInMs: 0, players: roster(room), waiting: true }); if (room.voiceLink) send(ws, { t: 'voice', url: room.voiceLink }); }
      return;
    }
    if (!room || !self) return;

    if (m.t === 'pay') {
      if (room.status !== 'lobby') { send(ws, { t: 'pool', pool: room.pool, entry: room.entry, ready: readyCount(room), players: roster(room), busy: true }); return; }
      if (!ECONOMY || self.paid) { send(ws, { t: 'balance', coins: getBal(self.id) }); return; }
      if (self.paying) return; // дебет уже в полёте — игнорируем дабл-клик
      self.paying = true;
      let pr;
      try { pr = await chargeEntry(self.id, room.entry); } finally { self.paying = false; }
      if (!pr.ok) { send(ws, { t: 'nofunds', coins: pr.bal, entry: room.entry, error: pr.err }); return; }
      // Пока шёл сетевой дебет, бой мог стартовать (таймер) и выкинуть игрока — тогда возвращаем ставку,
      // чтобы не списать голду без боя. Игрок остаётся в свежем лобби и оплатит следующий заход.
      if (room.status !== 'lobby' || !room.players.has(self.pid)) {
        const nb = await credit(self.id, room.entry, 'survivors_refund_late');
        send(ws, { t: 'nofunds', coins: nb, entry: room.entry, error: 'toolate' });
        console.log('[mp] PAY-LATE refunded id="' + self.id + '" entry=' + room.entry + ' room=' + room.code);
        return;
      }
      room.pool += room.entry; room.paidIds.add(self.id); self.paid = true;
      send(ws, { t: 'balance', coins: pr.bal, spent: room.entry, reason: 'entry' });
      broadcast(room, poolMsg(room)); maybeStart(room);
      return;
    }
    if (m.t === 'forcestart') { if (room.status === 'lobby' && isStarter(room, self.id)) startMatch(room, true); return; }
    if (m.t === 'rtc') { const tgt = room.players.get(Number(m.to)); if (tgt) send(tgt.ws, { t: 'rtc', from: self.pid, kind: m.kind, data: m.data }); return; }
    if (m.t === 'speaking') { broadcast(room, { t: 'speaking', pid: self.pid, on: !!m.on }, self.pid); return; }
    if (m.t === 'von') { broadcast(room, { t: 'von', pid: self.pid }, self.pid); return; }
    if (m.t === 'attack') { broadcast(room, { t: 'attack', pid: self.pid, yaw: m.yaw }, self.pid); return; }
    if (m.t === 'ehit') { if (!room.srvCombat && room.esim) { try { const d = applyEnemyHit(room, Number(m.eid), Number(m.dmg), Date.now()); if (d) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp }); } catch (e) { /* */ } } return; }
    if (m.t === 'cstats') { if (room.srvCombat && room.esim) { try { setPlayerCombat(room, self, m); console.log('[cstats] pid=' + self.pid + ' dmg=' + m.damage + ' maxHp=' + m.maxHp); } catch (e) { /* */ } } return; }
    if (m.t === 'chat') { const txt = String(m.text || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 200); if (txt) broadcast(room, { t: 'chat', pid: self.pid, name: self.name, text: txt }, self.pid); return; }
    if (m.t === 'state') { self.x = m.x; self.z = m.z; self.yaw = m.yaw; self.anim = m.anim || ''; if (!room.srvCombat) { self.hp = m.hp; self.maxHp = m.maxHp || self.maxHp; if (m.alive === false) self.alive = false; } return; }
    if (m.t === 'heal') { if (room.srvCombat && self.alive) { const now = Date.now(); if (!self._healWin || now - self._healWin > 1000) { self._healWin = now; self._healSum = 0; } let amt = Math.max(0, Math.min(Number(m.amount) || 0, self.maxHp)); amt = Math.min(amt, Math.max(0, self.maxHp * 0.6 - (self._healSum || 0))); self._healSum = (self._healSum || 0) + amt; self.hp = Math.min(self.maxHp, (self.hp || 0) + amt); } return; }
    if (m.t === 'damage') { const tgt = room.players.get(m.target); if (tgt) { tgt.lastHitBy = self.pid; tgt.lastHitAt = Date.now(); if (room.srvCombat) tgt.hp = Math.max(0, (tgt.hp || 0) - (Number(m.dmg) || 0)); send(tgt.ws, { t: 'damage', from: self.pid, dmg: m.dmg }); } return; }
    if (m.t === 'dead') { if (room.srvCombat) return; self.alive = false; self.place = aliveReal(room) + 1; broadcast(room, { t: 'player_dead', pid: self.pid }); endIfDone(room); return; }
    if (m.t === 'result') {
      if (!ECONOMY || self.rewarded) return;
      self.rewarded = true;
      // Одиночная игра: реальный игрок один — возвращаем только его ставку, без наград/бонусной голды.
      if ((room.participants || 0) <= 1) {
        const refund = self.paid ? room.entry : 0;
        room.pool = Math.max(0, room.pool - refund);
        const nb = (self.id && refund > 0) ? await credit(self.id, refund, 'survivors_refund') : await balOf(self.id);
        send(ws, { t: 'balance', coins: nb, gained: refund, reason: 'result' });
        console.log('[mp] RESULT solo room=' + room.code + ' id="' + self.id + '" refund=' + refund);
        return;
      }
      const kills = Math.max(0, Math.min(30, room.srvCombat ? (self.kills || 0) : (Number(m.kills) || 0)));
      const place = self.place > 0 ? self.place : 1; // место — по порядку смерти (сервер), не с клиента
      let pay = kills * KILL_REWARD;
      const _split = splitFor(room);
      const _base = room.startPool || room.pool;
      if (place >= 1 && place <= _split.length) pay += Math.floor(_base * _split[place - 1]);
      pay = Math.min(pay, room.pool);
      room.pool = Math.max(0, room.pool - pay);
      const gold = Math.max(0, Math.min(5000, Math.floor(Number(m.gold) || 0)));
      pay += gold;
      const nb = (self.id && pay > 0) ? await credit(self.id, pay, 'survivors_reward') : await balOf(self.id);
      send(ws, { t: 'balance', coins: nb, gained: pay, reason: 'result' });
      console.log('[mp] RESULT room=' + room.code + ' id="' + self.id + '" place=' + place + ' kills=' + kills + ' pay=' + pay);
      return;
    }
  });

  ws.on('close', async () => {
    if (!room || !self) return;
    room.players.delete(self.pid);
    if (ECONOMY && room.status === 'lobby' && self.paid && !self.dedup && self.id && room.paidIds.has(self.id)) { await credit(self.id, room.entry, 'survivors_refund'); room.pool = Math.max(0, room.pool - room.entry); room.paidIds.delete(self.id); }
    console.log('[mp] LEAVE room=' + room.code + ' pid=' + self.pid + ' leftSize=' + room.players.size);
    broadcast(room, { t: 'player_left', pid: self.pid });
    if (room.players.size === 0) {
      if (room.lobbyTimer) { clearTimeout(room.lobbyTimer); room.lobbyTimer = null; }
      if (room.endResetTimer) { clearTimeout(room.endResetTimer); room.endResetTimer = null; }
      if (room.custom) { if (room.graceTimer) clearTimeout(room.graceTimer); room.graceTimer = setTimeout(() => { if (room.players.size === 0) { rooms.delete(room.code); console.log('[mp] custom room ' + room.code + ' removed (grace)'); } }, CUSTOM_GRACE_MS); console.log('[mp] custom room ' + room.code + ' empty -> grace ' + (CUSTOM_GRACE_MS / 1000) + 's'); } // кастомную пустую держим ещё grace
      else if (room.instance) { rooms.delete(room.code); console.log('[mp] instance ' + room.code + ' removed (empty)'); }
      else { room.status = 'lobby'; room.pool = 0; room.paidIds = new Set(); }
    } else {
      if (room.status === 'lobby') { broadcast(room, poolMsg(room)); maybeStart(room); }
      endIfDone(room);
    }
  });
});

setInterval(() => {
  for (const room of rooms.values()) {
    if (room.status !== 'active') continue;
    if (room.esim) {
      try {
        const { eDeaths, pDeaths } = stepEnemySim(room, Date.now());
        for (const d of eDeaths) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp, by: d.by });
        for (const pid of pDeaths) { const pp = room.players.get(pid); if (pp) pp.place = aliveReal(room) + 1; broadcast(room, { t: 'player_dead', pid }); broadcast(room, { t: 'killfeed', text: (pp && pp.name ? pp.name : 'Игрок') + ' выбыл' }); }
        broadcast(room, { t: 'enemies', e: serializeEnemies(room) });
        if (pDeaths.length) endIfDone(room);
      } catch (e) { console.error('[esim] step', e.message); }
    }
    if (room.bots) {
      try {
        const bd = stepBots(room, Date.now(), aliveReal(room));
        for (const d of bd) { broadcast(room, { t: 'botdead', bid: d.bid, x: d.x, z: d.z }); broadcast(room, { t: 'killfeed', text: (d.by || 'Зона') + ' ▸ ' + (d.name || 'бот') }); }
        broadcast(room, { t: 'bots', b: serializeBots(room) });
        if (bd.length) endIfDone(room);
      } catch (e) { console.error('[bots] step', e.message); }
    }
    const states = [...room.players.values()].filter((p) => p.inMatch).map((p) => ({ pid: p.pid, x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive, kills: p.kills || 0 }));
    broadcast(room, { t: 'states', players: states });
    if (room.replay) {
      room.replay.acc += NET_TICK_MS;
      if (room.replay.acc >= 100 && room.replay.frames.length < 4200) {
        room.replay.acc = 0;
        room.replay.frames.push({
          t: Date.now() - room.replay.startMs,
          p: states.map((st) => [st.pid, Math.round(st.x * 100) / 100, Math.round(st.z * 100) / 100, Math.round(st.yaw * 100) / 100, Math.round(st.hp), st.alive ? 1 : 0]),
          e: serializeEnemies(room) || [],
        });
      }
    }
  }
}, NET_TICK_MS);

server.listen(PORT, () => console.log('[mp] Crownville Survivors MP (multi-room) on :' + PORT + ' (economy=' + ECONOMY + ')'));

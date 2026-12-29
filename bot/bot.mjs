// Telegram bot for Crownville Survivors — GAME (/start → web_app) + AUTOPILOT INTAKE.
// Players get the Play button. Owner + Oleg messages (text/voice/photo) are routed to the autopilot
// inbox (bot-tasks/admin-tasks.jsonl); the host worker processes them and replies via the outbox.
// Single long-poller for this bot token (no webhook) — no getUpdates conflict.
import net from 'node:net';
import fs from 'fs';
import path from 'path';
import { createRequire as __bsCr } from 'module';

const BOT_TOKEN = process.env.BOT_TOKEN;
const WEB_APP_URL = process.env.WEB_APP_URL;
if (!BOT_TOKEN) { console.error('[bot] BOT_TOKEN env not set'); process.exit(1); }
if (!WEB_APP_URL) { console.error('[bot] WEB_APP_URL env not set'); process.exit(1); }
const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

// --- Autopilot intake config ---
const ADMIN_IDS = (process.env.TASK_ADMIN_IDS || '<ADMIN_TG_ID>,<ADMIN_TG_ID>,446223925').split(',').map((s) => s.trim()).filter(Boolean);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const TASKS_DIR = process.env.TASKS_DIR || '/app/bot-tasks';
const TASKS_FILE = path.join(TASKS_DIR, 'admin-tasks.jsonl');
const OUTBOX_DIR = path.join(TASKS_DIR, 'outbox');
try { fs.mkdirSync(OUTBOX_DIR, { recursive: true }); } catch {}

const MR_REF_BIND_URL = process.env.MR_REF_BIND_URL || 'https://memberrewards.pro/api/survivors/ref-bind';
const REF_BIND_KEY = process.env.REF_BIND_KEY || 'srb_609c6af2be6508d5dbb2c7f0';
async function bindRef(tgid, ref) {
  if (!tgid || !ref || String(tgid) === String(ref)) return;
  try { await fetch(MR_REF_BIND_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tgid: String(tgid), ref: String(ref), key: REF_BIND_KEY }) }); }
  catch (e) { console.warn('[bot] ref-bind failed:', e.message); }
}
async function call(method, body) {
  const res = await fetch(`${API}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!data.ok) console.warn(`[bot] ${method} failed:`, data.description);
  return data;
}
async function setupMenuButton() { await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Открыть', web_app: { url: WEB_APP_URL } } }); console.log('[bot] menu button →', WEB_APP_URL); }
async function setupCommands() { await call('setMyCommands', { commands: [ { command: 'start', description: 'Play Crownville Survivors' }, { command: 'play', description: 'Launch the game' } ] }); }

net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
// START-ART: /start на 14 языках (start-i18n.json); be/kk и без языка — ru, прочие — en
const START_I18N = JSON.parse(fs.readFileSync(new URL('./start-i18n.json', import.meta.url), 'utf8'));
const startLang = (code) => {
  const c = String(code || '').slice(0, 2).toLowerCase();
  return !c || c === 'be' || c === 'kk' ? 'ru' : (Object.hasOwn(START_I18N, c) ? c : 'en');
};
// TG-LINKS 29.12 (Олег): канал и чат под картинкой /start
const TG_LINKS = {"ru":["Канал","Чат"],"uk":["Канал","Чат"],"en":["Channel","Chat"],"es":["Canal","Chat"],"pt":["Canal","Chat"],"de":["Kanal","Chat"],"tr":["Kanal","Sohbet"],"id":["Kanal","Obrolan"],"vi":["Kênh","Trò chuyện"],"zh":["频道","聊天"],"ja":["チャンネル","チャット"],"ko":["채널","채팅"],"hi":["चैनल","चैट"],"ar":["القناة","الدردشة"]};
const tgLinks = (l) => { const x = TG_LINKS[l] || TG_LINKS.en; return [{ text: '📢 ' + x[0], url: 'https://t.me/hificrownville' }, { text: '💬 ' + x[1], url: 'https://t.me/chathificrownville' }]; };
const artIds = {};   // file_id картинки после первой загрузки
async function sendArt(chatId, lang, caption, reply_markup) {
  const fields = { chat_id: chatId, caption, show_caption_above_media: true, reply_markup };
  if (artIds[lang]) return call('sendPhoto', { ...fields, photo: artIds[lang] });
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  form.append('photo', new Blob([fs.readFileSync(new URL(`./start-${lang}.jpg`, import.meta.url))], { type: 'image/jpeg' }), 'start.jpg');
  const data = await (await fetch(`${API}/sendPhoto`, { method: 'POST', body: form })).json();
  if (data.ok) artIds[lang] = data.result.photo.at(-1).file_id; else console.warn('[bot] sendPhoto failed:', data.description);
  return data;
}

async function sendPlayMessage(chatId, ref, room, mode, languageCode) {
  const q = [];
  if (ref) q.push('tgref=' + encodeURIComponent(ref));
  if (room) q.push('r=' + encodeURIComponent(room));
  if (mode) q.push('mode=' + encodeURIComponent(mode));
  const url = q.length ? `${WEB_APP_URL}${WEB_APP_URL.includes('?') ? '&' : '?'}${q.join('&')}` : WEB_APP_URL;
  const lang = startLang(languageCode);
  const T = START_I18N[lang];
  const pic = lang === 'ru' || lang === 'uk' ? 'ru' : 'en'; // картинок две: ru и en
  const text = room ? T.room : (mode === 3 ? T.mode3 : T.welcome);
  const btn = room ? T.join : T.play;
  const reply_markup = { inline_keyboard: [[ { text: btn, web_app: { url } } ], tgLinks(lang)] };
  try { const sent = await sendArt(chatId, pic, text, reply_markup); if (sent.ok) return sent; delete artIds[pic]; }
  catch (e) { console.warn('[bot] art failed:', e.message); }
  return call('sendMessage', { chat_id: chatId, text, reply_markup });
}

// Текст пустого чата (до «Старт») и команды — на языке игрока
async function setupTexts() {
  const T = {"": {"d": "👑 A kingdom of games in Telegram.\n\nTap the button below 👇", "s": "👑 A kingdom of games in Telegram.", "start": "Play / Continue", "play": "Open the game"}, "en": {"d": "👑 A kingdom of games in Telegram.\n\nTap the button below 👇", "s": "👑 A kingdom of games in Telegram.", "start": "Play / Continue", "play": "Open the game"}, "ru": {"d": "👑 Королевство игр в Telegram.\n\nНажми кнопку внизу 👇", "s": "👑 Королевство игр в Telegram.", "start": "Играть / Продолжить", "play": "Открыть игру"}, "uk": {"d": "👑 Королівство ігор у Telegram.\n\nНатисни кнопку внизу 👇", "s": "👑 Королівство ігор у Telegram.", "start": "Грати / Продовжити", "play": "Відкрити гру"}, "es": {"d": "👑 Un reino de juegos en Telegram.\n\nPulsa el botón de abajo 👇", "s": "👑 Un reino de juegos en Telegram.", "start": "Jugar / Continuar", "play": "Abrir el juego"}, "pt": {"d": "👑 Um reino de jogos no Telegram.\n\nToque no botão abaixo 👇", "s": "👑 Um reino de jogos no Telegram.", "start": "Jogar / Continuar", "play": "Abrir o jogo"}, "de": {"d": "👑 Ein Königreich voller Spiele in Telegram.\n\nTippe auf den Button unten 👇", "s": "👑 Ein Königreich voller Spiele in Telegram.", "start": "Spielen / Weiter", "play": "Spiel öffnen"}, "tr": {"d": "👑 Telegram'da bir oyun krallığı.\n\nAşağıdaki düğmeye dokun 👇", "s": "👑 Telegram'da bir oyun krallığı.", "start": "Oyna / Devam et", "play": "Oyunu aç"}, "id": {"d": "👑 Kerajaan game di Telegram.\n\nKetuk tombol di bawah 👇", "s": "👑 Kerajaan game di Telegram.", "start": "Main / Lanjutkan", "play": "Buka game"}, "vi": {"d": "👑 Vương quốc trò chơi trên Telegram.\n\nNhấn nút bên dưới 👇", "s": "👑 Vương quốc trò chơi trên Telegram.", "start": "Chơi / Tiếp tục", "play": "Mở trò chơi"}, "zh": {"d": "👑 Telegram 里的游戏王国。\n\n点击下方按钮 👇", "s": "👑 Telegram 里的游戏王国。", "start": "开始 / 继续游戏", "play": "打开游戏"}, "ja": {"d": "👑 Telegramのゲーム王国。\n\n下のボタンをタップ 👇", "s": "👑 Telegramのゲーム王国。", "start": "プレイ / 続ける", "play": "ゲームを開く"}, "ko": {"d": "👑 텔레그램 속 게임 왕국.\n\n아래 버튼을 누르세요 👇", "s": "👑 텔레그램 속 게임 왕국.", "start": "플레이 / 계속하기", "play": "게임 열기"}, "hi": {"d": "👑 Telegram में खेलों का साम्राज्य।\n\nनीचे दिए बटन पर टैप करें 👇", "s": "👑 Telegram में खेलों का साम्राज्य।", "start": "खेलें / जारी रखें", "play": "गेम खोलें"}, "ar": {"d": "👑 مملكة ألعاب داخل تيليجرام.\n\nاضغط على الزر بالأسفل 👇", "s": "👑 مملكة ألعاب داخل تيليجرام.", "start": "العب / تابع", "play": "افتح اللعبة"}, "be": {"d": "👑 Королевство игр в Telegram.\n\nНажми кнопку внизу 👇", "s": "👑 Королевство игр в Telegram.", "start": "Играть / Продолжить", "play": "Открыть игру"}, "kk": {"d": "👑 Королевство игр в Telegram.\n\nНажми кнопку внизу 👇", "s": "👑 Королевство игр в Telegram.", "start": "Играть / Продолжить", "play": "Открыть игру"}};
  for (const [language_code, t] of Object.entries(T)) {
    await call('setMyDescription', { description: t.d, language_code });
    await call('setMyShortDescription', { short_description: t.s, language_code });
    await call('setMyCommands', { language_code, commands: [{ command: 'start', description: t.start }, { command: 'play', description: t.play }] });
  }
}

// --- Autopilot helpers ---
async function getFileBuf(fileId) {
  const f = await call('getFile', { file_id: fileId }); if (!f.ok) return null;
  const r = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${f.result.file_path}`); return Buffer.from(await r.arrayBuffer());
}
function saveMedia(buf, name) { try { fs.mkdirSync(TASKS_DIR, { recursive: true }); const p = 'media-' + Date.now() + '-' + name; fs.writeFileSync(path.join(TASKS_DIR, p), buf); return p; } catch { return null; } }
async function transcribe(buf, mime, name) {
  if (!OPENAI_API_KEY) return null;
  try { const form = new FormData(); form.append('file', new Blob([buf], { type: mime }), name); form.append('model', 'whisper-1');
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + OPENAI_API_KEY }, body: form });
    return (await r.json()).text || null;
  } catch (e) { console.error('[transcribe]', e.message); return null; }
}
function appendTask(rec) { try { fs.mkdirSync(TASKS_DIR, { recursive: true }); fs.appendFileSync(TASKS_FILE, JSON.stringify(rec) + '\n'); } catch (e) { console.error('[inbox]', e.message); } }
// ---------- оформление ответов автопилота (владелец 07.10.2026) ----------
// Автопилот пишет ответ с простой разметкой (**жирный**, `код`, [текст](ссылка), строки с «- »),
// здесь она переводится в телеграмную. Если Telegram разметку не принял, тот же текст уходит без неё.
function mdToTgHtml(src) {
  let text = String(src == null ? '' : src);
  const keep = [];
  const stash = (html) => { keep.push(html); return '\u0000' + (keep.length - 1) + '\u0000'; };
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  text = text.replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, (_, c) => stash('<pre>' + esc(c.replace(/\n$/, '')) + '</pre>'));
  text = text.replace(/`([^`\n]+)`/g, (_, c) => stash('<code>' + esc(c) + '</code>'));
  text = esc(text);
  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => stash('<a href="' + u.replace(/"/g, '%22') + '">' + t.replace(/\*\*/g, '') + '</a>'));
  text = text.replace(/^\s{0,3}#{1,6}\s+(.+)$/gm, (_, h) => '<b>' + h.replace(/\*\*/g, '') + '</b>');
  text = text.replace(/\*\*([^\n]+?)\*\*/g, '<b>$1</b>');
  text = text.replace(/^[ \t]*[-*][ \t]+/gm, '• ');
  text = text.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
  return text.replace(/\n{3,}/g, '\n\n').trim();
}
// длинный ответ режем по границам абзацев, чтобы не разорвать выделение
function tgParts(text, limit = 3500) {
  const out = []; let cur = '';
  for (const para of String(text).split(/\n\n+/)) {
    for (let i = 0; i < para.length || i === 0; i += limit) {
      const piece = para.slice(i, i + limit);
      if (cur && (cur + '\n\n' + piece).length > limit) { out.push(cur); cur = piece; }
      else cur = cur ? cur + '\n\n' + piece : piece;
      if (!para.length) break;
    }
  }
  if (cur) out.push(cur);
  return out;
}
async function sendPretty(tg, chatId, raw) {
  let ok = true;
  for (const part of tgParts(raw)) {
    const html = mdToTgHtml(part);
    if (!html) continue;
    let r = await tg('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
    if (!r || !r.ok) r = await tg('sendMessage', { chat_id: chatId, text: part.replace(/\*\*|`/g, ''), link_preview_options: { is_disabled: true } });
    if (!r || !r.ok) ok = r || { ok: false };
  }
  return ok === true ? { ok: true } : ok;
}

async function flushOutbox() {
  let files; try { files = fs.readdirSync(OUTBOX_DIR).filter((f) => f.endsWith('.json')); } catch { return; }
  for (const f of files) { const fp = path.join(OUTBOX_DIR, f);
    try { const rec = JSON.parse(fs.readFileSync(fp, 'utf8')); if (rec.chatId && rec.text) await sendPretty(call, rec.chatId, rec.text); fs.unlinkSync(fp); }
    catch (e) { console.error('[outbox]', f, e.message); try { fs.unlinkSync(fp); } catch {} }
  }
}

async function handleAdminTask(msg) {
  const from = msg.from || {}; const uid = String(from.id || '');
  const fromName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || uid;
  let kind = 'text', text = msg.text || msg.caption || '', media = null, mediaBuf = null, mime = '', fname = '';
  try {
    if (msg.voice) { kind = 'voice'; mediaBuf = await getFileBuf(msg.voice.file_id); mime = 'audio/ogg'; fname = 'voice.ogg'; }
    else if (msg.video_note) { kind = 'video_note'; mediaBuf = await getFileBuf(msg.video_note.file_id); mime = 'video/mp4'; fname = 'note.mp4'; }
    else if (msg.audio) { kind = 'audio'; mediaBuf = await getFileBuf(msg.audio.file_id); mime = msg.audio.mime_type || 'audio/mpeg'; fname = 'audio'; }
    else if (msg.photo && msg.photo.length) { kind = 'photo'; const b = await getFileBuf(msg.photo[msg.photo.length - 1].file_id); if (b) media = saveMedia(b, 'photo.jpg'); }
    else if (msg.document) { kind = 'document'; const b = await getFileBuf(msg.document.file_id); if (b) media = saveMedia(b, msg.document.file_name || 'file'); }
  } catch (e) { console.error('[media]', e.message); }
  const AUDIO = ['voice', 'audio', 'video_note'];
  if (AUDIO.includes(kind) && mediaBuf) { if (media == null) media = saveMedia(mediaBuf, fname); const tr = await transcribe(mediaBuf, mime, fname); if (tr) text = (text ? text + '\n' : '') + tr; else text = text || '(медиа сохранил; расшифровка недоступна)'; }
  const forwarded = msg.forward_from ? ([msg.forward_from.first_name, msg.forward_from.last_name].filter(Boolean).join(' ') || msg.forward_from.username) : (msg.forward_from_chat ? (msg.forward_from_chat.title || msg.forward_from_chat.username) : '');
  appendTask({ ts: new Date().toISOString(), fromId: Number(uid), fromName, kind, text: String(text || '').trim(), media, forwarded: forwarded || '' });
  const ack = (AUDIO.includes(kind) && text && text.trim()) ? '📥 Принял. Распознал: «' + String(text).trim().slice(0, 1200) + '». Ставлю в очередь Survivors.' : '📥 Принял, ставлю в очередь автопилота Survivors.';
  await call('sendMessage', { chat_id: Number(uid), text: ack });
  if (Number(uid) !== Number(ADMIN_IDS[0])) { try { await call('copyMessage', { chat_id: Number(ADMIN_IDS[0]), from_chat_id: msg.chat.id, message_id: msg.message_id }); } catch {} }
}

let offset = 0;
async function pollUpdates() {
  while (true) {
    try {
      const res = await fetch(`${API}/getUpdates?offset=${offset}&timeout=30`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.result)) { for (const upd of data.result) { offset = Math.max(offset, upd.update_id + 1); try { await handleUpdate(upd); } catch (err) { console.error('[bot] handler error:', err); } } }
      else if (!data.ok) { console.warn('[bot] getUpdates failed:', data.description); await new Promise((r) => setTimeout(r, 3000)); }
    } catch (err) { console.error('[bot] poll error:', err); await new Promise((r) => setTimeout(r, 3000)); }
    await flushOutbox();
  }
}

async function handleUpdate(upd) {
  const msg = upd.message; if (!msg || !msg.chat) return;
  const text = (msg.text || '').trim();
  // Game entry — available to everyone.
  if (text.startsWith('/start') || text.startsWith('/play')) {
    const payload = text.split(/\s+/)[1] || '';
    const ref = /^ref(\d+)$/.exec(payload)?.[1] || '';
    const room = !ref ? (/^r([A-Za-z0-9]{4,8})$/.exec(payload)?.[1] || '') : '';
    const mode = (!ref && !room && /^(basilisk|vasilisk|m3|mode3)$/i.test(payload)) ? 3 : 0;
    if (ref) await bindRef(msg.from?.id || msg.chat.id, ref);
    await sendPlayMessage(msg.chat.id, ref, room, mode, msg.from?.language_code);
    return;
  }
  // Autopilot intake — ONLY owner + Oleg; any non-command message becomes a dev task.
  // BOT-STATUS 11.12.2026: «Чек статус» (/status, «чек статус», «статус») — мгновенный ответ из файлов, до очереди и без нейросети. Модуль лежит в папке задач (bot-status.cjs).
  if (ADMIN_IDS.includes(String(msg.from?.id || ''))) try {
    const __BS = __bsCr(import.meta.url)(path.join(TASKS_DIR, 'bot-status.cjs'));
    if (__BS.isStatusCmd(msg.text || msg.caption || '')) {
      await call('sendMessage', { chat_id: msg.chat.id, text: __BS.statusText({ tasksDir: TASKS_DIR, admins: ADMIN_IDS }) });
      return;
    }
  } catch (e) { console.error('[bot-status]', e.message); }
  if (ADMIN_IDS.includes(String(msg.from?.id || ''))) { await handleAdminTask(msg); return; }
}

(async () => {
  console.log('[bot] starting, web_app_url =', WEB_APP_URL, '| autopilot admins=[' + ADMIN_IDS.join(',') + '] voice=' + (OPENAI_API_KEY ? 'on' : 'off'));
  await setupMenuButton();
  await setupTexts().catch((e) => console.warn('[bot] texts failed:', e.message));
  await pollUpdates();
})();

# Единая голда: Crownville ↔ Crownville Survivors (полная синхронизация)

**Решение владельца (Олег, <ADMIN_TG_ID>):** голда единая. Потратил в CS → списалось в Crownville;
награда в CS → зачислилась в Crownville. Двусторонняя, 1:1.

## Как устроено сейчас (до изменений)
- **CS (Survivors):** баланс — `coins.json` на mp-сервере (`getBal`/`addBal`, синхронно).
  ~447 игроков, всем выдан `START_BALANCE=30000` (это игровые «фантики», не настоящая голда).
  Вход в бой `ENTRY_COINS=1000`, награда за килл/пул.
- **Crownville (основная игра):** голда — `player.resources.gold` в Postgres `crownville-db-prod`.
  Реальная экономика (здания стоят 100k+), есть учёт эмиссии (`emission-log`) и `economy-cap`.
  Менять голду можно **только через сервер Crownville** (`db.updatePlayer`) — писать напрямую в его
  БД нельзя (in-memory кэш перезапишет).
- У Crownville уже есть внутренний bot-API (`botOnlyRouter` в `routes/game.js`, авторизация
  `bot_secret` = `BOT_TOKEN`). Есть чтение голды (`player-stats`), но **нет эндпоинта изменения**.

## Архитектура синхронизации
Источник истины — **Crownville**. Survivors перестаёт хранить собственный баланс и работает как
вью+мутатор голды Crownville через внутренний API. Всё под флагом `CROWNVILLE_GOLD_SYNC` (по
умолчанию ВЫКЛ → поведение прежнее, откат мгновенный).

```
CS mp-server ──HTTP(bot_secret)──> Crownville /api/game/gold-balance   (чтение)
CS mp-server ──HTTP(bot_secret)──> Crownville /api/game/gold-adjust    (списание/начисление)
```

---

## Патч 1 — Crownville (`prod/server/routes/game.js`, добавить в `botOnlyRouter`)
Аддитивно, ничего существующего не ломает. Требует деплоя основной игры Crownville.

```js
import { recordEmissionLog } from '../emission-log.js'; // если ещё не импортирован

// Чтение баланса голды игрока (целое). Bot-авторизация.
botOnlyRouter.get('/gold-balance', (req, res) => {
  const allowedTokens = [process.env.BOT_TOKEN, process.env.PUBLIC_BOT_TOKEN].filter(Boolean);
  const secret = req.query.bot_secret || req.headers['x-bot-secret'];
  if (!allowedTokens.length || !allowedTokens.includes(secret)) return res.status(403).json({ error: 'forbidden' });
  const id = String(req.query.id || '');
  if (!id) return res.status(400).json({ error: 'id required' });
  const player = db.getPlayer(id);
  if (!player) return res.status(404).json({ error: 'player not found', gold: 0 });
  res.json({ ok: true, id, gold: Math.floor(Number(player.resources?.gold || 0)) });
});

// Атомарное изменение голды на delta. Отрицательное = списание (не уходит ниже 0).
// ref — идемпотентность (ретрай не задваивает). Bot-авторизация.
botOnlyRouter.post('/gold-adjust', (req, res) => {
  const { id, delta, reason, ref, bot_secret } = req.body || {};
  const allowedTokens = [process.env.BOT_TOKEN, process.env.PUBLIC_BOT_TOKEN].filter(Boolean);
  if (!allowedTokens.length || !allowedTokens.includes(bot_secret)) return res.status(403).json({ error: 'forbidden' });
  const pid = String(id || '');
  const d = Math.floor(Number(delta) || 0);
  if (!pid) return res.status(400).json({ error: 'id required' });
  const player = db.getPlayer(pid);
  if (!player) return res.status(404).json({ error: 'player not found' });
  if (!player.resources) player.resources = {};
  // Идемпотентность: bounded-список последних ref.
  if (ref) {
    const seen = player._survRefs || [];
    if (seen.includes(ref)) return res.json({ ok: true, id: pid, gold: Math.floor(Number(player.resources.gold || 0)), dedup: true });
  }
  const cur = Number(player.resources.gold || 0);
  if (d < 0 && cur + d < 0) return res.status(409).json({ error: 'insufficient', gold: Math.floor(cur) });
  const next = +Math.max(0, cur + d).toFixed(1);
  const refs = ref ? [...(player._survRefs || []), ref].slice(-64) : player._survRefs;
  db.updatePlayer(pid, { resources: { ...player.resources, gold: next }, ...(ref ? { _survRefs: refs } : {}) });
  if (d > 0) { try { recordEmissionLog('gold', d); } catch (_) {} } // net-new эмиссия учитывается
  console.log(`[gold-sync] ${pid} ${d >= 0 ? '+' : ''}${d} (${reason || 'survivors'}) -> ${next}`);
  res.json({ ok: true, id: pid, gold: Math.floor(next) });
});
```

## Патч 2 — Survivors mp-server (`mp-server/server.mjs`)
Хелпер уже готов: `mp-server/crown-gold.mjs`. Интеграция (все точки, где сейчас `getBal/addBal`):

1. Импорт: `import { goldSyncEnabled, getGold, adjustGold } from './crown-gold.mjs';`
2. `/balance/:id` (HTTP) и `t:'joined'` — если `goldSyncEnabled()`, брать `await getGold(id)`
   вместо `getBal(id)` (coins.json остаётся локальным кэшем/фолбэком при недоступности API).
3. `t:'pay'` (вход в бой): вместо `addBal(self.id, -room.entry)` →
   `const r = await adjustGold(self.id, -room.entry, 'cs_entry', roomRef); if(!r.ok) → nofunds`.
4. `t:'result'` (награда): вместо `addBal(self.id, pay)` →
   `await adjustGold(self.id, pay, 'cs_reward', resultRef)` с `ref` = `${room.code}:${self.id}:${matchSeq}`.
5. `getBal/addBal` остаются как локальный фолбэк, когда флаг выключен или API недоступен.

Env для mp-контейнера: `CROWNVILLE_GOLD_SYNC=1`, `CROWNVILLE_API=http://crownville-prod:3001/api/game`,
`CROWNVILLE_BOT_SECRET=<BOT_TOKEN Crownville>`, общая docker-сеть с `crownville-prod`.

---

## ⚠️ Блокирующее решение по экономике (нужно от Олега)
«Единая голда 1:1» упирается в два экономических вопроса — от ответа зависит реализация:

1. **Стартовые балансы CS (448 игроков, суммарно 14 524 123 голды).**
   ✅ **РЕШЕНО (Олег, 2026-08-23):** НЕ обнулять — ДОБАВИТЬ балансы CS к голде игроков в Crownville
   («13млн погоды не сделают»). Разовая миграция: `mp-server/migrate-cs-gold-to-crownville.mjs`
   (dry-run по умолчанию, `--apply` для применения, идемпотентно по `ref=cs_migrate_v1:<id>`).
   Требует задеплоенного на Crownville эндпоинта `gold-adjust` (Патч 1) и доступа к prod-API.

2. **Награды CS = эмиссия голды в Crownville.** Выигрыш из пула — zero-sum (перераспределение
   вступительных), а вот `KILL_REWARD` и клиентский `gold` (до 5000) — это **новая эмиссия**.
   **Рекомендация:** платить награды только из собранного пула (zero-sum, без чистой эмиссии),
   а любую net-эмиссию проводить через `recordEmissionLog` (в патче уже есть). Возможно, пере-тюнить
   `ENTRY_COINS`/`KILL_REWARD` под масштаб голды Crownville (здания 100k+) — это уже баланс, твоё решение.

3. **Онбординг:** игрок, который зашёл в CS, но не играл в Crownville, не имеет голды и не купит
   вход. Нужно: `gold-adjust` авто-создаёт игрока Crownville, либо CS-only игроки получают стартовую
   голду. Уточнить желаемое поведение.

## Порядок выкатки (после решения по п.1–3)
1. Деплой Патча 1 в Crownville (сначала `stage.crownville.online`, проверить эндпоинты).
2. Интеграция Патча 2 в mp-server, флаг ВЫКЛ → деплой → убедиться, что ничего не изменилось.
3. Проверка на стейдже (владелец + Олег в allowlist).
4. Обнулить/архивировать `coins.json`, включить `CROWNVILLE_GOLD_SYNC=1` на mp, перезапустить.
5. Мониторинг логов `[gold-sync]` и балансов.

> Деплой основной игры **Crownville** выходит за рамки штатного автопилота Survivors (в CLAUDE.md
> прописан деплой только client/mp/bot Survivors). Нужен явный ОК Олега на координированную выкатку
> обеих игр.

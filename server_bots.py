# -*- coding: utf-8 -*-
# Wire server-authoritative bots into the mp server.
import io, sys
BASE = '/root/projects/crownville/survivors'

# 1) append bot functions to enemy-sim.mjs
E = BASE + '/mp-server/enemy-sim.mjs'
e = io.open(E, encoding='utf-8').read()
BOTS = io.open('/tmp/bots-sim.mjs', encoding='utf-8').read()
# strip the leading comment block of bots-sim (keep from 'const BOT_NAMES')
idx = BOTS.index('const BOT_NAMES')
if 'export function initBots' not in e:
    e = e.rstrip() + '\n\n// ===================== BATTLE-ROYALE BOTS (server-authoritative) =====================\n' + BOTS[idx:]
    io.open(E, 'w', encoding='utf-8', newline='').write(e)
    print('enemy-sim: bot functions appended')
else:
    print('enemy-sim: bots already')

# 2) server.mjs wiring
F = BASE + '/mp-server/server.mjs'
s = io.open(F, encoding='utf-8').read()
def rep(old, new, tag):
    global s
    if s.count(old) != 1: print('FAIL', tag, s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

if 'initBots(' in s:
    print('server: bots already'); sys.exit(0)

# import
rep("import { initEnemySim, stepEnemySim, serializeEnemies, applyEnemyHit, clearEnemySim, setPlayerCombat } from './enemy-sim.mjs';",
    "import { initEnemySim, stepEnemySim, serializeEnemies, applyEnemyHit, clearEnemySim, setPlayerCombat } from './enemy-sim.mjs';\nimport { initBots, stepBots, serializeBots, aliveBots, clearBots } from './enemy-sim.mjs';",
    'import bots')

# init bots on match start (after replay init)
rep("  if (srvEnemies) { room.replay = { id: room.code + ':' + Date.now(), startMs: Date.now(), acc: 999, frames: [], roster: roster(room) }; }",
    "  if (srvEnemies) { room.replay = { id: room.code + ':' + Date.now(), startMs: Date.now(), acc: 999, frames: [], roster: roster(room) }; }\n"
    "  if (srvEnemies) { try { initBots(room, botFill, Date.now()); } catch (e) { console.error('[bots] init', e.message); } }",
    'init bots')

# step + broadcast bots in states loop (after esim block)
rep("        if (pDeaths.length) endIfDone(room);\n      } catch (e) { console.error('[esim] step', e.message); }\n    }",
    "        if (pDeaths.length) endIfDone(room);\n      } catch (e) { console.error('[esim] step', e.message); }\n    }\n"
    "    if (room.bots) {\n"
    "      try {\n"
    "        const bd = stepBots(room, Date.now(), aliveReal(room));\n"
    "        for (const bid of bd) broadcast(room, { t: 'botdead', bid });\n"
    "        broadcast(room, { t: 'bots', b: serializeBots(room) });\n"
    "        if (bd.length) endIfDone(room);\n"
    "      } catch (e) { console.error('[bots] step', e.message); }\n"
    "    }",
    'step bots')

# endIfDone condition: end at top-3 (real + bots) or all real dead
rep("function endIfDone(room) {\n  if (room.status !== 'active') return;\n  if (aliveReal(room) <= 1) {",
    "function endIfDone(room) {\n  if (room.status !== 'active') return;\n"
    "  const _srvBR = !!room.bots;\n"
    "  const _end = _srvBR ? ((aliveReal(room) + aliveBots(room)) <= 3 || aliveReal(room) <= 0) : (aliveReal(room) <= 1);\n"
    "  if (_end) {",
    'endIfDone condition')

# clear bots on end (alongside clearEnemySim)
rep("    try { clearEnemySim(room); } catch (e) { /* */ }",
    "    try { clearEnemySim(room); } catch (e) { /* */ }\n    try { clearBots(room); } catch (e) { /* */ }",
    'clear bots')

io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('server: bots wired OK')

# -*- coding: utf-8 -*-
# Fix replay availability: send replayId in 'start' (so client always has it), and serve /replay
# even while the match is still recording (live frames). Store client replayId from 'start'.
import io, sys
BASE = '/root/projects/crownville/survivors'

# --- server ---
f = BASE + '/mp-server/server.mjs'
s = io.open(f, encoding='utf-8').read()
def srv(old, new, tag):
    global s
    if s.count(old) != 1: print('SRV FAIL', tag, s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

srv("winners: room.winners, srvEnemies });",
    "winners: room.winners, srvEnemies, replayId: room.replay ? room.replay.id : null });",
    'start replayId')
srv("    const id = decodeURIComponent(req.url.slice('/replay/'.length));\n    const r = replays.get(id);\n    if (!r) {",
    "    const id = decodeURIComponent(req.url.slice('/replay/'.length));\n"
    "    let r = replays.get(id);\n"
    "    if (!r) { for (const rm of rooms.values()) { if (rm.replay && rm.replay.id === id) { r = { id, roster: rm.replay.roster, results: [], frames: rm.replay.frames, live: true }; break; } } }\n"
    "    if (!r) {",
    'replay live route')
io.open(f, 'w', encoding='utf-8', newline='').write(s)
print('server patched')

# --- mpnet ---
m = BASE + '/client/src/systems/mpnet.ts'
t = io.open(m, encoding='utf-8').read()
if 'replayId' not in t:
    t = t.replace("srvEnemies = false; srvCombat = false;",
                  "srvEnemies = false; srvCombat = false; replayId: string | null = null;", 1)
    t = t.replace("this.srvEnemies = !!m.srvEnemies; this.srvCombat = !!m.srvEnemies;",
                  "this.srvEnemies = !!m.srvEnemies; this.srvCombat = !!m.srvEnemies; this.replayId = m.replayId || null;", 1)
    io.open(m, 'w', encoding='utf-8', newline='').write(t)
    print('mpnet patched')
else:
    print('mpnet already')

# --- game.ts ---
g = BASE + '/client/src/game.ts'
u = io.open(g, encoding='utf-8').read()
anchor = "    this.serverCombat = this.serverEnemies;\n    if (this.mp) this.mp.selfState = null;"
if "this.replayId = (this.mp && this.mp.replayId)" not in u:
    if u.count(anchor) != 1: print('GAME FAIL', u.count(anchor)); sys.exit(1)
    u = u.replace(anchor, anchor + "\n    this.replayId = (this.mp && this.mp.replayId) ? this.mp.replayId : null;", 1)
    io.open(g, 'w', encoding='utf-8', newline='').write(u)
    print('game patched')
else:
    print('game already')
print('DONE')

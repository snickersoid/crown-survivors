# -*- coding: utf-8 -*-
# Fix: cstats must reach server AT match start (esim exists) so player has combat+full HP.
# Also server spawn-grace: no contact/zone damage during client countdown.
import io, sys
BASE = '/root/projects/crownville/survivors'

def patch(path, edits, marker):
    s = io.open(path, encoding='utf-8').read()
    if marker in s:
        print(path, 'already'); return
    for old, new in edits:
        c = s.count(old)
        if c != 1:
            print('FAIL', path, 'count=', c, '| anchor:', old[:50]); sys.exit(1)
        s = s.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(s)
    print(path, 'patched')

# ---- client ----
patch(BASE + '/client/src/game.ts', [
    ("    this.serverCombat = this.serverEnemies;\n    if (this.mp) this.mp.selfState = null;",
     "    this.serverCombat = this.serverEnemies;\n    if (this.mp) this.mp.selfState = null;\n    if (this.serverCombat) this.sendCombatStats(); // cstats-at-start: сервер знает бой/maxHp сразу (esim уже создан)"),
    ("this.spawnMapCoins(); this.applyLoadoutSkills(); });",
     "this.spawnMapCoins(); this.applyLoadoutSkills(); if (this.serverCombat) this.sendCombatStats(); });"),
], 'cstats-at-start')

# ---- server ----
patch(BASE + '/mp-server/enemy-sim.mjs', [
    ("const CRIT_MUL = 2.2;              // множитель крита (памятка боя)",
     "const CRIT_MUL = 2.2;              // множитель крита (памятка боя)\nconst GRACE_MS = 5000;             // спавн-грейс: пока идёт отсчёт — враги копятся, но НЕ бьют игроков"),
    ("  // ── контактный урон врагов по игрокам (серверный HP + инвулн) ──\n  for (const e of s.enemies.values()) {",
     "  // ── контактный урон врагов по игрокам (серверный HP + инвулн) ──\n  const inGrace = (nowMs - s.startMs) < GRACE_MS;\n  for (const e of s.enemies.values()) {"),
    ("    if (tgt && best <= CONTACT_R * CONTACT_R && nowMs >= (tgt.invulnUntil || 0)) {",
     "    if (!inGrace && tgt && best <= CONTACT_R * CONTACT_R && nowMs >= (tgt.invulnUntil || 0)) {"),
    ("    const d = Math.hypot(p.x, p.z);\n    if (d > zr) p.hp = Math.max(0, (p.hp || 0) - ZONE_DPS * dt);",
     "    const d = Math.hypot(p.x, p.z);\n    if (!inGrace && d > zr) p.hp = Math.max(0, (p.hp || 0) - ZONE_DPS * dt);"),
], 'GRACE_MS')

print('DONE')

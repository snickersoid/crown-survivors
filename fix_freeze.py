# -*- coding: utf-8 -*-
# Fix frozen server enemies: move via proven moveTowards path (real speed toward server target),
# drop fragile manual interpolation. + temp server log of cstats receipt for live diagnosis.
import io, sys
BASE = '/root/projects/crownville/survivors'

def patch(path, edits, marker):
    s = io.open(path, encoding='utf-8').read()
    if marker in s:
        print(path, 'already'); return
    for old, new in edits:
        c = s.count(old)
        if c != 1:
            print('FAIL', path, 'count=', c, '| anchor:', repr(old[:60])); sys.exit(1)
        s = s.replace(old, new, 1)
    io.open(path, 'w', encoding='utf-8', newline='').write(s)
    print(path, 'patched')

# 1) spawner: real speed so moveTowards actually moves server enemies toward server target
patch(BASE + '/client/src/systems/spawner.ts', [
    ("      hpMultiplier: 1e9, speedMultiplier: 0, model, modelScale,",
     "      hpMultiplier: 1e9, speedMultiplier: 6, model, modelScale,"),
], 'speedMultiplier: 6')

# 2) game.ts: robust server-enemy branch (moveTowards toward server target + terrain seat, no manual lerp)
OLD = (
"        if (this.serverEnemies && (e as unknown as { eid?: number }).eid !== undefined) {\n"
"          const kk = Math.min(1, gdt * 12);\n"
"          const ee = e as unknown as { srvTX?: number; srvTZ?: number };\n"
"          const stx = ee.srvTX ?? cur.x; const stz = ee.srvTZ ?? cur.z;\n"
"          e.moveTowards(gdt, new pc.Vec3(stx, 0, stz)); // grow-in серверного врага + анимация ходьбы + разворот к цели (speed 0 => без реального шага)\n"
"          const snx = cur.x + (stx - cur.x) * kk; const snz = cur.z + (stz - cur.z) * kk;\n"
"          e.entity.setPosition(snx, this.terrain.heightAt(snx, snz), snz);\n"
"          e.updateVisual(this.now);\n"
"          const sddx = snx - heroPos.x; const sddz = snz - heroPos.z;\n"
"          if (sddx * sddx + sddz * sddz < hitR2) { e.startAttack(); if (!this.serverCombat) { this.lastHitBy = { kind: 'bot', at: this.now }; if (this.player.takeDamage(e.damage, this.now)) this.sfx.hit(); } }\n"
"          continue;\n"
"        }")
NEW = (
"        if (this.serverEnemies && (e as unknown as { eid?: number }).eid !== undefined) {\n"
"          const ee = e as unknown as { srvTX?: number; srvTZ?: number };\n"
"          const tx = ee.srvTX ?? cur.x; const tz = ee.srvTZ ?? cur.z;\n"
"          e.moveTowards(gdt, new pc.Vec3(tx, 0, tz)); // движение к серверной позиции + grow-in + анимация + разворот (проверенный путь)\n"
"          const ep = e.entity.getPosition();\n"
"          e.entity.setPosition(ep.x, this.terrain.heightAt(ep.x, ep.z), ep.z); // посадить на рельеф\n"
"          e.updateVisual(this.now);\n"
"          const sddx = ep.x - heroPos.x; const sddz = ep.z - heroPos.z;\n"
"          if (sddx * sddx + sddz * sddz < hitR2) { e.startAttack(); if (!this.serverCombat) { this.lastHitBy = { kind: 'bot', at: this.now }; if (this.player.takeDamage(e.damage, this.now)) this.sfx.hit(); } }\n"
"          continue;\n"
"        }")
patch(BASE + '/client/src/game.ts', [(OLD, NEW)], 'проверенный путь')

# 3) server.mjs: temp log when cstats received (diagnose live client)
patch(BASE + '/mp-server/server.mjs', [
    ("    if (m.t === 'cstats') { if (room.srvCombat && room.esim) { try { setPlayerCombat(room, self, m); } catch (e) { /* */ } } return; }",
     "    if (m.t === 'cstats') { if (room.srvCombat && room.esim) { try { setPlayerCombat(room, self, m); console.log('[cstats] pid=' + self.pid + ' dmg=' + m.damage + ' maxHp=' + m.maxHp); } catch (e) { /* */ } } return; }"),
], '[cstats] pid=')

print('DONE')

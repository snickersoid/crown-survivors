# -*- coding: utf-8 -*-
# Phase 4: spectate renders server-authoritative enemies (interpolate srvEnemyMap), not local sim.
import io, sys
F = '/root/projects/crownville/survivors/client/src/game.ts'
s = io.open(F, encoding='utf-8').read()
if 'spectate: серверные враги' in s:
    print('already p4'); sys.exit(0)

OLD = (
"    for (const e of this.enemies) {\n"
"      if (!e.alive) continue;\n"
"      const cur = e.entity.getPosition();\n"
"      let tgtX = tp.x, tgtZ = tp.z;\n"
"      if (this.mode === 1 && this.br) { const nt = this.br.nearestTarget(cur.x, cur.z, focus); tgtX = nt.x; tgtZ = nt.z; }\n"
"      e.moveTowards(dt, new pc.Vec3(tgtX, 0, tgtZ));\n"
"      const ep0 = e.entity.getPosition(); e.entity.setPosition(ep0.x, this.terrain.heightAt(ep0.x, ep0.z), ep0.z); e.updateVisual(this.now);\n"
"    }\n"
"    this.collectDeadEnemies(); this.updateDying(dt);\n"
"    if (this.mode !== 3 && this.matchMobs) this.spawner.update(dt, focus, this.enemies);\n"
"    if (this.mode === 1) this.br?.updateBotsOnly(dt, this.zone);"
)

NEW = (
"    if (this.serverEnemies) {\n"
"      // spectate: серверные враги — только интерполяция к серверным координатам (без локальной симуляции)\n"
"      for (const [, e] of this.srvEnemyMap) {\n"
"        if (!e.alive) continue;\n"
"        const cur = e.entity.getPosition();\n"
"        const ee = e as unknown as { srvTX?: number; srvTZ?: number };\n"
"        const kk = Math.min(1, dt * 12);\n"
"        const snx = cur.x + ((ee.srvTX ?? cur.x) - cur.x) * kk;\n"
"        const snz = cur.z + ((ee.srvTZ ?? cur.z) - cur.z) * kk;\n"
"        e.entity.setPosition(snx, this.terrain.heightAt(snx, snz), snz);\n"
"        e.updateVisual(this.now);\n"
"      }\n"
"      this.collectDeadEnemies(); this.updateDying(dt);\n"
"    } else {\n"
"      for (const e of this.enemies) {\n"
"        if (!e.alive) continue;\n"
"        const cur = e.entity.getPosition();\n"
"        let tgtX = tp.x, tgtZ = tp.z;\n"
"        if (this.mode === 1 && this.br) { const nt = this.br.nearestTarget(cur.x, cur.z, focus); tgtX = nt.x; tgtZ = nt.z; }\n"
"        e.moveTowards(dt, new pc.Vec3(tgtX, 0, tgtZ));\n"
"        const ep0 = e.entity.getPosition(); e.entity.setPosition(ep0.x, this.terrain.heightAt(ep0.x, ep0.z), ep0.z); e.updateVisual(this.now);\n"
"      }\n"
"      this.collectDeadEnemies(); this.updateDying(dt);\n"
"      if (this.mode !== 3 && this.matchMobs) this.spawner.update(dt, focus, this.enemies);\n"
"      if (this.mode === 1) this.br?.updateBotsOnly(dt, this.zone);\n"
"    }"
)

c = s.count(OLD)
if c != 1:
    print('anchor count', c); sys.exit(1)
s = s.replace(OLD, NEW, 1)
io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('game.ts p4 spectate patched')

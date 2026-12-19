# -*- coding: utf-8 -*-
# Bots client fixes: face by movement (not backward), nameplates, attack animation near mobs.
import io, sys
F = '/root/projects/crownville/survivors/client/src/game.ts'
s = io.open(F, encoding='utf-8').read()
def rep(old, new, tag):
    global s
    if s.count(old) != 1: print('FAIL', tag, s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

# 1) makeBotActor: capture attack animation
rep("        a.idleAnim = inst.animations.find((n) => /idle|survey|stand/i.test(n)) ?? a.moveAnim;\n        if (a.moveAnim) inst.animator.play(a.moveAnim);",
    "        a.idleAnim = inst.animations.find((n) => /idle|survey|stand/i.test(n)) ?? a.moveAnim;\n"
    "        (a as unknown as { atkAnim?: string }).atkAnim = inst.animations.find((n) => /attack|melee|slash|swing|shoot|cast|fire|bow|punch/i.test(n));\n"
    "        if (a.moveAnim) inst.animator.play(a.moveAnim);",
    'bot atkAnim capture')

# 2) updateServerBots: face by movement + attack anim near mob
rep(
"  private updateServerBots(dt: number): void {\n"
"    const k = 1 - Math.exp(-dt / 0.06);\n"
"    for (const [, a] of this.serverBots) {\n"
"      const cur = a.holder.getPosition(); const px = cur.x, pz = cur.z;\n"
"      const nx = px + (a.srvX - px) * k, nz = pz + (a.srvZ - pz) * k;\n"
"      a.holder.setPosition(nx, this.terrain.heightAt(nx, nz), nz);\n"
"      a.holder.setEulerAngles(0, a.yaw, 0);\n"
"      if (a.animator) { const moving = Math.hypot(nx - a.lastX, nz - a.lastZ) > 0.01; const want = moving ? a.moveAnim : a.idleAnim; if (want && want !== a.cur) { try { a.animator.play(want); } catch { /* */ } a.cur = want; } a.animator.update(dt); }\n"
"      a.lastX = nx; a.lastZ = nz;\n"
"    }\n"
"  }",
"  private updateServerBots(dt: number): void {\n"
"    const k = 1 - Math.exp(-dt / 0.06);\n"
"    for (const [, a] of this.serverBots) {\n"
"      const cur = a.holder.getPosition(); const px = cur.x, pz = cur.z;\n"
"      const nx = px + (a.srvX - px) * k, nz = pz + (a.srvZ - pz) * k;\n"
"      a.holder.setPosition(nx, this.terrain.heightAt(nx, nz), nz);\n"
"      const ddx = nx - a.lastX, ddz = nz - a.lastZ; const moving = Math.hypot(ddx, ddz) > 0.006;\n"
"      if (moving) a.holder.setEulerAngles(0, Math.atan2(ddx, ddz) * 57.2958, 0); // лицом по направлению движения\n"
"      let nearMob = false;\n"
"      for (const [, e] of this.srvEnemyMap) { if (!e.alive) continue; const ep = e.entity.getPosition(); const q = (ep.x - nx) * (ep.x - nx) + (ep.z - nz) * (ep.z - nz); if (q < 9) { nearMob = true; break; } }\n"
"      if (a.animator) { const atk = (a as unknown as { atkAnim?: string }).atkAnim; const want = (nearMob && atk) ? atk : (moving ? a.moveAnim : a.idleAnim); if (want && want !== a.cur) { try { a.animator.play(want); } catch { /* */ } a.cur = want; } a.animator.update(dt); }\n"
"      a.lastX = nx; a.lastZ = nz;\n"
"    }\n"
"  }",
'updateServerBots facing+atk')

# 3) nameplates: include server bots
rep("        this.plates.update([\n          ...this.br.plateData(),\n          ...remotePlates,",
    "        const botPlates = this.serverEnemies ? [...this.serverBots.values()].map((a) => ({ entity: a.holder, name: a.name, hp: a.hp, maxHp: 300, real: false })) : [];\n"
    "        this.plates.update([\n          ...this.br.plateData(),\n          ...botPlates,\n          ...remotePlates,",
    'bot nameplates')

io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('client bot fixes OK')

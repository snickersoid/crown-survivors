# -*- coding: utf-8 -*-
# Client Phase 2: server owns combat/HP/kills. Send cstats; render server-owned self HP/kills/death.
import io, sys
ROOT = '/root/projects/crownville/survivors/client/src'
def rd(p):
    with io.open(p,'r',encoding='utf-8') as f: return f.read()
def wr(p,s):
    with io.open(p,'w',encoding='utf-8',newline='') as f: f.write(s)
def rep(s, old, new, tag):
    if old not in s: print('MISS: '+tag); sys.exit(1)
    if s.count(old) != 1: print('AMBIG('+str(s.count(old))+'): '+tag); sys.exit(1)
    return s.replace(old, new, 1)

# ================= mpnet.ts =================
mp = rd(ROOT+'/systems/mpnet.ts')
if 'sendCstats' in mp:
    print('mpnet already p2 patched'); sys.exit(0)

# srvCombat + selfState fields (after srvEnemies = false;)
mp = rep(mp,
  "matchSeed = 0; srvEnemies = false;",
  "matchSeed = 0; srvEnemies = false; srvCombat = false;\n  selfState: (RemoteState & { kills?: number }) | null = null;   // серверная правда о себе (авторитетный MP)",
  'mpnet fields')

# start: set srvCombat
mp = rep(mp,
  "this.matchSeed = Number(m.seed) || 0; this.srvEnemies = !!m.srvEnemies;",
  "this.matchSeed = Number(m.seed) || 0; this.srvEnemies = !!m.srvEnemies; this.srvCombat = !!m.srvEnemies;",
  'mpnet start srvCombat')

# states: capture self row
mp = rep(mp,
  "      for (const p of m.players || []) {\n        if (p.pid === this.self) continue;",
  "      for (const p of m.players || []) {\n        if (p.pid === this.self) { this.selfState = { x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive, kills: p.kills }; continue; }",
  'mpnet states self')

# sendCstats method (before sendDamage)
mp = rep(mp,
  "  sendDamage(pid: number, dmg: number): void { this.sendRaw({ t: 'damage', target: pid, dmg }); }",
  "  sendCstats(s: { damage: number; interval: number; range: number; coneHalf: number; crit: number; maxHp: number }): void { this.sendRaw({ t: 'cstats', ...s }); }\n\n  sendDamage(pid: number, dmg: number): void { this.sendRaw({ t: 'damage', target: pid, dmg }); }",
  'mpnet sendCstats')
wr(ROOT+'/systems/mpnet.ts', mp)
print('mpnet.ts p2 patched')

# ================= game.ts =================
g = rd(ROOT+'/game.ts')
if 'sendCombatStats' in g:
    print('game already p2 patched'); sys.exit(0)

# field serverCombat
g = rep(g, "  private serverEnemies = false;",
  "  private serverEnemies = false;\n  private serverCombat = false;", 'game serverCombat field')

# beginMatch: set serverCombat + clear selfState
g = rep(g, "    this.serverEnemies = !!(this.mp && this.mp.srvEnemies);",
  "    this.serverEnemies = !!(this.mp && this.mp.srvEnemies);\n    this.serverCombat = this.serverEnemies;\n    if (this.mp) this.mp.selfState = null;",
  'game serverCombat set')

# sendCombatStats method (before applyHeroCombat)
g = rep(g, "  private applyHeroCombat(hero: HeroDef): void {",
  "  /** Отправить серверу боевую стату (авторитетный MP): урон/интервал/радиус/конус/крит/maxHp. */\n"
  "  private sendCombatStats(): void {\n"
  "    if (!this.mp || !this.combat || !this.player) return;\n"
  "    try {\n"
  "      this.mp.sendCstats({\n"
  "        damage: this.combat.damage, interval: this.combat.interval, range: this.combat.range,\n"
  "        coneHalf: this.combat.coneHalfAngle, crit: this.combat.critChance, maxHp: this.player.maxHp,\n"
  "      });\n"
  "    } catch { /* */ }\n"
  "  }\n\n"
  "  private applyHeroCombat(hero: HeroDef): void {",
  'game sendCombatStats method')

# call at end of applyHeroCombat
g = rep(g, "    this.heroRt.splashFrac = hero.splash?.frac ?? 0;",
  "    this.heroRt.splashFrac = hero.splash?.frac ?? 0;\n    this.sendCombatStats();",
  'game applyHeroCombat call')

# call after upgrade apply
g = rep(g, "      upg.apply({ player: this.player, combat: this.combat, progression: this.progression, stats: this.stats, hero: this.heroRt });",
  "      upg.apply({ player: this.player, combat: this.combat, progression: this.progression, stats: this.stats, hero: this.heroRt });\n      this.sendCombatStats();",
  'game upgrade call')

# apply server self-state each tick (after syncRemotes in main loop, 6-space indent)
g = rep(g,
  "      this.syncRemotes(dt);\n      if (this.mode === 1 && this.br) this.br.setHumanSlots(this.remotes.size);",
  "      this.syncRemotes(dt);\n"
  "      if (this.serverCombat && this.mp?.selfState) { const ss = this.mp.selfState; this.player.hp = Math.max(0, ss.alive ? ss.hp : 0); if (typeof ss.kills === 'number') this.kills = ss.kills; }\n"
  "      if (this.mode === 1 && this.br) this.br.setHumanSlots(this.remotes.size);",
  'game self-state apply')

# server-enemy branch: no local contact damage under serverCombat
g = rep(g,
  "          if (sddx * sddx + sddz * sddz < hitR2) { e.startAttack(); this.lastHitBy = { kind: 'bot', at: this.now }; if (this.player.takeDamage(e.damage, this.now)) this.sfx.hit(); }",
  "          if (sddx * sddx + sddz * sddz < hitR2) { e.startAttack(); if (!this.serverCombat) { this.lastHitBy = { kind: 'bot', at: this.now }; if (this.player.takeDamage(e.damage, this.now)) this.sfx.hit(); } }",
  'game contact gate')

# onDamage: no local hp apply under serverCombat (server owns), keep FX
g = rep(g,
  "      this.mp.onDamage = (dmg, from) => { try { this.lastHitBy = { kind: 'player', pid: from, at: this.now }; this.player.takeDamage(dmg, this.now); this.sfx.hit(); this.fx.hitSparks(this.player.entity.getPosition(), new pc.Color(1, 0.5, 0.4)); } catch (e) { /* */ } };",
  "      this.mp.onDamage = (dmg, from) => { try { this.lastHitBy = { kind: 'player', pid: from, at: this.now }; if (!this.serverCombat) this.player.takeDamage(dmg, this.now); this.sfx.hit(); this.fx.hitSparks(this.player.entity.getPosition(), new pc.Color(1, 0.5, 0.4)); } catch (e) { /* */ } };",
  'game onDamage gate')

# collectDeadEnemies: don't count kills locally under serverCombat (server authoritative)
g = rep(g, "        this.kills++;",
  "        if (!this.serverCombat) this.kills++;", 'game kills gate')

# sendEhit override -> no-op under serverCombat (server owns enemy damage)
g = rep(g,
  "        e.takeDamage = (dmg: number) => { try { this.mp?.sendEhit(eid, dmg); } catch { /* */ } };",
  "        e.takeDamage = (_dmg: number) => { /* сервер владеет уроном по врагу (авторитетный MP) */ };",
  'game ehit noop')

wr(ROOT+'/game.ts', g)
print('game.ts p2 patched')
print('ALL OK')

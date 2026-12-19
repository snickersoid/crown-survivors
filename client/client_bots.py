# -*- coding: utf-8 -*-
# Client: render server-authoritative bots (shared), disable local br bots under serverEnemies,
# drive alive-counter + win/death from the server.
import io, sys
BASE = '/root/projects/crownville/survivors/client/src'

# --- battle-royale.ts: clearAllBots ---
b = BASE + '/systems/battle-royale.ts'
s = io.open(b, encoding='utf-8').read()
if 'clearAllBots' not in s:
    anc = "  /** Спектейт: двигаем ботов без проверки победы (матч для наблюдателя уже завершён). */"
    if s.count(anc) != 1: print('BR anchor', s.count(anc)); sys.exit(1)
    s = s.replace(anc,
        "  /** Убрать всех локальных ботов (когда боты приходят с сервера — синхронный онлайн). */\n"
        "  clearAllBots(): void {\n"
        "    for (const bt of this.bots) { try { bt.destroy(); } catch { /* */ } }\n"
        "    this.bots = [];\n"
        "    this.onAliveChange?.(this.aliveCount());\n"
        "  }\n\n" + anc, 1)
    io.open(b, 'w', encoding='utf-8', newline='').write(s)
    print('br clearAllBots added')
else:
    print('br already')

# --- mpnet.ts: onBots ---
m = BASE + '/systems/mpnet.ts'
t = io.open(m, encoding='utf-8').read()
if 'onBots' not in t:
    t = t.replace("  onEdead?: (m: any) => void;       // смерть серверного врага",
                  "  onEdead?: (m: any) => void;       // смерть серверного врага\n  onBots?: (b: any[]) => void;      // серверные боты (общие для всех)", 1)
    t = t.replace("    } else if (m.t === 'edead') {\n      this.onEdead?.(m);",
                  "    } else if (m.t === 'edead') {\n      this.onEdead?.(m);\n    } else if (m.t === 'bots') {\n      this.onBots?.(Array.isArray(m.b) ? m.b : []);", 1)
    io.open(m, 'w', encoding='utf-8', newline='').write(t)
    print('mpnet onBots added')
else:
    print('mpnet already')

# --- game.ts ---
g = BASE + '/game.ts'
u = io.open(g, encoding='utf-8').read()
def rep(old, new, tag):
    global u
    if u.count(old) != 1: print('GAME FAIL', tag, u.count(old)); sys.exit(1)
    u = u.replace(old, new, 1)

if 'private serverBots' in u:
    print('game bots already'); sys.exit(0)

# fields + methods before onMatchNetEnd
rep("  private replayId: string | null = null;",
    "  private serverBots = new Map<number, { holder: pc.Entity; animator: Animator | null; name: string; moveAnim?: string; idleAnim?: string; cur?: string; lastX: number; lastZ: number; srvX: number; srvZ: number; yaw: number; hp: number; alive: boolean }>();\n"
    "  private serverBotAlive = 0;\n"
    "\n"
    "  private makeBotActor(bid: number, x: number, z: number, heroCode: number, name: string): { holder: pc.Entity; animator: Animator | null; name: string; moveAnim?: string; idleAnim?: string; cur?: string; lastX: number; lastZ: number; srvX: number; srvZ: number; yaw: number; hp: number; alive: boolean } {\n"
    "    const heroId = ['knight', 'paladin', 'archer', 'mage'][heroCode | 0] || 'knight';\n"
    "    const hero = heroById(heroId);\n"
    "    const holder = new pc.Entity('sbot-' + bid); holder.setPosition(x, this.terrain.heightAt(x, z), z); this.app.root.addChild(holder);\n"
    "    const a: { holder: pc.Entity; animator: Animator | null; name: string; moveAnim?: string; idleAnim?: string; cur?: string; lastX: number; lastZ: number; srvX: number; srvZ: number; yaw: number; hp: number; alive: boolean } = { holder, animator: null, name, lastX: x, lastZ: z, srvX: x, srvZ: z, yaw: 0, hp: 300, alive: true };\n"
    "    try {\n"
    "      let inst = this.models.has(hero.model) ? this.models.instantiate(hero.model, hero.animSrc) : null;\n"
    "      if (!inst) inst = this.models.instantiate('player');\n"
    "      if (inst) { const mdl = inst.entity; mdl.setLocalScale(hero.scale, hero.scale, hero.scale); holder.addChild(mdl);\n"
    "        a.animator = inst.animator;\n"
    "        a.moveAnim = inst.animations.find((n) => /walk|run|move/i.test(n)) ?? inst.animations[0];\n"
    "        a.idleAnim = inst.animations.find((n) => /idle|survey|stand/i.test(n)) ?? a.moveAnim;\n"
    "        if (a.moveAnim) inst.animator.play(a.moveAnim);\n"
    "      }\n"
    "    } catch { /* */ }\n"
    "    this.serverBots.set(bid, a); return a;\n"
    "  }\n"
    "\n"
    "  private applyServerBots(list: unknown[]): void {\n"
    "    if (!this.serverEnemies || !Array.isArray(list)) return;\n"
    "    const hp = this.player.entity.getPosition();\n"
    "    const R2 = 55 * 55, D2 = 70 * 70;\n"
    "    const seen = new Set<number>();\n"
    "    let alive = 0;\n"
    "    for (const row of list as (number | string)[][]) {\n"
    "      const bid = row[0] as number; const x = row[1] as number; const z = row[2] as number; const yaw = row[3] as number; const bhp = row[4] as number; const al = row[5] as number; const hero = row[6] as number; const name = String(row[7] ?? 'Bot');\n"
    "      if (!al) continue; alive++; seen.add(bid);\n"
    "      const d2 = (x - hp.x) * (x - hp.x) + (z - hp.z) * (z - hp.z);\n"
    "      let a = this.serverBots.get(bid);\n"
    "      if (!a) { if (d2 > R2) continue; a = this.makeBotActor(bid, x, z, hero, name); }\n"
    "      else if (d2 > D2) { try { a.holder.destroy(); } catch { /* */ } this.serverBots.delete(bid); continue; }\n"
    "      a.srvX = x; a.srvZ = z; a.yaw = yaw; a.hp = bhp;\n"
    "    }\n"
    "    for (const [bid, a] of this.serverBots) if (!seen.has(bid)) { try { a.holder.destroy(); } catch { /* */ } this.serverBots.delete(bid); }\n"
    "    this.serverBotAlive = alive;\n"
    "    let realAlive = this.player.isAlive() ? 1 : 0;\n"
    "    for (const [, r] of this.remotes) if (r.hp > 0) realAlive++;\n"
    "    this.updateAlive(alive + realAlive);\n"
    "  }\n"
    "\n"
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
    "  }\n"
    "\n"
    "  private clearServerBots(): void {\n"
    "    for (const [, a] of this.serverBots) { try { a.holder.destroy(); } catch { /* */ } }\n"
    "    this.serverBots.clear(); this.serverBotAlive = 0;\n"
    "  }\n"
    "\n"
    "  private replayId: string | null = null;", 'game bot methods')

# wire onBots
rep("      this.mp.onEdead = (m) => this.serverEnemyDeath(m);",
    "      this.mp.onEdead = (m) => this.serverEnemyDeath(m);\n      this.mp.onBots = (list) => this.applyServerBots(list);", 'wire onBots')

# beginMatch: clear local br bots + old server bots under serverEnemies
rep("    this.replayId = (this.mp && this.mp.replayId) ? this.mp.replayId : null;",
    "    this.replayId = (this.mp && this.mp.replayId) ? this.mp.replayId : null;\n    if (this.serverEnemies) { if (this.br) this.br.clearAllBots(); this.clearServerBots(); }", 'beginMatch clear bots')

# gate br.update under serverEnemies + drive server bots
rep("      if (this.mode === 1) this.br?.update(dt, this.zone);",
    "      if (this.mode === 1 && !this.serverEnemies) this.br?.update(dt, this.zone);\n      if (this.serverEnemies) this.updateServerBots(gdt);", 'gate br.update')

# win from server: onMatchNetEnd triggers win if alive under serverEnemies
rep("    const rw = document.getElementById('result-reward');\n    if (rw && typeof m.win === 'number') rw.textContent = '+' + m.win;\n  }",
    "    const rw = document.getElementById('result-reward');\n    if (rw && typeof m.win === 'number') rw.textContent = '+' + m.win;\n"
    "    if (this.serverEnemies && this.state === 'playing' && this.player.isAlive()) { this.onMatchEnd({ won: true, placement: 1, total: (this.serverBotAlive + 1), kills: this.kills, survivedSec: Math.floor(this.now), reward: this.kills * 15 + 120 }); }\n  }", 'win from server')

# death placement under serverEnemies (br has no bots -> compute from server alive)
rep("    const res = (this.mode === 1 && this.br) ? this.br.youDied(this.now) : this.buildResult(false);",
    "    const res = (this.mode === 1 && this.serverEnemies)\n"
    "      ? { won: false, placement: this.serverBotAlive + 1, total: this.serverBotAlive + 1, kills: this.kills, survivedSec: Math.floor(this.now), reward: this.kills * 15 }\n"
    "      : (this.mode === 1 && this.br) ? this.br.youDied(this.now) : this.buildResult(false);", 'death placement')

io.open(g, 'w', encoding='utf-8', newline='').write(u)
print('game bots wired OK')

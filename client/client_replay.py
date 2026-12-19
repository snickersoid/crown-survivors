# -*- coding: utf-8 -*-
# Client replay player: fetch recorded match, play back players+mobs, follow/switch players, timeline.
import io, sys
F = '/root/projects/crownville/survivors/client/src/game.ts'
s = io.open(F, encoding='utf-8').read()
def rep(old, new, tag):
    global s
    if s.count(old) != 1:
        print('FAIL', tag, 'count=', s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

if 'private startReplay' in s:
    print('already replay-patched'); sys.exit(0)

# 1) GameState + 'replay'
rep("type GameState = 'menu' | 'lobby' | 'countdown' | 'playing' | 'levelup' | 'gameover' | 'spectate';",
    "type GameState = 'menu' | 'lobby' | 'countdown' | 'playing' | 'levelup' | 'gameover' | 'spectate' | 'replay';",
    'GameState')

# 2) 60fps in replay
rep("    return (this.state === 'playing' || this.state === 'spectate') ? (1000 / 60) : (1000 / 30);",
    "    return (this.state === 'playing' || this.state === 'spectate' || this.state === 'replay') ? (1000 / 60) : (1000 / 30);",
    'framerate')

# 3) dispatch updateReplay
rep("    if (this.state === 'spectate') this.updateSpectate(dt);",
    "    if (this.state === 'spectate') this.updateSpectate(dt);\n    if (this.state === 'replay') this.updateReplay(dt);",
    'dispatch')

# 4) fields + methods (inserted before onMatchNetEnd)
rep("  private onMatchNetEnd(m: { win?: number; coins?: number }): void {",
    "  // ── ПОВТОР БОЯ (реплей по серверной записи) ──\n"
    "  private replayId: string | null = null;\n"
    "  private replay: { frames: { t: number; p: number[][]; e: number[][] }[]; roster: { pid: number; name: string; hero: string }[] } | null = null;\n"
    "  private replayT = 0; private replayDur = 0; private replayIdx = 0;\n"
    "  private replayPlaying = true; private replaySpeed = 1; private replayFollow = 0; private replaySeeking = false;\n"
    "  private replayActors = new Map<number, { holder: pc.Entity; animator: Animator | null; name: string; moveAnim?: string; idleAnim?: string; cur?: string; lastX: number; lastZ: number }>();\n"
    "  private replayMobs = new Map<number, Enemy>();\n"
    "\n"
    "  private async startReplay(): Promise<void> {\n"
    "    if (!this.replayId) return;\n"
    "    const base = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '/mp/';\n"
    "    let data: typeof this.replay = null;\n"
    "    try { const r = await fetch(base + 'replay/' + encodeURIComponent(this.replayId)); data = await r.json(); } catch { return; }\n"
    "    if (!data || !Array.isArray(data.frames) || !data.frames.length) return;\n"
    "    this.replay = data;\n"
    "    this.replayDur = data.frames[data.frames.length - 1].t || 1;\n"
    "    this.replayT = 0; this.replayIdx = 0; this.replayPlaying = true; this.replaySpeed = 1; this.replayFollow = 0;\n"
    "    document.getElementById('result')?.classList.remove('visible');\n"
    "    document.getElementById('gameover')?.classList.remove('visible');\n"
    "    // очистить боевую сцену\n"
    "    for (const e of this.enemies) { try { e.entity.destroy(); } catch { /* */ } } this.enemies.length = 0;\n"
    "    for (const [, se] of this.srvEnemyMap) { try { se.entity.destroy(); } catch { /* */ } } this.srvEnemyMap.clear();\n"
    "    for (const [, r] of this.remotes) { try { r.holder.destroy(); } catch { /* */ } } this.remotes.clear();\n"
    "    try { this.player.entity.enabled = false; } catch { /* */ }\n"
    "    this.state = 'replay';\n"
    "    this.buildReplayUI();\n"
    "  }\n"
    "\n"
    "  private makeReplayActor(pid: number, x: number, z: number): { holder: pc.Entity; animator: Animator | null; name: string; moveAnim?: string; idleAnim?: string; cur?: string; lastX: number; lastZ: number } {\n"
    "    const meta = this.replay?.roster.find((r) => r.pid === pid);\n"
    "    const holder = new pc.Entity('replay-' + pid); holder.setPosition(x, this.terrain.heightAt(x, z), z); this.app.root.addChild(holder);\n"
    "    const ra: { holder: pc.Entity; animator: Animator | null; name: string; moveAnim?: string; idleAnim?: string; cur?: string; lastX: number; lastZ: number } = { holder, animator: null, name: meta?.name || ('P' + pid), lastX: x, lastZ: z };\n"
    "    try {\n"
    "      const hero = heroById(meta?.hero ?? null);\n"
    "      let inst = this.models.has(hero.model) ? this.models.instantiate(hero.model, hero.animSrc) : null;\n"
    "      if (!inst) inst = this.models.instantiate('player');\n"
    "      if (inst) { const mdl = inst.entity; mdl.setLocalScale(hero.scale, hero.scale, hero.scale); holder.addChild(mdl);\n"
    "        ra.animator = inst.animator;\n"
    "        ra.moveAnim = inst.animations.find((n) => /walk|run|move/i.test(n)) ?? inst.animations[0];\n"
    "        ra.idleAnim = inst.animations.find((n) => /idle|survey|stand/i.test(n)) ?? ra.moveAnim;\n"
    "        if (ra.moveAnim) inst.animator.play(ra.moveAnim);\n"
    "      }\n"
    "    } catch { /* */ }\n"
    "    this.replayActors.set(pid, ra); return ra;\n"
    "  }\n"
    "\n"
    "  private updateReplay(dt: number): void {\n"
    "    if (!this.replay) return;\n"
    "    this.now += dt;\n"
    "    const frames = this.replay.frames;\n"
    "    if (this.replayPlaying) { this.replayT += dt * 1000 * this.replaySpeed; if (this.replayT >= this.replayDur) { this.replayT = this.replayDur; this.replayPlaying = false; const pb = document.getElementById('replay-play'); if (pb) pb.textContent = '↻'; } }\n"
    "    let i = this.replayIdx; if (i >= frames.length) i = frames.length - 1; if (i < 0) i = 0;\n"
    "    while (i > 0 && frames[i]!.t > this.replayT) i--;\n"
    "    while (i < frames.length - 1 && frames[i + 1]!.t <= this.replayT) i++;\n"
    "    this.replayIdx = i;\n"
    "    const f0 = frames[i]!; const f1 = frames[Math.min(i + 1, frames.length - 1)]!;\n"
    "    const span = Math.max(1, f1.t - f0.t); const a = Math.min(1, Math.max(0, (this.replayT - f0.t) / span));\n"
    "    const f1p = new Map<number, number[]>(); for (const q of f1.p) f1p.set(q[0]!, q);\n"
    "    const seenP = new Set<number>();\n"
    "    for (const pr of f0.p) {\n"
    "      const pid = pr[0]!; const q = f1p.get(pid) || pr; seenP.add(pid);\n"
    "      const x = pr[1]! + (q[1]! - pr[1]!) * a, z = pr[2]! + (q[2]! - pr[2]!) * a;\n"
    "      let ra = this.replayActors.get(pid); if (!ra) ra = this.makeReplayActor(pid, x, z);\n"
    "      ra.holder.setPosition(x, this.terrain.heightAt(x, z), z);\n"
    "      ra.holder.setEulerAngles(0, q[3]!, 0);\n"
    "      ra.holder.enabled = !!pr[5];\n"
    "      const moving = Math.hypot(x - ra.lastX, z - ra.lastZ) > 0.015;\n"
    "      if (ra.animator) { const want = moving ? ra.moveAnim : ra.idleAnim; if (want && want !== ra.cur) { try { ra.animator.play(want); } catch { /* */ } ra.cur = want; } ra.animator.update(dt * this.replaySpeed); }\n"
    "      ra.lastX = x; ra.lastZ = z;\n"
    "    }\n"
    "    for (const [pid, ra] of this.replayActors) if (!seenP.has(pid)) { try { ra.holder.destroy(); } catch { /* */ } this.replayActors.delete(pid); }\n"
    "    const keys = [...this.replayActors.keys()]; if (!keys.length) return;\n"
    "    if (this.replayFollow >= keys.length) this.replayFollow = 0;\n"
    "    const fp = this.replayActors.get(keys[this.replayFollow]!);\n"
    "    if (fp) { const tp = fp.holder.getPosition(); this.camera.setPosition(tp.x, tp.y + this.camHeight, tp.z + this.camDist); this.camera.lookAt(tp.x, tp.y, tp.z);\n"
    "      const nm = document.getElementById('replay-name'); if (nm) nm.textContent = fp.name;\n"
    "      this.renderReplayMobs(f0, f1, a, tp, dt);\n"
    "    }\n"
    "    this.terrain.update(this.now); this.zone.update(dt); this.zoneRing.setRadius(this.zone.getRadius());\n"
    "    this.fx.update(dt); this.water.update(dt); this.torches.update(dt);\n"
    "    const bar = document.getElementById('replay-seek') as HTMLInputElement | null;\n"
    "    if (bar && !this.replaySeeking) bar.value = String(Math.round((this.replayT / this.replayDur) * 1000));\n"
    "  }\n"
    "\n"
    "  private renderReplayMobs(f0: { e: number[][] }, f1: { e: number[][] }, a: number, fp: pc.Vec3, dt: number): void {\n"
    "    const RENDER2 = 45 * 45, DROP2 = 58 * 58;\n"
    "    const f1e = new Map<number, number[]>(); for (const q of f1.e) f1e.set(q[0]!, q);\n"
    "    const seen = new Set<number>();\n"
    "    for (const r0 of f0.e) {\n"
    "      const eid = r0[0]!; if (!r0[4]) continue; const q = f1e.get(eid) || r0;\n"
    "      const x = r0[1]! + (q[1]! - r0[1]!) * a, z = r0[2]! + (q[2]! - r0[2]!) * a;\n"
    "      const d2 = (x - fp.x) * (x - fp.x) + (z - fp.z) * (z - fp.z); seen.add(eid);\n"
    "      let e = this.replayMobs.get(eid);\n"
    "      if (!e) { if (d2 > RENDER2) continue; const type: EnemyType = r0[3] === 1 ? 'scout' : r0[3] === 2 ? 'brute' : 'regular'; e = this.spawner.spawnServerEnemy(type, new pc.Vec3(x, this.terrain.heightAt(x, z), z), !!r0[5], Number(r0[8]) || 1, Number(r0[7]) || 0); this.replayMobs.set(eid, e); }\n"
    "      else if (d2 > DROP2) { try { e.entity.destroy(); } catch { /* */ } this.replayMobs.delete(eid); continue; }\n"
    "      e.moveTowards(dt * this.replaySpeed, new pc.Vec3(x, 0, z));\n"
    "      e.entity.setPosition(x, this.terrain.heightAt(x, z), z); e.updateVisual(this.now);\n"
    "    }\n"
    "    for (const [eid, e] of this.replayMobs) if (!seen.has(eid)) { try { e.entity.destroy(); } catch { /* */ } this.replayMobs.delete(eid); }\n"
    "  }\n"
    "\n"
    "  private buildReplayUI(): void {\n"
    "    let el = document.getElementById('replay-ui');\n"
    "    if (!el) {\n"
    "      el = document.createElement('div'); el.id = 'replay-ui';\n"
    "      el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:400;display:flex;flex-direction:column;gap:6px;padding:10px 14px calc(env(safe-area-inset-bottom,10px) + 10px);background:linear-gradient(180deg,rgba(6,10,22,0),rgba(6,10,22,0.9));pointer-events:auto';\n"
    "      el.innerHTML = '<div style=\"display:flex;align-items:center;gap:10px;justify-content:center\">'\n"
    "        + '<button id=\"replay-prev\" style=\"padding:8px 12px;border-radius:10px;border:none;background:#2c3d6e;color:#fff;font-weight:800\">◀</button>'\n"
    "        + '<span id=\"replay-name\" style=\"min-width:120px;text-align:center;color:#ffd166;font-weight:800\">—</span>'\n"
    "        + '<button id=\"replay-next\" style=\"padding:8px 12px;border-radius:10px;border:none;background:#2c3d6e;color:#fff;font-weight:800\">▶</button>'\n"
    "        + '</div>'\n"
    "        + '<div style=\"display:flex;align-items:center;gap:10px\">'\n"
    "        + '<button id=\"replay-play\" style=\"padding:8px 14px;border-radius:10px;border:none;background:#3b82f6;color:#fff;font-weight:800\">⏸</button>'\n"
    "        + '<input id=\"replay-seek\" type=\"range\" min=\"0\" max=\"1000\" value=\"0\" style=\"flex:1;accent-color:#7c5cff\">'\n"
    "        + '<button id=\"replay-speed\" style=\"padding:8px 12px;border-radius:10px;border:none;background:#2c3d6e;color:#fff;font-weight:800\">1x</button>'\n"
    "        + '<button id=\"replay-exit\" style=\"padding:8px 12px;border-radius:10px;border:none;background:#b23b3b;color:#fff;font-weight:800\">Выход</button>'\n"
    "        + '</div>';\n"
    "      document.body.appendChild(el);\n"
    "      el.querySelector('#replay-prev')!.addEventListener('pointerdown', (e) => { e.preventDefault(); this.replayFollow = (this.replayFollow - 1 + this.replayActors.size) % Math.max(1, this.replayActors.size); });\n"
    "      el.querySelector('#replay-next')!.addEventListener('pointerdown', (e) => { e.preventDefault(); this.replayFollow = (this.replayFollow + 1) % Math.max(1, this.replayActors.size); });\n"
    "      el.querySelector('#replay-play')!.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.replayT >= this.replayDur) { this.replayT = 0; this.replayIdx = 0; } this.replayPlaying = !this.replayPlaying; (e.target as HTMLElement).textContent = this.replayPlaying ? '⏸' : '▶'; });\n"
    "      el.querySelector('#replay-speed')!.addEventListener('pointerdown', (e) => { e.preventDefault(); this.replaySpeed = this.replaySpeed >= 4 ? 1 : this.replaySpeed * 2; (e.target as HTMLElement).textContent = this.replaySpeed + 'x'; });\n"
    "      el.querySelector('#replay-exit')!.addEventListener('pointerdown', (e) => { e.preventDefault(); this.exitReplay(); });\n"
    "      const seek = el.querySelector('#replay-seek') as HTMLInputElement;\n"
    "      seek.addEventListener('pointerdown', () => { this.replaySeeking = true; });\n"
    "      seek.addEventListener('input', () => { this.replayT = (Number(seek.value) / 1000) * this.replayDur; this.replayIdx = 0; });\n"
    "      seek.addEventListener('pointerup', () => { this.replaySeeking = false; });\n"
    "      seek.addEventListener('change', () => { this.replaySeeking = false; });\n"
    "    }\n"
    "    el.style.display = 'flex';\n"
    "  }\n"
    "\n"
    "  private exitReplay(): void {\n"
    "    document.getElementById('replay-ui')?.style.setProperty('display', 'none');\n"
    "    for (const [, ra] of this.replayActors) { try { ra.holder.destroy(); } catch { /* */ } } this.replayActors.clear();\n"
    "    for (const [, e] of this.replayMobs) { try { e.entity.destroy(); } catch { /* */ } } this.replayMobs.clear();\n"
    "    this.replay = null;\n"
    "    try { this.player.entity.enabled = true; } catch { /* */ }\n"
    "    this.enterLobby();\n"
    "  }\n"
    "\n"
    "  private onMatchNetEnd(m: { win?: number; coins?: number; replayId?: string }): void {\n"
    "    this.replayId = m.replayId || null;\n"
    "    const rb = document.getElementById('result-replay'); if (rb) (rb as HTMLElement).style.display = this.replayId ? 'inline-flex' : 'none';\n",
    'replay methods')

# 5) wire result-replay button next to result-spectate
rep("    document.getElementById('result-spectate')?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.enterSpectate(); });",
    "    document.getElementById('result-spectate')?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.enterSpectate(); });\n"
    "    document.getElementById('result-replay')?.addEventListener('pointerdown', (e) => { e.preventDefault(); void this.startReplay(); });",
    'wire replay button')

io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('client replay wired OK')

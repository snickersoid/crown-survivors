# -*- coding: utf-8 -*-
# Client Phase-1: render server-authoritative enemies. Patches spawner.ts, mpnet.ts, game.ts.
import io, sys
ROOT = '/root/projects/crownville/survivors/client/src'
def rd(p):
    with io.open(p,'r',encoding='utf-8') as f: return f.read()
def wr(p,s):
    with io.open(p,'w',encoding='utf-8',newline='') as f: f.write(s)
def must(c,m):
    if not c: print('FAIL: '+m); sys.exit(1)

# ================= spawner.ts =================
sp = rd(ROOT+'/systems/spawner.ts')
must('spawnServerEnemy' not in sp, 'spawner already patched')
a = "  private clampInsideZone(pos: pc.Vec3): void {"
must(a in sp, 'spawner clampInsideZone anchor')
METHOD = '''  /** Создать врага по данным сервера (авторитетный MP): позиция/тип/элита/размер заданы;
   *  локальный RNG/спавн не используется, движение задаёт сервер (интерполяция в game.ts). */
  spawnServerEnemy(type: EnemyType, pos: pc.Vec3, elite: boolean, sizeVar: number, tintIndex: number): Enemy {
    const pool = TYPE_TO_SKELETON[type];
    const skelKey = pool[Math.floor(Math.random() * pool.length)]!;
    const eAnim: ModelKey[] = (skelKey.startsWith('adv') || skelKey.startsWith('skel2') || skelKey === 'necromancer') ? ['adv-move', 'adv-melee'] : ['anim-move', 'anim-melee'];
    let model = this.models?.instantiate(skelKey, eAnim) ?? null;
    let modelScale: number | undefined;
    if (model) modelScale = (SKELETON_SCALE[skelKey] ?? 0.9) * sizeVar;
    else model = this.models?.instantiate(TYPE_TO_FALLBACK[type]) ?? null;
    if (elite && modelScale) modelScale *= 1.25;
    const weapon = (model && (skelKey === 'skel-warrior' || skelKey === 'skel-rogue' || skelKey === 'char-barbarian'))
      ? (this.models?.instantiate('sword')?.entity ?? null) : null;
    return new Enemy(this.app, pos, type, {
      hpMultiplier: 1e9, speedMultiplier: 0, model, modelScale,
      obstacles: this.obstacles, elite: !!elite, weapon, tintIndex,
    });
  }

'''
sp = sp.replace(a, METHOD + a, 1)
wr(ROOT+'/systems/spawner.ts', sp)
print('spawner.ts patched')

# ================= mpnet.ts =================
mp = rd(ROOT+'/systems/mpnet.ts')
must('onEnemies' not in mp, 'mpnet already patched')
# callbacks
a = "  onStart?: () => void;"
must(a in mp, 'mpnet onStart anchor')
mp = mp.replace(a, a + "\n  onEnemies?: (e: any[]) => void;   // серверный бродкаст врагов (авторитетный MP)\n  onEdead?: (m: any) => void;       // смерть серверного врага", 1)
# srvEnemies field
a = "matchWinners = 3; matchSeed = 0;"
must(a in mp, 'mpnet fields anchor')
mp = mp.replace(a, "matchWinners = 3; matchSeed = 0; srvEnemies = false;", 1)
# start: set srvEnemies
a = "this.matchSeed = Number(m.seed) || 0;\n      this.onStart?.();"
must(a in mp, 'mpnet start anchor')
mp = mp.replace(a, "this.matchSeed = Number(m.seed) || 0; this.srvEnemies = !!m.srvEnemies;\n      this.onStart?.();", 1)
# handlers: enemies/edead after start branch
a = "      this.onStart?.();\n    } else if (m.t === 'player_left' || m.t === 'player_dead') {"
must(a in mp, 'mpnet handler-insert anchor')
mp = mp.replace(a, "      this.onStart?.();\n    } else if (m.t === 'enemies') {\n      this.onEnemies?.(Array.isArray(m.e) ? m.e : []);\n    } else if (m.t === 'edead') {\n      this.onEdead?.(m);\n    } else if (m.t === 'player_left' || m.t === 'player_dead') {", 1)
# sendEhit method before handle
a = "  private handle(m: any): void {"
must(a in mp, 'mpnet handle anchor')
mp = mp.replace(a, "  sendEhit(eid: number, dmg: number): void { this.sendRaw({ t: 'ehit', eid, dmg }); }\n\n" + a, 1)
wr(ROOT+'/systems/mpnet.ts', mp)
print('mpnet.ts patched')

# ================= game.ts =================
g = rd(ROOT+'/game.ts')
must('applyServerEnemies' not in g, 'game already patched')
# import EnemyType
a = "import { Enemy } from './entities/enemy';"
must(a in g, 'game Enemy import anchor')
g = g.replace(a, "import { Enemy, type EnemyType } from './entities/enemy';", 1)
# fields
a = "  private joystick!: VirtualJoystick;"
must(a in g, 'game joystick field anchor')
g = g.replace(a, a + "\n  private serverEnemies = false;\n  private srvEnemyMap = new Map<number, Enemy>();", 1)
# MP url path
a = "this.mp = new MPNet(`${proto}${host}/mp/`,"
must(a in g, 'game mp url anchor')
g = g.replace(a, "this.mp = new MPNet(`${proto}${host}${((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '/mp/'}`,", 1)
# wire callbacks
a = "      this.mp.onStart = () => this.beginMatch();"
must(a in g, 'game onStart wire anchor')
g = g.replace(a, a + "\n      this.mp.onEnemies = (list) => this.applyServerEnemies(list);\n      this.mp.onEdead = (m) => this.serverEnemyDeath(m);", 1)
# beginMatch: set serverEnemies + reset map
a = "    this.matchMobs = this.mp ? this.mp.mobs !== false : true;"
must(a in g, 'game matchMobs anchor')
g = g.replace(a, a + "\n    this.serverEnemies = !!(this.mp && this.mp.srvEnemies);\n    if (this.serverEnemies) { for (const [, se] of this.srvEnemyMap) { try { se.entity.destroy(); } catch { /* */ } } this.srvEnemyMap.clear(); }", 1)
# methods before beginMatch
a = "  private beginMatch(): void {"
must(a in g, 'game beginMatch anchor')
METHODS = '''  // ── Серверные враги (авторитетный MP, Этап 1) ──
  private applyServerEnemies(list: unknown[]): void {
    if (!this.serverEnemies || !Array.isArray(list)) return;
    const seen = new Set<number>();
    for (const row of list as number[][]) {
      const eid = row[0]; const x = row[1]; const z = row[2]; const typeCode = row[3]; const alive = row[4]; const elite = row[5]; const tint = row[7]; const size = row[8];
      if (!alive) continue;
      seen.add(eid);
      let e = this.srvEnemyMap.get(eid);
      if (!e) {
        const type: EnemyType = typeCode === 1 ? 'scout' : typeCode === 2 ? 'brute' : 'regular';
        const pos = new pc.Vec3(x, this.terrain.heightAt(x, z), z);
        e = this.spawner.spawnServerEnemy(type, pos, !!elite, Number(size) || 1, Number(tint) || 0);
        const ee = e as unknown as { eid?: number; _origTake?: (d: number, n: number) => void; srvTX?: number; srvTZ?: number };
        ee.eid = eid;
        ee._origTake = e.takeDamage.bind(e);
        e.takeDamage = (dmg: number) => { try { this.mp?.sendEhit(eid, dmg); } catch { /* */ } };
        this.srvEnemyMap.set(eid, e);
        this.enemies.push(e);
      }
      const ee2 = e as unknown as { srvTX?: number; srvTZ?: number };
      ee2.srvTX = x; ee2.srvTZ = z;
    }
    for (const [eid, e] of this.srvEnemyMap) {
      if (!seen.has(eid) && e.alive) this.killServerEnemy(eid);
    }
  }

  private serverEnemyDeath(m: { eid?: number }): void {
    const e = m && m.eid != null ? this.srvEnemyMap.get(m.eid) : undefined;
    if (e && e.alive) { try { (e as unknown as { _origTake?: (d: number, n: number) => void })._origTake?.(99999, this.now); } catch { /* */ } }
    if (m && m.eid != null) this.srvEnemyMap.delete(m.eid);
  }

  private killServerEnemy(eid: number): void {
    const e = this.srvEnemyMap.get(eid);
    if (e) { try { (e as unknown as { _origTake?: (d: number, n: number) => void })._origTake?.(99999, this.now); } catch { /* */ } this.srvEnemyMap.delete(eid); }
  }

'''
g = g.replace(a, METHODS + a, 1)
# enemy loop: server branch
a = "        if (!e.alive) continue;\n        const cur = e.entity.getPosition();\n        let tgtX = heroPos.x;"
must(a in g, 'game enemy loop anchor')
BRANCH = '''        if (!e.alive) continue;
        const cur = e.entity.getPosition();
        if (this.serverEnemies && (e as unknown as { eid?: number }).eid !== undefined) {
          const kk = Math.min(1, gdt * 12);
          const ee = e as unknown as { srvTX?: number; srvTZ?: number };
          const stx = ee.srvTX ?? cur.x; const stz = ee.srvTZ ?? cur.z;
          const snx = cur.x + (stx - cur.x) * kk; const snz = cur.z + (stz - cur.z) * kk;
          e.entity.setPosition(snx, this.terrain.heightAt(snx, snz), snz);
          e.updateVisual(this.now);
          const sddx = snx - heroPos.x; const sddz = snz - heroPos.z;
          if (sddx * sddx + sddz * sddz < hitR2) { e.startAttack(); this.lastHitBy = { kind: 'bot', at: this.now }; if (this.player.takeDamage(e.damage, this.now)) this.sfx.hit(); }
          continue;
        }
        let tgtX = heroPos.x;'''
g = g.replace(a, BRANCH, 1)
# spawner gate
a = "      if (this.mode !== 3 && this.matchMobs) {\n        this.spawner.update(gdt, this.mode === 2 ? new pc.Vec3(0, 0, 0) : heroPos, this.enemies);"
must(a in g, 'game spawner gate anchor')
g = g.replace(a, "      if (this.mode !== 3 && this.matchMobs && !this.serverEnemies) {\n        this.spawner.update(gdt, this.mode === 2 ? new pc.Vec3(0, 0, 0) : heroPos, this.enemies);", 1)
wr(ROOT+'/game.ts', g)
print('game.ts patched')
print('ALL OK')

# -*- coding: utf-8 -*-
# A) Put gamepad settings block into hero-params modal (where users actually tap "Параметры").
# B) Apple-GPU conservative rendering (prevent WEBGL_CONTEXT_LOST on iOS/iPadOS).
import io, sys
G = '/root/projects/crownville/survivors/client/src/game.ts'
s = io.open(G, encoding='utf-8').read()
def rep(old, new, tag):
    global s
    if s.count(old) != 1:
        print('FAIL', tag, 'count=', s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

# ---------- A) gamepad -> hero-params ----------
# A1: setupGamepadSettings takes a container
rep("  private setupGamepadSettings(): void {\n    const menu = document.getElementById('settings-menu');\n    if (!menu || document.getElementById('pad-settings')) return;",
    "  private setupGamepadSettings(menu: HTMLElement): void {\n    if (!menu || document.getElementById('pad-settings')) return;",
    'setupGamepad sig')
# A2: drop the init call (was targeting #settings-menu)
rep("    this.startGamepadPoll();\n    this.setupGamepadSettings();",
    "    this.startGamepadPoll();",
    'remove init call')
# A3: inject into hero-params modal at end of render()
rep("      if (subEl) subEl.textContent = (s && s.name) ? `Crownville · ${s.name}` : t('g.hp-progress-crownville');\n    };",
    "      if (subEl) subEl.textContent = (s && s.name) ? `Crownville · ${s.name}` : t('g.hp-progress-crownville');\n      this.setupGamepadSettings(body);\n      this.updatePadStatus();\n    };",
    'inject into hero-params')

# ---------- B) Apple-GPU caps ----------
rep("  private autoQuality = false;",
    "  private autoQuality = false;\n  private isApple = false;",
    'isApple field')
rep("    this.app.graphicsDevice.maxPixelRatio = this.low ? 1 : (this.high ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 1.5));",
    "    this.app.graphicsDevice.maxPixelRatio = this.low ? 1 : (this.high ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 1.5));\n"
    "    try {\n"
    "      const _gd = this.app.graphicsDevice as unknown as { gl?: WebGLRenderingContext };\n"
    "      const _gl = _gd.gl;\n"
    "      if (_gl) { const _ext = _gl.getExtension('WEBGL_debug_renderer_info'); const _r = String(_ext ? _gl.getParameter((_ext as unknown as { UNMASKED_RENDERER_WEBGL: number }).UNMASKED_RENDERER_WEBGL) : _gl.getParameter(_gl.RENDERER)); this.isApple = /apple/i.test(_r); }\n"
    "    } catch { /* */ }\n"
    "    if (this.isApple) {\n"
    "      // iOS/iPadOS WebGL: жёсткий лимит GPU-памяти. Большой фреймбуфер (pixelRatio) + тени 2048 + много моделей -> WEBGL_CONTEXT_LOST. Держим консервативно.\n"
    "      this.app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);\n"
    "    }",
    'apple detect + pixel cap')
rep("      shadowType: this.low ? pc.SHADOW_PCF3 : pc.SHADOW_PCF5,",
    "      shadowType: (this.low || this.isApple) ? pc.SHADOW_PCF3 : pc.SHADOW_PCF5,", 'shadowType')
rep("      shadowResolution: this.low ? 1024 : 2048,",
    "      shadowResolution: (this.low || this.isApple) ? 1024 : 2048,", 'shadowRes')
rep("      shadowDistance: this.low ? 30 : 55,",
    "      shadowDistance: (this.low || this.isApple) ? 30 : 55,", 'shadowDist')
rep("      this.br = new BattleRoyale(this.app, heightAt, this.zone.getRadius(), this.models, this.low, this.scenery.obstacles);",
    "      this.br = new BattleRoyale(this.app, heightAt, this.zone.getRadius(), this.models, this.low || this.isApple, this.scenery.obstacles);",
    'br low||apple')

io.open(G, 'w', encoding='utf-8', newline='').write(s)
print('game.ts: gamepad->hero-params + Apple caps OK')

# ---------- C) fewer server enemies ----------
E = '/root/projects/crownville/survivors/mp-server/enemy-sim.mjs'
e = io.open(E, encoding='utf-8').read()
if 'MAX_ALIVE = 18' in e:
    e = e.replace('MAX_ALIVE = 18', 'MAX_ALIVE = 14', 1)
    io.open(E, 'w', encoding='utf-8', newline='').write(e)
    print('enemy-sim: MAX_ALIVE 18->14')
else:
    print('enemy-sim: MAX_ALIVE already set')
print('DONE')

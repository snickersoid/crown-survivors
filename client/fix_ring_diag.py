# -*- coding: utf-8 -*-
# 1) Ring fix: server enemies are server-authoritative -> skip client crowding (let them reach hero).
# 2) Stage diagnostic overlay: show night/ambient/enemy-count/WebGL/errors so we can see WHY joiner is black.
import io, sys
F = '/root/projects/crownville/survivors/client/src/game.ts'
s = io.open(F, encoding='utf-8').read()

def rep(old, new, tag):
    global s
    if s.count(old) != 1:
        print('FAIL', tag, 'count=', s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

if 'stage-dbg' in s:
    print('already'); sys.exit(0)

# 1) ring
rep("      this.resolveCrowding(heroPos);",
    "      if (!this.serverEnemies) this.resolveCrowding(heroPos); // серверные враги позиционируются сервером — клиентское расталкивание их отбрасывало кольцом",
    'ring')

# 2) diagnostic (stage only, gated by /mps/)
anchor = "    await Promise.all([this.models.load(), this.sceneryStore.load(), this.textures.load(['grass', 'rock', 'bark'])]);"
diag = anchor + """
    if (((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/mps/') {
      try {
        const dbg = document.createElement('div');
        dbg.id = 'stage-dbg';
        dbg.style.cssText = 'position:fixed;left:4px;bottom:78px;z-index:99999;font:10px monospace;color:#0f0;background:rgba(0,0,0,.65);padding:2px 5px;max-width:66vw;pointer-events:none;white-space:pre-wrap;line-height:1.25';
        document.body.appendChild(dbg);
        const gd = this.app.graphicsDevice as unknown as { gl?: WebGLRenderingContext; canvas?: HTMLCanvasElement };
        let glr = '?';
        try { const gl = gd.gl!; const ext = gl.getExtension('WEBGL_debug_renderer_info'); glr = String(ext ? gl.getParameter((ext as unknown as { UNMASKED_RENDERER_WEBGL: number }).UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch { /* */ }
        let lastErr = '';
        window.addEventListener('error', (ev) => { lastErr = String((ev as ErrorEvent).message || '').slice(0, 90); });
        window.addEventListener('unhandledrejection', (ev) => { lastErr = 'promise:' + String((ev as PromiseRejectionEvent).reason).slice(0, 80); });
        try { gd.canvas?.addEventListener('webglcontextlost', () => { lastErr = 'WEBGL_CONTEXT_LOST'; }); } catch { /* */ }
        setInterval(() => {
          const a = this.app.scene.ambientLight;
          dbg.textContent = 'night:' + (this.nightMode ? 1 : 0) + ' amb:' + a.r.toFixed(2) + ',' + a.g.toFixed(2) + ',' + a.b.toFixed(2)
            + ' srvE:' + (this.serverEnemies ? 1 : 0) + ' en:' + this.enemies.length + '/' + this.srvEnemyMap.size
            + ' gl:' + glr.slice(0, 24) + (lastErr ? '\\nERR:' + lastErr : '');
        }, 500);
      } catch { /* */ }
    }"""
rep(anchor, diag, 'diag')

io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('ring + diagnostic patched')

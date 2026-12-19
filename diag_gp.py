# -*- coding: utf-8 -*-
import io,sys
F='/root/projects/crownville/survivors/client/src/game.ts'
s=io.open(F,encoding='utf-8').read()
def rep(old,new,tag):
    global s
    if s.count(old)!=1:
        print('FAIL',tag,'count=',s.count(old)); sys.exit(1)
    s=s.replace(old,new,1)
rep("          const a = this.app.scene.ambientLight;\n",
    "          const a = this.app.scene.ambientLight;\n          let gpN = 0; let gpId = '';\n          try { const _gps = navigator.getGamepads ? navigator.getGamepads() : []; for (const _g of _gps) { if (_g) { gpN++; if (!gpId) gpId = String(_g.id).slice(0, 22); } } } catch { /* */ }\n",
    'gpN compute')
rep("+ ' gl:' + glr.slice(0, 24)",
    "+ ' gl:' + glr.slice(0, 24) + '\ngp:' + gpN + (gpId ? ' ' + gpId : '')",
    'gl line append')
io.open(F,'w',encoding='utf-8',newline='').write(s)
print('diagnostic gamepad info added')

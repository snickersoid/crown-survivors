# -*- coding: utf-8 -*-
# Wire physical gamepad into Survivors: left stick -> movement, A/Start on mode screen -> Играть.
# Auto-attack/auto-skills mean movement is the only manual input needed.
import io, sys
F = '/root/projects/crownville/survivors/client/src/game.ts'
def read(p):
    with io.open(p,'r',encoding='utf-8') as f: return f.read()
def write(p,s):
    with io.open(p,'w',encoding='utf-8',newline='') as f: f.write(s)
def must(c,m):
    if not c: print('FAIL: '+m); sys.exit(1)

s = read(F)
must('GamepadInput' not in s, 'game.ts already patched')

# 1) import
a = "import { KeyboardInput } from './input/keyboard';"
must(a in s, 'keyboard import anchor')
s = s.replace(a, a + "\nimport { GamepadInput } from './input/gamepad';", 1)

# 2) field
a = "  private keyboard!: KeyboardInput;"
must(a in s, 'keyboard field anchor')
s = s.replace(a, a + "\n  private gamepad!: GamepadInput;", 1)

# 3) instantiate + start poll
a = "    this.keyboard = new KeyboardInput();"
must(a in s, 'keyboard instantiate anchor')
s = s.replace(a, a + "\n    this.gamepad = new GamepadInput();\n    this.startGamepadPoll();", 1)

# 4) fold gamepad axis into movement input
OLD = """        const k = this.keyboard.getAxis();
        const j = this.joystick.getAxis();
        input = {
          x: Math.abs(j.x) > Math.abs(k.x) ? j.x : k.x,
          y: Math.abs(j.y) > Math.abs(k.y) ? j.y : k.y,
        };"""
must(OLD in s, 'input combine anchor')
NEW = """        const k = this.keyboard.getAxis();
        const j = this.joystick.getAxis();
        const g = this.gamepad.getAxis();
        const pick = (a: number, b: number) => (Math.abs(b) > Math.abs(a) ? b : a);
        input = {
          x: pick(pick(k.x, j.x), g.x),
          y: pick(pick(k.y, j.y), g.y),
        };"""
s = s.replace(OLD, NEW, 1)

# 5) methods before applyTapNav
a = "  private applyTapNav("
must(a in s, 'applyTapNav anchor')
METHODS = r'''  // ── Физический геймпад (Gamepad API) ──
  // Левый стик уже вливается в движение (см. input pick выше). Здесь опрашиваем кнопки:
  // на экране выбора режима A/Start запускают матч (#play-btn). Бой авто (AutoAttack), так
  // что больше ничего вешать не нужно. Плюс лёгкий индикатор подключения.
  private startGamepadPoll(): void {
    let wasConnected = false;
    const loop = () => {
      const connected = this.gamepad.connected();
      if (connected !== wasConnected) { wasConnected = connected; this.showGamepadStatus(connected); }
      const pressed = this.gamepad.justPressed();
      if (connected && pressed.length) {
        const play = document.getElementById('play-btn') as HTMLButtonElement | null;
        const playVisible = !!play && !play.disabled && play.offsetParent !== null;
        for (const b of pressed) {
          if (playVisible && (b === 0 || b === 9)) { play!.click(); break; }
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private showGamepadStatus(connected: boolean): void {
    let el = document.getElementById('gamepad-status');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gamepad-status';
      el.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9999;background:rgba(20,26,42,.9);color:#8fffa0;border:1px solid #2a3550;border-radius:8px;padding:4px 12px;font:12px -apple-system,sans-serif;pointer-events:none;transition:opacity .35s';
      document.body.appendChild(el);
    }
    el.textContent = connected ? '🎮 Геймпад подключён' : '🎮 Геймпад отключён';
    el.style.opacity = '1';
    window.clearTimeout((el as unknown as { _t?: number })._t);
    (el as unknown as { _t?: number })._t = window.setTimeout(() => { if (el) el.style.opacity = '0'; }, 2500);
  }

'''
s = s.replace(a, METHODS + a, 1)
write(F, s)
print('game.ts patched: gamepad movement + Играть')

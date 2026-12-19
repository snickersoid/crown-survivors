# -*- coding: utf-8 -*-
# Gamepad button remapping + settings panel + menu navigation for Survivors.
import io, sys
F = '/root/projects/crownville/survivors/client/src/game.ts'
def read(p):
    with io.open(p,'r',encoding='utf-8') as f: return f.read()
def write(p,s):
    with io.open(p,'w',encoding='utf-8',newline='') as f: f.write(s)
def must(c,m):
    if not c: print('FAIL: '+m); sys.exit(1)

s = read(F)
must('setupGamepadSettings' not in s, 'already patched')

# 1) fields
a = "  private gamepad!: GamepadInput;"
must(a in s, 'gamepad field anchor')
s = s.replace(a, a + "\n  private padMap = { confirm: 0, back: 1 };\n  private padCapture: ((b: number) => void) | null = null;\n  private padFocusIdx = -1;", 1)

# 2) instantiate + load map + settings
a = "    this.gamepad = new GamepadInput();\n    this.startGamepadPoll();"
must(a in s, 'gamepad instantiate anchor')
s = s.replace(a, "    this.gamepad = new GamepadInput();\n    this.loadPadMap();\n    this.startGamepadPoll();\n    this.setupGamepadSettings();", 1)

# 3) poll body -> use padHandle + updatePadStatus
OLD = """    let wasConnected = false;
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
    requestAnimationFrame(loop);"""
must(OLD in s, 'poll body anchor')
NEW = """    let wasConnected = false;
    const loop = () => {
      const connected = this.gamepad.connected();
      if (connected !== wasConnected) { wasConnected = connected; this.showGamepadStatus(connected); this.updatePadStatus(); }
      const pressed = this.gamepad.justPressed();
      if (connected && pressed.length) this.padHandle(pressed);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);"""
s = s.replace(OLD, NEW, 1)

# 4) new methods before applyTapNav
a = "  private applyTapNav("
must(a in s, 'applyTapNav anchor')
METHODS = r'''  private padHandle(pressed: number[]): void {
    if (this.padCapture) { const cb = this.padCapture; this.padCapture = null; cb(pressed[0]); this.updatePadStatus(); return; }
    const last = document.getElementById('pad-last'); if (last) last.textContent = 'B' + pressed[0];
    for (const b of pressed) {
      if (b === this.padMap.confirm) { this.padConfirm(); break; }
      if (b === this.padMap.back) { this.padBack(); break; }
      if (b === 12 || b === 14) { this.padMoveFocus(-1); }
      else if (b === 13 || b === 15) { this.padMoveFocus(1); }
    }
  }

  private padFocusables(): HTMLElement[] {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('#mode-screen [data-mode], #play-btn'));
    return nodes.filter((el) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled);
  }

  private padMoveFocus(step: number): void {
    const list = this.padFocusables();
    if (!list.length) return;
    list.forEach((el) => el.classList.remove('pad-focus'));
    const idx = this.padFocusIdx < 0 ? (step > 0 ? 0 : list.length - 1) : (this.padFocusIdx + step + list.length) % list.length;
    this.padFocusIdx = idx;
    const el = list[idx];
    el.classList.add('pad-focus');
    try { el.scrollIntoView({ block: 'nearest' }); } catch { /* */ }
    if (el.hasAttribute('data-mode')) { try { el.click(); } catch { /* */ } }
  }

  private padConfirm(): void {
    const list = this.padFocusables();
    const focused = this.padFocusIdx >= 0 ? list[this.padFocusIdx] : null;
    if (focused) { try { focused.click(); } catch { /* */ } return; }
    const play = document.getElementById('play-btn') as HTMLButtonElement | null;
    if (play && play.offsetParent !== null && !play.disabled) play.click();
  }

  private padBack(): void {
    const menu = document.getElementById('settings-menu');
    if (menu && menu.classList.contains('open')) { menu.classList.remove('open'); return; }
    const modal = document.querySelector<HTMLElement>('#armory-modal.open, .am-modal.open');
    if (modal) { const x = modal.querySelector<HTMLElement>('[id$="close-x"], .am-close, .close'); if (x) x.click(); }
  }

  private loadPadMap(): void {
    try { const raw = localStorage.getItem('surv:padmap'); if (raw) { const m = JSON.parse(raw); if (m && typeof m.confirm === 'number') this.padMap = { confirm: m.confirm | 0, back: typeof m.back === 'number' ? (m.back | 0) : 1 }; } } catch { /* */ }
    try { const dz = parseFloat(localStorage.getItem('surv:paddz') || ''); if (dz > 0 && dz < 0.6) this.gamepad.setDeadzone(dz); } catch { /* */ }
  }
  private savePadMap(): void { try { localStorage.setItem('surv:padmap', JSON.stringify(this.padMap)); } catch { /* */ } }

  private updatePadStatus(): void {
    const st = document.getElementById('pad-status-txt'); if (st) st.textContent = this.gamepad.connected() ? '● подключён' : '○ не подключён';
    const cb = document.getElementById('pad-btn-confirm'); if (cb) cb.textContent = 'B' + this.padMap.confirm;
    const bb = document.getElementById('pad-btn-back'); if (bb) bb.textContent = 'B' + this.padMap.back;
  }

  private setupGamepadSettings(): void {
    const menu = document.getElementById('settings-menu');
    if (!menu || document.getElementById('pad-settings')) return;
    if (!document.getElementById('pad-style')) {
      const st = document.createElement('style'); st.id = 'pad-style';
      st.textContent = '.pad-focus{outline:3px solid #7bdcff !important;outline-offset:2px;border-radius:12px;box-shadow:0 0 14px rgba(123,220,255,.7) !important}#pad-settings{border-top:1px solid var(--card-border);margin-top:6px;padding-top:8px}#pad-settings .pr{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:4px 0;font-size:13px}#pad-settings .pb{min-width:34px;text-align:center;font-weight:700;color:#7bdcff}#pad-settings .as{font-size:12px;padding:3px 8px}';
      document.head.appendChild(st);
    }
    const box = document.createElement('div');
    box.id = 'pad-settings';
    box.innerHTML =
      '<div class="sm-title">🎮 Геймпад</div>' +
      '<div style="font-size:12px;opacity:.7" id="pad-status-txt">○ не подключён</div>' +
      '<div class="pr"><span>Подтвердить / Играть</span><span class="pb" id="pad-btn-confirm">B0</span><button class="as" data-pad-assign="confirm">Назначить</button></div>' +
      '<div class="pr"><span>Назад</span><span class="pb" id="pad-btn-back">B1</span><button class="as" data-pad-assign="back">Назначить</button></div>' +
      '<div class="pr"><span>Чувствит. стика</span><input id="pad-dz" type="range" min="5" max="45" style="flex:1"></div>' +
      '<div class="pr"><span style="opacity:.7;font-size:12px">Последняя кнопка</span><span class="pb" id="pad-last">—</span><button class="as" id="pad-reset">Сброс</button></div>';
    menu.appendChild(box);
    box.querySelectorAll<HTMLElement>('[data-pad-assign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = (btn.dataset.padAssign as 'confirm' | 'back');
        const prev = btn.textContent; btn.textContent = 'нажми…';
        this.padCapture = (b: number) => { this.padMap[action] = b; this.savePadMap(); this.updatePadStatus(); btn.textContent = prev; };
      });
    });
    const dz = document.getElementById('pad-dz') as HTMLInputElement | null;
    if (dz) {
      let cur = 18; try { cur = Math.round((parseFloat(localStorage.getItem('surv:paddz') || '0.18')) * 100); } catch { /* */ }
      dz.value = String(cur);
      dz.addEventListener('input', () => { const v = (Number(dz.value) || 18) / 100; this.gamepad.setDeadzone(v); try { localStorage.setItem('surv:paddz', String(v)); } catch { /* */ } });
    }
    document.getElementById('pad-reset')?.addEventListener('click', () => {
      this.padMap = { confirm: 0, back: 1 }; this.savePadMap(); this.gamepad.setDeadzone(0.18);
      try { localStorage.setItem('surv:paddz', '0.18'); } catch { /* */ }
      if (dz) dz.value = '18'; this.updatePadStatus();
    });
    this.updatePadStatus();
  }

'''
s = s.replace(a, METHODS + a, 1)
write(F, s)
print('game.ts patched: gamepad remap + settings')

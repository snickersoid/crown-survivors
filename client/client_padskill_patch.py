# -*- coding: utf-8 -*-
# Gamepad: 3 skill buttons. In battle -> cast skill slot 1/2/3; in level-up -> pick upgrade 1/2/3. Remappable.
import io, sys
F = '/root/projects/crownville/survivors/client/src/game.ts'
s = io.open(F, encoding='utf-8').read()
def rep(old, new, tag):
    global s
    if old not in s: print('MISS: '+tag); sys.exit(1)
    if s.count(old) != 1: print('AMBIG('+str(s.count(old))+'): '+tag); sys.exit(1)
    s = s.replace(old, new, 1)

if 'data-pad-skill' in s:
    print('already padskill patched'); sys.exit(0)

# 1) padMap type + skill default (X=2, Y=3, B=1)
rep('  private padMap = { confirm: 0, back: 1 };',
    '  private padMap: { confirm: number; back: number; skill: number[] } = { confirm: 0, back: 1, skill: [2, 3, 1] };',
    'padMap decl')

# 2) loadPadMap: parse skill
rep('this.padMap = { confirm: m.confirm | 0, back: typeof m.back === \'number\' ? (m.back | 0) : 1 }; } } catch { /* */ }',
    'this.padMap = { confirm: m.confirm | 0, back: typeof m.back === \'number\' ? (m.back | 0) : 1, skill: Array.isArray(m.skill) && m.skill.length === 3 ? m.skill.map((x: number) => x | 0) : [2, 3, 1] }; } } catch { /* */ }',
    'loadPadMap')

# 3) padHandle: skill buttons (cast in play, pick upgrade in level-up)
rep(
"""    for (const b of pressed) {
      if (b === this.padMap.confirm) { this.padConfirm(); break; }
      if (b === this.padMap.back) { this.padBack(); break; }
      if (b === 12 || b === 14) { this.padMoveFocus(-1); }
      else if (b === 13 || b === 15) { this.padMoveFocus(1); }
    }""",
"""    for (const b of pressed) {
      const si = this.padMap.skill.indexOf(b);
      if (si >= 0) {
        if (this.levelupEl?.classList.contains('visible')) { (this.upgradeCardsEl?.children[si] as HTMLElement | undefined)?.click(); break; }
        if (this.state === 'playing') { const s = this.skillSlots[si]; if (s) this.onSkillSlotClick(s); break; }
      }
      if (b === this.padMap.confirm) { this.padConfirm(); break; }
      if (b === this.padMap.back) { this.padBack(); break; }
      if (b === 12 || b === 14) { this.padMoveFocus(-1); }
      else if (b === 13 || b === 15) { this.padMoveFocus(1); }
    }""",
    'padHandle')

# 4) settings UI: 3 skill rows after the "Назад" row
rep(
"      '<div class=\"pr\"><span>Назад</span><span class=\"pb\" id=\"pad-btn-back\">B1</span><button class=\"as\" data-pad-assign=\"back\">Назначить</button></div>' +",
"      '<div class=\"pr\"><span>Назад</span><span class=\"pb\" id=\"pad-btn-back\">B1</span><button class=\"as\" data-pad-assign=\"back\">Назначить</button></div>' +\n"
"      '<div style=\"font-size:11px;opacity:.6;margin:6px 0 2px\">Скиллы: в бою — каст, в окне прокачки — выбор 1/2/3</div>' +\n"
"      '<div class=\"pr\"><span>Скилл 1</span><span class=\"pb\" id=\"pad-btn-skill0\">B2</span><button class=\"as\" data-pad-skill=\"0\">Назначить</button></div>' +\n"
"      '<div class=\"pr\"><span>Скилл 2</span><span class=\"pb\" id=\"pad-btn-skill1\">B3</span><button class=\"as\" data-pad-skill=\"1\">Назначить</button></div>' +\n"
"      '<div class=\"pr\"><span>Скилл 3</span><span class=\"pb\" id=\"pad-btn-skill2\">B1</span><button class=\"as\" data-pad-skill=\"2\">Назначить</button></div>' +",
    'settings rows')

# 5) settings: skill assign handlers (after the data-pad-assign forEach block)
rep(
"""        this.padCapture = (b: number) => { this.padMap[action] = b; this.savePadMap(); this.updatePadStatus(); btn.textContent = prev; };
      });
    });""",
"""        this.padCapture = (b: number) => { this.padMap[action] = b; this.savePadMap(); this.updatePadStatus(); btn.textContent = prev; };
      });
    });
    box.querySelectorAll<HTMLElement>('[data-pad-skill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.padSkill) | 0;
        const prev = btn.textContent; btn.textContent = 'нажми…';
        this.padCapture = (b: number) => { this.padMap.skill[i] = b; this.savePadMap(); this.updatePadStatus(); btn.textContent = prev; };
      });
    });""",
    'settings handlers')

# 6) reset includes skill
rep("      this.padMap = { confirm: 0, back: 1 }; this.savePadMap(); this.gamepad.setDeadzone(0.18);",
    "      this.padMap = { confirm: 0, back: 1, skill: [2, 3, 1] }; this.savePadMap(); this.gamepad.setDeadzone(0.18);",
    'reset')

# 7) updatePadStatus: skill labels
rep(
"    const bb = document.getElementById('pad-btn-back'); if (bb) bb.textContent = 'B' + this.padMap.back;\n  }",
"    const bb = document.getElementById('pad-btn-back'); if (bb) bb.textContent = 'B' + this.padMap.back;\n"
"    for (let i = 0; i < 3; i++) { const el = document.getElementById('pad-btn-skill' + i); if (el) el.textContent = 'B' + (this.padMap.skill?.[i] ?? 0); }\n  }",
    'updatePadStatus')

io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('padskill patched OK')

export interface InputAxis { x: number; y: number; }

/**
 * Физический геймпад через стандартный Gamepad API. Работает в WebView Telegram
 * (iOS WKWebView / Android Chromium) для контроллеров, опознанных ОС как игровые
 * (MFi / Xbox / DualSense / многие BT-пады, в т.ч. Flydigi в режиме iOS).
 * Левый стик → движение (getAxis), кнопки → действия (justPressed = rising edge).
 * Раскладка кнопок стандартная W3C: 0=A 1=B 2=X 3=Y 4=LB 5=RB 6=LT 7=RT 9=Start
 * 12=D↑ 13=D↓ 14=D← 15=D→.
 */
export class GamepadInput {
  private index: number | null = null;
  private deadzone: number;
  private prev: boolean[] = [];

  constructor(deadzone = 0.18) {
    this.deadzone = deadzone;
    window.addEventListener('gamepadconnected', (e) => {
      this.index = (e as GamepadEvent).gamepad.index;
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.index === (e as GamepadEvent).gamepad.index) this.index = null;
    });
  }

  private pad(): Gamepad | null {
    const pads = (navigator.getGamepads ? navigator.getGamepads() : []) as (Gamepad | null)[];
    if (this.index != null && pads[this.index]) return pads[this.index];
    for (const p of pads) { if (p) { this.index = p.index; return p; } }
    return null;
  }

  connected(): boolean { return this.pad() != null; }

  /** Левый стик с мёртвой зоной + ремапом 0..1. Ось Y как у экрана (вниз положителен —
   *  совпадает с тач-джойстиком, отдельная инверсия не нужна). */
  getAxis(): InputAxis {
    const p = this.pad();
    if (!p) return { x: 0, y: 0 };
    const ax = p.axes[0] || 0;
    const ay = p.axes[1] || 0;
    const mag = Math.hypot(ax, ay);
    if (mag < this.deadzone) return { x: 0, y: 0 };
    const scaled = Math.min((mag - this.deadzone) / (1 - this.deadzone), 1);
    return { x: (ax / mag) * scaled, y: (ay / mag) * scaled };
  }

  setDeadzone(d: number): void { if (d > 0 && d < 0.9) this.deadzone = d; }

  /** Индексы кнопок, нажатых именно в этом кадре. Вызывать один раз за кадр. */
  justPressed(): number[] {
    // Сканируем ВСЕ пады (iOS/WebKit может держать пад не в том слоте, что пришёл в
    // gamepadconnected) и сливаем кнопки по OR — иначе нажатия «не доходят» и назначить нельзя.
    const pads = (navigator.getGamepads ? navigator.getGamepads() : []) as (Gamepad | null)[];
    const out: number[] = [];
    const cur: boolean[] = [];
    let any = false;
    for (const p of pads) {
      if (!p || !p.buttons) continue;
      any = true;
      for (let i = 0; i < p.buttons.length; i++) {
        const b = p.buttons[i];
        const down = !!b && (b.pressed || b.value > 0.5);
        if (down) { cur[i] = true; if (!(p.index === this.index)) this.index = p.index; }
      }
    }
    if (!any) { this.prev = []; return out; }
    const n = Math.max(cur.length, this.prev.length);
    for (let i = 0; i < n; i++) {
      const down = !!cur[i];
      if (down && !this.prev[i]) out.push(i);
      this.prev[i] = down;
    }
    return out;
  }

  /** Кнопки, зажатые прямо сейчас (для диагностики). */
  heldButtons(): number[] {
    const pads = (navigator.getGamepads ? navigator.getGamepads() : []) as (Gamepad | null)[];
    const out: number[] = [];
    for (const p of pads) { if (!p || !p.buttons) continue; for (let i = 0; i < p.buttons.length; i++) { const b = p.buttons[i]; if (b && (b.pressed || b.value > 0.5) && out.indexOf(i) < 0) out.push(i); } }
    return out;
  }
}

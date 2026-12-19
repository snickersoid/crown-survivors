import * as pc from 'playcanvas';

export interface Combatant {
  entity: pc.Entity;
  name: string;
  hp: number;
  maxHp: number;
  real: boolean; // true = живой игрок (ты / реальные игроки), false = бот
  speaking?: boolean; // говорит в голосовом чате -> облачко
  photo?: string; // URL аватара Telegram (для реальных игроков)
}

/**
 * Таблички над бойцами королевской битвы: ник + HP.
 * Реальные игроки выделены (корона + золотой ник + бирюзовая полоса),
 * боты — нейтрально. DOM-оверлей с проекцией мировой точки камерой (как HealthBars).
 */
export class CombatantPlates {
  private cam: pc.CameraComponent;
  private layer: HTMLElement;
  private plates = new Map<pc.Entity, { wrap: HTMLElement; nameEl: HTMLElement; fill: HTMLElement; av: HTMLImageElement | null; mic: HTMLElement }>();
  private tmp = new pc.Vec3();

  constructor(cameraEntity: pc.Entity) {
    this.cam = cameraEntity.camera as pc.CameraComponent;
    if (!document.getElementById('plate-style')) {
      const st = document.createElement('style');
      st.id = 'plate-style';
      st.textContent = `
        #plate-layer{position:fixed;inset:0;pointer-events:none;z-index:20;overflow:hidden}
        #plate-layer .pl{position:absolute;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;gap:2px}
        #plate-layer .pl-nm{font-size:11px;font-weight:700;color:#eef3ff;text-shadow:0 1px 1px rgba(0,0,0,.5);white-space:nowrap;padding:1px 7px;border-radius:7px;background:rgba(12,18,36,.72);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
        #plate-layer .pl-bar{width:44px;height:5px;background:rgba(0,0,0,.55);border:1px solid rgba(0,0,0,.6);border-radius:3px;overflow:hidden}
        #plate-layer .pl-bar i{display:block;height:100%;background:linear-gradient(90deg,#ff5a3c,#ffb14a)}
        #plate-layer .pl.real .pl-nm{color:#ffe08a;background:rgba(12,18,36,.74);border-color:rgba(255,190,70,.55);box-shadow:0 0 7px rgba(255,190,70,.4)}
        #plate-layer .pl.real .pl-bar{width:52px;height:6px}
        #plate-layer .pl.real .pl-bar i{background:linear-gradient(90deg,#4ade80,#22d3ee)}
        #plate-layer .pl-av{width:26px;height:26px;border-radius:50%;object-fit:cover;border:2px solid #ffd15c;box-shadow:0 0 7px rgba(255,190,70,.85);background:#0a1020;margin-bottom:2px}
        #plate-layer .pl-mic{display:none;font-size:13px;line-height:1;margin-bottom:2px;filter:drop-shadow(0 0 5px rgba(74,222,128,.95))}
        #plate-layer .pl.speaking .pl-mic{display:block;animation:pl-mic-pulse .7s ease-in-out infinite}
        #plate-layer .pl.speaking .pl-nm{color:#8affc0;border-color:rgba(74,222,128,.75);box-shadow:0 0 11px rgba(74,222,128,.6)}
        @keyframes pl-mic-pulse{0%,100%{transform:scale(1);opacity:.85}50%{transform:scale(1.28);opacity:1}}
      `;
      document.head.appendChild(st);
    }
    const layer = document.createElement('div');
    layer.id = 'plate-layer';
    document.body.appendChild(layer);
    this.layer = layer;
  }

  update(list: Combatant[]): void {
    const present = new Set<pc.Entity>();
    const _cv = this.cam.system.app.graphicsDevice.canvas;
    const sx = _cv.width ? _cv.clientWidth / _cv.width : 1;
    const sy = _cv.height ? _cv.clientHeight / _cv.height : 1;
    for (const c of list) {
      if (!c.entity || c.hp <= 0) continue;
      present.add(c.entity);
      let pl = this.plates.get(c.entity);
      if (!pl) {
        const wrap = document.createElement('div');
        wrap.className = 'pl' + (c.real ? ' real' : '');
        const mic = document.createElement('div');
        mic.className = 'pl-mic';
        mic.textContent = '\u{1F5E3}';
        wrap.appendChild(mic);
        let av: HTMLImageElement | null = null;
        if (c.real && c.photo) {
          av = document.createElement('img');
          av.className = 'pl-av';
          av.referrerPolicy = 'no-referrer';
          av.src = c.photo;
          av.onerror = () => { if (av) av.style.display = 'none'; };
          wrap.appendChild(av);
        }
        const nameEl = document.createElement('div');
        nameEl.className = 'pl-nm';
        const bar = document.createElement('div');
        bar.className = 'pl-bar';
        const fill = document.createElement('i');
        bar.appendChild(fill);
        wrap.appendChild(nameEl);
        wrap.appendChild(bar);
        this.layer.appendChild(wrap);
        pl = { wrap, nameEl, fill, av, mic };
        this.plates.set(c.entity, pl);
      }
      pl.wrap.classList.toggle('speaking', !!c.speaking);
      const hasAv = !!pl.av && pl.av.style.display !== 'none';
      pl.nameEl.textContent = (c.real && !hasAv) ? ('\u{1F451} ' + c.name) : c.name;
      const p = c.entity.getPosition();
      this.cam.worldToScreen(new pc.Vec3(p.x, p.y + 3.15, p.z), this.tmp);
      if (this.tmp.z < 0) { pl.wrap.style.display = 'none'; continue; }
      pl.wrap.style.display = '';
      pl.wrap.style.left = `${this.tmp.x * sx}px`;
      pl.wrap.style.top = `${this.tmp.y * sy}px`;
      pl.fill.style.width = `${Math.max(0, Math.min(1, c.hp / c.maxHp)) * 100}%`;
    }
    for (const [ent, pl] of this.plates) {
      if (!present.has(ent)) { pl.wrap.remove(); this.plates.delete(ent); }
    }
  }

  reset(): void {
    for (const [, pl] of this.plates) pl.wrap.remove();
    this.plates.clear();
  }
}

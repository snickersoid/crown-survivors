// Мультиплеер (фаза 2): WebSocket-клиент к relay-серверу (/mp/).
// Держит карту состояний удалённых игроков; отдаёт своё состояние ~10 Гц.
// Не критичен: при ошибке соединения игра продолжается соло (всё в try/guard).

export interface RemoteState {
  x: number; z: number; yaw: number; hp: number; maxHp: number; anim: string; alive: boolean;
}

export class MPNet {
  private ws: WebSocket | null = null;
  self = 0;
  connected = false;
  players = new Map<number, RemoteState>();          // только удалённые (без self)
  meta = new Map<number, { id?: string; name: string; hero: string; photo?: string }>();
  onDamage?: (dmg: number, from: number) => void;   // прилетел PvP-урон от другого игрока
  onEnd?: (results: any) => void;      // сервер закрыл матч (топ-места)
  onLobby?: (info: { players: { pid: number; name: string; hero: string; photo?: string; paid?: boolean }[]; startInMs: number }) => void;
  onStart?: () => void;
  onEnemies?: (e: any[]) => void;   // серверный бродкаст врагов (авторитетный MP)
  onEdead?: (m: any) => void;       // смерть серверного врага
  onBots?: (b: any[]) => void;      // серверные боты (общие для всех)
  onBotDead?: (m: any) => void;     // смерть бота (пуф + килл-фид)
  onKillFeed?: (text: string) => void; // лента убийств от сервера
  coins = 0; pool = 0; ready = 0; entry = 1000; economy = false; paid = false; botFill = 0; admin = false; mobs = true; roomCode = 'main'; custom = false; startParticipants = 0; matchActive = false; matchWinners = 3; matchSeed = 0; srvEnemies = false; srvCombat = false; replayId: string | null = null;
  selfState: (RemoteState & { kills?: number }) | null = null;   // серверная правда о себе (авторитетный MP)
  onEco?: (e: { coins: number; pool: number; ready: number; economy: boolean; entry: number; paid: boolean; msg?: string }) => void;
  onReward?: (gained: number, coins: number) => void;
  onVoice?: (url: string) => void;
  onRtc?: (from: number, kind: 'offer' | 'answer' | 'ice', data: unknown) => void;
  onSpeaking?: (pid: number, on: boolean) => void;
  onVoiceOn?: (pid: number) => void;
  onPlayerGone?: (pid: number) => void;
  onAttack?: (pid: number, yaw: number) => void;
  onChat?: (pid: number, name: string, text: string) => void;
  onRoomCreated?: (code: string) => void;
  onNoPass?: (error: string) => void;   // вход в турнир без валидного пропуска
  tourney = false; tourneyStartAt = 0; clan = '';
  voiceUrl = '';
  private deadSent = false;
  private paidPids = new Set<number>();
  private acc = 0;
  private closed = false;
  private retries = 0;

  constructor(
    private url: string,
    private joinMsg: { id: string; name: string; hero: string; photo?: string; room?: string; pass?: string },
    private getLocal: () => RemoteState,
  ) {}

  connect(): void {
    this.closed = false;
    this.open();
  }

  private open(): void {
    try { this.ws = new WebSocket(this.url); } catch { this.scheduleReconnect(); return; }
    this.ws.onopen = () => { this.connected = true; this.retries = 0; this.deadSent = false; this.sendRaw({ t: 'join', ...this.joinMsg }); };
    this.ws.onmessage = (ev) => { let m: any; try { m = JSON.parse(String(ev.data)); } catch { return; } this.handle(m); };
    this.ws.onclose = () => { this.connected = false; this.scheduleReconnect(); };
    this.ws.onerror = () => {};
  }

  /** Реконнект: Telegram на мобиле сворачивает webview и рвёт WS — тихо переподключаемся. */
  private scheduleReconnect(): void {
    if (this.closed || this.retries >= 40) return;
    this.retries++;
    setTimeout(() => { if (!this.closed) this.open(); }, 1500);
  }

  sendEhit(eid: number, dmg: number): void { this.sendRaw({ t: 'ehit', eid, dmg }); }
  sendHeal(amount: number): void { this.sendRaw({ t: 'heal', amount }); }

  private handle(m: any): void {
    if (m.t === 'joined') {
      this.self = m.self;
      this.coins = m.coins ?? 0; this.economy = !!m.economy; this.entry = m.entry ?? 1000; this.pool = m.pool ?? 0; this.admin = !!m.admin; this.mobs = m.mobs !== false; this.roomCode = m.roomCode || 'main'; this.custom = !!m.custom;
      this.tourney = !!m.tourney; this.tourneyStartAt = Number(m.startAt) || 0; this.clan = String(m.clan || '');
      this.emitEco();
      this.applyRoster(m.players || []);
      this.emitLobby(0);
    } else if (m.t === 'player_join' && m.player) {
      this.applyRoster([m.player]);
      this.emitLobby(0);
    } else if (m.t === 'states') {
      const live = new Set<number>();
      for (const p of m.players || []) {
        if (p.pid === this.self) { this.selfState = { x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive, kills: p.kills }; continue; }
        live.add(p.pid);
        this.players.set(p.pid, { x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive });
      }
      for (const pid of [...this.players.keys()]) if (!live.has(pid)) this.players.delete(pid);
    } else if (m.t === 'lobby') {
      this.matchActive = !!m.waiting;
      this.applyRoster(m.players || []);
      this.emitLobby(Number(m.startInMs) || 0);
    } else if (m.t === 'start') {
      this.pool = m.pool ?? this.pool; this.botFill = m.botFill ?? 0; this.mobs = m.mobs !== false; this.startParticipants = m.participants ?? 0; this.matchActive = false; this.matchWinners = m.winners ?? 3; this.matchSeed = Number(m.seed) || 0; this.srvEnemies = !!m.srvEnemies; this.srvCombat = !!m.srvEnemies; this.replayId = m.replayId || null;
      this.onStart?.();
    } else if (m.t === 'enemies') {
      this.onEnemies?.(Array.isArray(m.e) ? m.e : []);
    } else if (m.t === 'edead') {
      this.onEdead?.(m);
    } else if (m.t === 'bots') {
      this.onBots?.(Array.isArray(m.b) ? m.b : []);
    } else if (m.t === 'botdead') {
      this.onBotDead?.(m);
    } else if (m.t === 'killfeed') {
      this.onKillFeed?.(String(m.text || ''));
    } else if (m.t === 'player_left' || m.t === 'player_dead') {
      this.players.delete(m.pid);
      if (m.t === 'player_left') this.meta.delete(m.pid);
      this.onPlayerGone?.(m.pid);
      this.emitLobby(0);
    } else if (m.t === 'balance') {
      this.coins = m.coins ?? this.coins; if (m.reason === 'entry') this.paid = true; this.emitEco();
      if (m.reason === 'result') this.onReward?.(m.gained || 0, this.coins);
    } else if (m.t === 'pool') {
      this.pool = m.pool ?? 0; this.ready = m.ready ?? 0; this.entry = m.entry ?? this.entry; this.applyRoster(m.players || []); this.emitEco(); this.emitLobby(0);
    } else if (m.t === 'nofunds') {
      this.coins = m.coins ?? this.coins; this.emitEco(m.error === 'toolate' ? 'toolate' : 'nofunds');
    } else if (m.t === 'kicked') {
      this.emitEco('kicked');
    } else if (m.t === 'damage') {
      this.onDamage?.(Number(m.dmg) || 0, Number(m.from) || 0);
    } else if (m.t === 'roomcreated') {
      this.onRoomCreated?.(String(m.code || ''));
    } else if (m.t === 'nopass') {
      this.onNoPass?.(String(m.error || 'badpass'));
    } else if (m.t === 'voice') {
      this.voiceUrl = m.url || ''; this.onVoice?.(this.voiceUrl);
    } else if (m.t === 'rtc') {
      this.onRtc?.(m.from, m.kind, m.data);
    } else if (m.t === 'speaking') {
      this.onSpeaking?.(m.pid, !!m.on);
    } else if (m.t === 'von') {
      this.onVoiceOn?.(m.pid);
    } else if (m.t === 'attack') {
      this.onAttack?.(m.pid, Number(m.yaw) || 0);
    } else if (m.t === 'chat') {
      this.onChat?.(Number(m.pid) || 0, String(m.name || ''), String(m.text || ''));
    } else if (m.t === 'end') {
      this.coins = m.coins ?? this.coins;
      this.onEnd?.(m);
    }
  }

  private applyRoster(players: { pid: number; id?: string; name: string; hero: string; photo?: string; paid?: boolean }[]): void {
    for (const p of players) {
      if (p == null || p.pid == null) continue;
      this.meta.set(p.pid, { id: p.id, name: p.name, hero: p.hero, photo: p.photo });
      if (p.paid) this.paidPids.add(p.pid); else this.paidPids.delete(p.pid);
    }
  }

  private emitEco(msg?: string): void { this.onEco?.({ coins: this.coins, pool: this.pool, ready: this.ready, economy: this.economy, entry: this.entry, paid: this.paid, msg }); }

  pay(): void { this.sendRaw({ t: 'pay' }); }

  forceStart(): void { this.sendRaw({ t: 'forcestart' }); }
  sendRtc(to: number, kind: 'offer' | 'answer' | 'ice', data: unknown): void { this.sendRaw({ t: 'rtc', to, kind, data }); }
  sendSpeaking(on: boolean): void { this.sendRaw({ t: 'speaking', on }); }
  sendVoiceOn(): void { this.sendRaw({ t: 'von' }); }
  sendAttack(yaw: number): void { this.sendRaw({ t: 'attack', yaw }); }
  sendChat(text: string): void { const t = String(text || '').trim().slice(0, 200); if (t) this.sendRaw({ t: 'chat', text: t }); }
  peerPids(): number[] { return [...this.meta.keys()].filter((p) => p !== this.self); }
  metaName(pid: number): string { return this.meta.get(pid)?.name || ''; }

  createRoom(opts: { mobs: boolean; maxPlayers: number; entry: number; winners: number }): void { this.sendRaw({ t: 'createroom', id: this.joinMsg.id, mobs: opts.mobs, maxPlayers: opts.maxPlayers, entry: opts.entry, winners: opts.winners }); }

  sendResult(placement: number, kills: number, gold = 0): void { this.sendRaw({ t: 'result', placement, kills, gold }); }

  private emitLobby(startInMs: number): void {
    if (!this.onLobby) return;
    const _byId = new Map(); const _out = [];
    for (const [pid, v] of this.meta.entries()) { const e = { pid, name: v.name, hero: v.hero, photo: v.photo, paid: this.paidPids.has(pid) }; if (v.id) _byId.set(v.id, e); else _out.push(e); }
    const players = [..._out, ..._byId.values()]; // дедуп по id (один игрок = одна карточка)
    this.onLobby({ players, startInMs });
  }

  tick(dt: number): void {
    if (!this.connected) return;
    this.acc += dt;
    if (this.acc >= 0.05) { this.acc = 0; try { this.sendRaw({ t: 'state', ...this.getLocal() }); } catch { /* */ } }
  }

  sendCstats(s: { damage: number; interval: number; range: number; coneHalf: number; crit: number; maxHp: number; atk?: boolean }): void { this.sendRaw({ t: 'cstats', ...s }); }

  sendDamage(pid: number, dmg: number): void { this.sendRaw({ t: 'damage', target: pid, dmg }); }

  sendDead(): void { if (this.deadSent) return; this.deadSent = true; this.sendRaw({ t: 'dead' }); }

  private sendRaw(o: any): void { try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); } catch { /* */ } }

  close(): void { this.closed = true; this.paid = false; try { if (this.ws) this.ws.close(); } catch { /* */ } this.ws = null; this.connected = false; this.players.clear(); this.meta.clear(); }
}

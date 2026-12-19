// WebRTC mesh-голос для Survivors. Сигналинг — через mp-сервер.
// Presence («voice-on»): offer шлётся, только когда ОБА включили микрофон (иначе offer терялся,
// если один включил раньше другого). Инициатор — меньший pid (без glare). TURN пробивает строгий NAT.

type SignalKind = 'offer' | 'answer' | 'ice';

interface PeerRec {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
}

export class VoiceChat {
  private selfId = 0;
  private sendSignal: (to: number, kind: SignalKind, data: unknown) => void;
  private sendVoiceOn: () => void;
  private onSpeakingChange: (on: boolean) => void;
  private peers = new Map<number, PeerRec>();
  private voiceOnPids = new Set<number>(); // соседи, у кого голос включён
  private local: MediaStream | null = null;
  private _enabled = false;
  private _muted = false;
  private ac: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private speaking = false;
  private rafId = 0;
  private cfg: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      // Свой TURN (coturn на <SERVER_IP>) — пробивает симметричный NAT.
      { urls: 'stun:<SERVER_IP>:3478' },
      { urls: 'turn:<SERVER_IP>:3478', username: 'cvoice', credential: 'cv0ice_2026' },
      { urls: 'turn:<SERVER_IP>:3478?transport=tcp', username: 'cvoice', credential: 'cv0ice_2026' },
    ],
  };

  constructor(o: {
    sendSignal: (to: number, kind: SignalKind, data: unknown) => void;
    sendVoiceOn: () => void;
    onSpeakingChange: (on: boolean) => void;
  }) {
    this.sendSignal = o.sendSignal;
    this.sendVoiceOn = o.sendVoiceOn;
    this.onSpeakingChange = o.onSpeakingChange;
  }

  get enabled(): boolean { return this._enabled; }
  get muted(): boolean { return this._muted; }

  /** Запрос микрофона + запуск. Требует пользовательского жеста. */
  async enable(selfId: number): Promise<boolean> {
    this.selfId = selfId;
    if (this._enabled) return true;
    try {
      this.local = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (e) { console.warn('[voice] mic denied', e); return false; }
    this._enabled = true;
    this.setupAnalyser();
    this.sendVoiceOn(); // объявить всем «я в голосе»
    for (const pid of this.voiceOnPids) this.connectIfInitiator(pid);
    return true;
  }

  setMuted(m: boolean): void {
    this._muted = m;
    if (this.local) for (const t of this.local.getAudioTracks()) t.enabled = !m;
    if (m && this.speaking) { this.speaking = false; this.onSpeakingChange(false); }
  }

  /** Список соседей в комнате (pid реальных игроков, кроме себя). */
  setPeers(selfId: number, pids: number[]): void {
    this.selfId = selfId;
    const want = new Set(pids.filter((p) => p !== selfId));
    // закрыть соединения с ушедшими
    for (const pid of [...this.peers.keys()]) if (!want.has(pid)) this.closePeer(pid);
    for (const pid of [...this.voiceOnPids]) if (!want.has(pid)) this.voiceOnPids.delete(pid);
    if (this._enabled) this.sendVoiceOn();
  }

  /** Пришло «сосед включил голос». */
  onPeerVoiceOn(pid: number): void {
    if (pid === this.selfId) return;
    const isNew = !this.voiceOnPids.has(pid);
    this.voiceOnPids.add(pid);
    if (!this._enabled) return;
    if (isNew) this.sendVoiceOn();  // ответить, чтобы сосед узнал про меня (один раз)
    this.connectIfInitiator(pid);
  }

  /** Меньший pid — инициатор offer (детерминированно, без glare). */
  private connectIfInitiator(pid: number): void {
    if (this.selfId < pid) this.ensurePeer(pid, true);
  }

  private ensurePeer(pid: number, initiator: boolean): void {
    if (this.peers.has(pid) || !this.local) return;
    const conn = new RTCPeerConnection(this.cfg);
    for (const t of this.local.getTracks()) conn.addTrack(t, this.local);
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    (audio.style as CSSStyleDeclaration).display = 'none';
    document.body.appendChild(audio);
    conn.ontrack = (ev) => { audio.srcObject = ev.streams[0] ?? null; audio.play().catch(() => { /* */ }); };
    conn.onicecandidate = (ev) => { if (ev.candidate) this.sendSignal(pid, 'ice', ev.candidate.toJSON()); };
    conn.onconnectionstatechange = () => {
      if (conn.connectionState === 'failed' || conn.connectionState === 'closed') this.closePeer(pid);
    };
    this.peers.set(pid, { pc: conn, audio });
    if (initiator) void this.doOffer(pid);
  }

  private async doOffer(pid: number): Promise<void> {
    const p = this.peers.get(pid); if (!p) return;
    try {
      const off = await p.pc.createOffer();
      await p.pc.setLocalDescription(off);
      this.sendSignal(pid, 'offer', off);
    } catch (e) { console.warn('[voice] offer failed', e); }
  }

  async handleSignal(from: number, kind: SignalKind, data: unknown): Promise<void> {
    if (!this._enabled) return; // пока микрофон не включён — не участвуем
    let p = this.peers.get(from);
    // ответчик (больший pid) создаёт соединение при первом offer
    if (!p && kind === 'offer') { this.ensurePeer(from, false); p = this.peers.get(from); }
    if (!p) return;
    try {
      if (kind === 'offer') {
        await p.pc.setRemoteDescription(data as RTCSessionDescriptionInit);
        const ans = await p.pc.createAnswer();
        await p.pc.setLocalDescription(ans);
        this.sendSignal(from, 'answer', ans);
      } else if (kind === 'answer') {
        await p.pc.setRemoteDescription(data as RTCSessionDescriptionInit);
      } else if (kind === 'ice') {
        try { await p.pc.addIceCandidate(data as RTCIceCandidateInit); } catch { /* */ }
      }
    } catch (e) { console.warn('[voice] signal failed', e); }
  }

  private setupAnalyser(): void {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ac = new Ctx();
      const src = this.ac.createMediaStreamSource(this.local as MediaStream);
      this.analyser = this.ac.createAnalyser();
      this.analyser.fftSize = 512;
      src.connect(this.analyser);
      const buf = new Uint8Array(this.analyser.frequencyBinCount);
      let lastLoud = 0;
      const tick = (): void => {
        if (!this.analyser) return;
        this.analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i]! - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length);
        const now = performance.now();
        if (rms > 0.055 && !this._muted) lastLoud = now;
        const on = (now - lastLoud) < 350; // дебаунс отпускания
        if (on !== this.speaking) { this.speaking = on; this.onSpeakingChange(on); }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch (e) { console.warn('[voice] analyser failed', e); }
  }

  private closePeer(pid: number): void {
    const p = this.peers.get(pid); if (!p) return;
    try { p.pc.close(); } catch { /* */ }
    try { p.audio.srcObject = null; p.audio.remove(); } catch { /* */ }
    this.peers.delete(pid);
  }

  disable(): void {
    this._enabled = false;
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = 0; }
    for (const pid of [...this.peers.keys()]) this.closePeer(pid);
    this.voiceOnPids.clear();
    if (this.local) { for (const t of this.local.getTracks()) t.stop(); this.local = null; }
    if (this.ac) { try { void this.ac.close(); } catch { /* */ } this.ac = null; }
    this.analyser = null;
    if (this.speaking) { this.speaking = false; this.onSpeakingChange(false); }
  }
}

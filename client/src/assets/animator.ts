import * as pc from 'playcanvas';

interface AnimTrackLike {
  name?: string;
}

interface AnimClipLike {
  name: string;
  time: number;
  loop: boolean;
}

type EvaluatorLike = {
  clips?: AnimClipLike[];
  addClip(clip: AnimClipLike): void;
  removeClip(name: string): void;
  removeClips(): void;
  update(dt: number): void;
};

interface PcAnimApi {
  DefaultAnimBinder: new (root: pc.Entity) => unknown;
  AnimEvaluator: new (binder: unknown) => EvaluatorLike;
  AnimClip: new (track: unknown, time: number, speed: number, playing: boolean, loop: boolean) => AnimClipLike;
}

/**
 * Низкоуровневый плеер анимаций для glTF-моделей.
 * Использует pc.AnimEvaluator + pc.DefaultAnimBinder напрямую, без state graph
 * (anim component капризничает без state machine, а нам state machine не нужен).
 *
 * Важно: при каждом play() создаём СВЕЖИЙ AnimClip — иначе AnimEvaluator копит
 * state предыдущих clips, и анимации играют параллельно (визуально ускоряясь).
 */
export class Animator {
  private evaluator: EvaluatorLike;
  private tracks = new Map<string, AnimTrackLike>();
  private currentName: string | null = null;
  private hasClips: boolean;
  private speed = 1;
  private pcAny: PcAnimApi;

  constructor(entity: pc.Entity, tracks: AnimTrackLike[]) {
    this.pcAny = pc as unknown as PcAnimApi;

    const binder = new this.pcAny.DefaultAnimBinder(entity);
    this.evaluator = new this.pcAny.AnimEvaluator(binder);

    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i]!;
      const name = (t.name && t.name.length > 0) ? t.name : `clip_${i}`;
      this.tracks.set(name, t);
    }
    this.hasClips = this.tracks.size > 0;
  }

  /** Сменить активную анимацию (если такой клип есть). По умолчанию ничего не делает если такая же уже играет. */
  play(name: string | null, force = false): void {
    if (!name || !this.hasClips) return;
    if (!force && name === this.currentName) return;

    this.removeAllClips();

    const track = this.tracks.get(name);
    if (!track) {
      console.warn('[Animator] no such track:', name, 'available:', [...this.tracks.keys()]);
      return;
    }
    try {
      const clip = new this.pcAny.AnimClip(track, 0, 1, true, true);
      clip.name = name;
      this.evaluator.addClip(clip);
      this.currentName = name;
    } catch (err) {
      console.warn(`[Animator] failed to start clip ${name}:`, err);
    }
  }

  /** Принудительно перезапустить клип с нулевого времени (для разовых атакующих анимаций). */
  playOneShot(name: string | null): void {
    this.play(name, true);
  }

  /**
   * Снимает все clips из evaluator'а — гарантирует что параллельно ничего не крутится.
   * Сначала пробуем нативный removeClips(), потом fallback на ручную очистку по списку и
   * прямую очистку массива .clips (есть в PlayCanvas 2.x).
   */
  private removeAllClips(): void {
    try {
      if (typeof this.evaluator.removeClips === 'function') {
        this.evaluator.removeClips();
        this.currentName = null;
        return;
      }
    } catch { /* ignore */ }
    try {
      const arr = this.evaluator.clips;
      if (arr && Array.isArray(arr)) {
        arr.length = 0;
      }
    } catch { /* ignore */ }
    this.currentName = null;
  }

  update(dt: number): void {
    if (!this.hasClips) return;
    try {
      this.evaluator.update(dt * this.speed);
    } catch {
      this.hasClips = false;
    }
  }

  /** Множитель скорости анимации (1.0 = native). */
  setSpeed(speed: number): void {
    this.speed = speed;
  }

  /** Сбросить активную анимацию к началу (snap to rest pose). */
  resetClipTime(): void {
    const cur = this.currentName;
    if (cur) {
      this.play(cur, true);
      try { this.evaluator.update(0); } catch { /* ignore */ }
    }
  }

  hasAnimations(): boolean {
    return this.hasClips;
  }

  getCurrent(): string | null {
    return this.currentName;
  }
}

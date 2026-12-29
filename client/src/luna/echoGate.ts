// Echo gating controller: pauses/ignores speech recognition while Luna's clip or TTS plays
// plus a short acoustic tail so she doesn't hear herself from speakers.
// Barge-in by PTT immediately clears the gate.

export type PlaybackSource = "clip" | "tts";

export interface EchoGateOptions {
  /** Post-playback acoustic tail in milliseconds (default: 450 ms). */
  tailMs?: number;
  /** Called whenever the gate transitions between open (false) and closed/gated (true). */
  onGateChange?: (gated: boolean) => void;
}

export class EchoGate {
  private readonly tailMs: number;
  private readonly onGateChange?: (gated: boolean) => void;
  private readonly activeSources = new Set<PlaybackSource>();
  private tailTimer: ReturnType<typeof setTimeout> | null = null;
  private gated = false;

  constructor(opts: EchoGateOptions = {}) {
    this.tailMs = opts.tailMs ?? 450;
    this.onGateChange = opts.onGateChange;
  }

  isGated(): boolean {
    return this.gated;
  }

  beginPlayback(source: PlaybackSource): void {
    this.clearTailTimer();
    this.activeSources.add(source);
    this.setGated(true);
  }

  endPlayback(source: PlaybackSource): void {
    this.activeSources.delete(source);
    if (this.activeSources.size > 0) return;
    if (!this.gated) return;
    this.clearTailTimer();
    if (this.tailMs <= 0) {
      this.setGated(false);
      return;
    }
    this.tailTimer = setTimeout(() => {
      this.tailTimer = null;
      if (this.activeSources.size === 0) {
        this.setGated(false);
      }
    }, this.tailMs);
  }

  /** Immediate barge-in (e.g. user taps Push-to-Talk while Luna is speaking). */
  bargeIn(): void {
    this.clearTailTimer();
    this.activeSources.clear();
    this.setGated(false);
  }

  dispose(): void {
    this.clearTailTimer();
    this.activeSources.clear();
    this.gated = false;
  }

  private clearTailTimer(): void {
    if (this.tailTimer !== null) {
      clearTimeout(this.tailTimer);
      this.tailTimer = null;
    }
  }

  private setGated(next: boolean): void {
    if (this.gated === next) return;
    this.gated = next;
    this.onGateChange?.(next);
  }
}

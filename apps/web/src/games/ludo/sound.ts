/**
 * Pure Web Audio API sound synthesizer for Ludo (no external audio files).
 * Safe to call even if Web Audio is unavailable or blocked before first user gesture.
 */

class LudoSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14,
    startOffsetSec = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /** Wooden dice rattle when rolling */
  public playDiceRoll(): void {
    const freqs = [320, 460, 390, 540];
    freqs.forEach((f, idx) => {
      this.playTone(f, 0.045, 'triangle', 0.1, idx * 0.042, f * 0.72);
    });
  }

  /** Soft marimba/wood hop tick per square */
  public playHopTick(stepIndex: number): void {
    const base = 440 + Math.min(stepIndex, 6) * 42;
    this.playTone(base, 0.06, 'sine', 0.12, 0, base * 1.12);
  }

  /** Cheerful chime when rolling a 6 */
  public playSix(): void {
    this.playTone(523.25, 0.11, 'triangle', 0.14, 0);
    this.playTone(783.99, 0.18, 'triangle', 0.16, 0.09);
  }

  /** Dramatic capture swoosh + punchy thud */
  public playCapture(): void {
    this.playTone(580, 0.18, 'sawtooth', 0.12, 0, 150);
    this.playTone(170, 0.22, 'triangle', 0.18, 0.07, 65);
  }

  /** Warm star chime when landing on a safe square */
  public playSafeLanding(): void {
    this.playTone(659.25, 0.12, 'sine', 0.12, 0);
    this.playTone(987.77, 0.18, 'sine', 0.12, 0.07);
  }

  /** Celebratory arpeggio when a token enters final home */
  public playTokenHome(): void {
    this.playTone(523.25, 0.12, 'triangle', 0.14, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.14, 0.09);
    this.playTone(783.99, 0.14, 'triangle', 0.15, 0.18);
    this.playTone(1046.5, 0.26, 'triangle', 0.17, 0.27);
  }

  /** Victory fanfare */
  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.15, idx * 0.095);
    });
  }

  /** Subtle low tap when turn cancels or no moves exist */
  public playTurnPass(): void {
    this.playTone(260, 0.11, 'sine', 0.09, 0, 190);
  }
}

export const ludoSound = new LudoSoundEngine();

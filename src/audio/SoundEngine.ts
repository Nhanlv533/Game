import { AUDIO_CONFIG, type SoundEffectId } from '../data/audio';

type AudioWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

/**
 * Pure Web Audio API procedural sound synthesizer (zero external audio files, 100% original).
 * Unlocks cleanly on first user pointer/keyboard gesture and enforces per-SFX cooldowns
 * so large 200-unit battles stay crisp and never clip.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume: number = AUDIO_CONFIG.defaultVolume;
  private muted = false;
  private activeVoices = 0;
  private readonly lastPlayedMs = new Map<SoundEffectId, number>();

  constructor() {
    this.loadPreferences();
    this.bindAutoUnlock();
  }

  private loadPreferences(): void {
    try {
      const savedVol = window.localStorage.getItem(AUDIO_CONFIG.volumeStorageKey);
      if (savedVol !== null) {
        const parsed = Number(savedVol);
        if (Number.isFinite(parsed)) {
          this.volume = Math.max(0, Math.min(1, parsed));
        }
      }
      const savedMute = window.localStorage.getItem(AUDIO_CONFIG.mutedStorageKey);
      if (savedMute === 'true') {
        this.muted = true;
      }
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }

  private savePreferences(): void {
    try {
      window.localStorage.setItem(AUDIO_CONFIG.volumeStorageKey, String(this.volume));
      window.localStorage.setItem(AUDIO_CONFIG.mutedStorageKey, String(this.muted));
    } catch {
      // Ignore storage errors.
    }
  }

  private bindAutoUnlock(): void {
    const unlock = (): void => {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    const win = window as AudioWindow;
    const Ctor = win.AudioContext ?? win.webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);

      // Pre-bake 0.35s white noise buffer for bow whoosh, metallic clash, and hammer hits
      const length = Math.floor(ctx.sampleRate * 0.35);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 0x9e3779b9;
      for (let i = 0; i < length; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 0xffffffff) * 2 - 1;
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = buffer;
      return ctx;
    } catch {
      return null;
    }
  }

  getVolume(): number {
    return this.volume;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.volume > 0 && this.muted) {
      this.muted = false;
    }
    this.syncMasterGain();
    this.savePreferences();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
    this.savePreferences();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private syncMasterGain(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  play(id: SoundEffectId): void {
    if (this.muted || this.volume <= 0.001) return;
    const nowMs = performance.now();
    const cooldown = AUDIO_CONFIG.cooldownMs[id];
    const last = this.lastPlayedMs.get(id) ?? -Infinity;
    if (nowMs - last < cooldown) {
      return;
    }
    if (this.activeVoices >= AUDIO_CONFIG.maxConcurrentVoices) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
      return;
    }

    this.lastPlayedMs.set(id, nowMs);
    const t0 = ctx.currentTime;

    switch (id) {
      case 'ui_click':
        this.tone(ctx, 'triangle', 680, 520, t0, 0.045, 0.14);
        break;
      case 'select':
        this.tone(ctx, 'sine', 520, 740, t0, 0.06, 0.15);
        break;
      case 'order_move':
        this.tone(ctx, 'triangle', 360, 480, t0, 0.07, 0.16);
        break;
      case 'order_attack':
        this.tone(ctx, 'sawtooth', 320, 190, t0, 0.09, 0.16);
        this.tone(ctx, 'triangle', 480, 260, t0 + 0.02, 0.08, 0.12);
        break;
      case 'build_place':
        // Wooden thump + hammer tap
        this.tone(ctx, 'triangle', 175, 88, t0, 0.11, 0.28);
        this.noiseBurst(ctx, t0, 0.06, 1100, 0.16);
        break;
      case 'build_complete':
        // Warm rising triad chime
        this.tone(ctx, 'triangle', 440, 440, t0, 0.12, 0.18);
        this.tone(ctx, 'triangle', 554.37, 554.37, t0 + 0.09, 0.14, 0.18);
        this.tone(ctx, 'triangle', 659.25, 659.25, t0 + 0.18, 0.22, 0.2);
        break;
      case 'train_complete':
        // Crisp 2-note military ready chime
        this.tone(ctx, 'triangle', 523.25, 523.25, t0, 0.09, 0.16);
        this.tone(ctx, 'triangle', 783.99, 783.99, t0 + 0.08, 0.15, 0.18);
        break;
      case 'error':
        this.tone(ctx, 'sawtooth', 190, 145, t0, 0.11, 0.18);
        this.tone(ctx, 'sawtooth', 150, 115, t0 + 0.09, 0.13, 0.16);
        break;
      case 'melee_hit':
        // Short metallic clink + dull thud
        this.noiseBurst(ctx, t0, 0.055, 2400, 0.13);
        this.tone(ctx, 'triangle', 260, 110, t0, 0.06, 0.14);
        break;
      case 'arrow_shot':
        // High-pass bowstring twang + quick whoosh
        this.noiseBurst(ctx, t0, 0.075, 3200, 0.11);
        this.tone(ctx, 'sine', 920, 420, t0, 0.065, 0.08);
        break;
      case 'under_attack':
        // Urgent 2-pulse brass horn alert
        this.tone(ctx, 'sawtooth', 311.13, 293.66, t0, 0.18, 0.2);
        this.tone(ctx, 'sawtooth', 392.0, 369.99, t0 + 0.2, 0.24, 0.22);
        break;
      case 'age_up':
        // Heroic brass fanfare (C4 -> E4 -> G4 -> C5)
        this.tone(ctx, 'sawtooth', 261.63, 261.63, t0, 0.16, 0.18);
        this.tone(ctx, 'sawtooth', 329.63, 329.63, t0 + 0.14, 0.16, 0.18);
        this.tone(ctx, 'sawtooth', 392.0, 392.0, t0 + 0.28, 0.18, 0.2);
        this.tone(ctx, 'triangle', 523.25, 523.25, t0 + 0.44, 0.45, 0.24);
        this.tone(ctx, 'sawtooth', 523.25, 523.25, t0 + 0.44, 0.42, 0.16);
        break;
      case 'victory':
        // Triumphant major chord arpeggio
        this.tone(ctx, 'triangle', 392.0, 392.0, t0, 0.18, 0.2);
        this.tone(ctx, 'triangle', 493.88, 493.88, t0 + 0.15, 0.18, 0.2);
        this.tone(ctx, 'triangle', 587.33, 587.33, t0 + 0.3, 0.2, 0.22);
        this.tone(ctx, 'triangle', 783.99, 783.99, t0 + 0.48, 0.55, 0.26);
        break;
      case 'defeat':
        // Somber descending minor motif
        this.tone(ctx, 'triangle', 329.63, 311.13, t0, 0.25, 0.22);
        this.tone(ctx, 'triangle', 293.66, 277.18, t0 + 0.24, 0.25, 0.2);
        this.tone(ctx, 'triangle', 246.94, 220.0, t0 + 0.48, 0.5, 0.22);
        break;
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    durationSec: number,
    peakGain: number
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + durationSec);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(type === 'sawtooth' ? 1800 : 3800, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    this.activeVoices += 1;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  private noiseBurst(
    ctx: AudioContext,
    startTime: number,
    durationSec: number,
    centerFreq: number,
    peakGain: number
  ): void {
    if (!this.masterGain || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, startTime);
    filter.Q.setValueAtTime(1.4, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    this.activeVoices += 1;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(startTime);
    src.stop(startTime + durationSec + 0.02);
  }
}

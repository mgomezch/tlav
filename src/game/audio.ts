import type { VirusKind } from './types';

const BGM_VOLUME = 0.36;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private bgmBuffer: AudioBuffer | null = null;
  private bgmLoadPromise: Promise<AudioBuffer | null> | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxEnabled = true;
  private bgmEnabled = true;
  private lastShootSound = 0;

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private ensureSfxContext(): AudioContext | null {
    if (!this.sfxEnabled) return null;
    return this.ensureContext();
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (this.bgmEnabled && !this.bgmSource) {
      void this.startBgmPlayback();
    }
  }

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  public toggleSfx(): boolean {
    this.sfxEnabled = !this.sfxEnabled;
    return this.sfxEnabled;
  }

  public toggleBgm(): boolean {
    this.bgmEnabled = !this.bgmEnabled;
    if (this.bgmEnabled) {
      void this.startBgmPlayback();
    } else {
      this.stopBgmPlayback();
    }
    return this.bgmEnabled;
  }

  private async loadBgmBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.bgmBuffer) return this.bgmBuffer;
    if (!this.bgmLoadPromise) {
      this.bgmLoadPromise = fetch('./assets/cgj11.flac')
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((arr) => ctx.decodeAudioData(arr))
        .then((buf) => {
          this.bgmBuffer = buf;
          return buf;
        })
        .catch(() => {
          this.bgmLoadPromise = null;
          return null;
        });
    }
    return this.bgmLoadPromise;
  }

  private async startBgmPlayback(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const buffer = await this.loadBgmBuffer(ctx);
    // User may have toggled BGM off while fetching/decoding
    if (!buffer || !this.bgmEnabled || this.bgmSource) return;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(BGM_VOLUME, now + 0.03);
    gain.connect(ctx.destination);

    // Web Audio AudioBufferSourceNode loops at exact PCM sample boundaries (0.00ms gap)
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    source.connect(gain);
    source.start(now);

    this.bgmSource = source;
    this.bgmGain = gain;
  }

  private stopBgmPlayback(): void {
    const source = this.bgmSource;
    const gain = this.bgmGain;
    this.bgmSource = null;
    this.bgmGain = null;

    if (source && gain && this.ctx) {
      const now = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.03);
      try {
        source.stop(now + 0.035);
      } catch {
        // already stopped
      }
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
    } else if (source) {
      try {
        source.stop();
      } catch {
        // ignore
      }
      source.disconnect();
    }
  }

  public playShoot(): void {
    const now = performance.now();
    if (now - this.lastShootSound < 55) return;
    this.lastShootSound = now;

    const ctx = this.ensureSfxContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760 + Math.random() * 90, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.055);

    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  public playVirusKill(kind: VirusKind): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'orb' ? 'sine' : 'square';
    const startFreq = kind === 'orb' ? 520 : 680;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.8, t + 0.09);

    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playJump(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(840, t + 0.16);

    gain.gain.setValueAtTime(0.075, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playNodeCured(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const onset = t + i * 0.065;
      osc.frequency.setValueAtTime(freq, onset);
      gain.gain.setValueAtTime(0.11, onset);
      gain.gain.exponentialRampToValueAtTime(0.001, onset + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(onset);
      osc.stop(onset + 0.3);
    });
  }

  public playNodeInfected(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.24);

    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.27);
  }

  public playVictory(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const onset = t + i * 0.09;
      osc.frequency.setValueAtTime(freq, onset);
      gain.gain.setValueAtTime(0.12, onset);
      gain.gain.exponentialRampToValueAtTime(0.001, onset + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(onset);
      osc.stop(onset + 0.44);
    });
  }

  public playGameOver(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const notes = [330, 277.18, 220, 146.83];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const onset = t + i * 0.14;
      osc.frequency.setValueAtTime(freq, onset);
      gain.gain.setValueAtTime(0.1, onset);
      gain.gain.exponentialRampToValueAtTime(0.001, onset + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(onset);
      osc.stop(onset + 0.37);
    });
  }
}

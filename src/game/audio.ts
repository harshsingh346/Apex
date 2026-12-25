export class RaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private boostGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.36;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic synth
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 380;
      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 62;
      osc1.connect(engFilter);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 124;
      osc2.connect(engFilter);

      engFilter.connect(engGain);
      engGain.connect(master);
      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engFilter;
      this.engineGain = engGain;

      // Shared white-noise buffer for tire screech, rain, and nitro
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Tire screech bandpass noise
      const scSource = ctx.createBufferSource();
      scSource.buffer = noiseBuf;
      scSource.loop = true;
      const scFilter = ctx.createBiquadFilter();
      scFilter.type = 'bandpass';
      scFilter.frequency.value = 1850;
      scFilter.Q.value = 4.5;
      const scGain = ctx.createGain();
      scGain.gain.value = 0;
      scSource.connect(scFilter);
      scFilter.connect(scGain);
      scGain.connect(master);
      scSource.start();
      this.screechFilter = scFilter;
      this.screechGain = scGain;

      // Rain ambience loop
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = noiseBuf;
      rainSource.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1200;
      rainFilter.Q.value = 0.55;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSource.start();
      this.rainGain = rainGain;

      // Boost whoosh
      const boostSource = ctx.createBufferSource();
      boostSource.buffer = noiseBuf;
      boostSource.loop = true;
      const boostFilter = ctx.createBiquadFilter();
      boostFilter.type = 'lowpass';
      boostFilter.frequency.value = 950;
      const boostGain = ctx.createGain();
      boostGain.gain.value = 0;
      boostSource.connect(boostFilter);
      boostFilter.connect(boostGain);
      boostGain.connect(master);
      boostSource.start();
      this.boostGain = boostGain;

      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.36, this.ctx.currentTime, 0.04);
    }
  }

  public updateTelemetry(params: {
    active: boolean;
    rpm: number;
    throttle: number;
    slipRatio: number;
    isBoosting: boolean;
    rainIntensity: number;
  }): void {
    if (!this.ctx || !this.unlocked || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
      this.boostGain?.gain.setTargetAtTime(0, now, 0.06);
      this.rainGain?.gain.setTargetAtTime(params.rainIntensity * 0.05, now, 0.25);
      return;
    }

    const baseFreq = 52 + params.rpm * 145;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(280 + params.rpm * 1050 + params.throttle * 420, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.08 + params.throttle * 0.09 + params.rpm * 0.06, now, 0.05);

    if (this.screechGain && this.screechFilter) {
      const scTarget = params.slipRatio > 0.22 ? Math.min(0.14, (params.slipRatio - 0.2) * 0.19) : 0;
      this.screechGain.gain.setTargetAtTime(scTarget, now, 0.04);
      this.screechFilter.frequency.setTargetAtTime(1650 + params.slipRatio * 520, now, 0.05);
    }

    this.boostGain?.gain.setTargetAtTime(params.isBoosting ? 0.12 : 0, now, 0.05);
    this.rainGain?.gain.setTargetAtTime(params.rainIntensity * 0.14, now, 0.25);
  }

  public playImpact(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.16);
    gain.gain.setValueAtTime(Math.min(0.35, 0.12 + strength * 0.24), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playBeep(finalGo: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(finalGo ? 880 : 440, now);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (finalGo ? 0.32 : 0.16));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (finalGo ? 0.34 : 0.18));
  }

  public playLapChime(finish: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = finish ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.unlocked = false;
  }
}

// Procedural Web Audio API sound synthesizer for open-wheel racing
export class RaceAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private boostGain: GainNode | null = null;
  private muted = false;
  private started = false;

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.32;
      this.masterGain.connect(this.ctx.destination);

      // Dual harmonic open-wheel engine tone
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 950;
      this.engineGain.connect(engineFilter);
      engineFilter.connect(this.masterGain);

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 110;
      this.engineOsc1.connect(this.engineGain);
      this.engineOsc1.start();

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 220;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.5;
      this.engineOsc2.connect(subGain);
      subGain.connect(this.engineGain);
      this.engineOsc2.start();

      // Filtered noise buffer for tyre screech + nitro boost whoosh
      const bufLen = this.ctx.sampleRate * 1.5;
      const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      const screechFilter = this.ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1650;
      screechFilter.Q.value = 5;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(screechFilter);
      screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      const boostSrc = this.ctx.createBufferSource();
      boostSrc.buffer = noiseBuf;
      boostSrc.loop = true;
      const boostFilter = this.ctx.createBiquadFilter();
      boostFilter.type = 'bandpass';
      boostFilter.frequency.value = 520;
      boostFilter.Q.value = 1.4;
      this.boostGain = this.ctx.createGain();
      this.boostGain.gain.value = 0;
      boostSrc.connect(boostFilter);
      boostFilter.connect(this.boostGain);
      this.boostGain.connect(this.masterGain);
      boostSrc.start();

      this.started = true;
    } catch {
      // Ignore audio failures in restricted environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateTelemetry(rpmRatio: number, speedRatio: number, drifting: boolean, boosting: boolean, active: boolean): void {
    if (!this.started || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.screechGain || !this.boostGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.06);
      this.boostGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const baseFreq = 95 + rpmRatio * 290 + speedRatio * 140;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
    this.engineGain.gain.setTargetAtTime(0.08 + speedRatio * 0.14 + (boosting ? 0.05 : 0), now, 0.05);
    this.screechGain.gain.setTargetAtTime(drifting ? Math.min(0.14, 0.05 + speedRatio * 0.09) : 0, now, 0.04);
    this.boostGain.gain.setTargetAtTime(boosting ? 0.16 : 0, now, 0.05);
  }

  public playTone(freq: number, dur = 0.16, vol = 0.25, type: OscillatorType = 'triangle'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur);
  }

  public playCountdown(isGo: boolean): void {
    this.playTone(isGo ? 880 : 440, isGo ? 0.42 : 0.18, isGo ? 0.32 : 0.22, isGo ? 'sawtooth' : 'sine');
  }

  public playLapChime(): void {
    this.playTone(587.3, 0.12, 0.22);
    setTimeout(() => this.playTone(880, 0.22, 0.24), 90);
  }

  public playFinish(): void {
    this.playTone(523.25, 0.14, 0.22);
    setTimeout(() => this.playTone(659.25, 0.14, 0.24), 100);
    setTimeout(() => this.playTone(783.99, 0.16, 0.26), 200);
    setTimeout(() => this.playTone(1046.5, 0.36, 0.28), 320);
  }

  public playPurchase(): void {
    this.playTone(660, 0.09, 0.18);
    setTimeout(() => this.playTone(990, 0.14, 0.2), 65);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.started = false;
  }
}

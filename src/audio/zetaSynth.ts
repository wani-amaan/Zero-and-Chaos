import type { HuntedZero } from '../math/zetaCore';

export class ZetaHarmonicSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private active = false;

  isPlaying(): boolean {
    return this.active;
  }

  start(
    zeros: HuntedZero[],
    options: {
      count: number;
      volume: number;
      breakRhEnabled: boolean;
      brokenZeroIndex: number;
      brokenSigma: number;
    }
  ): void {
    this.stop();
    if (zeros.length === 0 || typeof window === 'undefined') return;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.02, Math.min(0.45, options.volume)), ctx.currentTime + 0.12);

    master.connect(compressor);
    compressor.connect(ctx.destination);

    const maxVoices = Math.min(18, Math.max(1, options.count), zeros.length);
    const baseGamma = Math.max(10, zeros[0].gamma);
    const oscList: OscillatorNode[] = [];

    for (let i = 0; i < maxVoices; i++) {
      const gamma = zeros[i].gamma;
      const ratio = gamma / baseGamma;
      let freq = 220 * Math.pow(ratio, 0.72);
      if (freq > 2200) freq = 2200 - (freq % 400);

      const isPerturbed = options.breakRhEnabled && i === options.brokenZeroIndex;
      const ampBoost = isPerturbed ? 1 + (options.brokenSigma - 0.5) * 3.8 : 1;

      const osc = ctx.createOscillator();
      osc.type = isPerturbed ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(isPerturbed ? freq * (1 + (options.brokenSigma - 0.5) * 0.08) : freq, ctx.currentTime);

      const voiceGain = ctx.createGain();
      const normWeight = Math.min(0.28, (0.35 / (1 + i * 0.6)) * ampBoost);
      voiceGain.gain.setValueAtTime(normWeight, ctx.currentTime);

      osc.connect(voiceGain);
      voiceGain.connect(master);
      osc.start();
      oscList.push(osc);
    }

    this.ctx = ctx;
    this.masterGain = master;
    this.oscillators = oscList;
    this.active = true;
  }

  setVolume(volume: number): void {
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(Math.max(0.001, Math.min(0.45, volume)), this.ctx.currentTime, 0.04);
    }
  }

  stop(): void {
    this.active = false;
    for (const osc of this.oscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
    this.oscillators = [];
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // ignore close failure
      }
      this.ctx = null;
    }
    this.masterGain = null;
  }
}
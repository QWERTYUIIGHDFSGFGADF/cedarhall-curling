'use strict';

// Zero-asset WebAudio Synthesizer for Cedarhall Curling:
// Synthesizes pebbled-ice granite rumble, broom sweeping swish, granite-on-granite clacks,
// wooden club UI ticks, and warm brass bonspiel scoring chimes with zero external audio files.

class CurlingAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.slideGain = null;
    this.slideFilter = null;
    this.sweepGain = null;
    this.sweepFilter = null;
    this.initialized = false;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Create reusable 2-second pink-tinted noise buffer for ice slide & broom strokes
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.4));
      }

      // Continuous low pebbled-ice granite rumble channel
      const slideSrc = this.ctx.createBufferSource();
      slideSrc.buffer = this.noiseBuffer;
      slideSrc.loop = true;
      this.slideFilter = this.ctx.createBiquadFilter();
      this.slideFilter.type = 'bandpass';
      this.slideFilter.frequency.value = 175;
      this.slideFilter.Q.value = 1.6;
      this.slideGain = this.ctx.createGain();
      this.slideGain.gain.value = 0;
      slideSrc.connect(this.slideFilter);
      this.slideFilter.connect(this.slideGain);
      this.slideGain.connect(this.ctx.destination);
      slideSrc.start();

      // Continuous sweeping bristle swish channel
      const sweepSrc = this.ctx.createBufferSource();
      sweepSrc.buffer = this.noiseBuffer;
      sweepSrc.loop = true;
      this.sweepFilter = this.ctx.createBiquadFilter();
      this.sweepFilter.type = 'bandpass';
      this.sweepFilter.frequency.value = 1650;
      this.sweepFilter.Q.value = 1.25;
      this.sweepGain = this.ctx.createGain();
      this.sweepGain.gain.value = 0;
      sweepSrc.connect(this.sweepFilter);
      this.sweepFilter.connect(this.sweepGain);
      this.sweepGain.connect(this.ctx.destination);
      sweepSrc.start();

      this.initialized = true;
    } catch {
      this.initialized = false;
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.muted) {
      this.updateContinuous(0, 0, 0);
    }
  }

  updateContinuous(maxStoneSpeed, sweepIntensity, timeSec) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.muted) {
      this.slideGain.gain.setTargetAtTime(0, now, 0.04);
      this.sweepGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    const slideNorm = Math.min(1, maxStoneSpeed / 9.5);
    const slideLevel = maxStoneSpeed > 0.08 ? 0.025 + slideNorm * 0.14 : 0;
    this.slideGain.gain.setTargetAtTime(slideLevel, now, 0.06);
    this.slideFilter.frequency.setTargetAtTime(110 + slideNorm * 220, now, 0.06);

    // Rhythmic side-to-side broom swish modulation (~6.5 strokes/sec)
    const strokePulse = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 20.4));
    const sweepLevel = sweepIntensity > 0.05 ? sweepIntensity * strokePulse * 0.13 : 0;
    this.sweepGain.gain.setTargetAtTime(sweepLevel, now, 0.025);
    this.sweepFilter.frequency.setTargetAtTime(1350 + strokePulse * 950, now, 0.03);
  }

  playGraniteClack(impactSpeed) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const intensity = Math.max(0.12, Math.min(1, impactSpeed / 7.5));

    // Dual resonant mineral tones characteristic of Scottish Ailsa Craig granite
    const freqs = [960 + Math.random() * 90, 1890 + Math.random() * 140, 3120];
    const gains = [0.22, 0.15, 0.07];
    const decays = [0.11, 0.07, 0.038];

    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.82, now + decays[i]);
      g.gain.setValueAtTime(gains[i] * intensity, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + decays[i]);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + decays[i] + 0.01);
    }

    // Crisp transient click burst
    if (this.noiseBuffer) {
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.24 * intensity, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      click.connect(hp);
      hp.connect(cg);
      cg.connect(this.ctx.destination);
      click.start(now, Math.random() * 1.2, 0.035);
    }
  }

  playReleaseWhoosh() {
    if (!this.initialized || !this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random(), 0.28);
  }

  playUiTick(pitchHz) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitchHz || 620, now);
    osc.frequency.exponentialRampToValueAtTime((pitchHz || 620) * 0.72, now + 0.045);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playEndChime(wonEnd, blankEnd) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = blankEnd
      ? [392, 440]
      : wonEnd
        ? [523.25, 659.25, 783.99, 1046.5]
        : [440, 392, 329.63];

    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.095;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.085, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.55);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.58);
    }
  }
}

window.CedarhallCurling = window.CedarhallCurling || {};
window.CedarhallCurling.audio = {
  CurlingAudioEngine,
};

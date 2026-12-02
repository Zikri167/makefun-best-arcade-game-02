// audio.js — fully procedural WebAudio sound: no audio files at all.
//
// Every effect is synthesised from oscillators and filtered noise;
// geom pickups climb a pentatonic ladder with the chain, and a
// bass-pulse sequencer drives the music, gaining layers as waves
// escalate. Audio starts after the first user gesture; until then
// every call is a safe no-op.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.musicTimer = 0;
    this.musicStep = 0;
    this.lastShotAt = 0;
    this.lastGeomAt = 0;
  }

  // Create the AudioContext on first gesture. Safe to call repeatedly.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.32;
    // Gentle compression keeps stacked explosions from clipping harshly.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    // Pre-render one second of white noise for explosion bursts.
    // A tiny local LCG keeps even the noise buffer reproducible —
    // no unseeded randomness anywhere in the game.
    const len = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let lcg = 0x2545f491;
    for (let i = 0; i < len; i++) {
      lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
      data[i] = (lcg / 4294967296) * 2 - 1;
    }
    this._noiseCursor = 0;
  }

  get ready() {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  // Mute toggle (M key): ramps the master gain so toggling never clicks.
  setMuted(muted) {
    this.muted = muted;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.03);
    }
  }

  dashReady() {
    this._tone({ type: 'sine', from: 1180, dur: 0.06, vol: 0.045 });
  }

  _tone({ type = 'square', from = 440, to = null, dur = 0.1, vol = 0.2, delay = 0 }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise({ dur = 0.3, vol = 0.3, from = 3000, to = 120, delay = 0, type = 'lowpass' }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    this._noiseCursor = ((this._noiseCursor || 0) + 0.137) % 0.5;
    src.start(t0, this._noiseCursor);
    src.stop(t0 + dur + 0.02);
  }

  // --- weapon & combat effects -------------------------------------------

  shoot(kind) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotAt < 0.03) return; // avoid stacking at high ROF
    this.lastShotAt = now;
    if (kind === 'laser') {
      this._tone({ type: 'sawtooth', from: 1400, to: 900, dur: 0.07, vol: 0.05 });
    } else if (kind === 'missiles') {
      this._noise({ dur: 0.16, vol: 0.1, from: 1800, to: 500, type: 'bandpass' });
    } else {
      this._tone({ type: 'square', from: 880, to: 320, dur: 0.06, vol: 0.07 });
    }
  }

  explosion(size = 1) {
    // size 0.5 = small pop, 1 = standard kill, 2+ = carrier/boss pieces.
    const s = Math.min(3, size);
    this._noise({ dur: 0.22 + 0.14 * s, vol: 0.16 + 0.1 * s, from: 2600, to: 90 });
    this._tone({ type: 'sine', from: 160 + 40 * s, to: 38, dur: 0.2 + 0.12 * s, vol: 0.22 });
    if (s > 1.4) this._noise({ dur: 0.5, vol: 0.14, from: 900, to: 60, delay: 0.05 });
  }

  enemyShoot() {
    this._tone({ type: 'triangle', from: 420, to: 180, dur: 0.09, vol: 0.045 });
  }

  // Lancer railgun: a rising charge whine, then a crack.
  lancerCharge() {
    this._tone({ type: 'sawtooth', from: 300, to: 1600, dur: 0.6, vol: 0.05 });
  }

  lancerFire() {
    this._noise({ dur: 0.14, vol: 0.16, from: 5200, to: 900, type: 'highpass' });
    this._tone({ type: 'square', from: 1800, to: 240, dur: 0.12, vol: 0.09 });
  }

  // ARC CONDUCTOR chain lightning.
  zap() {
    this._noise({ dur: 0.1, vol: 0.1, from: 6000, to: 2000, type: 'bandpass' });
    this._tone({ type: 'sawtooth', from: 2400, to: 700, dur: 0.08, vol: 0.05 });
  }

  // Multiplier milestone fanfare.
  milestone() {
    const notes = [659, 880, 1108, 1318];
    notes.forEach((f, i) => this._tone({ type: 'triangle', from: f, dur: 0.16, vol: 0.1, delay: i * 0.06 }));
  }

  // Mid-wave event stingers.
  eventSting(kind) {
    if (kind === 'rush') {
      const notes = [523, 659, 784, 1046, 784, 1046];
      notes.forEach((f, i) => this._tone({ type: 'square', from: f, dur: 0.11, vol: 0.07, delay: i * 0.07 }));
    } else {
      this._tone({ type: 'sawtooth', from: 120, to: 480, dur: 0.7, vol: 0.1 });
      this._noise({ dur: 0.7, vol: 0.08, from: 400, to: 2400, type: 'bandpass' });
    }
  }

  // Draft screen: a soft deal shuffle, then a bright pick chord.
  draftOpen() {
    this._noise({ dur: 0.18, vol: 0.06, from: 3000, to: 1200, type: 'bandpass' });
    this._tone({ type: 'triangle', from: 392, to: 587, dur: 0.2, vol: 0.08, delay: 0.05 });
  }

  draftPick() {
    const notes = [523, 784, 1046, 1568];
    notes.forEach((f, i) => this._tone({ type: 'triangle', from: f, dur: 0.22, vol: 0.11, delay: i * 0.05 }));
    this._noise({ dur: 0.25, vol: 0.05, from: 5000, to: 2000, type: 'highpass', delay: 0.08 });
  }

  playerHit() {
    this._noise({ dur: 0.4, vol: 0.3, from: 3200, to: 100 });
    this._tone({ type: 'sawtooth', from: 300, to: 40, dur: 0.35, vol: 0.2 });
  }

  shieldBreak() {
    this._tone({ type: 'triangle', from: 1200, to: 2400, dur: 0.12, vol: 0.12 });
    this._noise({ dur: 0.18, vol: 0.1, from: 4000, to: 800, type: 'highpass' });
  }

  dash() {
    this._noise({ dur: 0.16, vol: 0.1, from: 600, to: 2400, type: 'bandpass' });
  }

  bomb() {
    this._noise({ dur: 0.9, vol: 0.4, from: 5000, to: 40 });
    this._tone({ type: 'sine', from: 220, to: 26, dur: 0.85, vol: 0.4 });
    this._tone({ type: 'sawtooth', from: 90, to: 30, dur: 0.6, vol: 0.12, delay: 0.04 });
  }

  // --- pickups ------------------------------------------------------------

  // Geom chime: pitch climbs a pentatonic ladder with the chain.
  geom(chain) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGeomAt < 0.025) return;
    this.lastGeomAt = now;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const step = scale[chain % scale.length] + 12 * Math.floor(chain / 40);
    const freq = 660 * Math.pow(2, Math.min(step, 36) / 12);
    this._tone({ type: 'sine', from: freq, dur: 0.09, vol: 0.09 });
    this._tone({ type: 'triangle', from: freq * 2, dur: 0.05, vol: 0.03 });
  }

  powerup() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => this._tone({ type: 'triangle', from: f, dur: 0.12, vol: 0.11, delay: i * 0.05 }));
  }

  // Graze tick: a needle-thin blip for near misses, throttled
  // hard so a boss spiral cannot turn it into a siren. The pitch
  // sags with the diminishing-returns factor (1 cold → 0.15 hot),
  // so farming a curtain literally sounds flatter than a fresh
  // brave line — the economy is audible.
  graze(factor = 1) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastGrazeAt || 0) < 0.07) return;
    this.lastGrazeAt = now;
    const f = Math.max(0.15, Math.min(1, factor));
    this._tone({ type: 'sine', from: 1200 + 900 * f, to: 900 + 600 * f, dur: 0.05, vol: 0.05 });
  }

  // Ambush sting: a short rising snarl when a mid-wave ring closes
  // around the ship — distinct from the boss alarm's three blasts.
  ambush() {
    this._tone({ type: 'sawtooth', from: 300, to: 660, dur: 0.16, vol: 0.09 });
    this._tone({ type: 'square', from: 660, to: 990, dur: 0.12, vol: 0.06, delay: 0.08 });
  }

  extraLife() {
    const notes = [392, 523, 659, 784, 1046, 1318];
    notes.forEach((f, i) => this._tone({ type: 'triangle', from: f, dur: 0.16, vol: 0.11, delay: i * 0.06 }));
  }

  // --- event stingers -----------------------------------------------------

  waveStart() {
    this._tone({ type: 'square', from: 196, to: 392, dur: 0.18, vol: 0.09 });
    this._tone({ type: 'square', from: 392, to: 588, dur: 0.16, vol: 0.07, delay: 0.1 });
  }

  bossAlarm() {
    for (let i = 0; i < 3; i++) {
      this._tone({ type: 'sawtooth', from: 740, to: 520, dur: 0.22, vol: 0.12, delay: i * 0.3 });
    }
  }

  bossDown() {
    this._noise({ dur: 1.4, vol: 0.4, from: 4200, to: 30 });
    this._tone({ type: 'sine', from: 180, to: 24, dur: 1.2, vol: 0.4 });
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((f, i) => this._tone({ type: 'triangle', from: f, dur: 0.3, vol: 0.1, delay: 0.5 + i * 0.09 }));
  }

  gameOver() {
    const notes = [392, 330, 262, 196];
    notes.forEach((f, i) => this._tone({ type: 'triangle', from: f, dur: 0.34, vol: 0.12, delay: i * 0.22 }));
  }

  // --- music --------------------------------------------------------------
  // A 16-step bass pulse in A minor. Intensity 0..3 adds layers:
  // 0 = bass only, 1 = + offbeat hats, 2 = + arpeggio, 3 = + lead sparkle.
  updateMusic(dt, intensity, active) {
    if (!this.ready || !active) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    const stepDur = 60 / 132 / 2; // 132 BPM eighth notes
    this.musicTimer += stepDur;
    const step = this.musicStep % 32;
    this.musicStep++;
    const bassLine = [55, 55, 0, 55, 65.4, 0, 55, 49, 55, 55, 0, 55, 82.4, 73.4, 65.4, 49];
    const bass = bassLine[step % 16];
    if (bass > 0) {
      this._tone({ type: 'sawtooth', from: bass, dur: stepDur * 0.9, vol: 0.13 });
      this._tone({ type: 'sine', from: bass * 2, dur: stepDur * 0.7, vol: 0.05 });
    }
    if (intensity >= 1 && step % 2 === 1) {
      this._noise({ dur: 0.03, vol: 0.025, from: 8000, to: 6000, type: 'highpass' });
    }
    if (intensity >= 2) {
      const arp = [440, 523, 659, 880, 659, 523, 440, 392];
      const f = arp[step % arp.length];
      this._tone({ type: 'triangle', from: f, dur: stepDur * 0.8, vol: 0.035 });
    }
    if (intensity >= 3 && step % 8 === 4) {
      this._tone({ type: 'sine', from: 1760, dur: 0.2, vol: 0.03 });
    }
  }
}

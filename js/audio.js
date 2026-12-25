// Procedural Web Audio API synthesizer for monsoon ambiance & mechanical SFX
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.rainNode = null;
    this.rainGain = null;
  }

  init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.startRain();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(this.enabled ? 0.045 : 0, this.ctx.currentTime, 0.1);
    }
    return this.enabled;
  }

  startRain() {
    if (!this.ctx || this.rainNode) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.7;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = this.enabled ? 0.045 : 0;

    noise.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.ctx.destination);
    noise.start();
    this.rainNode = noise;
  }

  playTone(freq, duration = 0.15, type = 'sine', vol = 0.12) {
    if (!this.enabled || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  playJump() {
    this.playTone(240, 0.12, 'triangle', 0.08);
  }

  playMeasure() {
    this.playTone(523.25, 0.12, 'sine', 0.1);
    setTimeout(() => this.playTone(659.25, 0.18, 'sine', 0.1), 90);
  }

  playRingClick() {
    this.playTone(320, 0.06, 'square', 0.05);
  }

  playUnlock() {
    this.playTone(440, 0.14, 'triangle', 0.12);
    setTimeout(() => this.playTone(554.37, 0.14, 'triangle', 0.12), 110);
    setTimeout(() => this.playTone(659.25, 0.28, 'triangle', 0.14), 220);
  }

  playSluice() {
    if (!this.enabled || !this.ctx) return;
    this.playTone(130, 0.45, 'sawtooth', 0.08);
  }
}

window.sound = new SoundEngine();

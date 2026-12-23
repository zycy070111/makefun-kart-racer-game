// Synthesized WebAudio: engine hum that tracks speed, countdown
// beeps, pickup/boost/spin cues and a finish jingle. No audio files.
// Everything is created lazily on the first user gesture and every
// call is guarded, so the game is silent-but-fine without audio.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      // Two detuned saws through a lowpass make a decent kart putter.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 700;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();
      this.engineOsc2.start();
      return true;
    } catch {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  engine(speedRatio, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 55 + Math.abs(speedRatio) * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + Math.abs(speedRatio) * 1400, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing && !this.muted ? 0.055 : 0, t, 0.09);
  }

  tone(freq, dur, { type = 'sine', vol = 0.22, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  noise(dur, { vol = 0.18, freq = 1200, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.8;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  play(eventType) {
    if (!this.ctx || this.muted) return;
    switch (eventType) {
      case 'count-3': case 'count-2': case 'count-1':
        this.tone(440, 0.16, { type: 'square', vol: 0.14 }); break;
      case 'go':
        this.tone(880, 0.42, { type: 'square', vol: 0.16 });
        this.tone(1320, 0.42, { type: 'sine', vol: 0.12, delay: 0.02 }); break;
      case 'pickup':
        this.tone(784, 0.10, { vol: 0.18 });
        this.tone(1175, 0.14, { vol: 0.18, delay: 0.07 }); break;
      case 'item-boost': case 'drift-boost':
        this.noise(0.55, { vol: 0.20, freq: 900 });
        this.tone(320, 0.5, { type: 'sawtooth', vol: 0.10, slide: 720 }); break;
      case 'item-shield': case 'shield-pop':
        this.tone(1046, 0.22, { vol: 0.15, slide: 500 }); break;
      case 'item-kelp':
        this.tone(300, 0.2, { type: 'triangle', vol: 0.16, slide: -160 }); break;
      case 'item-seeker':
        this.tone(520, 0.45, { type: 'sawtooth', vol: 0.09, slide: 900 }); break;
      case 'spin':
        this.noise(0.4, { vol: 0.22, freq: 500 });
        this.tone(700, 0.45, { type: 'triangle', vol: 0.16, slide: -520 }); break;
      case 'bump':
        this.noise(0.12, { vol: 0.13, freq: 300 }); break;
      case 'drift-start':
        this.noise(0.35, { vol: 0.07, freq: 2400 }); break;
      case 'lap':
        this.tone(659, 0.12, { vol: 0.16 });
        this.tone(988, 0.16, { vol: 0.16, delay: 0.09 }); break;
      case 'final-lap':
        [659, 784, 1046].forEach((f, i) => this.tone(f, 0.16, { vol: 0.17, delay: i * 0.1 })); break;
      case 'finish':
        [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
          this.tone(f, 0.30, { type: 'triangle', vol: 0.20, delay: i * 0.14 }));
        this.noise(0.8, { vol: 0.06, freq: 3000, delay: 0.2 }); break;
    }
  }
}

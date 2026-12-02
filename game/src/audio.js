// Procedural audio (WebAudio): layered noise/oscillator one-shots plus a slow generative ambience
// per biome. No audio files are needed.
const SCALES = {
  cavern: [0, 3, 5, 7, 10], bellfort: [0, 2, 4, 7, 9], waterworks: [0, 2, 3, 7, 8], thicket: [0, 2, 5, 7, 9], maze: [0, 1, 5, 7, 8],
  marsh: [0, 3, 5, 6, 10], foundry: [0, 1, 3, 6, 7], citadel: [0, 2, 3, 7, 10], summit: [0, 2, 7, 9, 11], dream: [0, 4, 7, 9, 11],
};
const ROOTS = { cavern: 110, bellfort: 130.8, waterworks: 98, thicket: 123.5, maze: 92.5, marsh: 87.3, foundry: 82.4, citadel: 116.5, summit: 146.8, dream: 138.6 };

export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.biome = null; this.nextNote = 0; this.voices = []; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext; this.ctx = new C(); const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = 0.55; this.comp = c.createDynamicsCompressor(); this.master.connect(this.comp); this.comp.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
      this.music = c.createGain(); this.music.gain.value = 0.32; this.music.connect(this.master);
      // reverb from generated noise impulse
      const len = c.sampleRate * 2.8, ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      this.rev = c.createConvolver(); this.rev.buffer = ir; this.revG = c.createGain(); this.revG.gain.value = 0.5; this.rev.connect(this.revG); this.revG.connect(this.master);
      const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; this.noiseBuf = nb;
    } catch (e) { this.ctx = null; }
  }
  _noise(dur, f0, f1, q, vol, type = 'bandpass', delay = 0, rev = 0) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); if (rev) { const r = c.createGain(); r.gain.value = rev; g.connect(r); r.connect(this.rev); }
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  _tone(type, f0, f1, dur, vol, delay = 0, rev = 0, dest) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfx); if (rev) { const r = c.createGain(); r.gain.value = rev; g.connect(r); r.connect(this.rev); }
    o.start(t); o.stop(t + dur + 0.05);
  }
  play(name) {
    if (!this.ctx || this.muted) return; const N = (...a) => this._noise(...a), T = (...a) => this._tone(...a), r = () => 0.92 + Math.random() * 0.16;
    switch (name) {
      case 'slash': N(0.11, 5200 * r(), 900, 1.2, 0.34, 'bandpass'); N(0.05, 9000, 4000, 0.7, 0.12, 'highpass'); break;
      case 'slashBig': N(0.2, 3800 * r(), 500, 1.0, 0.45, 'bandpass'); T('sawtooth', 240, 70, 0.16, 0.12); break;
      case 'hit': N(0.07, 2600 * r(), 500, 0.8, 0.5, 'bandpass'); T('square', 190 * r(), 70, 0.09, 0.22); T('sine', 90, 45, 0.12, 0.4); break;
      case 'hitBig': N(0.14, 2000, 250, 0.7, 0.6, 'bandpass', 0, 0.2); T('sine', 120, 38, 0.22, 0.6); T('square', 240, 60, 0.12, 0.2); break;
      case 'kill': N(0.3, 3200, 200, 0.6, 0.45, 'bandpass', 0, 0.3); T('sine', 300, 50, 0.3, 0.4); T('triangle', 880 * r(), 1760, 0.22, 0.12, 0.03, 0.4); break;
      case 'clang': T('square', 1250 * r(), 1150, 0.12, 0.16, 0, 0.3); T('triangle', 2630, 2500, 0.22, 0.14, 0, 0.4); N(0.04, 7000, 3000, 1, 0.25, 'highpass'); break;
      case 'jump': N(0.09, 500, 1500, 0.9, 0.18, 'bandpass'); break;
      case 'djump': N(0.16, 800, 3200, 1.4, 0.2, 'bandpass'); T('sine', 520, 1040, 0.14, 0.1, 0, 0.3); break;
      case 'land': N(0.08, 420, 90, 0.7, 0.3, 'lowpass'); break;
      case 'step': N(0.035, 900 * r(), 300, 1.2, 0.07, 'bandpass'); break;
      case 'dash': N(0.2, 1500, 5200, 0.8, 0.3, 'bandpass'); N(0.12, 300, 100, 1, 0.2, 'lowpass'); break;
      case 'hurt': T('sawtooth', 300, 60, 0.3, 0.35); N(0.25, 1800, 150, 0.6, 0.5, 'bandpass', 0, 0.3); T('sine', 70, 30, 0.4, 0.6); break;
      case 'death': T('sawtooth', 220, 30, 1.1, 0.4, 0, 0.5); N(1.0, 900, 60, 0.5, 0.5, 'lowpass', 0, 0.5); break;
      case 'pickup': T('triangle', 1320 * r(), 1980, 0.08, 0.11, 0, 0.25); break;
      case 'coin': T('square', 1760 * r(), 2640, 0.05, 0.05, 0, 0.2); break;
      case 'charge': T('sine', 220, 660, 0.7, 0.12, 0, 0.4); N(0.7, 400, 3000, 2, 0.08, 'bandpass'); break;
      case 'heal': for (let i = 0; i < 4; i++) T('sine', 523 * Math.pow(1.26, i), 523 * Math.pow(1.26, i), 0.5, 0.12, i * 0.06, 0.6); break;
      case 'cast': N(0.3, 2500, 300, 0.8, 0.45, 'bandpass', 0, 0.4); T('sawtooth', 660, 110, 0.28, 0.18, 0, 0.3); break;
      case 'bow': N(0.07, 3000, 800, 2, 0.22, 'bandpass'); T('triangle', 180, 90, 0.1, 0.25); break;
      case 'grapple': N(0.12, 2000, 6000, 3, 0.2, 'bandpass'); break;
      case 'hook': T('triangle', 1400, 2100, 0.1, 0.15, 0, 0.4); N(0.25, 1200, 4200, 1, 0.25, 'bandpass'); break;
      case 'windup': T('sawtooth', 110, 220, 0.3, 0.1); break;
      case 'alert': T('square', 660, 880, 0.08, 0.07); break;
      case 'enemyAtk': N(0.14, 2200, 400, 1, 0.3, 'bandpass'); break;
      case 'spit': T('sine', 500, 140, 0.16, 0.2); N(0.1, 1500, 500, 2, 0.15, 'bandpass'); break;
      case 'slam': T('sine', 95, 28, 0.45, 0.8); N(0.35, 700, 60, 0.6, 0.6, 'lowpass', 0, 0.4); break;
      case 'thud': T('sine', 130, 40, 0.2, 0.5); N(0.12, 500, 100, 0.8, 0.3, 'lowpass'); break;
      case 'roar': T('sawtooth', 90, 55, 1.3, 0.35, 0, 0.6); T('sawtooth', 135, 70, 1.3, 0.25, 0.02, 0.6); N(1.3, 600, 200, 1.5, 0.35, 'bandpass', 0, 0.6); break;
      case 'bossDie': T('sawtooth', 200, 25, 2.2, 0.4, 0, 0.7); N(2.2, 3000, 80, 0.5, 0.5, 'bandpass', 0, 0.7); for (let i = 0; i < 6; i++) T('triangle', 440 * Math.pow(1.19, i), 440 * Math.pow(1.19, i), 1.2, 0.08, 0.6 + i * 0.12, 0.7); break;
      case 'break': N(0.3, 1200, 120, 0.7, 0.6, 'bandpass', 0, 0.3); T('square', 140, 50, 0.15, 0.25); break;
      case 'lever': T('square', 180, 120, 0.08, 0.2); T('square', 90, 70, 0.3, 0.2, 0.1); N(0.5, 300, 90, 2, 0.3, 'lowpass', 0.1, 0.3); break;
      case 'door': N(0.6, 250, 80, 1.5, 0.35, 'lowpass', 0, 0.3); break;
      case 'bench': for (let i = 0; i < 3; i++) T('sine', 392 * Math.pow(1.5, i), 392 * Math.pow(1.5, i), 1.2, 0.1, i * 0.12, 0.7); break;
      case 'ability': for (let i = 0; i < 7; i++) T('triangle', 261.6 * Math.pow(2, [0, 4, 7, 12, 16, 19, 24][i] / 12), 261.6 * Math.pow(2, [0, 4, 7, 12, 16, 19, 24][i] / 12), 1.8, 0.1, i * 0.1, 0.8); N(1.5, 500, 6000, 1, 0.12, 'bandpass', 0, 0.6); break;
      case 'token': for (let i = 0; i < 4; i++) T('sine', 660 * Math.pow(2, [0, 3, 7, 10][i] / 12), 660 * Math.pow(2, [0, 3, 7, 10][i] / 12), 1.4, 0.1, i * 0.14, 0.8); break;
      case 'seal': N(1.0, 4000, 300, 1, 0.3, 'bandpass', 0, 0.6); T('sine', 880, 220, 0.9, 0.15, 0, 0.6); break;
      case 'ui': T('triangle', 880, 990, 0.05, 0.08); break;
      case 'text': T('square', 420 * r(), 400, 0.025, 0.03); break;
    }
  }
  setBiome(b, dark) { this.biome = b; this.dark = dark; }
  // sparse generative ambience: a drone and slow bell/pad notes in the biome's scale
  update(dt) {
    const c = this.ctx; if (!c || this.muted || !this.biome) return; const now = c.currentTime;
    if (!this.drone || this.droneBiome !== this.biome) {
      if (this.drone) { const d = this.drone; d.g.gain.setTargetAtTime(0, now, 1.5); setTimeout(() => { try { d.o1.stop(); d.o2.stop(); } catch (e) { } }, 6000); }
      const root = ROOTS[this.biome] || 110; const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.16, now, 2.5);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.type = 'sawtooth'; o2.type = 'triangle'; o1.frequency.value = root / 2; o2.frequency.value = root * 0.751; o1.detune.value = -7; o2.detune.value = 6;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.music); const r = c.createGain(); r.gain.value = 0.8; g.connect(r); r.connect(this.rev); o1.start(); o2.start();
      this.drone = { g, o1, o2 }; this.droneBiome = this.biome; this.nextNote = now + 1.5;
    }
    if (now >= this.nextNote) {
      const sc = SCALES[this.biome] || SCALES.cavern, root = ROOTS[this.biome] || 110; const deg = sc[Math.floor(Math.random() * sc.length)], oct = [2, 2, 4, 4, 8][Math.floor(Math.random() * 5)];
      const fq = root * oct * Math.pow(2, deg / 12); const dur = 2.5 + Math.random() * 3;
      this._tone(Math.random() < 0.5 ? 'sine' : 'triangle', fq, fq, dur, 0.05 + Math.random() * 0.04, 0, 0.9, this.music);
      if (Math.random() < 0.35) this._tone('sine', fq * 1.5, fq * 1.5, dur * 0.8, 0.03, 0.4 + Math.random(), 0.9, this.music);
      this.nextNote = now + 1.2 + Math.random() * (this.dark ? 4.5 : 3);
    }
  }
}

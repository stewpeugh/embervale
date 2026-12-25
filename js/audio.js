// Zero-dep procedural Web Audio engine:
// Per-biome ambient musical motifs, combo/boss intensity pulse, and crisp action SFX.

const BIOME_SCALES = {
  ruins: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // warm C major pentatonic
  shrine: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0], // twilight A minor pentatonic
  cavern: [196.0, 233.08, 261.63, 311.13, 349.23, 392.0], // crystalline G minor
  foundry: [146.83, 174.61, 196.0, 220.0, 261.63, 293.66], // deep D Dorian/forge
  sanctum: [246.94, 293.66, 369.99, 440.0, 493.88, 587.33], // heroic B minor / celestial
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.muted = false;
    this.musicVol = 0.45;
    this.sfxVol = 0.72;
    this.biomeId = "ruins";
    this.intensity = 0;
    this.beatTimer = null;
    this.step = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.musicGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain.connect(this.ctx.destination);
    this.sfxGain.connect(this.ctx.destination);
    this._syncVolumes();
    this._startMusicLoop();
  }

  setSettings({ muted, musicVolume, sfxVolume }) {
    if (typeof muted === "boolean") this.muted = muted;
    if (typeof musicVolume === "number") this.musicVol = musicVolume;
    if (typeof sfxVolume === "number") this.sfxVol = sfxVolume;
    this._syncVolumes();
  }

  _syncVolumes() {
    if (!this.ctx) return;
    this.musicGain.gain.value = this.muted ? 0 : this.musicVol * 0.24;
    this.sfxGain.gain.value = this.muted ? 0 : this.sfxVol * 0.42;
  }

  setContext(biomeId, intensity = 0) {
    this.biomeId = biomeId || "ruins";
    this.intensity = Math.max(0, Math.min(1, intensity));
  }

  _startMusicLoop() {
    if (this.beatTimer) clearInterval(this.beatTimer);
    this.beatTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== "running" || this.muted || this.musicVol <= 0.01) return;
      const scale = BIOME_SCALES[this.biomeId] || BIOME_SCALES.ruins;
      const now = this.ctx.currentTime;
      const s = this.step++;

      // Warm bass drone on downbeats
      if (s % 4 === 0) {
        this._tone(this.musicGain, "triangle", scale[0] * 0.5, scale[0] * 0.5, 0.9, 0.35, now);
      }
      // Sparse ambient melody pluck
      if (s % 2 === 0 || this.intensity > 0.45) {
        const note = scale[(s * 3 + Math.floor(s / 4)) % scale.length];
        const wave = this.biomeId === "cavern" ? "sine" : this.biomeId === "foundry" ? "sawtooth" : "triangle";
        this._tone(this.musicGain, wave, note, note * 1.003, 0.32, 0.14, now);
      }
      // Dynamic rhythmic pulse during combos & boss fights
      if (this.intensity > 0.25 && s % 2 === 1) {
        this._tone(this.musicGain, "sine", 110, 48, 0.1, 0.22 * this.intensity, now);
      }
    }, 280);
  }

  _tone(dest, type, f0, f1, dur, vol, startTime = null) {
    if (!this.ctx || this.muted) return;
    const t = startTime ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise(dur, freq, vol) {
    if (!this.ctx || this.muted) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = "bandpass";
    flt.frequency.value = freq;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  playSlash(step = 0, charged = false) {
    if (charged) {
      this._noise(0.24, 650, 0.45);
      this._tone(this.sfxGain, "sawtooth", 240, 90, 0.24, 0.28);
      return;
    }
    const pitch = [520, 640, 420][step] || 520;
    this._noise(0.11, 1400 + step * 350, 0.26);
    this._tone(this.sfxGain, "triangle", pitch, pitch * 0.42, 0.11, 0.22);
  }

  playHit(crit = false) {
    if (crit) {
      this._tone(this.sfxGain, "sawtooth", 340, 95, 0.14, 0.34);
      this._tone(this.sfxGain, "triangle", 880, 1240, 0.12, 0.22);
      return;
    }
    this._tone(this.sfxGain, "square", 210, 82, 0.08, 0.18);
  }

  playDash() {
    this._noise(0.13, 2100, 0.22);
    this._tone(this.sfxGain, "sine", 320, 160, 0.12, 0.15);
  }

  playPerfectDodge() {
    const t = this.ctx?.currentTime ?? 0;
    this._tone(this.sfxGain, "sine", 587.33, 880, 0.28, 0.35, t);
    this._tone(this.sfxGain, "triangle", 1174.66, 1760, 0.32, 0.24, t + 0.04);
  }

  playBurst() {
    this._noise(0.32, 420, 0.45);
    this._tone(this.sfxGain, "sawtooth", 180, 52, 0.42, 0.42);
    this._tone(this.sfxGain, "triangle", 520, 1040, 0.28, 0.26);
  }

  playTelegraph() {
    this._tone(this.sfxGain, "sine", 980, 1320, 0.07, 0.08);
  }

  playHurt() {
    this._tone(this.sfxGain, "sawtooth", 145, 55, 0.22, 0.36);
    this._noise(0.16, 300, 0.28);
  }

  playShatter() {
    this._noise(0.28, 1900, 0.38);
    this._tone(this.sfxGain, "triangle", 760, 220, 0.26, 0.30);
  }

  playChest() {
    const t = this.ctx?.currentTime ?? 0;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone(this.sfxGain, "triangle", f, f, 0.24, 0.25, t + i * 0.065);
    });
  }

  playRankFanfare() {
    const t = this.ctx?.currentTime ?? 0;
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this._tone(this.sfxGain, "triangle", f, f, 0.42, 0.26, t + i * 0.09);
    });
  }

  playBowShot(step = 0, charged = false) {
    if (charged) {
      this._noise(0.18, 2800, 0.34);
      this._tone(this.sfxGain, "triangle", 760, 1680, 0.16, 0.26);
      this._tone(this.sfxGain, "sine", 1320, 480, 0.22, 0.2);
      return;
    }
    const base = [680, 760, 920][step] || 700;
    this._noise(0.08, 2400 + step * 300, 0.2);
    this._tone(this.sfxGain, "triangle", base, 260, 0.085, 0.18);
  }

  playFireCast(step = 0, charged = false) {
    if (charged) {
      this._noise(0.24, 540, 0.38);
      this._tone(this.sfxGain, "sawtooth", 210, 480, 0.22, 0.24);
      this._tone(this.sfxGain, "triangle", 320, 120, 0.26, 0.22);
      return;
    }
    const base = [290, 330, 240][step] || 290;
    this._noise(0.13, 780 + step * 120, 0.24);
    this._tone(this.sfxGain, "sawtooth", base, base * 0.55, 0.12, 0.16);
  }

  playFireSplash() {
    this._noise(0.2, 420, 0.3);
    this._tone(this.sfxGain, "sawtooth", 150, 48, 0.18, 0.22);
  }

  stop() {
    if (this.beatTimer) {
      clearInterval(this.beatTimer);
      this.beatTimer = null;
    }
    if (this.ctx) {
      try {
        this.ctx.suspend();
      } catch {
        // ignore
      }
    }
  }
}

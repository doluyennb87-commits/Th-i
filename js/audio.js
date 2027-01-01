// Procedural Web Audio API synthesizer for fantasy RPG SFX & ambient music

class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.musicEnabled = true;
    this.masterGain = null;
    this.noteIdx = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbientLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
    return this.muted;
  }

  startAmbientLoop() {
    if (this.musicTimer) return;
    // Gentle original fantasy-island Lydian/pentatonic harp progression (C, D, E, G, A, B, D5, E5)
    const motif = [
      261.63, 329.63, 392.0, 493.88, 392.0, 329.63,
      293.66, 369.99, 440.0, 587.33, 440.0, 369.99,
      246.94, 329.63, 392.0, 493.88, 523.25, 493.88,
      220.0, 261.63, 329.63, 392.0, 440.0, 329.63,
    ];
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.muted || !this.musicEnabled || this.ctx.state !== 'running') return;
      const freq = motif[this.noteIdx % motif.length];
      this.noteIdx++;
      this.playTone(freq, 'sine', 1.8, 0.038, 0.04, 0.9);
      if (this.noteIdx % 6 === 1) {
        this.playTone(freq * 0.5, 'triangle', 3.4, 0.024, 0.25, 1.8);
      }
      if (this.noteIdx % 12 === 4) {
        this.playTone(freq * 2, 'sine', 1.2, 0.018, 0.02, 0.8);
      }
    }, 680);
  }

  playTone(freq, type = 'sine', dur = 0.25, vol = 0.14, attack = 0.01, release = 0.18, endFreq = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.02, dur));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + release * 0.2);
  }

  playSlash(combo = 1) {
    if (!this.ctx || this.muted) return;
    const base = 240 + combo * 55;
    this.playTone(base * 1.8, 'sawtooth', 0.12, 0.07, 0.005, 0.08, base * 0.45);
    this.playTone(base * 0.9, 'triangle', 0.11, 0.09, 0.005, 0.06, 85);
  }

  playHit(isCrit = false) {
    if (!this.ctx || this.muted) return;
    this.playTone(isCrit ? 190 : 135, 'square', 0.09, isCrit ? 0.12 : 0.08, 0.004, 0.06, 52);
    if (isCrit) {
      this.playTone(720, 'sine', 0.14, 0.08, 0.005, 0.1, 1080);
    }
  }

  playSkill(element = 'anemo') {
    const map = {
      anemo: [520, 980, 'sine'],
      pyro: [220, 420, 'sawtooth'],
      hydro: [420, 760, 'sine'],
      cryo: [880, 1420, 'triangle'],
      electro: [340, 1280, 'sawtooth'],
      geo: [160, 280, 'square'],
    };
    const [f1, f2, type] = map[element] || map.anemo;
    this.playTone(f1, type, 0.3, 0.12, 0.01, 0.2, f2);
    this.playTone(f2 * 0.75, 'triangle', 0.38, 0.08, 0.04, 0.25, f1 * 1.1);
  }

  playBurst(element = 'anemo') {
    const notes = {
      anemo: [392, 523.25, 659.25, 783.99],
      pyro: [261.63, 329.63, 392, 523.25],
      hydro: [349.23, 440, 523.25, 698.46],
      cryo: [523.25, 659.25, 783.99, 1046.5],
      electro: [293.66, 369.99, 440, 587.33],
      geo: [196, 246.94, 293.66, 392],
    }[element] || [392, 523.25, 659.25, 783.99];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 'triangle', 0.55, 0.12, 0.015, 0.35), i * 55);
    });
    this.playTone(110, 'sawtooth', 0.5, 0.11, 0.02, 0.4, 58);
  }

  playSwitch() {
    this.playTone(580, 'sine', 0.14, 0.09, 0.01, 0.1, 880);
  }

  playJump() {
    this.playTone(230, 'sine', 0.16, 0.07, 0.01, 0.08, 420);
  }

  playGlideOpen() {
    this.playTone(300, 'triangle', 0.28, 0.08, 0.02, 0.15, 640);
  }

  playChestOpen() {
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((f, i) => {
      setTimeout(() => this.playTone(f, 'triangle', 0.48, 0.13, 0.01, 0.3), i * 95);
    });
  }

  playWindCrystal() {
    const chime = [783.99, 987.77, 1174.66, 1567.98];
    chime.forEach((f, i) => {
      setTimeout(() => this.playTone(f, 'sine', 0.6, 0.11, 0.01, 0.35), i * 70);
    });
  }

  playReaction() {
    this.playTone(640, 'triangle', 0.18, 0.08, 0.005, 0.12, 1120);
  }

  playWishMeteor(rarity) {
    this.playTone(220, 'sine', 0.85, 0.1, 0.05, 0.3, rarity === 5 ? 1180 : rarity === 4 ? 860 : 620);
    if (rarity === 5) {
      setTimeout(() => {
        [523.25, 659.25, 783.99, 987.77, 1318.5].forEach((f, i) => {
          setTimeout(() => this.playTone(f, 'sine', 0.9, 0.12, 0.02, 0.5), i * 85);
        });
      }, 650);
    } else if (rarity === 4) {
      setTimeout(() => {
        [440, 554.37, 659.25, 880].forEach((f, i) => {
          setTimeout(() => this.playTone(f, 'triangle', 0.65, 0.1, 0.02, 0.35), i * 80);
        });
      }, 650);
    }
  }
}

export const audio = new GameAudio();

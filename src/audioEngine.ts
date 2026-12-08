import type { DevilLaughVariant, StageTheme } from './types.ts';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxEnabled = true;
  private musicEnabled = true;
  private activeTheme: StageTheme | null = null;
  private musicTimer: number | null = null;
  private stepIndex = 0;
  private isPlayingMusic = false;

  setSettings(sfxEnabled: boolean, musicEnabled: boolean): void {
    this.sfxEnabled = sfxEnabled;
    this.musicEnabled = musicEnabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(sfxEnabled ? 0.55 : 0, this.ctx.currentTime, 0.02);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(musicEnabled ? 0.24 : 0, this.ctx.currentTime, 0.04);
    }
    if (!musicEnabled) {
      this.stopMusic();
    } else if (this.activeTheme && !this.isPlayingMusic) {
      this.startStageMusic(this.activeTheme);
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.55 : 0;
      this.musicGain.gain.value = this.musicEnabled ? 0.24 : 0;
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    target: 'sfx' | 'music' = 'sfx'
  ): void {
    if (!this.ctx) return;
    if (target === 'sfx' && !this.sfxEnabled) return;
    if (target === 'music' && !this.musicEnabled) return;
    const dest = target === 'sfx' ? this.sfxGain : this.musicGain;
    if (!dest) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJump(): void {
    this.unlock();
    if (!this.sfxEnabled) return;
    // Wing flap + heavenly lift chime
    this.playTone(310, 620, 0.14, 'triangle', 0.35, 0);
    this.playTone(540, 860, 0.12, 'sine', 0.2, 0.02);
  }

  playLand(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.playTone(130, 65, 0.07, 'sine', 0.16);
  }

  playTrapTrigger(): void {
    this.unlock();
    if (!this.sfxEnabled) return;
    this.playTone(460, 170, 0.11, 'sawtooth', 0.25);
    this.playTone(880, 620, 0.07, 'square', 0.12, 0.02);
  }

  playDeath(): void {
    this.unlock();
    if (!this.sfxEnabled) return;
    this.playTone(420, 110, 0.32, 'sawtooth', 0.34, 0);
    this.playTone(290, 75, 0.38, 'square', 0.2, 0.06);
  }

  /** Four distinct creepy & funny Devil laugh sound effects */
  playDevilLaugh(variant: DevilLaughVariant): void {
    this.unlock();
    if (!this.sfxEnabled) return;

    if (variant === 0) {
      // Deep booming "BWA-HA-HA-HA!"
      const pitches = [210, 185, 165, 145, 128];
      pitches.forEach((p, idx) => {
        const d = idx * 0.13;
        this.playTone(p, p * 0.72, 0.11, 'sawtooth', 0.34, d);
        this.playTone(p * 1.5, p * 1.1, 0.09, 'square', 0.12, d);
      });
    } else if (variant === 1) {
      // High mischievous cackle "HEE-HEE-HEE-HA!"
      const pitches = [520, 580, 640, 590, 420];
      pitches.forEach((p, idx) => {
        const d = idx * 0.1;
        this.playTone(p, p * 0.85, 0.085, 'square', 0.24, d);
        this.playTone(p * 1.25, p * 1.05, 0.08, 'triangle', 0.2, d);
      });
    } else if (variant === 2) {
      // Nasal mocking snicker "NYEH-HEH-HEH!"
      const pitches = [340, 390, 355, 415, 300];
      pitches.forEach((p, idx) => {
        const d = idx * 0.11;
        this.playTone(p, p * 1.18, 0.09, 'sawtooth', 0.25, d);
      });
    } else {
      // Chaotic descending roll laugh "MUWA-HA-HA-HA-HA!"
      const pitches = [320, 460, 400, 350, 290, 230];
      pitches.forEach((p, idx) => {
        const d = idx * 0.095;
        this.playTone(p, p * 0.68, 0.09, 'sawtooth', 0.28, d);
        this.playTone(p * 0.5, p * 0.42, 0.09, 'triangle', 0.2, d);
      });
    }
  }

  playVictory(): void {
    this.unlock();
    if (!this.sfxEnabled) return;
    // Magical Angel harp & chime fanfare
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((freq, i) => {
      const d = i * 0.075;
      this.playTone(freq, freq * 1.01, 0.42, 'triangle', 0.28, d);
      this.playTone(freq * 2, freq * 2, 0.3, 'sine', 0.12, d + 0.01);
    });
  }

  playDevilMockTap(): void {
    if (!this.sfxEnabled) return;
    this.playTone(260, 340, 0.08, 'triangle', 0.2, 0.48);
    this.playTone(340, 240, 0.1, 'sawtooth', 0.16, 0.6);
  }

  playUiClick(): void {
    this.unlock();
    if (!this.sfxEnabled) return;
    this.playTone(480, 620, 0.05, 'triangle', 0.16);
  }

  startStageMusic(theme: StageTheme): void {
    this.activeTheme = theme;
    if (!this.musicEnabled) {
      this.stopMusic();
      return;
    }
    this.unlock();
    this.stopMusic();
    this.isPlayingMusic = true;
    this.stepIndex = 0;

    const beatMs = Math.max(115, Math.round((60 / theme.musicTempoBpm / 2) * 1000));
    const bassPattern = [0, 0, 3, 2, 0, 4, 3, 1];
    const leadPattern = [0, 2, 4, 3, 5, 4, 2, 1, 0, 4, 3, 5, 6, 4, 2, 0];

    const tick = () => {
      if (!this.isPlayingMusic || !this.musicEnabled || !this.ctx) return;
      const scale = theme.musicScale;
      const root = theme.musicRootMidi;

      // Bass pulse on even eighth notes
      if (this.stepIndex % 2 === 0) {
        const degree = bassPattern[(this.stepIndex / 2) % bassPattern.length] % scale.length;
        const bassFreq = midiToFreq(root - 12 + scale[degree]);
        this.playTone(bassFreq, bassFreq * 0.99, (beatMs / 1000) * 1.6, 'triangle', 0.22, 0, 'music');
      }

      // Stage-flavored atmospheric melody
      const leadIdx = leadPattern[this.stepIndex % leadPattern.length];
      if (this.stepIndex % 3 !== 2 || theme.id > 10) {
        const deg = leadIdx % scale.length;
        const oct = leadIdx >= scale.length ? 12 : 0;
        const leadFreq = midiToFreq(root + scale[deg] + oct);
        this.playTone(
          leadFreq,
          leadFreq,
          (beatMs / 1000) * 1.15,
          theme.musicLeadWave,
          0.13,
          0,
          'music'
        );
      }

      this.stepIndex = (this.stepIndex + 1) % 32;
    };

    tick();
    this.musicTimer = window.setInterval(tick, beatMs);
  }

  stopMusic(): void {
    this.isPlayingMusic = false;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

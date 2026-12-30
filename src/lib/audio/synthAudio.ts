"use client";

/**
 * Zero-asset WebAudio procedural synthesizer for 3DPad Console.
 * Provides crisp arcade/3D spatial SFX and a lightweight rhythmic synth soundtrack.
 */
class SynthAudioEngine {
  private ctx: AudioContext | null = null;
  public musicOn = true;
  public sfxOn = true;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private playingMusic = false;

  public unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  public get isUnlocked(): boolean {
    return !!this.ctx && this.ctx.state === "running";
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = "triangle",
    vol = 0.14,
    slideTo?: number,
    delay = 0
  ) {
    if (!this.sfxOn) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, slideTo),
        t0 + dur
      );
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol = 0.14, cutoff = 900) {
    if (!this.sfxOn) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, 1.5);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;

    const gain = ctx.createGain();
    gain.gain.value = vol;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  public play(
    kind:
      | "join"
      | "leave"
      | "nav"
      | "select"
      | "tick"
      | "go"
      | "boost"
      | "shoot"
      | "boom"
      | "hit"
      | "score"
      | "jump"
      | "fall"
      | "win"
  ) {
    if (!this.sfxOn) return;
    switch (kind) {
      case "join":
        this.tone(523.25, 0.09, "sine", 0.14);
        this.tone(659.25, 0.12, "sine", 0.15, undefined, 0.07);
        this.tone(783.99, 0.16, "triangle", 0.16, undefined, 0.14);
        break;
      case "leave":
        this.tone(440, 0.12, "sine", 0.11, 260);
        break;
      case "nav":
        this.tone(420, 0.045, "triangle", 0.08, 520);
        break;
      case "select":
        this.tone(587, 0.08, "triangle", 0.14);
        this.tone(880, 0.14, "triangle", 0.15, undefined, 0.06);
        break;
      case "tick":
        this.tone(480, 0.09, "square", 0.09);
        break;
      case "go":
        this.tone(784, 0.12, "square", 0.12);
        this.tone(1046.5, 0.25, "triangle", 0.18, undefined, 0.08);
        break;
      case "boost":
        this.tone(180, 0.22, "sawtooth", 0.09, 520);
        break;
      case "shoot":
        this.tone(540, 0.11, "sawtooth", 0.11, 140);
        this.noise(0.07, 0.08, 1600);
        break;
      case "boom":
        this.noise(0.32, 0.22, 620);
        this.tone(110, 0.28, "sawtooth", 0.15, 38);
        break;
      case "hit":
        this.noise(0.11, 0.14, 1200);
        this.tone(240, 0.1, "square", 0.1, 95);
        break;
      case "score":
        this.tone(659.25, 0.09, "triangle", 0.16);
        this.tone(880, 0.11, "triangle", 0.16, undefined, 0.07);
        this.tone(1174.66, 0.22, "sine", 0.18, undefined, 0.14);
        break;
      case "jump":
        this.tone(260, 0.14, "sine", 0.12, 620);
        break;
      case "fall":
        this.tone(420, 0.35, "triangle", 0.13, 95);
        break;
      case "win":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.tone(f, 0.22, "triangle", 0.16, undefined, idx * 0.1);
        });
        break;
    }
  }

  public startMusic() {
    this.playingMusic = true;
    if (this.musicTimer) return;
    const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
    const leadNotes = [440, 523.25, 659.25, 587.33, 523.25, 659.25, 783.99, 659.25];

    this.musicTimer = setInterval(() => {
      if (!this.playingMusic || !this.musicOn || !this.ctx || this.ctx.state !== "running") {
        return;
      }
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const bFreq = bassNotes[this.step % bassNotes.length];
      const lFreq = leadNotes[(this.step >> 1) % leadNotes.length];

      // Subtle warm bass pulse
      const bOsc = ctx.createOscillator();
      const bGain = ctx.createGain();
      bOsc.type = "triangle";
      bOsc.frequency.setValueAtTime(bFreq, t);
      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(0.045, t + 0.015);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      bOsc.connect(bGain);
      bGain.connect(ctx.destination);
      bOsc.start(t);
      bOsc.stop(t + 0.21);

      // Gentle synth arpeggio on every 2nd beat
      if (this.step % 2 === 0) {
        const lOsc = ctx.createOscillator();
        const lGain = ctx.createGain();
        lOsc.type = "sine";
        lOsc.frequency.setValueAtTime(lFreq, t);
        lGain.gain.setValueAtTime(0.0001, t);
        lGain.gain.linearRampToValueAtTime(0.026, t + 0.02);
        lGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        lOsc.connect(lGain);
        lGain.connect(ctx.destination);
        lOsc.start(t);
        lOsc.stop(t + 0.25);
      }

      this.step++;
    }, 240);
  }

  public stopMusic() {
    this.playingMusic = false;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const synthAudio = new SynthAudioEngine();

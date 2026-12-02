/** Synthesized sound effects (Web Audio, no files). */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  init(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.6;
      this.master.connect(this.ctx.destination);
    }
    void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, freqEnd?: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol: number, f1: number, f2: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.2;
    const t = ctx.currentTime;
    bp.frequency.setValueAtTime(f1, t);
    bp.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t);
  }

  beep(high = false): void { this.tone(high ? 880 : 440, high ? 0.5 : 0.18, "square", 0.25); }
  thud(v: number): void {
    const k = Math.max(0.05, Math.min(1, v));
    this.tone(140, 0.18, "sine", 0.6 * k, 50);
    this.noise(0.08, 0.35 * k, 900, 200);
  }
  whoosh(): void { this.noise(0.35, 0.4, 400, 3000); }
  eliminate(): void { this.tone(600, 0.6, "sawtooth", 0.2, 80); }
  chime(): void {
    [660, 880, 1175, 1568].forEach((f, i) => this.tone(f, 0.18, "triangle", 0.25, undefined, i * 0.06));
  }
  boom(): void {
    this.tone(90, 0.7, "sine", 0.8, 30);
    this.noise(0.5, 0.5, 600, 80);
  }
  bomb(): void {
    this.tone(70, 0.5, "sine", 0.6, 28);
    this.noise(0.35, 0.4, 500, 90);
  }
  /** Lowpassed square/saw note for the fanfare (louder than other sfx). */
  private brass(freq: number, dur: number, vol: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const t = ctx.currentTime + delay;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g).connect(this.master);
    for (const type of ["square", "sawtooth"] as OscillatorType[]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
  rewind(): void {
    this.noise(0.45, 0.35, 5000, 400);
    this.tone(1400, 0.4, "sawtooth", 0.08, 200);
  }
  victoryStart(): void {
    this.noise(0.6, 0.45, 300, 4000);
    this.tone(55, 0.9, "sine", 0.9, 32, 0.45);
  }
  crownLand(): void {
    this.tone(1568, 0.8, "triangle", 0.35);
    this.tone(2093, 0.9, "sine", 0.25, undefined, 0.02);
    this.noise(1.1, 0.4, 9000, 5000);
  }
  fanfare(): void {
    [523, 659, 784].forEach((f) => this.brass(f, 0.45, 0.32));
    [523, 659, 784, 1047].forEach((f, i) => this.brass(f, i === 3 ? 0.8 : 0.18, 0.4, 0.3 + i * 0.12));
  }
  drumroll(dur = 2.6): void {
    let t = 0;
    let gap = 0.14;
    while (t < dur) {
      this.tone(120 + t * 20, 0.07, "triangle", 0.18 + 0.12 * (t / dur), 70, t);
      t += gap;
      gap = Math.max(0.035, gap * 0.93);
    }
  }
  boing(): void {
    this.tone(180, 0.35, "sine", 0.45, 720);
    this.tone(360, 0.25, "triangle", 0.2, 900, 0.03);
  }
  stinger(): void {
    this.tone(220, 0.25, "sawtooth", 0.18, 440);
    this.tone(660, 0.3, "square", 0.12, undefined, 0.08);
    this.tone(990, 0.35, "triangle", 0.15, undefined, 0.14);
  }
  victory(): void {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.3, undefined, i * 0.12));
  }
}

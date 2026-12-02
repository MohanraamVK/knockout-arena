import { type World, type Car, WORLD_W } from "./physics";

export const VICTORY_LEN = 4.5;
export const ZOOM_END = 0.6;
export const SPIN_START = 0.6;
export const SPIN_END = 1.2;
export const CROWN_AT = 1.2;
export const TEXT_AT = 1.4;
export const GOLD = "#facc15";

export type VictoryEvent = "start" | "crown" | "text" | "fanfare" | "done";

export interface Victory {
  t: number;
  dur: number;
  car: Car;
  /** Camera at the moment the animation started (e.g. end of the slow-mo zoom). */
  from: { zoom: number; x: number; y: number };
  fired: Set<VictoryEvent>;
  bursts: number[];
  baseHeading: number;
}

export function createVictory(car: Car, from: { zoom: number; x: number; y: number }, rand = Math.random): Victory {
  const dur = VICTORY_LEN;
  const n = 6 + Math.floor(rand() * 3);
  const gap = Math.min(0.35, (dur - CROWN_AT - 0.6) / n);
  return { t: 0, dur, car, from, fired: new Set(), bursts: Array.from({ length: n }, (_, i) => CROWN_AT + i * gap), baseHeading: car.heading };
}

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

/** Car scale 1 → 1.6 with a bounce over 0.6–1.2 s. */
export function victoryScale(t: number): number {
  const k = clamp01((t - SPIN_START) / (SPIN_END - SPIN_START));
  if (k <= 0) return 1;
  const c = 1.70158 * 1.4;
  const b = 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; // easeOutBack
  return 1 + 0.6 * b;
}

/** Crown drop: returns vertical offset above its resting spot (0 = landed), with a bounce. */
export function crownDrop(t: number): number | null {
  const k = (t - (CROWN_AT - 0.25)) / 0.45;
  if (k < 0) return null;
  if (k >= 1) return 0;
  const n1 = 7.5625;
  const d1 = 2.75;
  let x = k;
  let b: number;
  if (x < 1 / d1) b = n1 * x * x;
  else if (x < 2 / d1) b = n1 * (x -= 1.5 / d1) * x + 0.75;
  else if (x < 2.5 / d1) b = n1 * (x -= 2.25 / d1) * x + 0.9375;
  else b = n1 * (x -= 2.625 / d1) * x + 0.984375;
  return (1 - b) * 260;
}

export function victoryCam(v: Victory): { zoom: number; x: number; y: number; center: number } {
  const e = ease(clamp01(v.t / ZOOM_END));
  return {
    center: e,
    zoom: v.from.zoom + (1.8 - v.from.zoom) * e,
    x: v.from.x + (v.car.x - v.from.x) * e,
    y: v.from.y + (v.car.y - v.from.y) * e,
  };
}

/** Dim amount 0..0.7 over the first 0.6 s, eased back out in the last 0.3 s. */
export function victoryDim(v: Victory): number {
  return 0.7 * clamp01(v.t / ZOOM_END) * clamp01((v.dur - v.t) / 0.3);
}

function burst(world: World, x: number, y: number, color: string): void {
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const s = 220 + Math.random() * 60;
    const max = 1.1 + Math.random() * 0.5;
    world.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: max, max, color: i % 3 === 0 ? GOLD : color, size: 3, gravity: 160 });
  }
}

/** Advances the animation; spawns crown sparkles, fireworks and confetti. Returns events fired this frame. */
export function updateVictory(v: Victory, world: World, dt: number): VictoryEvent[] {
  const out: VictoryEvent[] = [];
  const fire = (e: VictoryEvent, at: number) => { if (v.t >= at && !v.fired.has(e)) { v.fired.add(e); out.push(e); } };
  fire("start", 0);
  v.t += dt;
  const c = v.car;
  c.rScale = victoryScale(v.t);
  const spin = clamp01((v.t - SPIN_START) / (SPIN_END - SPIN_START));
  c.heading = v.baseHeading + ease(spin) * Math.PI * 2;
  c.vx = 0; c.vy = 0;
  const before = v.fired.has("crown");
  fire("crown", CROWN_AT);
  if (!before && v.fired.has("crown")) {
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 120 + Math.random() * 200;
      world.particles.push({ x: c.x, y: c.y - 50, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6, max: 0.6, color: i % 2 ? GOLD : "#ffffff", size: 2.5, gravity: 0 });
    }
    world.rings.push({ x: c.x, y: c.y, r: 30, grow: 700, life: 0.7, max: 0.7, color: GOLD });
  }
  fire("text", TEXT_AT);
  fire("fanfare", TEXT_AT);
  while (v.bursts.length && v.t >= v.bursts[0]!) {
    v.bursts.shift();
    const a = Math.random() * Math.PI * 2;
    const r = 90 + Math.random() * 160;
    burst(world, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r * 0.7 - 40, c.color);
  }
  if (v.t >= CROWN_AT && Math.random() < dt * 25) {
    const max = 2.5;
    world.particles.push({ x: c.x + (Math.random() - 0.5) * WORLD_W * 1.6, y: c.y - 900, vx: (Math.random() - 0.5) * 60, vy: 80 + Math.random() * 80, life: max, max, color: Math.random() < 0.5 ? GOLD : c.color, size: 3 + Math.random() * 3, gravity: 140 });
  }
  fire("done", v.dur);
  return out;
}

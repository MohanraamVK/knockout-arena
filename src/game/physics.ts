import { type ArenaType, type Bumper, outerRadius, arenaDamping, arenaAccelScale, applyArenaForces, isFallen, updateBumpers, makeBumpers } from "./arenas";

export const WORLD_W = 1600;
export const WORLD_H = 900;
export const CX = WORLD_W / 2;
export const CY = WORLD_H / 2;
export const CAR_R = 22;
export const START_R = 400;
export const END_R = 160;
export const SHRINK_START = 15;
export const SHRINK_DUR = 90;
export const ROUND_LEN = 120;

/** Start radius: 400 for up to 6 cars, +40 per extra car (12 → 640). */
export function startRadiusFor(cars: number): number {
  return START_R + 40 * Math.max(0, cars - 6);
}
export const ACCEL = 900;
export const MAX_SPEED = 420;
export const DAMPING = 1.8;
export const BOOST_IMPULSE = 650;
export const BOOST_MASS_TIME = 0.3;
export const BOOST_COOLDOWN = 2.5;
export const RESTITUTION = 1.2;
export const FALL_MARGIN = 11;
export const FALL_TIME = 0.5;

export const NEON_COLORS = [
  "#22d3ee", "#e879f9", "#a3e635", "#facc15", "#fb7185", "#60a5fa",
  "#f97316", "#34d399", "#c084fc", "#f472b6", "#2dd4bf", "#fde047",
];

export interface Car {
  id: string;
  name: string;
  color: string;
  bot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  ix: number;
  iy: number;
  wantBoost: boolean;
  boostCd: number;
  boostUntil: number;
  alive: boolean;
  fallT: number;
  place: number;
  trail: { x: number; y: number }[];
  /** Power-up timers in seconds (0 = inactive). */
  shieldT: number;
  megaT: number;
  frozenT: number;
  /** Current radius multiplier (animates toward 1.6 while MEGA). */
  rScale: number;
  /** Host-detected idle state for humans. */
  idle: "idle" | "disc" | null;
}

export type PowerType = "shield" | "mega" | "shockwave" | "ice";
export interface Pickup { x: number; y: number; type: PowerType; age: number }
export interface Floater { x: number; y: number; text: string; color: string; life: number; max: number }

export interface Ghost {
  id: string; name: string; color: string;
  angle: number; ix: number; wantBomb: boolean;
  cd: number; age: number;
  idle?: "idle" | "disc" | null;
}
export interface Bomb {
  ghostId: string; color: string;
  sx: number; sy: number; tx: number; ty: number;
  t: number;
}

export const MEGA_SCALE = 1.6;
export const MEGA_MASS = 3;
export const FROZEN_DAMPING = 0.3;
export const FROZEN_ACCEL = 0.3;

export function carRadius(c: Car): number {
  return CAR_R * c.rScale;
}

export interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; color: string; size: number; gravity: number;
}
export interface RingFx { x: number; y: number; r: number; grow: number; life: number; max: number; color: string }

export interface World {
  cars: Car[];
  particles: Particle[];
  rings: RingFx[];
  shake: number;
  t: number;
  radius: number;
  pickups: Pickup[];
  floaters: Floater[];
  /** Round time at which the next pickup spawns. */
  nextPickup: number;
  powerupsOn: boolean;
  ghosts: Ghost[];
  bombs: Bomb[];
  /** Humans waiting to become ghosts at round time `at`. */
  ghostQueue: { id: string; at: number }[];
  /** Last bomb hit per car id, for ghost-KO credit. */
  bombHits: Record<string, { ghostId: string; t: number }>;
  ghostsOn: boolean;
  arena: ArenaType;
  bumpers: Bumper[];
  /** This round's starting arena radius (scales with car count). */
  startR: number;
}

export function createWorld(): World {
  return { cars: [], particles: [], rings: [], shake: 0, t: 0, radius: START_R, pickups: [], floaters: [], nextPickup: 0, powerupsOn: true, ghosts: [], bombs: [], ghostQueue: [], bombHits: {}, ghostsOn: true, arena: "classic", bumpers: [], startR: START_R };
}

export function arenaRadius(t: number, startR = START_R): number {
  if (t <= SHRINK_START) return startR;
  const endR = END_R * (startR / START_R);
  const k = Math.min(1, (t - SHRINK_START) / SHRINK_DUR);
  return startR + (endR - startR) * k;
}

export function makeCar(p: { id: string; name: string; color: string; bot: boolean }, x: number, y: number, heading: number): Car {
  return {
    ...p, x, y, vx: 0, vy: 0, heading, ix: 0, iy: 0, wantBoost: false,
    boostCd: 0, boostUntil: -1, alive: true, fallT: 0, place: 0, trail: [],
    shieldT: 0, megaT: 0, frozenT: 0, rScale: 1, idle: null,
  };
}

export function spawnCars(world: World, players: { id: string; name: string; color: string; bot: boolean }[]): void {
  const n = players.length;
  world.startR = startRadiusFor(n);
  const ring = world.startR * 0.6;
  world.cars = players.map((p, i) => {
    const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
    return makeCar(p, CX + Math.cos(a) * ring, CY + Math.sin(a) * ring, a + Math.PI);
  });
  world.t = 0;
  world.radius = world.startR;
  world.particles = [];
  world.rings = [];
  world.shake = 0;
  world.pickups = [];
  world.floaters = [];
  world.nextPickup = 0;
  world.ghosts = [];
  world.bombs = [];
  world.ghostQueue = [];
  world.bombHits = {};
  world.bumpers = makeBumpers(world.arena, world.startR);
}

export function distToCenter(c: { x: number; y: number }): number {
  return Math.hypot(c.x - CX, c.y - CY);
}

export function spawnSparks(world: World, x: number, y: number, color: string, n: number, speed: number): void {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    const max = 0.3 + Math.random() * 0.4;
    world.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: max, max, color, size: 2 + Math.random() * 2.5, gravity: 0 });
  }
}

export function spawnConfetti(world: World, colors: string[]): void {
  for (let i = 0; i < 220; i++) {
    const max = 2 + Math.random() * 2;
    world.particles.push({
      x: Math.random() * WORLD_W, y: -20 - Math.random() * 300,
      vx: (Math.random() - 0.5) * 120, vy: 60 + Math.random() * 160,
      life: max, max, color: colors[i % colors.length] ?? "#fff", size: 3 + Math.random() * 4, gravity: 120,
    });
  }
}

/** Effects that keep animating in every phase. */
export function updateFx(world: World, dt: number): void {
  for (const p of world.particles) {
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.gravity === 0) { p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt); }
    p.life -= dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const r of world.rings) { r.r += r.grow * dt; r.life -= dt; }
  world.rings = world.rings.filter((r) => r.life > 0);
  for (const f of world.floaters) { f.life -= dt; f.y -= 40 * dt; }
  world.floaters = world.floaters.filter((f) => f.life > 0);
  for (const p of world.pickups) p.age += dt;
  for (const b of world.bumpers) b.flash = Math.max(0, b.flash - dt);
  world.shake = Math.max(0, world.shake - dt * 40);
  for (const c of world.cars) {
    if (!c.alive && c.fallT > 0 && c.fallT < FALL_TIME) {
      c.fallT += dt;
      c.x += c.vx * dt * 0.4;
      c.y += c.vy * dt * 0.4;
    }
  }
}

export interface HitEvent { a: Car; b: Car; impact: number }
export interface StepResult { hits: HitEvent[]; eliminated: Car[]; boosts: Car[]; bumps: { bumper: Bumper; car: Car; impact: number }[] }

function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

export function step(world: World, dt: number): StepResult {
  world.t += dt;
  world.radius = outerRadius(world);
  const res: StepResult = { hits: [], eliminated: [], boosts: [], bumps: [] };
  const active = world.cars.filter((c) => c.alive);

  for (const c of active) {
    c.boostCd = Math.max(0, c.boostCd - dt);
    const target = c.megaT > 0 ? MEGA_SCALE : 1;
    const rs = ((MEGA_SCALE - 1) / 0.3) * dt;
    c.rScale = c.rScale < target ? Math.min(target, c.rScale + rs) : Math.max(target, c.rScale - rs);
    const frozen = c.frozenT > 0;
    const accel = ACCEL * (frozen ? FROZEN_ACCEL : 1) * arenaAccelScale(world);
    let ix = c.ix;
    let iy = c.iy;
    const mag = Math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; }
    if (c.wantBoost && c.boostCd <= 0) {
      let dx = Math.cos(c.heading);
      let dy = Math.sin(c.heading);
      if (mag > 0.05) { const m = Math.hypot(ix, iy); dx = ix / m; dy = iy / m; }
      c.vx += dx * BOOST_IMPULSE;
      c.vy += dy * BOOST_IMPULSE;
      c.boostCd = BOOST_COOLDOWN;
      c.boostUntil = world.t + BOOST_MASS_TIME;
      res.boosts.push(c);
      world.rings.push({ x: c.x, y: c.y, r: CAR_R, grow: 260, life: 0.35, max: 0.35, color: c.color });
    }
    c.wantBoost = false;

    const prev = Math.hypot(c.vx, c.vy);
    c.vx += ix * accel * dt;
    c.vy += iy * accel * dt;
    const sp = Math.hypot(c.vx, c.vy);
    const cap = Math.max(MAX_SPEED, prev);
    if (sp > cap) { c.vx *= cap / sp; c.vy *= cap / sp; }
    applyArenaForces(world, c, dt);
    const damp = Math.exp(-arenaDamping(world, frozen, DAMPING, FROZEN_DAMPING) * dt);
    c.vx *= damp;
    c.vy *= damp;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    const s2 = Math.hypot(c.vx, c.vy);
    if (s2 > 15) c.heading = lerpAngle(c.heading, Math.atan2(c.vy, c.vx), Math.min(1, dt * 10));
    c.trail.push({ x: c.x, y: c.y });
    if (c.trail.length > 12) c.trail.shift();
  }

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]!;
      const b = active[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const ra = carRadius(a);
      const rb = carRadius(b);
      if (d >= ra + rb || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      const ma = world.t < a.boostUntil ? 2 : 1;
      const mb = world.t < b.boostUntil ? 2 : 1;
      let ia = 1 / (ma * (a.megaT > 0 ? MEGA_MASS : 1));
      let ib = 1 / (mb * (b.megaT > 0 ? MEGA_MASS : 1));
      // SHIELD = infinite mass for impulses (unless both are shielded)
      const sa = a.shieldT > 0;
      const sb = b.shieldT > 0;
      if (sa && !sb) ia = 0;
      if (sb && !sa) ib = 0;
      const overlap = ra + rb - d;
      a.x -= nx * overlap * (ia / (ia + ib));
      a.y -= ny * overlap * (ia / (ia + ib));
      b.x += nx * overlap * (ib / (ia + ib));
      b.y += ny * overlap * (ib / (ia + ib));
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn >= 0) continue;
      const jImp = (-(1 + RESTITUTION) * vn) / (ia + ib);
      a.vx -= jImp * ia * nx;
      a.vy -= jImp * ia * ny;
      b.vx += jImp * ib * nx;
      b.vy += jImp * ib * ny;
      const impact = -vn;
      res.hits.push({ a, b, impact });
      const cx = a.x + nx * ra;
      const cy = a.y + ny * ra;
      spawnSparks(world, cx, cy, "#ffffff", Math.min(30, 6 + impact / 25), 200 + impact * 0.6);
      spawnSparks(world, cx, cy, a.color, 5, 200);
      spawnSparks(world, cx, cy, b.color, 5, 200);
      if (impact > 350) world.shake = Math.min(14, world.shake + impact / 60);
    }
  }

  res.bumps = updateBumpers(world, active);

  const out = active
    .filter((c) => isFallen(world, c, FALL_MARGIN))
    .sort((p, q) => distToCenter(q) - distToCenter(p));
  let remaining = active.length;
  for (const c of out) {
    c.alive = false;
    c.fallT = 0.0001;
    c.place = remaining--;
    clearCarPowers(c);
    res.eliminated.push(c);
    spawnSparks(world, c.x, c.y, c.color, 24, 260);
  }
  return res;
}

export function clearCarPowers(c: Car): void {
  c.shieldT = 0;
  c.megaT = 0;
  c.frozenT = 0;
}

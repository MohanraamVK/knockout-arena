import { pointClear } from "./arenas";
import {
  type Car, type World, type PowerType, type Pickup,
  CX, CY, CAR_R, carRadius, clearCarPowers, spawnSparks, distToCenter,
} from "./physics";

export const PICKUP_R = 16;
export const MAX_PICKUPS = 2;
export const FIRST_SPAWN = 3;
export const SPAWN_MIN = 6;
export const SPAWN_MAX = 9;
export const EDGE_INSET = 40;
export const CAR_CLEARANCE = 60;
export const SHOCK_RADIUS = 220;
export const SHOCK_IMPULSE = 700;

export const POWER_TYPES: PowerType[] = ["shield", "mega", "shockwave", "ice"];
export const POWER_INFO: Record<PowerType, { label: string; color: string; duration: number }> = {
  shield: { label: "SHIELD", color: "#a5f3fc", duration: 5 },
  mega: { label: "MEGA", color: "#facc15", duration: 6 },
  shockwave: { label: "SHOCKWAVE", color: "#e879f9", duration: 0 },
  ice: { label: "ICE", color: "#7dd3fc", duration: 4 },
};

export interface PowerEvents {
  collected: { car: Car; type: PowerType }[];
  /** Cars that just got frozen by ICE, with duration. */
  frozen: { car: Car; duration: number }[];
  shockwaves: Car[];
}

const nextDelay = () => SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN);

/** Finds a spawn point inside the arena away from cars, or null after a few tries. */
export function findSpawnPoint(world: World, rand = Math.random): { x: number; y: number } | null {
  const maxR = world.radius - EDGE_INSET;
  if (maxR <= 0) return null;
  const alive = world.cars.filter((c) => c.alive);
  for (let i = 0; i < 30; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * maxR;
    const x = CX + Math.cos(a) * r;
    const y = CY + Math.sin(a) * r;
    if (pointClear(world, x, y, PICKUP_R + 10) && alive.every((c) => Math.hypot(c.x - x, c.y - y) >= CAR_CLEARANCE)) return { x, y };
  }
  return null;
}

/** Applies a collected power-up to `car`. */
export function applyPower(world: World, car: Car, type: PowerType, ev: PowerEvents): void {
  const info = POWER_INFO[type];
  if (type === "shield") car.shieldT = info.duration;
  else if (type === "mega") car.megaT = info.duration;
  else if (type === "ice") {
    for (const o of world.cars) {
      if (o === car || !o.alive) continue;
      o.frozenT = info.duration;
      ev.frozen.push({ car: o, duration: info.duration });
    }
  } else {
    for (const o of world.cars) {
      if (o === car || !o.alive || o.shieldT > 0) continue;
      const dx = o.x - car.x;
      const dy = o.y - car.y;
      const d = Math.hypot(dx, dy);
      if (d >= SHOCK_RADIUS) continue;
      const k = SHOCK_IMPULSE * (1 - d / SHOCK_RADIUS) / (o.megaT > 0 ? 3 : 1);
      const nx = d > 0 ? dx / d : Math.cos(Math.random() * 7);
      const ny = d > 0 ? dy / d : Math.sin(Math.random() * 7);
      o.vx += nx * k;
      o.vy += ny * k;
    }
    world.rings.push({ x: car.x, y: car.y, r: CAR_R, grow: 520, life: 0.45, max: 0.45, color: info.color });
    world.rings.push({ x: car.x, y: car.y, r: CAR_R, grow: 340, life: 0.6, max: 0.6, color: info.color });
    world.shake = Math.min(26, world.shake + 22);
    ev.shockwaves.push(car);
  }
  world.floaters.push({ x: car.x, y: car.y - carRadius(car) - 34, text: `${info.label}!`, color: info.color, life: 1.2, max: 1.2 });
  spawnSparks(world, car.x, car.y, info.color, 26, 260);
  spawnSparks(world, car.x, car.y, "#ffffff", 12, 200);
  ev.collected.push({ car, type });
}

/** Runs timers, spawning, pickup and arena cleanup. Call after step() while playing. */
export function updatePowerups(world: World, dt: number, rand = Math.random): PowerEvents {
  const ev: PowerEvents = { collected: [], frozen: [], shockwaves: [] };
  for (const c of world.cars) {
    if (!c.alive) { clearCarPowers(c); continue; }
    c.shieldT = Math.max(0, c.shieldT - dt);
    c.megaT = Math.max(0, c.megaT - dt);
    c.frozenT = Math.max(0, c.frozenT - dt);
  }
  if (!world.powerupsOn) { world.pickups = []; return ev; }

  // remove pickups the arena shrank past
  world.pickups = world.pickups.filter((p) => distToCenter(p) <= world.radius - PICKUP_R / 2);

  if (world.nextPickup === 0) world.nextPickup = FIRST_SPAWN + rand() * (SPAWN_MAX - SPAWN_MIN);
  if (world.t >= world.nextPickup) {
    world.nextPickup = world.t + nextDelay();
    if (world.pickups.length < MAX_PICKUPS) {
      const pt = findSpawnPoint(world, rand);
      if (pt) world.pickups.push({ ...pt, type: POWER_TYPES[Math.floor(rand() * POWER_TYPES.length)] ?? "shield", age: 0 });
    }
  }

  const taken = new Set<Pickup>();
  for (const p of world.pickups) {
    for (const c of world.cars) {
      if (!c.alive || taken.has(p)) continue;
      if (Math.hypot(c.x - p.x, c.y - p.y) < carRadius(c) + PICKUP_R) {
        taken.add(p);
        applyPower(world, c, p.type, ev);
      }
    }
  }
  if (taken.size) world.pickups = world.pickups.filter((p) => !taken.has(p));
  return ev;
}

/** Ends every power-up effect (round end). */
export function clearPowerups(world: World): void {
  world.pickups = [];
  for (const c of world.cars) clearCarPowers(c);
}

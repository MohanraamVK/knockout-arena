import type { Car, World } from "./physics";
import { CX, CY, arenaRadius, carRadius } from "./physics";

export type ArenaType = "classic" | "bumpers" | "spinner" | "ice" | "donut";
export const ARENA_TYPES: ArenaType[] = ["classic", "bumpers", "spinner", "ice", "donut"];

export const ARENA_INFO: Record<ArenaType, { name: string; desc: string; accent: string }> = {
  classic: { name: "CLASSIC", desc: "last car standing", accent: "#22d3ee" },
  bumpers: { name: "BUMPERS", desc: "bounce off the posts!", accent: "#facc15" },
  spinner: { name: "SPINNER", desc: "the floor spins, hold on!", accent: "#fb923c" },
  ice: { name: "ICE RINK", desc: "no grip, good luck!", accent: "#bae6fd" },
  donut: { name: "DONUT", desc: "don't fall in the hole!", accent: "#e879f9" },
};

export const BUMPER_R = 30;
export const BUMPER_RESTITUTION = 1.5;
export const SPIN_SPEED = 0.35;
export const SPIN_DRAG = 0.6;
export const ICE_DAMPING = 0.6;
export const ICE_ACCEL = 0.8;
export const ICE_FROZEN_DAMPING = 0.2;
export const HOLE_R = 110;
export const DONUT_MIN_R = 220;
const HOLE_FALL_MARGIN = 11;

export interface Bumper { x: number; y: number; flash: number }

/** Picks the round's arena; random avoids repeating `prev` when possible. */
export function pickArena(choice: ArenaType | "random", prev: ArenaType | null, rand = Math.random): ArenaType {
  if (choice !== "random") return choice;
  const pool = ARENA_TYPES.filter((a) => a !== prev);
  return pool[Math.floor(rand() * pool.length)] ?? "classic";
}

export function makeBumpers(arena: ArenaType, startR = 400): Bumper[] {
  if (arena !== "bumpers") return [];
  const r = startR * 0.45;
  return [0, 1, 2].map((i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3 + Math.PI / 3;
    return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r, flash: 0 };
  });
}

export function outerRadius(world: World): number {
  const r = arenaRadius(world.t, world.startR);
  return world.arena === "donut" ? Math.max(DONUT_MIN_R * (world.startR / 400), r) : r;
}

export function holeRadius(world: World): number {
  return world.arena === "donut" ? HOLE_R : 0;
}

export function arenaDamping(world: World, frozen: boolean, base: number, frozenBase: number): number {
  if (world.arena === "ice") return frozen ? ICE_FROZEN_DAMPING : ICE_DAMPING;
  return frozen ? frozenBase : base;
}

export function arenaAccelScale(world: World): number {
  return world.arena === "ice" ? ICE_ACCEL : 1;
}

/** Spinner floor drag: tangential velocity ω·r·0.6 per second. */
export function applyArenaForces(world: World, c: Car, dt: number): void {
  if (world.arena !== "spinner") return;
  const dx = c.x - CX;
  const dy = c.y - CY;
  const r = Math.hypot(dx, dy);
  if (r < 1) return;
  const k = SPIN_SPEED * r * SPIN_DRAG * dt;
  c.vx += (-dy / r) * k;
  c.vy += (dx / r) * k;
}

/** True when the car's centre has fallen past the outer edge or into the donut hole. */
export function isFallen(world: World, c: Car, margin: number): boolean {
  const d = Math.hypot(c.x - CX, c.y - CY);
  if (d > world.radius + margin) return true;
  const h = holeRadius(world);
  return h > 0 && d < h - HOLE_FALL_MARGIN;
}

/** Removes posts the edge has passed; resolves car–post bounces. Returns posts that were hit. */
export function updateBumpers(world: World, cars: Car[]): { bumper: Bumper; car: Car; impact: number }[] {
  world.bumpers = world.bumpers.filter((b) => Math.hypot(b.x - CX, b.y - CY) <= world.radius);
  const hits: { bumper: Bumper; car: Car; impact: number }[] = [];
  for (const b of world.bumpers) {
    for (const c of cars) {
      const dx = c.x - b.x;
      const dy = c.y - b.y;
      const d = Math.hypot(dx, dy);
      const min = BUMPER_R + carRadius(c);
      if (d >= min || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      c.x += nx * (min - d);
      c.y += ny * (min - d);
      const vn = c.vx * nx + c.vy * ny;
      if (vn >= 0) continue;
      c.vx -= (1 + BUMPER_RESTITUTION) * vn * nx;
      c.vy -= (1 + BUMPER_RESTITUTION) * vn * ny;
      b.flash = 0.18;
      hits.push({ bumper: b, car: c, impact: -vn });
    }
  }
  return hits;
}

/** Whether a point (with clearance `pad`) is a legal spot for pickups / blasts. */
export function pointClear(world: World, x: number, y: number, pad: number): boolean {
  const d = Math.hypot(x - CX, y - CY);
  const h = holeRadius(world);
  if (h > 0 && d < h + pad) return false;
  return world.bumpers.every((b) => Math.hypot(b.x - x, b.y - y) >= BUMPER_R + pad);
}

/** Moves a bomb landing spot out of the donut hole / bumper posts. */
export function adjustBombTarget(world: World, x: number, y: number): { x: number; y: number } {
  const h = holeRadius(world);
  let dx = x - CX;
  let dy = y - CY;
  let d = Math.hypot(dx, dy);
  if (h > 0 && d < h + 20) {
    const r = Math.min(h + 20 + (world.radius - h - 20) / 2, h + 40);
    const m = d || 1;
    if (d === 0) { dx = 1; dy = 0; }
    x = CX + (dx / m) * r; y = CY + (dy / m) * r;
    d = r;
  }
  for (const b of world.bumpers) {
    const bx = x - b.x;
    const by = y - b.y;
    const bd = Math.hypot(bx, by);
    if (bd < BUMPER_R) {
      const m = bd || 1;
      x = b.x + (bd ? bx / m : 1) * BUMPER_R;
      y = b.y + (bd ? by / m : 0) * BUMPER_R;
    }
  }
  return { x, y };
}

/** Bot steering correction for arena hazards (donut hole, bumper posts). */
export function arenaSteer(world: World, car: Car, ix: number, iy: number): { ix: number; iy: number } {
  const dx = car.x - CX;
  const dy = car.y - CY;
  const d = Math.hypot(dx, dy) || 1;
  const h = holeRadius(world);
  if (h > 0 && d < h + 50) return { ix: dx / d, iy: dy / d };
  for (const b of world.bumpers) {
    const bx = car.x - b.x;
    const by = car.y - b.y;
    const bd = Math.hypot(bx, by) || 1;
    if (bd < BUMPER_R + 70 && ix * -bx + iy * -by > 0) {
      // heading toward the post: blend in a sideways push
      const k = 1 - (bd - BUMPER_R) / 70;
      ix += (bx / bd) * k * 1.5;
      iy += (by / bd) * k * 1.5;
    }
  }
  return { ix, iy };
}

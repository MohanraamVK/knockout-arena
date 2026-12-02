import { adjustBombTarget } from "./arenas";
import { type Car, type World, type Ghost, CX, CY, FALL_TIME, spawnSparks } from "./physics";

export const GHOST_DELAY = FALL_TIME + 1;
export const GHOST_OFFSET = 50;
export const GHOST_SPEED = 1.6;
export const BOMB_DIST = 140;
export const BOMB_FLIGHT = 0.5;
export const BOMB_RADIUS = 110;
export const BOMB_IMPULSE = 520;
export const BOMB_COOLDOWN = 5;
export const KO_WINDOW = 2;
export const GHOST_PURPLE = "#a855f7";

export interface GhostEvents {
  spawned: Ghost[];
  ready: string[];
  /** Ghost ids whose bomb just exploded. */
  exploded: string[];
  /** Ghost ids credited with a knockout. */
  kos: string[];
}

export const ghostRingRadius = (world: World) => world.radius + GHOST_OFFSET;

export function ghostPos(world: World, g: Ghost): { x: number; y: number } {
  const r = ghostRingRadius(world);
  return { x: CX + Math.cos(g.angle) * r, y: CY + Math.sin(g.angle) * r };
}

/** Queue eliminated humans to come back as ghosts. */
export function queueGhosts(world: World, eliminated: Car[]): void {
  if (!world.ghostsOn) return;
  for (const c of eliminated) {
    if (c.bot || world.ghosts.some((g) => g.id === c.id) || world.ghostQueue.some((q) => q.id === c.id)) continue;
    world.ghostQueue.push({ id: c.id, at: world.t + GHOST_DELAY });
  }
}

export function explodeBomb(world: World, x: number, y: number, ghostId: string): void {
  for (const c of world.cars) {
    if (!c.alive || c.shieldT > 0) continue;
    const dx = c.x - x;
    const dy = c.y - y;
    const d = Math.hypot(dx, dy);
    if (d >= BOMB_RADIUS) continue;
    const k = (BOMB_IMPULSE * (1 - d / BOMB_RADIUS)) / (c.megaT > 0 ? 3 : 1);
    const a = d > 0 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
    c.vx += Math.cos(a) * k;
    c.vy += Math.sin(a) * k;
    world.bombHits[c.id] = { ghostId, t: world.t };
  }
  world.rings.push({ x, y, r: 10, grow: 320, life: 0.4, max: 0.4, color: GHOST_PURPLE });
  spawnSparks(world, x, y, GHOST_PURPLE, 30, 280);
  spawnSparks(world, x, y, "#f0abfc", 12, 200);
  world.shake = Math.min(18, world.shake + 8);
}

/** Runs ghosts and bombs. `eliminated` = cars knocked out by this frame's step(). */
export function updateGhosts(world: World, dt: number, eliminated: Car[]): GhostEvents {
  const ev: GhostEvents = { spawned: [], ready: [], exploded: [], kos: [] };

  for (const c of eliminated) {
    const h = world.bombHits[c.id];
    if (h && world.t - h.t <= KO_WINDOW) {
      ev.kos.push(h.ghostId);
      const g = world.ghosts.find((q) => q.id === h.ghostId);
      const p = g ? ghostPos(world, g) : { x: c.x, y: c.y };
      world.floaters.push({ x: (p.x + c.x) / 2, y: (p.y + c.y) / 2 - 30, text: "GHOST KNOCKOUT! 👻", color: GHOST_PURPLE, life: 1.6, max: 1.6 });
    }
    delete world.bombHits[c.id];
  }
  queueGhosts(world, eliminated);

  world.ghostQueue = world.ghostQueue.filter((q) => {
    if (world.t < q.at) return true;
    const c = world.cars.find((k) => k.id === q.id);
    if (!c) return false;
    const g: Ghost = {
      id: c.id, name: c.name, color: c.color,
      angle: Math.atan2(c.y - CY, c.x - CX), ix: 0, wantBomb: false, cd: 0, age: 0,
    };
    world.ghosts.push(g);
    const p = ghostPos(world, g);
    world.floaters.push({ x: p.x, y: p.y - 40, text: `${c.name} RETURNS AS A GHOST 👻`, color: GHOST_PURPLE, life: 1.8, max: 1.8 });
    ev.spawned.push(g);
    return false;
  });

  for (const g of world.ghosts) {
    g.age += dt;
    g.angle += Math.max(-1, Math.min(1, g.ix)) * GHOST_SPEED * dt;
    if (g.cd > 0) {
      g.cd = Math.max(0, g.cd - dt);
      if (g.cd === 0) ev.ready.push(g.id);
    }
    if (g.wantBomb && g.cd <= 0 && !world.bombs.some((b) => b.ghostId === g.id)) {
      const p = ghostPos(world, g);
      const dx = CX - p.x;
      const dy = CY - p.y;
      const m = Math.hypot(dx, dy) || 1;
      const tgt = adjustBombTarget(world, p.x + (dx / m) * BOMB_DIST, p.y + (dy / m) * BOMB_DIST);
      world.bombs.push({ ghostId: g.id, color: g.color, sx: p.x, sy: p.y, tx: tgt.x, ty: tgt.y, t: 0 });
      g.cd = BOMB_COOLDOWN;
    }
    g.wantBomb = false;
  }

  world.bombs = world.bombs.filter((b) => {
    b.t += dt;
    if (b.t < BOMB_FLIGHT) return true;
    explodeBomb(world, b.tx, b.ty, b.ghostId);
    ev.exploded.push(b.ghostId);
    return false;
  });
  return ev;
}

export function clearGhosts(world: World): void {
  world.ghosts = [];
  world.bombs = [];
  world.ghostQueue = [];
  world.bombHits = {};
}

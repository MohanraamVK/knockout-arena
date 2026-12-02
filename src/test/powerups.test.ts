import { describe, it, expect } from "vitest";
import { createWorld, makeCar, step, CX, CY, CAR_R } from "@/game/physics";
import { applyPower, updatePowerups, findSpawnPoint, clearPowerups, type PowerEvents } from "@/game/powerups";

const car = (id: string, x: number, y: number) => makeCar({ id, name: id, color: "#fff", bot: false }, x, y, 0);
const ev = (): PowerEvents => ({ collected: [], frozen: [], shockwaves: [] });

describe("power-ups", () => {
  it("no spawn in the first 3 s, max 2 on field", () => {
    const w = createWorld();
    w.cars = [car("a", CX, CY)];
    w.t = 2.9; updatePowerups(w, 0.016, () => 0);
    expect(w.pickups.length).toBe(0);
    for (let t = 3; t < 60; t += 0.5) { w.t = t; w.cars[0]!.x = CX + 300; updatePowerups(w, 0.5); }
    expect(w.pickups.length).toBeLessThanOrEqual(2);
  });
  it("spawn point is 60 from cars and 40 inside the edge", () => {
    const w = createWorld();
    w.cars = [car("a", CX, CY)];
    for (let i = 0; i < 50; i++) {
      const p = findSpawnPoint(w)!;
      expect(Math.hypot(p.x - CX, p.y - CY)).toBeGreaterThanOrEqual(60);
      expect(Math.hypot(p.x - CX, p.y - CY)).toBeLessThanOrEqual(w.radius - 40);
    }
  });
  it("shielded car gets no knockback", () => {
    const w = createWorld();
    const a = car("a", CX, CY); const b = car("b", CX + CAR_R * 2 - 2, CY);
    a.shieldT = 5; b.vx = -300; w.cars = [a, b];
    step(w, 0.001);
    expect(a.vx).toBeCloseTo(0, 0);
    expect(b.vx).toBeGreaterThan(0);
  });
  it("shockwave pushes cars within 220 with 700×(1−d/220)", () => {
    const w = createWorld();
    const a = car("a", CX, CY); const b = car("b", CX + 110, CY); const c = car("c", CX + 300, CY);
    w.cars = [a, b, c];
    applyPower(w, a, "shockwave", ev());
    expect(b.vx).toBeCloseTo(350);
    expect(c.vx).toBe(0);
  });
  it("ice freezes only other cars; same type refreshes; elimination/round end clears", () => {
    const w = createWorld();
    const a = car("a", CX, CY); const b = car("b", CX + 100, CY); w.cars = [a, b];
    const e = ev(); applyPower(w, a, "ice", e);
    expect(a.frozenT).toBe(0); expect(b.frozenT).toBe(4); expect(e.frozen.length).toBe(1);
    applyPower(w, a, "shield", ev()); applyPower(w, a, "mega", ev());
    a.shieldT = 1; applyPower(w, a, "shield", ev());
    expect(a.shieldT).toBe(5); expect(a.megaT).toBe(6);
    clearPowerups(w);
    expect(a.shieldT + a.megaT + b.frozenT).toBe(0);
  });
});

import { updateGhosts, explodeBomb, BOMB_COOLDOWN, GHOST_DELAY } from "@/game/ghosts";
describe("ghosts", () => {
  it("humans (not bots) become ghosts after the delay; bomb cooldown and KO credit", () => {
    const w = createWorld();
    const h = car("h", CX, CY); const bot = { ...car("b", CX, CY), bot: true };
    const t1 = car("t", CX + 50, CY);
    h.alive = false; bot.alive = false; w.cars = [h, bot, t1];
    updateGhosts(w, 0.01, [h, bot]);
    w.t = GHOST_DELAY - 0.1; expect(updateGhosts(w, 0.01, []).spawned.length).toBe(0);
    w.t = GHOST_DELAY + 0.1; const ev = updateGhosts(w, 0.01, []);
    expect(ev.spawned.map((g) => g.id)).toEqual(["h"]);
    const g = w.ghosts[0]!;
    g.wantBomb = true; updateGhosts(w, 0.01, []);
    expect(w.bombs.length).toBe(1); expect(g.cd).toBe(BOMB_COOLDOWN);
    g.wantBomb = true; updateGhosts(w, 0.01, []);
    expect(w.bombs.length).toBe(1);
    explodeBomb(w, CX + 50 - 55, CY, "h");
    expect(t1.vx).toBeCloseTo(260);
    t1.alive = false;
    expect(updateGhosts(w, 0.01, [t1]).kos).toEqual(["h"]);
  });
  it("shielded cars are immune to bombs", () => {
    const w = createWorld(); const c = car("c", CX, CY); c.shieldT = 3; w.cars = [c];
    explodeBomb(w, CX - 10, CY, "x"); expect(c.vx).toBe(0);
  });
});

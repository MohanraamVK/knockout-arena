import { describe, it, expect } from "vitest";
import { createWorld, spawnCars, step, CX, CY } from "@/game/physics";
import { pickArena, HOLE_R, DONUT_MIN_R, adjustBombTarget, pointClear, BUMPER_R } from "@/game/arenas";

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: "#fff", bot: false }));
const setup = (arena: Parameters<typeof pickArena>[0] & string) => {
  const w = createWorld();
  w.arena = arena as never;
  spawnCars(w, players(2));
  return w;
};

describe("arenas", () => {
  it("random never repeats the previous arena", () => {
    for (let i = 0; i < 50; i++) expect(pickArena("random", "ice")).not.toBe("ice");
    expect(pickArena("donut", "donut")).toBe("donut");
  });
  it("bumpers: 3 posts at 45% that bounce cars with restitution 1.5", () => {
    const w = setup("bumpers");
    expect(w.bumpers).toHaveLength(3);
    const b = w.bumpers[0]!;
    expect(Math.hypot(b.x - CX, b.y - CY)).toBeCloseTo(180);
    const c = w.cars[0]!;
    c.x = b.x - BUMPER_R - 20; c.y = b.y; c.vx = 200; c.vy = 0; c.ix = 0; c.iy = 0;
    const r = step(w, 1 / 60);
    expect(r.bumps).toHaveLength(1);
    expect(c.vx).toBeLessThan(-250);
  });
  it("bumpers outside the edge disappear", () => {
    const w = setup("bumpers");
    w.t = 110; step(w, 0.001);
    expect(w.bumpers).toHaveLength(0);
  });
  it("donut: falling into the hole eliminates, outer edge stops at 220", () => {
    const w = setup("donut");
    w.cars[0]!.x = CX + 20; w.cars[0]!.y = CY;
    const r = step(w, 1 / 60);
    expect(r.eliminated.map((c) => c.id)).toEqual(["p0"]);
    w.t = 110; step(w, 0.001);
    expect(w.radius).toBe(DONUT_MIN_R);
  });
  it("donut: bomb targets and pickups avoid the hole", () => {
    const w = setup("donut");
    const t = adjustBombTarget(w, CX + 30, CY);
    expect(Math.hypot(t.x - CX, t.y - CY)).toBeGreaterThan(HOLE_R);
    expect(pointClear(w, CX + 50, CY, 16)).toBe(false);
  });
  it("ice rink slides farther than classic", () => {
    const run = (a: "ice" | "classic") => { const w = setup(a); const c = w.cars[0]!; c.vx = 300; c.vy = 0; for (let i = 0; i < 30; i++) step(w, 1 / 60); return c.vx; };
    expect(run("ice")).toBeGreaterThan(run("classic"));
  });
  it("spinner drags cars along the rotation", () => {
    const w = setup("spinner");
    const c = w.cars[0]!; c.x = CX + 200; c.y = CY; c.vx = 0; c.vy = 0;
    step(w, 0.1);
    expect(c.vy).toBeGreaterThan(0);
  });
});

describe("arena scales with car count", () => {
  it("12 cars → start 640, spawn ring 384, posts 288, donut min 352", async () => {
    const { startRadiusFor } = await import("@/game/physics");
    expect(startRadiusFor(2)).toBe(400);
    expect(startRadiusFor(6)).toBe(400);
    expect(startRadiusFor(12)).toBe(640);
    const ps = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: "#fff", bot: true }));
    const w = createWorld(); w.arena = "bumpers"; spawnCars(w, ps);
    expect(w.radius).toBe(640);
    expect(Math.hypot(w.cars[0]!.x - CX, w.cars[0]!.y - CY)).toBeCloseTo(384);
    expect(Math.hypot(w.bumpers[0]!.x - CX, w.bumpers[0]!.y - CY)).toBeCloseTo(288);
    const d = createWorld(); d.arena = "donut"; spawnCars(d, ps);
    d.t = 110; step(d, 0.001);
    expect(d.radius).toBeCloseTo(352);
  });
});

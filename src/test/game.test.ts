import { describe, expect, it } from "vitest";
import { arenaRadius, createWorld, makeCar, step, CX, CY, BOOST_COOLDOWN } from "@/game/physics";
import { makeCode } from "@/realtime/room";

describe("game rules", () => {
  it("arena stays at 400 for 10s then shrinks to 160 by 60s", () => {
    expect(arenaRadius(5)).toBe(400);
    expect(arenaRadius(15)).toBe(400);
    expect(arenaRadius(60)).toBe(280);
    expect(arenaRadius(105)).toBe(160);
    expect(arenaRadius(120)).toBe(160);
    // 12 cars → start 640, final 256
    expect(arenaRadius(0, 640)).toBe(640);
    expect(arenaRadius(110, 640)).toBe(256);
  });

  it("room codes are 4 letters without I, O, L, 0 or 1", () => {
    for (let i = 0; i < 300; i++) expect(makeCode()).toMatch(/^[A-HJKMNP-Z]{4}$/);
  });

  it("a car past radius + 11 falls off and gets last place", () => {
    const w = createWorld();
    w.cars = [
      makeCar({ id: "a", name: "A", color: "#fff", bot: false }, CX, CY, 0),
      makeCar({ id: "b", name: "B", color: "#fff", bot: false }, CX + 412, CY, 0),
    ];
    const r = step(w, 0.001);
    expect(r.eliminated.map((c) => c.id)).toEqual(["b"]);
    expect(w.cars[1]!.place).toBe(2);
  });

  it("boost has a 2.5s cooldown", () => {
    const w = createWorld();
    const c = makeCar({ id: "a", name: "A", color: "#fff", bot: false }, CX, CY, 0);
    w.cars = [c];
    c.wantBoost = true;
    step(w, 0.01);
    expect(c.boostCd).toBe(BOOST_COOLDOWN);
    const vx = c.vx;
    c.wantBoost = true;
    step(w, 0.01);
    expect(c.vx).toBeLessThan(vx);
  });
});

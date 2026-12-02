import { describe, it, expect } from "vitest";
import { createWorld, makeCar } from "@/game/physics";
import { createVictory, updateVictory, victoryScale, VICTORY_LEN } from "@/game/victory";

const run = () => {
  const w = createWorld();
  const car = makeCar({ id: "a", name: "A", color: "#f0f", bot: false }, 800, 450, 0);
  const v = createVictory(car, { zoom: 1, x: 800, y: 450 }, () => 0);
  const log: [string, number][] = [];
  for (let i = 0; i < 1000 && !v.fired.has("done"); i++) for (const e of updateVictory(v, w, 1 / 60)) log.push([e, v.t]);
  return { log, v };
};

describe("victory animation", () => {
  it("fires crown at 1.2 s, text/fanfare at 1.4 s, done at 4.5 s", () => {
    const { log } = run();
    const at = (e: string) => log.find(([n]) => n === e)?.[1] ?? -1;
    expect(at("crown")).toBeCloseTo(1.2, 1);
    expect(at("fanfare")).toBeCloseTo(1.4, 1);
    expect(log.map(([name]) => name)).not.toContain("voice");
    expect(at("done")).toBeCloseTo(VICTORY_LEN, 1);
  });
  it("car scales from 1 to 1.6", () => {
    expect(victoryScale(0.3)).toBe(1);
    expect(victoryScale(2)).toBeCloseTo(1.6);
  });
});

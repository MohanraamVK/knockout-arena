import { describe, it, expect } from "vitest";
import { createWorld, makeCar, CX, CY } from "@/game/physics";
import { Announcer, pickMvp } from "@/game/announcer";

const car = (id: string) => makeCar({ id, name: id.toUpperCase(), color: "#fff", bot: false }, CX, CY, 0);

describe("announcer credit and callouts", () => {
  it("credits last toucher within 3 s, else self-elimination; ignores soft bumps", () => {
    const w = createWorld(); const a = car("a"); const b = car("b"); const c = car("c"); w.cars = [a, b, c];
    const ann = new Announcer();
    ann.recordHits([{ a, b, impact: 50 }], 0);
    expect(ann.credit(w, b).kind).toBe("self");
    ann.recordHits([{ a, b, impact: 200 }], 1);
    w.t = 3.9; expect(ann.credit(w, b)).toEqual({ killerId: "a", kind: "hit" });
    w.t = 4.1; expect(ann.credit(w, b).kind).toBe("self");
    w.bombHits["c"] = { ghostId: "a", t: 4 };
    expect(ann.credit(w, c)).toEqual({ killerId: "a", kind: "bomb" });
  });
  it("first blood, double knockout and revenge", () => {
    const w = createWorld(); const a = car("a"); const b = car("b"); const c = car("c"); w.cars = [a, b, c];
    const ann = new Announcer();
    ann.recordHits([{ a, b, impact: 200 }, { a, b: c, impact: 200 }], 0);
    // a hit both b and c
    ann.touch["b"] = { by: "a", kind: "hit", t: 0 }; ann.touch["c"] = { by: "a", kind: "hit", t: 0 };
    ann.onEliminated(w, [b], 0); ann.onEliminated(w, [c], 0);
    const texts = [ann.current?.text, ...ann.queue.map((q) => q.text)];
    expect(texts).toContain("FIRST BLOOD!");
    expect(texts).toContain("DOUBLE KNOCKOUT!");
    expect(ann.kos["a"]).toBe(2);
    ann.touch["a"] = { by: "b", kind: "bomb", t: 0 };
    ann.onEliminated(w, [a], 0);
    expect([ann.current?.text, ...ann.queue.map((q) => q.text)]).toContain("REVENGE!");
    expect(ann.queue.length).toBeLessThanOrEqual(3);
  });
  it("MVP = most knockouts, tie broken by place", () => {
    expect(pickMvp([{ id: "a", place: 2 }, { id: "b", place: 1 }], { a: 2, b: 2 })).toBe("b");
    expect(pickMvp([{ id: "a", place: 1 }], {})).toBeNull();
  });
});

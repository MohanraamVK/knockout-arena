import { describe, it, expect } from "vitest";
import { uniqueName, idleState } from "@/game/players";

describe("unique names", () => {
  it("adds 2, 3… case-insensitively and trimmed", () => {
    expect(uniqueName("Mohan", [])).toBe("Mohan");
    expect(uniqueName(" mohan ", ["Mohan"])).toBe("mohan 2");
    expect(uniqueName("Mohan", ["Mohan", "mohan 2"])).toBe("Mohan 3");
  });
  it("stays within 12 characters", () => {
    const n = uniqueName("Alexandrinas", ["alexandrinas"]);
    expect(n).toBe("Alexandrin 2");
    expect(n.length).toBeLessThanOrEqual(12);
  });
});

describe("idle detection", () => {
  it("idle after 5 s without input, disconnected after 5 s without messages", () => {
    expect(idleState(4999, 4000, 0)).toBe(null);
    expect(idleState(5000, 4000, 0)).toBe("idle");
    expect(idleState(10000, 4000, 9000)).toBe("disc");
  });
});

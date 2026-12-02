import { describe, it, expect } from "vitest";
import { scoreKo, pickClips, playbackSpeed, type KoInfo, type Recording } from "@/game/replay";

const ko = (o: Partial<KoInfo>): KoInfo => ({ t: 10, victimId: "v", killerId: "k", kind: "hit", impact: 300, revenge: false, streak: 1, final: false, powered: false, hole: false, ...o });

describe("highlight scoring", () => {
  it("applies every bonus and penalty", () => {
    expect(scoreKo(ko({}))).toBe(30);
    expect(scoreKo(ko({ kind: "shock", impact: 400 }))).toBe(80);
    expect(scoreKo(ko({ kind: "bomb", impact: 400 }))).toBe(80);
    expect(scoreKo(ko({ revenge: true }))).toBe(60);
    expect(scoreKo(ko({ streak: 3 }))).toBe(80);
    expect(scoreKo(ko({ final: true }))).toBe(80);
    expect(scoreKo(ko({ powered: true }))).toBe(50);
    expect(scoreKo(ko({ hole: true }))).toBe(45);
    expect(scoreKo(ko({ kind: "self", killerId: null }))).toBe(0);
  });
  it("picks top 3 and skips clips overlapping a better one by >50%", () => {
    const frames = [{ t: 0 }, { t: 60 }] as Recording["frames"];
    const rec = { arena: "classic", startR: 400, roster: [], frames, events: [], kos: [
      ko({ t: 10, impact: 900 }), ko({ t: 10.5, impact: 800 }), ko({ t: 20, impact: 500 }), ko({ t: 30, impact: 400 }), ko({ t: 40, impact: 100 }),
    ] } as Recording;
    const clips = pickClips(rec);
    expect(clips.map((c) => c.ko.t)).toEqual([10, 20, 30]);
    expect(clips[0]!.start).toBe(7.5);
    expect(clips[0]!.end).toBe(11);
  });
  it("plays at 0.5x in the last 1.2 s before the knockout", () => {
    expect(playbackSpeed(8, 10)).toBe(1);
    expect(playbackSpeed(9, 10)).toBe(0.5);
  });
});

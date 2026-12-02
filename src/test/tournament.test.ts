import { describe, it, expect } from "vitest";
import { placePoints, roundPoints, createTournament, applyRound, finalRoundCallouts, leadText, awards, isOver, tournamentChampion, leaderboard, podiumRanks, afterLeaderboard } from "@/game/tournament";

const ps = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), color: "#fff", bot: false }));
const empty = { kos: {}, ghostKos: {}, selfs: {}, mvp: null };

describe("tournament scoring", () => {
  it("place points table", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 12].map(placePoints)).toEqual([10, 7, 5, 4, 3, 2, 1, 1]);
  });
  it("+2 per KO and +3 MVP only with ≥1 KO", () => {
    const st = [{ id: "a", place: 2 }, { id: "b", place: 1 }];
    expect(roundPoints({ ...empty, standings: st, kos: { a: 2 }, mvp: "a" })).toEqual({ a: 7 + 4 + 3, b: 10 });
    expect(roundPoints({ ...empty, standings: st, mvp: "b" })).toEqual({ a: 7, b: 10 });
  });
  it("accumulates totals, wins and ends after N rounds", () => {
    const t = createTournament(ps, 3);
    const rows = applyRound(t, { ...empty, standings: [{ id: "a", place: 1 }, { id: "b", place: 2 }, { id: "c", place: 3 }] });
    expect(rows.map((r) => [r.id, r.points, r.rank])).toEqual([["a", 10, 1], ["b", 7, 2], ["c", 5, 3]]);
    expect(leadText(t).text).toBe("👑 A LEADS");
    applyRound(t, { ...empty, standings: [{ id: "b", place: 1 }, { id: "a", place: 2 }, { id: "c", place: 3 }] });
    expect(leadText(t).text).toBe("TIED AT THE TOP!");
    expect(finalRoundCallouts(t)).toEqual(["FINAL ROUND!", "IT'S STILL ANYONE'S GAME!"]);
    applyRound(t, { ...empty, standings: [{ id: "c", place: 1 }, { id: "a", place: 2 }, { id: "b", place: 3 }] });
    expect(isOver(t)).toBe(true);
  });
  it("no 'anyone's game' when the gap is over 10", () => {
    const t = createTournament(ps, 2);
    applyRound(t, { ...empty, standings: [{ id: "a", place: 1 }, { id: "b", place: 3 }, { id: "c", place: 2 }], kos: { a: 4 } });
    expect(finalRoundCallouts(t)).toEqual(["FINAL ROUND!"]);
  });
  it("awards podium first place to the total points leader, not the final round winner", () => {
    const t = createTournament(ps, 5);
    for (let i = 0; i < 4; i++) applyRound(t, { ...empty, standings: [{ id: "b", place: 1 }, { id: "a", place: 2 }, { id: "c", place: 3 }] });
    applyRound(t, { ...empty, standings: [{ id: "a", place: 1 }, { id: "b", place: 2 }, { id: "c", place: 3 }], kos: { a: 1, b: 2 }, mvp: "b" });
    expect(tournamentChampion(t)?.id).toBe("b");
    expect(tournamentChampion(t)?.points).toBe(54);
    expect(leaderboard(t)[0]?.id).toBe("b");
    expect(podiumRanks(t)["b"]).toBe(1);
    expect(isOver(t)).toBe(true);
  });
  it("uses the podium ordering to select a single champion when points tie", () => {
    const t = createTournament(ps, 2);
    applyRound(t, { ...empty, standings: [{ id: "b", place: 1 }, { id: "a", place: 2 }, { id: "c", place: 3 }] });
    applyRound(t, { ...empty, standings: [{ id: "a", place: 1 }, { id: "b", place: 2 }, { id: "c", place: 3 }] });
    expect(tournamentChampion(t)?.id).toBe("a");
    expect(podiumRanks(t)).toEqual({ a: 1, b: 2, c: 3 });
  });
  it("advances the final leaderboard to the podium after round 5 of 5", () => {
    expect(afterLeaderboard({ round: 5, totalRounds: 5 })).toBe("podium");
  });
  it("advances an earlier leaderboard to another round", () => {
    expect(afterLeaderboard({ round: 4, totalRounds: 5 })).toBe("round");
  });
  it("awards only when earned", () => {
    const t = createTournament(ps, 3);
    applyRound(t, { ...empty, standings: [{ id: "a", place: 1 }, { id: "b", place: 2 }, { id: "c", place: 3 }], selfs: { c: 1 } });
    expect(awards(t).map((a) => [a.title, a.name])).toEqual([["Most round wins", "A"], ["Most self-eliminations", "C"]]);
  });
});

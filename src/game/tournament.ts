export const PLACE_POINTS = [10, 7, 5, 4, 3, 2];
export const KO_POINTS = 2;
export const MVP_BONUS = 3;
export const BETWEEN_ROUNDS_S = 8;

export interface TPlayer {
  id: string; name: string; color: string; bot: boolean;
  points: number; kos: number; ghostKos: number; wins: number; selfs: number;
}
export interface Tournament { totalRounds: number; round: number; players: TPlayer[] }
export interface RoundInput {
  standings: { id: string; place: number }[];
  kos: Record<string, number>;
  ghostKos: Record<string, number>;
  selfs: Record<string, number>;
  mvp: string | null;
}
export interface Row { id: string; name: string; color: string; points: number; gained: number; rank: number; prevRank: number }

export function placePoints(place: number): number {
  return place >= 1 ? PLACE_POINTS[place - 1] ?? 1 : 1;
}

/** Points gained this round per player: place + 2/KO + 3 for MVP (MVP must have ≥1 KO). */
export function roundPoints(r: RoundInput): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of r.standings) {
    out[s.id] = placePoints(s.place) + KO_POINTS * (r.kos[s.id] ?? 0) + (r.mvp === s.id && (r.kos[s.id] ?? 0) > 0 ? MVP_BONUS : 0);
  }
  return out;
}

export function createTournament(players: { id: string; name: string; color: string; bot: boolean }[], totalRounds: number): Tournament {
  return { totalRounds, round: 0, players: players.map((p) => ({ ...p, points: 0, kos: 0, ghostKos: 0, wins: 0, selfs: 0 })) };
}

/** Competition ranking (ties share a rank) by total points. */
export function ranks(players: { id: string; points: number }[]): Record<string, number> {
  const sorted = [...players].sort((a, b) => b.points - a.points);
  const out: Record<string, number> = {};
  sorted.forEach((p, i) => { out[p.id] = i > 0 && p.points === sorted[i - 1]!.points ? out[sorted[i - 1]!.id]! : i + 1; });
  return out;
}

/** Applies a finished round; returns leaderboard rows sorted by total. */
export function applyRound(t: Tournament, r: RoundInput): Row[] {
  const before = ranks(t.players);
  const gained = roundPoints(r);
  t.round += 1;
  const winner = r.standings.find((s) => s.place === 1)?.id;
  for (const p of t.players) {
    p.points += gained[p.id] ?? 0;
    p.kos += r.kos[p.id] ?? 0;
    p.ghostKos += r.ghostKos[p.id] ?? 0;
    p.selfs += r.selfs[p.id] ?? 0;
    if (p.id === winner) p.wins += 1;
  }
  const after = ranks(t.players);
  return leaderboard(t).map((p) => ({ id: p.id, name: p.name, color: p.color, points: p.points, gained: gained[p.id] ?? 0, rank: after[p.id]!, prevRank: before[p.id]! }));
}

export function leaderboard(t: Tournament): TPlayer[] {
  return [...t.players].sort((a, b) => b.points - a.points);
}

/** Champion uses the exact stable ordering used by the podium, after scoring. */
export function tournamentChampion(t: Tournament): TPlayer | null {
  return leaderboard(t)[0] ?? null;
}

/** Podium places are unique, including points ties, in leaderboard order. */
export function podiumRanks(t: Tournament): Record<string, number> {
  return Object.fromEntries(leaderboard(t).map((p, i) => [p.id, i + 1]));
}

/** "👑 NAME LEADS" or "TIED AT THE TOP!". */
export function leadText(t: Tournament): { text: string; color: string } {
  const [a, b] = leaderboard(t);
  if (!a) return { text: "", color: "#fff" };
  if (b && b.points === a.points) return { text: "TIED AT THE TOP!", color: "#facc15" };
  return { text: `👑 ${a.name} LEADS`, color: a.color };
}

/** Callouts before the final round's countdown. */
export function finalRoundCallouts(t: Tournament): string[] {
  if (t.round !== t.totalRounds - 1) return [];
  const [a, b] = leaderboard(t);
  const out = ["FINAL ROUND!"];
  if (a && b && a.points - b.points <= 10) out.push("IT'S STILL ANYONE'S GAME!");
  return out;
}

export function isOver(t: Tournament): boolean {
  return t.round >= t.totalRounds;
}

/** Both the leaderboard timer and button use the same next destination. */
export function afterLeaderboard(t: Pick<Tournament, "round" | "totalRounds">): "round" | "podium" {
  return t.round >= t.totalRounds ? "podium" : "round";
}

export interface Award { emoji: string; title: string; name: string; color: string; value: number }

/** Awards only for players who earned them (value > 0); ties go to the higher-ranked player. */
export function awards(t: Tournament): Award[] {
  const lb = leaderboard(t);
  const top = (key: "kos" | "ghostKos" | "wins" | "selfs") => lb.reduce<TPlayer | null>((best, p) => (p[key] > 0 && (!best || p[key] > best[key]) ? p : best), null);
  const defs: [string, string, "kos" | "ghostKos" | "wins" | "selfs"][] = [
    ["💥", "Most knockouts", "kos"],
    ["👻", "Best ghost", "ghostKos"],
    ["🏆", "Most round wins", "wins"],
    ["🫠", "Most self-eliminations", "selfs"],
  ];
  const out: Award[] = [];
  for (const [emoji, title, key] of defs) {
    const p = top(key);
    if (p) out.push({ emoji, title, name: p.name, color: p.color, value: p[key] });
  }
  return out;
}

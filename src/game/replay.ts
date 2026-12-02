import {
  type World, type Car, type PowerType, createWorld, makeCar, spawnSparks, updateFx, CX, CY,
} from "./physics";
import type { ArenaType } from "./arenas";
import type { KoKind } from "./announcer";

export const REC_DT = 1 / 30;
export const MAX_FRAMES = 3600;
export const CLIP_BEFORE = 2.5;
export const CLIP_AFTER = 1.0;
export const SLOW_BEFORE = 1.2;
export const SLOW_AFTER = 0.4;
export const SLOW_SPEED = 0.5;
export const HIT_EVENT_MIN = 150;
const STREAK_WINDOW = 4;
const POWERS: PowerType[] = ["shield", "mega", "shockwave", "ice"];

/** Per-car numbers per frame: x, y, heading, alive, fallT, rScale, flags(shield 1|mega 2|frozen 4). */
const CS = 7;

export interface Frame {
  t: number;
  r: number;
  cars: Float32Array;
  ghosts: Float32Array; // per ghost: rosterIndex, angle
  bombs: Float32Array; // sx, sy, tx, ty, t
  pickups: Float32Array; // x, y, typeIndex
  bumpers: Float32Array; // x, y, flash
}
export interface RosterEntry { id: string; name: string; color: string; bot: boolean }
export type RecEvent =
  | { t: number; type: "hit"; x: number; y: number; impact: number }
  | { t: number; type: "boost" | "pickup" | "shockwave" | "bomb"; x: number; y: number };

export interface KoInfo {
  t: number; victimId: string; killerId: string | null; kind: KoKind;
  impact: number; revenge: boolean; streak: number; final: boolean; powered: boolean; hole: boolean;
}
export interface Recording { arena: ArenaType; startR: number; roster: RosterEntry[]; frames: Frame[]; events: RecEvent[]; kos: KoInfo[] }
export interface Clip { rec: Recording; ko: KoInfo; score: number; start: number; end: number; tags: string[] }

export class Recorder {
  rec: Recording;
  private acc = 0;
  private idx = new Map<string, number>();
  private lastImpact: Record<string, number> = {};
  private lastKiller: Record<string, string> = {};
  private streak: Record<string, number[]> = {};
  private powered: Record<string, boolean> = {};

  constructor(world: World) {
    const roster = world.cars.map((c) => ({ id: c.id, name: c.name, color: c.color, bot: c.bot }));
    roster.forEach((r, i) => this.idx.set(r.id, i));
    this.rec = { arena: world.arena, startR: world.startR, roster, frames: [], events: [], kos: [] };
  }

  /** Call every playing frame after step(); snapshots at 30 Hz. */
  tick(world: World, dt: number): void {
    for (const c of world.cars) if (c.alive) this.powered[c.id] = c.shieldT > 0 || c.megaT > 0;
    this.acc += dt;
    if (this.acc < REC_DT && this.rec.frames.length) return;
    this.acc = 0;
    if (this.rec.frames.length >= MAX_FRAMES) return;
    const n = this.rec.roster.length;
    const cars = new Float32Array(n * CS);
    for (const c of world.cars) {
      const i = this.idx.get(c.id);
      if (i == null) continue;
      const o = i * CS;
      cars[o] = c.x; cars[o + 1] = c.y; cars[o + 2] = c.heading; cars[o + 3] = c.alive ? 1 : 0;
      cars[o + 4] = c.fallT; cars[o + 5] = c.rScale;
      cars[o + 6] = (c.shieldT > 0 ? 1 : 0) | (c.megaT > 0 ? 2 : 0) | (c.frozenT > 0 ? 4 : 0);
    }
    const ghosts = new Float32Array(world.ghosts.length * 2);
    world.ghosts.forEach((g, k) => { ghosts[k * 2] = this.idx.get(g.id) ?? -1; ghosts[k * 2 + 1] = g.angle; });
    const bombs = new Float32Array(world.bombs.length * 5);
    world.bombs.forEach((b, k) => bombs.set([b.sx, b.sy, b.tx, b.ty, b.t], k * 5));
    const pickups = new Float32Array(world.pickups.length * 3);
    world.pickups.forEach((p, k) => pickups.set([p.x, p.y, POWERS.indexOf(p.type)], k * 3));
    const bumpers = new Float32Array(world.bumpers.length * 3);
    world.bumpers.forEach((b, k) => bumpers.set([b.x, b.y, b.flash], k * 3));
    this.rec.frames.push({ t: world.t, r: world.radius, cars, ghosts, bombs, pickups, bumpers });
  }

  hit(t: number, a: Car, b: Car, impact: number): void {
    this.lastImpact[a.id] = impact;
    this.lastImpact[b.id] = impact;
    if (impact > HIT_EVENT_MIN) this.rec.events.push({ t, type: "hit", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, impact });
  }
  event(t: number, type: "boost" | "pickup" | "shockwave" | "bomb", x: number, y: number): void {
    this.rec.events.push({ t, type, x, y });
  }

  knockout(t: number, victim: Car, killerId: string | null, kind: KoKind): void {
    let streak = 1;
    let revenge = false;
    if (killerId && kind !== "self") {
      const list = (this.streak[killerId] ?? []).filter((x) => t - x <= STREAK_WINDOW);
      list.push(t);
      this.streak[killerId] = list;
      streak = list.length;
      revenge = this.lastKiller[killerId] === victim.id;
      this.lastKiller[victim.id] = killerId;
    }
    const d = Math.hypot(victim.x - CX, victim.y - CY);
    this.rec.kos.push({
      t, victimId: victim.id, killerId, kind,
      impact: kind === "shock" || kind === "bomb" ? 400 : this.lastImpact[victim.id] ?? 0,
      revenge, streak, final: false, powered: !!this.powered[victim.id],
      hole: this.rec.arena === "donut" && d < this.rec.startR / 2,
    });
  }

  markFinal(): void {
    const last = this.rec.kos[this.rec.kos.length - 1];
    if (last) last.final = true;
  }
}

export function scoreKo(k: KoInfo): number {
  let s = k.impact / 10;
  if (k.kind === "shock") s += 40;
  if (k.kind === "bomb") s += 40;
  if (k.revenge) s += 30;
  s += 25 * Math.max(0, k.streak - 1);
  if (k.final) s += 50;
  if (k.powered) s += 20;
  if (k.hole) s += 15;
  if (k.kind === "self") s -= 30;
  return s;
}

export function koTags(k: KoInfo): string[] {
  const tags: string[] = [];
  if (k.final) tags.push("FINAL HIT");
  if (k.revenge) tags.push("REVENGE");
  if (k.streak === 2) tags.push("DOUBLE KNOCKOUT");
  else if (k.streak === 3) tags.push("TRIPLE KNOCKOUT");
  else if (k.streak >= 4) tags.push("UNSTOPPABLE");
  if (k.hole) tags.push("INTO THE HOLE");
  return tags;
}

const overlap = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)) / (a.end - a.start);

/** Top-N clips, skipping any that overlap a higher-ranked one by more than 50%. */
export function pickClips(rec: Recording, n = 3): Clip[] {
  const lastT = rec.frames[rec.frames.length - 1]?.t ?? 0;
  const all = rec.kos
    .map((ko) => ({ rec, ko, score: scoreKo(ko), start: Math.max(0, ko.t - CLIP_BEFORE), end: Math.min(lastT, ko.t + CLIP_AFTER), tags: koTags(ko) }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => b.score - a.score);
  const out: Clip[] = [];
  for (const c of all) {
    if (out.length >= n) break;
    if (out.some((o) => overlap(c, o) > 0.5)) continue;
    out.push(c);
  }
  return out;
}

/** Overall best `n` clips across rounds (already overlap-filtered per round). */
export function topClips(clips: Clip[], n = 5): Clip[] {
  return [...clips].sort((a, b) => b.score - a.score).slice(0, n);
}

/** Playback speed at clip time `t` (round seconds) for a knockout at `koT`. */
export function playbackSpeed(t: number, koT: number): number {
  return t >= koT - SLOW_BEFORE && t < koT + SLOW_AFTER ? SLOW_SPEED : 1;
}

function frameIndex(frames: Frame[], t: number): number {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (frames[mid]!.t <= t) lo = mid; else hi = mid - 1;
  }
  return lo;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpAng = (a: number, b: number, k: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

/** A render-only World rebuilt from a recording. */
export function makeReplayWorld(rec: Recording): World {
  const w = createWorld();
  w.arena = rec.arena;
  w.startR = rec.startR;
  w.cars = rec.roster.map((r) => makeCar(r, CX, CY, 0));
  return w;
}

/** Applies the interpolated snapshot at round time `t` onto the replay world. */
export function applySnapshot(w: World, rec: Recording, t: number): void {
  const fr = rec.frames;
  if (!fr.length) return;
  const i = frameIndex(fr, t);
  const a = fr[i]!;
  const b = fr[Math.min(fr.length - 1, i + 1)]!;
  const k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
  w.t = lerp(a.t, b.t, k);
  w.radius = lerp(a.r, b.r, k);
  rec.roster.forEach((r, ci) => {
    const c = w.cars[ci]!;
    const o = ci * CS;
    const px = c.x;
    const py = c.y;
    c.x = lerp(a.cars[o]!, b.cars[o]!, k);
    c.y = lerp(a.cars[o + 1]!, b.cars[o + 1]!, k);
    c.heading = lerpAng(a.cars[o + 2]!, b.cars[o + 2]!, k);
    c.alive = a.cars[o + 3]! > 0;
    c.fallT = c.alive ? 0 : lerp(a.cars[o + 4]!, b.cars[o + 4]!, k);
    c.rScale = lerp(a.cars[o + 5]!, b.cars[o + 5]!, k) || 1;
    const f = a.cars[o + 6]!;
    c.shieldT = f & 1 ? 1 : 0; c.megaT = f & 2 ? 1 : 0; c.frozenT = f & 4 ? 1 : 0;
    c.vx = (c.x - px) * 30; c.vy = (c.y - py) * 30;
    c.boostCd = 0;
    if (c.alive) { c.trail.push({ x: c.x, y: c.y }); if (c.trail.length > 12) c.trail.shift(); } else c.trail = [];
  });
  w.ghosts = [];
  for (let g = 0; g < a.ghosts.length; g += 2) {
    const r = rec.roster[a.ghosts[g]!];
    if (!r) continue;
    w.ghosts.push({ id: r.id, name: r.name, color: r.color, angle: a.ghosts[g + 1]!, ix: 0, wantBomb: false, cd: 0, age: 2 });
  }
  w.bombs = [];
  for (let j = 0; j < a.bombs.length; j += 5) {
    w.bombs.push({ ghostId: "", color: "#a855f7", sx: a.bombs[j]!, sy: a.bombs[j + 1]!, tx: a.bombs[j + 2]!, ty: a.bombs[j + 3]!, t: a.bombs[j + 4]! });
  }
  w.pickups = [];
  for (let j = 0; j < a.pickups.length; j += 3) {
    w.pickups.push({ x: a.pickups[j]!, y: a.pickups[j + 1]!, type: POWERS[a.pickups[j + 2]!] ?? "shield", age: 1 + t });
  }
  w.bumpers = [];
  for (let j = 0; j < a.bumpers.length; j += 3) w.bumpers.push({ x: a.bumpers[j]!, y: a.bumpers[j + 1]!, flash: a.bumpers[j + 2]! });
}

/** Spawns fresh replay effects for recorded events in (t0, t1]; returns impacts for sound. */
export function replayEvents(w: World, rec: Recording, t0: number, t1: number): number[] {
  const impacts: number[] = [];
  for (const e of rec.events) {
    if (e.t <= t0 || e.t > t1) continue;
    if (e.type === "hit") {
      spawnSparks(w, e.x, e.y, "#ffffff", Math.min(30, 6 + e.impact / 25), 200 + e.impact * 0.6);
      w.shake = Math.min(12, w.shake + e.impact / 80);
      impacts.push(e.impact);
    } else if (e.type === "shockwave") {
      w.rings.push({ x: e.x, y: e.y, r: 22, grow: 520, life: 0.45, max: 0.45, color: "#e879f9" });
      w.shake = Math.min(18, w.shake + 10);
    } else if (e.type === "bomb") {
      w.rings.push({ x: e.x, y: e.y, r: 10, grow: 320, life: 0.4, max: 0.4, color: "#a855f7" });
      spawnSparks(w, e.x, e.y, "#a855f7", 24, 260);
    } else if (e.type === "pickup") spawnSparks(w, e.x, e.y, "#facc15", 14, 180);
    else if (e.type === "boost") spawnSparks(w, e.x, e.y, "#ffffff", 6, 120);
  }
  for (const ko of rec.kos) {
    if (ko.t <= t0 || ko.t > t1) continue;
    const v = w.cars.find((c) => c.id === ko.victimId);
    if (v) spawnSparks(w, v.x, v.y, v.color, 24, 260);
  }
  return impacts;
}

export { updateFx };

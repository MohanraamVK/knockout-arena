import { type Car, type World, type HitEvent, type PowerType, SHRINK_START, FALL_MARGIN, distToCenter } from "./physics";
import { SHOCK_RADIUS, POWER_INFO } from "./powerups";

export const HIT_MIN_IMPACT = 80;
export const CREDIT_WINDOW = 3;
export const STREAK_WINDOW = 4;
export const NEAR_FALL = 6;
export const FEED_LIFE_MS = 5500;
export const FEED_MAX = 5;
export const CALLOUT_MS = 1750;
export const CALLOUT_QUEUE_MAX = 3;

export type KoKind = "hit" | "shock" | "bomb" | "self";
export interface Toucher { by: string; kind: Exclude<KoKind, "self">; t: number }
export interface FeedPart { text: string; color?: string }
export interface FeedRow { id: number; parts: FeedPart[]; dim: boolean; at: number }
export interface Callout { id: number; text: string; color: string; vs?: [FeedPart, FeedPart] | undefined }
export interface Knockout { victim: Car; killerId: string | null; kind: KoKind }

const POWER_EMOJI: Record<PowerType, string> = { shield: "🛡️", mega: "⬆️", shockwave: "⚡", ice: "❄️" };
const KO_EMOJI: Record<Exclude<KoKind, "self">, string> = { hit: "💥", shock: "⚡", bomb: "👻" };

let seq = 1;

/** Per-round kill credit, kill feed and announcer queue. Host-only. */
export class Announcer {
  touch: Record<string, Toucher> = {};
  lastKiller: Record<string, string> = {};
  kos: Record<string, number> = {};
  streak: Record<string, { n: number; t: number }> = {};
  firstBlood = false;
  shrinkSaid = false;
  finalTwoSaid = false;
  near = new Set<string>();
  closeAt: Record<string, number> = {};
  feed: FeedRow[] = [];
  queue: Callout[] = [];
  current: Callout | null = null;
  currentAt = 0;
  /** Bumped whenever feed/current change, so the UI can re-render cheaply. */
  version = 0;

  reset(): void {
    this.touch = {}; this.lastKiller = {}; this.kos = {}; this.streak = {};
    this.firstBlood = false; this.shrinkSaid = false; this.finalTwoSaid = false;
    this.near.clear(); this.closeAt = {};
    this.queue = []; this.current = null; this.version++;
  }

  say(text: string, color = "#22d3ee", vs?: [FeedPart, FeedPart], now = performance.now()): void {
    this.queue.push({ id: seq++, text, color, vs });
    while (this.queue.length > CALLOUT_QUEUE_MAX) this.queue.shift();
    this.tick(now);
  }

  /** Replace everything with one callout right now (winner). */
  sayNow(text: string, color: string, now = performance.now()): void {
    this.queue = [];
    this.current = { id: seq++, text, color };
    this.currentAt = now;
    this.version++;
  }

  addFeed(parts: FeedPart[], dim = false, now = performance.now()): void {
    this.feed.unshift({ id: seq++, parts, dim, at: now });
    this.feed = this.feed.slice(0, FEED_MAX);
    this.version++;
  }

  /** Advances callout queue and expires feed rows. Returns true when UI should update. */
  tick(now = performance.now()): boolean {
    const v = this.version;
    if (this.current && now - this.currentAt >= CALLOUT_MS) { this.current = null; this.version++; }
    if (!this.current && this.queue.length) {
      this.current = this.queue.shift() ?? null;
      this.currentAt = now;
      this.version++;
    }
    const before = this.feed.length;
    this.feed = this.feed.filter((r) => now - r.at < FEED_LIFE_MS);
    if (this.feed.length !== before) this.version++;
    return v !== this.version;
  }

  recordHits(hits: HitEvent[], t: number): void {
    for (const h of hits) {
      if (h.impact <= HIT_MIN_IMPACT) continue;
      this.touch[h.a.id] = { by: h.b.id, kind: "hit", t };
      this.touch[h.b.id] = { by: h.a.id, kind: "hit", t };
    }
  }

  recordShock(world: World, user: Car): void {
    for (const c of world.cars) {
      if (c === user || !c.alive || c.shieldT > 0) continue;
      if (Math.hypot(c.x - user.x, c.y - user.y) < SHOCK_RADIUS) this.touch[c.id] = { by: user.id, kind: "shock", t: world.t };
    }
  }

  pickup(car: Car, type: PowerType, now = performance.now()): void {
    this.addFeed([{ text: car.name, color: car.color }, { text: `grabbed ${POWER_INFO[type].label} ${POWER_EMOJI[type]}` }], true, now);
  }

  /** Who gets credit for a fallen car: the most recent toucher (car hit, shockwave or ghost bomb) within 3 s. */
  credit(world: World, victim: Car): { killerId: string | null; kind: KoKind } {
    let best: Toucher | undefined = this.touch[victim.id];
    const b = world.bombHits[victim.id];
    if (b && (!best || b.t >= best.t)) best = { by: b.ghostId, kind: "bomb", t: b.t };
    if (!best || world.t - best.t > CREDIT_WINDOW || best.by === victim.id) return { killerId: null, kind: "self" };
    return { killerId: best.by, kind: best.kind };
  }

  /** Call with this frame's eliminations, before updateGhosts() clears bomb hits. */
  onEliminated(world: World, eliminated: Car[], now = performance.now()): Knockout[] {
    const out: Knockout[] = [];
    const who = (id: string) => world.cars.find((c) => c.id === id);
    for (const v of eliminated) {
      const { killerId, kind } = this.credit(world, v);
      delete this.touch[v.id];
      this.near.delete(v.id);
      out.push({ victim: v, killerId, kind });
      if (!killerId || kind === "self") {
        this.addFeed([{ text: v.name, color: v.color }, { text: "fell off 🫠" }], false, now);
        continue;
      }
      const k = who(killerId);
      const kName = k?.name ?? "???";
      const kColor = k?.color ?? "#fff";
      this.addFeed([{ text: kName, color: kColor }, { text: KO_EMOJI[kind] }, { text: v.name, color: v.color }], false, now);

      const n = (this.kos[killerId] ?? 0) + 1;
      this.kos[killerId] = n;
      if (!this.firstBlood) { this.firstBlood = true; this.say("FIRST BLOOD!", "#fb7185", undefined, now); }
      const st = this.streak[killerId];
      const sn = st && world.t - st.t <= STREAK_WINDOW ? st.n + 1 : 1;
      this.streak[killerId] = { n: sn, t: world.t };
      if (sn === 2) this.say("DOUBLE KNOCKOUT!", kColor, undefined, now);
      else if (sn === 3) this.say("TRIPLE KNOCKOUT!", kColor, undefined, now);
      else if (sn >= 4) this.say("UNSTOPPABLE!", kColor, undefined, now);
      if (n === 3) this.say(`${kName} IS ON FIRE 🔥`, kColor, undefined, now);
      if (this.lastKiller[killerId] === v.id) this.say("REVENGE!", kColor, undefined, now);
      this.lastKiller[v.id] = killerId;
    }
    return out;
  }

  /** Shrink start, final two and near-fall callouts. Call every playing frame after eliminations. */
  watch(world: World, startCount: number, now = performance.now()): void {
    if (!this.shrinkSaid && world.t >= SHRINK_START) { this.shrinkSaid = true; this.say(world.arena === "donut" ? "THE RING IS CLOSING IN!" : "THE ARENA IS SHRINKING!", "#fb7185", undefined, now); }
    const alive = world.cars.filter((c) => c.alive);
    if (!this.finalTwoSaid && startCount > 2 && alive.length === 2) {
      this.finalTwoSaid = true;
      const [a, b] = alive as [Car, Car];
      this.say("FINAL TWO!", "#facc15", [{ text: a.name, color: a.color }, { text: b.name, color: b.color }], now);
    }
    for (const c of alive) {
      const d = distToCenter(c);
      const edge = world.radius + FALL_MARGIN;
      if (d >= edge - NEAR_FALL) this.near.add(c.id);
      else if (this.near.has(c.id) && d < world.radius - 10) {
        this.near.delete(c.id);
        if (world.t - (this.closeAt[c.id] ?? -99) > 4) {
          this.closeAt[c.id] = world.t;
          this.say("SO CLOSE!", c.color, undefined, now);
        }
      }
    }
  }
}

/** MVP id: most knockouts (>0), ties broken by best place. */
export function pickMvp(standings: { id: string; place: number }[], kos: Record<string, number>): string | null {
  let best: { id: string; n: number; place: number } | null = null;
  for (const s of standings) {
    const n = kos[s.id] ?? 0;
    if (n <= 0) continue;
    if (!best || n > best.n || (n === best.n && s.place < best.place)) best = { id: s.id, n, place: s.place };
  }
  return best?.id ?? null;
}

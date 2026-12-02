export const NAME_MAX = 12;
export const IDLE_MS = 5000;
export const IDLE_DEADZONE = 0.08;

/** Makes `name` unique among `taken` (case-insensitive, trimmed): "Mohan" → "Mohan 2", "Mohan 3"… within 12 chars. */
export function uniqueName(name: string, taken: string[]): string {
  const base = (name.trim() || "Player").slice(0, NAME_MAX);
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const cand = `${base.slice(0, NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    if (!used.has(cand.toLowerCase())) return cand;
  }
}

export type IdleState = "idle" | "disc" | null;

/** Idle if no message for 5 s ("disc") or no meaningful input/tap for 5 s ("idle"). */
export function idleState(now: number, lastMsg: number, lastActive: number): IdleState {
  if (now - lastMsg >= IDLE_MS) return "disc";
  if (now - lastActive >= IDLE_MS) return "idle";
  return null;
}

export function isActiveInput(x: number, y: number, boost: boolean): boolean {
  return boost || Math.abs(x) >= IDLE_DEADZONE || Math.abs(y) >= IDLE_DEADZONE;
}

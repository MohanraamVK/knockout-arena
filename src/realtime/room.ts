import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

/** Uppercase letters without the confusing I, O and L. */
export const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ";

export function makeCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)] ?? "A";
  return s;
}

export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .split("")
    .filter((c) => CODE_CHARS.includes(c))
    .join("")
    .slice(0, 4);
}

export type Phase = "lobby" | "countdown" | "playing" | "roundover" | "highlights";

export interface LobbyPlayer {
  id: string;
  name: string;
  color: string;
}
export interface JoinMsg {
  id: string;
  name: string;
}
export interface InputMsg {
  id: string;
  x: number;
  y: number;
  boost: boolean;
}
export interface PhaseMsg {
  phase: Phase;
  countdown?: number;
  timeLeft?: number;
  arena?: string;
  tournament?: boolean;
}
export interface YouMsg {
  id: string;
  color: string;
  alive: boolean;
  place: number;
  name?: string;
  spectating?: boolean;
}
export interface HitMsg {
  id: string;
  strength: number;
}
export interface BoostReadyMsg {
  id: string;
}
export interface PowerupMsg {
  id: string;
  type: "shield" | "mega" | "shockwave" | "ice";
  duration: number;
}
export interface FrozenMsg {
  id: string;
  duration: number;
}
export interface GhostMsg {
  id: string;
}
export interface RoundOverMsg {
  winnerId: string | null;
  standings: { id: string; name: string; place: number }[];
}

export const HOST_KEY = "host";
export const MAX_PLAYERS = 12;

export function openRoom(code: string, presenceKey: string): RealtimeChannel {
  return supabase.channel(`room:${code}`, {
    config: { broadcast: { self: false, ack: false }, presence: { key: presenceKey } },
  });
}

export function send(ch: RealtimeChannel | null, event: string, payload: object): void {
  if (!ch) return;
  void ch.send({ type: "broadcast", event, payload });
}

export function getPlayerId(): string {
  const k = "ka-player-id";
  let id = sessionStorage.getItem(k);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(k, id);
  }
  return id;
}
export interface TournamentMsg { id: string; round: number; totalRounds: number; points: number; rank: number; gained: number }
export interface IdleMsg { id: string; idle: boolean }
export interface PodiumMsg { id: string; rank: number; points: number }
export interface VictoryMsg { id: string; name?: string; color?: string }

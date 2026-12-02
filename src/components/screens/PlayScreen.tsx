import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  openRoom, send, getPlayerId, HOST_KEY,
  type YouMsg, type PhaseMsg, type HitMsg, type RoundOverMsg, type BoostReadyMsg, type PowerupMsg, type FrozenMsg, type GhostMsg, type TournamentMsg, type PodiumMsg, type IdleMsg, type VictoryMsg,
} from "@/realtime/room";

type HostState = "waiting" | "ok" | "notfound" | "disconnected";
type Mode = "none" | "tilt" | "joystick";

const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
const vibrate = (p: number | number[]) => {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(p);
};
const POWER_UI: Record<PowerupMsg["type"], { label: string; icon: string; color: string }> = {
  shield: { label: "SHIELD", icon: "🛡️", color: "#a5f3fc" },
  mega: { label: "MEGA", icon: "⬆️", color: "#facc15" },
  shockwave: { label: "SHOCKWAVE", icon: "💥", color: "#e879f9" },
  ice: { label: "ICE", icon: "❄️", color: "#7dd3fc" },
};
const DEAD = 3;
const FULL = 25;
const mapTilt = (d: number) => {
  const a = Math.abs(d);
  if (a < DEAD) return 0;
  return Math.sign(d) * Math.min(1, (a - DEAD) / (FULL - DEAD));
};

export function PlayScreen({ code }: { code: string }) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [joined, setJoined] = useState(false);
  const [host, setHost] = useState<HostState>("waiting");
  const [full, setFull] = useState(false);
  const [me, setMe] = useState<YouMsg | null>(null);
  const [phase, setPhase] = useState<PhaseMsg>({ phase: "lobby" });
  const [round, setRound] = useState<RoundOverMsg | null>(null);
  const [tour, setTour] = useState<TournamentMsg | null>(null);
  const [podium, setPodium] = useState<PodiumMsg | null>(null);
  const [idle, setIdle] = useState(false);
  const [victory, setVictory] = useState<(VictoryMsg & { key: number }) | null>(null);
  const [toast, setToast] = useState("");
  const typedRef = useRef("");
  const toastShownRef = useRef(false);
  const [tiltBlocked, setTiltBlocked] = useState(false);
  const [mode, setMode] = useState<Mode>("none");
  const [notice, setNotice] = useState("");
  const [boostKey, setBoostKey] = useState(0);
  const [boostReady, setBoostReady] = useState(true);
  const [flashKey, setFlashKey] = useState(0);
  const [hint, setHint] = useState(false);
  const [ghost, setGhost] = useState(false);
  const ghostRef = useRef(false);
  const setGhostBoth = (v: boolean) => { ghostRef.current = v; setGhost(v); };
  const boostReadyRef = useRef(true);
  const [banner, setBanner] = useState<{ type: PowerupMsg["type"]; key: number } | null>(null);
  const [timed, setTimed] = useState<{ type: PowerupMsg["type"]; duration: number; key: number }[]>([]);
  const [frozen, setFrozen] = useState<{ duration: number; key: number } | null>(null);
  const fxTimers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { fxTimers.current.push(window.setTimeout(fn, ms)); };
  const clearPowerFx = () => {
    fxTimers.current.forEach((t) => window.clearTimeout(t));
    fxTimers.current = [];
    setBanner(null);
    setTimed([]);
    setFrozen(null);
  };
  const fallbackRef = useRef(0);

  const chRef = useRef<RealtimeChannel | null>(null);
  const inputRef = useRef({ x: 0, y: 0 });
  const boostRef = useRef(false);
  const meRef = useRef<YouMsg | null>(null);
  const phaseRef = useRef<PhaseMsg>({ phase: "lobby" });
  const calibRef = useRef<{ b: number; g: number } | null>(null);
  const tiltHandlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const idRef = useRef("");

  useEffect(() => {
    const pid = getPlayerId();
    setId(pid);
    idRef.current = pid;
    setName(sessionStorage.getItem("ka-name") ?? "");
    document.documentElement.classList.add("controller-lock");
    return () => document.documentElement.classList.remove("controller-lock");
  }, []);

  // Wake lock
  useEffect(() => {
    if (!joined) return;
    let lock: { release: () => Promise<void> } | null = null;
    const req = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl) lock = await wl.request("screen");
      } catch { /* ignore */ }
    };
    void req();
    const onVis = () => { if (document.visibilityState === "visible") void req(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => undefined);
    };
  }, [joined]);

  // Channel
  useEffect(() => {
    if (!joined || !id) return;
    const ch = openRoom(code, id);
    chRef.current = ch;
    let hostSeen = false;
    let goneTimer = 0;
    const mine = (p: { id?: string }) => p?.id === idRef.current;

    ch.on("broadcast", { event: "you" }, ({ payload }) => {
      const m = payload as YouMsg;
      if (!mine(m)) return;
      const prev = meRef.current;
      if (prev?.alive && !m.alive && phaseRef.current.phase === "playing") { vibrate(300); clearPowerFx(); }
      meRef.current = m;
      setMe(m);
      const typed = typedRef.current.trim();
      if (m.name && typed && !toastShownRef.current && m.name.toLowerCase() !== typed.toLowerCase()) {
        toastShownRef.current = true;
        setToast(`“${typed}” was taken — you're “${m.name}”`);
        window.setTimeout(() => setToast(""), 4000);
      }
    })
      .on("broadcast", { event: "phase" }, ({ payload }) => {
        const m = payload as PhaseMsg;
        phaseRef.current = m;
        setPhase(m);
        if (m.phase !== "roundover" && m.phase !== "highlights") { setRound(null); setPodium(null); }
        if (!m.tournament) setTour(null);
        if (m.phase !== "playing") { setIdle(false); setVictory(null); }
        if (m.phase !== "playing") { markReady(false); clearPowerFx(); setGhostBoth(false); }
      })
      .on("broadcast", { event: "hit" }, ({ payload }) => {
        const m = payload as HitMsg;
        if (mine(m)) vibrate(Math.round(30 + 50 * Math.max(0, Math.min(1, m.strength))));
      })
      .on("broadcast", { event: "roundover" }, ({ payload }) => {
        const m = payload as RoundOverMsg;
        setRound(m);
        if (m.winnerId === idRef.current) vibrate([100, 50, 100, 50, 300]);
      })
      .on("broadcast", { event: "victory" }, ({ payload }) => {
        const m = payload as VictoryMsg;
        if (!m?.id) return;
        setVictory({ ...m, key: Date.now() });
        if (m.id === idRef.current) vibrate([200, 80, 200, 80, 600]);
      })
      .on("broadcast", { event: "idle" }, ({ payload }) => {
        const m = payload as IdleMsg;
        if (!mine(m)) return;
        setIdle(!!m.idle);
        if (m.idle) vibrate(200);
      })
      .on("broadcast", { event: "tournament" }, ({ payload }) => {
        const m = payload as TournamentMsg;
        if (mine(m)) setTour(m);
      })
      .on("broadcast", { event: "podium" }, ({ payload }) => {
        const m = payload as PodiumMsg;
        if (!mine(m)) return;
        setPodium(m);
        if (m.rank === 1) vibrate([100, 50, 100, 50, 100, 50, 400, 100, 400]);
        else if (m.rank <= 3) vibrate([80, 60, 200]);
      })
      .on("broadcast", { event: "boostready" }, ({ payload }) => {
        if (mine(payload as BoostReadyMsg)) markReady(true);
      })
      .on("broadcast", { event: "powerup" }, ({ payload }) => {
        const m = payload as PowerupMsg;
        if (!mine(m) || !POWER_UI[m.type]) return;
        const key = Date.now();
        vibrate(120);
        setBanner({ type: m.type, key });
        later(() => setBanner((b) => (b?.key === key ? null : b)), 1500);
        if (m.duration > 0) {
          setTimed((list) => [...list.filter((t) => t.type !== m.type), { type: m.type, duration: m.duration, key }]);
          later(() => setTimed((list) => list.filter((t) => t.key !== key)), m.duration * 1000);
        }
      })
      .on("broadcast", { event: "frozen" }, ({ payload }) => {
        const m = payload as FrozenMsg;
        if (!mine(m)) return;
        const key = Date.now();
        setFrozen({ duration: m.duration, key });
        later(() => setFrozen((f) => (f?.key === key ? null : f)), m.duration * 1000);
      })
      .on("broadcast", { event: "ghost" }, ({ payload }) => {
        if (!mine(payload as GhostMsg)) return;
        setGhostBoth(true);
        markReady(false);
        vibrate([60, 40, 60]);
      })
      .on("broadcast", { event: "bombready" }, ({ payload }) => {
        if (mine(payload as GhostMsg)) markReady(true);
      })
      .on("broadcast", { event: "bombhit" }, ({ payload }) => {
        if (mine(payload as GhostMsg)) vibrate(150);
      })
      .on("broadcast", { event: "full" }, ({ payload }) => {
        if (mine(payload as { id: string }) && !meRef.current) setFull(true);
      })
      .on("presence", { event: "sync" }, () => {
        const present = HOST_KEY in ch.presenceState();
        if (present) {
          hostSeen = true;
          window.clearTimeout(goneTimer);
          goneTimer = 0;
          setHost("ok");
        } else if (hostSeen && !goneTimer) {
          goneTimer = window.setTimeout(() => setHost("disconnected"), 2000);
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void ch.track({ role: "player", id });
          send(ch, "join", { id, name: (typedRef.current = name) });
        }
      });

    const notFound = window.setTimeout(() => { if (!hostSeen) setHost("notfound"); }, 3000);
    const rejoin = window.setInterval(() => {
      if (!meRef.current) send(ch, "join", { id, name: (typedRef.current = name) });
    }, 1200);

    return () => {
      window.clearTimeout(notFound);
      window.clearTimeout(goneTimer);
      window.clearInterval(rejoin);
      chRef.current = null;
      void supabase.removeChannel(ch);
    };
  }, [joined, id, code, name]);

  // Input sender: max 12/s, on change or 500ms heartbeat
  useEffect(() => {
    if (!joined) return;
    let lx = 99;
    let ly = 99;
    let lastAt = 0;
    const t = window.setInterval(() => {
      const ch = chRef.current;
      if (!ch) return;
      const x = Math.round(inputRef.current.x * 100) / 100;
      const y = Math.round(inputRef.current.y * 100) / 100;
      const now = performance.now();
      const boost = boostRef.current;
      if (boost || Math.abs(x - lx) > 0.02 || Math.abs(y - ly) > 0.02 || now - lastAt > 500) {
        send(ch, "input", { id: idRef.current, x, y, boost });
        boostRef.current = false;
        lx = x;
        ly = y;
        lastAt = now;
      }
    }, 1000 / 12);
    return () => window.clearInterval(t);
  }, [joined]);

  // Live direction dot
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const d = dotRef.current;
      if (d) d.style.transform = `translate(${inputRef.current.x * 22}px, ${inputRef.current.y * 22}px)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const stopTilt = () => {
    if (tiltHandlerRef.current) window.removeEventListener("deviceorientation", tiltHandlerRef.current);
    tiltHandlerRef.current = null;
  };
  useEffect(() => stopTilt, []);

  const switchToJoystick = (msg = "") => {
    stopTilt();
    inputRef.current = { x: 0, y: 0 };
    setMode("joystick");
    setNotice(msg);
  };

  const startTilt = () => {
    stopTilt();
    calibRef.current = null;
    let got = false;
    const h = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      got = true;
      if (!calibRef.current) calibRef.current = { b: e.beta, g: e.gamma };
      inputRef.current = { x: mapTilt(e.gamma - calibRef.current.g), y: mapTilt(e.beta - calibRef.current.b) };
    };
    tiltHandlerRef.current = h;
    window.addEventListener("deviceorientation", h);
    setMode("tilt");
    setNotice("");
    window.setTimeout(() => {
      if (!got && tiltHandlerRef.current === h) switchToJoystick("Tilt isn't available on this device — using joystick.");
    }, 1500);
  };

  const enableTilt = async () => {
    const DOE = (typeof DeviceOrientationEvent !== "undefined" ? DeviceOrientationEvent : undefined) as unknown as
      | { requestPermission?: () => Promise<string> }
      | undefined;
    if (!DOE) return switchToJoystick("Tilt isn't available — using joystick.");
    if (typeof DOE.requestPermission === "function") {
      try {
        const r = await DOE.requestPermission();
        if (r !== "granted") { setTiltBlocked(true); return switchToJoystick("Tilt was blocked — using the joystick. To use tilt, reload and tap Allow."); }
      } catch {
        setTiltBlocked(true);
        return switchToJoystick("Tilt was blocked — using the joystick. To use tilt, reload and tap Allow.");
      }
    }
    startTilt();
  };

  // Ready state comes from the host's `boostready`; a local fallback only covers a lost message.
  function markReady(feedback: boolean) {
    window.clearTimeout(fallbackRef.current);
    if (boostReadyRef.current) return;
    boostReadyRef.current = true;
    setBoostReady(true);
    if (feedback) {
      setFlashKey((k) => k + 1);
      vibrate(60);
    }
  }

  const doBoost = () => {
    if (!boostReadyRef.current) { vibrate(15); return; }
    boostRef.current = true;
    vibrate(20);
    // The host only starts a cooldown for a live car in play.
    const isGhost = ghostRef.current;
    if (phaseRef.current.phase !== "playing" || (!meRef.current?.alive && !isGhost)) return;
    boostReadyRef.current = false;
    setBoostReady(false);
    setBoostKey((k) => k + 1);
    window.clearTimeout(fallbackRef.current);
    fallbackRef.current = window.setTimeout(() => markReady(true), isGhost ? 6500 : 3500);
  };

  // Hint for the first 5 s of each round
  useEffect(() => {
    if (phase.phase !== "playing") { setHint(false); return; }
    setHint(true);
    const t = window.setTimeout(() => setHint(false), 5000);
    return () => window.clearTimeout(t);
  }, [phase.phase]);
  useEffect(() => () => {
    window.clearTimeout(fallbackRef.current);
    fxTimers.current.forEach((t) => window.clearTimeout(t));
  }, []);

  const submitName = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim().slice(0, 12);
    if (!n) return;
    setName(n);
    sessionStorage.setItem("ka-name", n);
    setJoined(true);
  };

  // ---------- screens ----------
  if (!joined) {
    return (
      <Shell>
        <form onSubmit={submitName} className="flex w-full max-w-sm flex-col gap-5 px-6">
          <div className="text-center font-display text-sm tracking-[0.3em] text-muted-foreground">ROOM {code}</div>
          <h1 className="text-center font-display text-4xl font-black text-primary text-glow">KNOCKOUT ARENA</h1>
          <label htmlFor="pname" className="font-display text-sm text-muted-foreground">Your name</label>
          <input id="pname" value={name} maxLength={12} autoComplete="off" onChange={(e) => setName(e.target.value)} placeholder="e.g. Turbo" className="select-text rounded-2xl border-2 border-primary bg-card px-5 py-4 text-center font-display text-2xl text-foreground outline-hidden focus:shadow-neon" />
          <button type="submit" disabled={!name.trim()} className="rounded-2xl bg-primary py-4 font-display text-2xl font-black text-primary-foreground shadow-neon disabled:opacity-40">Join</button>
        </form>
      </Shell>
    );
  }

  if (host === "notfound" || host === "disconnected" || full) {
    const title = full ? "Room full" : host === "notfound" ? "Room not found" : "Host disconnected";
    const body = full ? "This game already has 12 players." : host === "notfound" ? `No game is running with code ${code}.` : "The big screen left or was refreshed. Join the new room code shown there.";
    return (
      <Shell>
        <div className="flex max-w-sm flex-col items-center gap-5 px-6 text-center">
          <h1 className="font-display text-4xl font-black text-destructive text-glow">{title}</h1>
          <p className="text-muted-foreground">{body}</p>
          {host === "disconnected" && (
            <button onClick={() => window.location.reload()} className="w-full rounded-2xl border border-border bg-card py-4 font-display text-lg font-bold">Try this room again</button>
          )}
          <Link to="/" className="w-full rounded-2xl bg-primary py-4 font-display text-lg font-black text-primary-foreground shadow-neon">{host === "disconnected" ? "Rejoin with new code" : "Back to start"}</Link>
        </div>
      </Shell>
    );
  }

  const color = ghost ? "#a855f7" : me?.color ?? "#22d3ee";
  const p = phase.phase;
  const spectating = !!me?.spectating && (p === "countdown" || p === "playing");
  let status = "Joining…";
  let big = false;
  if (me) {
    if (spectating) status = phase.tournament ? "Tournament in progress — you'll join the next game" : "Round in progress, you'll join the next round";
    else if (p === "lobby") status = "Waiting for the host to start…";
    else if (p === "countdown") { status = phase.countdown ? `${phase.countdown}…` : "GO!"; big = true; }
    else if (p === "playing") status = me.alive ? (mode === "joystick" ? "Drag to steer!" : "Tilt to steer!") : `You're out! ${ordinal(me.place)} place`;
    else if (p === "highlights") status = "Watching highlights on the big screen 🎬";
    else if (p === "roundover") {
      if (round?.winnerId === id) { status = "YOU WON! 🏆"; big = true; }
      else if (me.spectating || !me.place) status = phase.tournament ? "Tournament in progress — you'll join the next game" : "Round in progress, next round soon";
      else status = `You finished ${ordinal(me.place)} — next round soon`;
    }
  }

  const zone = (e: React.PointerEvent) => { e.preventDefault(); doBoost(); };
  if (ghost && p === "playing") status = "YOU'RE A GHOST 👻 — steer to move around the edge, TAP to throw bombs!";
  const statusEl = (
    <div className="pointer-events-none text-center">
      <div className={`font-display font-bold ${big ? "text-5xl text-primary text-glow" : "text-xl"}`}>{status}</div>
      {p === "roundover" && tour && !podium && <div className="mt-3 font-display text-lg text-accent">Round {tour.round}/{tour.totalRounds} — You're #{tour.rank} with {tour.points} pts <span className="text-green-400">(+{tour.gained})</span></div>}
      {p === "countdown" && phase.arena && <div className="mt-2 font-display text-lg text-accent">Arena: {phase.arena}</div>}
    </div>
  );

  return (
    <Shell>
      {victory && p === "playing" && (
        victory.id === id ? (
          <div key={victory.key} className="animate-gold-flash fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-background/90 text-center">
            <div className="text-7xl">👑</div>
            <div className="font-display text-5xl font-black text-yellow-300" style={{ textShadow: "0 0 24px #facc15" }}>🏆 YOU WIN!</div>
          </div>
        ) : (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-6 text-center">
            <div className="font-display text-4xl font-black" style={{ color: victory.color, textShadow: `0 0 20px ${victory.color}` }}>{victory.name} wins!</div>
          </div>
        )
      )}
      {podium && p === "roundover" && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 p-6 text-center" style={{ background: `radial-gradient(circle, ${color}55, #05050f 75%)` }}>
          <div className="font-display text-5xl font-black text-glow" style={{ color }}>
            {podium.rank === 1 ? "🥇 CHAMPION!" : podium.rank === 2 ? "🥈 2nd place" : podium.rank === 3 ? "🥉 3rd place" : `#${podium.rank} — ${podium.points} pts`}
          </div>
          {podium.rank <= 3 && <div className="font-display text-2xl">{podium.points} pts</div>}
          <div className="font-display text-xl" style={{ color }}>{me?.name ?? name}</div>
        </div>
      )}
      <div className="flex h-full w-full flex-col">
        <div className="flex shrink-0 items-center gap-2 px-3 pt-3 pb-2">
          <div className="min-w-0 flex-1 rounded-xl border-2 px-3 py-1.5" style={{ borderColor: color, color, boxShadow: `0 0 16px ${color}66` }}>
            <div className="truncate font-display text-lg font-black text-glow">{me?.name ?? name}</div>
            <div className="text-[10px] tracking-[0.3em] text-muted-foreground">ROOM {code}</div>
          </div>
          <div className="relative h-10 w-10 shrink-0 rounded-full border border-border bg-card" aria-label="Steering direction">
            <div className="absolute top-1/2 left-1/2 -mt-1.5 -ml-1.5 h-3 w-3">
              <div ref={dotRef} className="h-3 w-3 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
            </div>
          </div>
          {mode === "tilt" && (
            <button onClick={() => (calibRef.current = null)} className="shrink-0 rounded-lg border border-border bg-card px-2 py-1.5 text-xs font-semibold">Recalibrate</button>
          )}
          {mode !== "none" && (
            <button onClick={() => (mode === "tilt" ? switchToJoystick() : void enableTilt())} className="shrink-0 rounded-lg border border-border bg-card px-2 py-1.5 text-xs font-semibold">
              {mode === "tilt" ? "Use joystick" : "Use tilt"}
            </button>
          )}
        </div>
        {timed.length > 0 && (
          <div className="flex shrink-0 flex-col gap-1 px-3 pb-1">
            {timed.map((t) => (
              <div key={t.key} className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div className="h-full w-full origin-left animate-power-drain rounded-full" style={{ background: POWER_UI[t.type].color, boxShadow: `0 0 8px ${POWER_UI[t.type].color}`, animationDuration: `${t.duration}s` }} />
              </div>
            ))}
          </div>
        )}
        {idle && p === "playing" && (
          <div role="alert" className="shrink-0 bg-yellow-400 px-3 py-3 text-center font-display text-base font-black text-black">Your phone is idle — tilt or tap to keep playing!</div>
        )}
        {toast && <div role="status" className="mx-3 mb-1 shrink-0 rounded-lg border border-accent bg-card px-3 py-2 text-center text-sm font-semibold">{toast}</div>}
        {notice && <p className={`shrink-0 px-3 text-center ${tiltBlocked ? "text-sm font-semibold text-yellow-300" : "text-xs text-muted-foreground"}`}>{notice}</p>}

        {mode === "none" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
            {statusEl}
            <p className="max-w-sm text-center text-base font-semibold text-foreground"><span aria-hidden className="mr-1">📱↔️</span>Tap “Enable tilt controls” to play by tilting your phone</p>
            <button onClick={() => void enableTilt()} className="w-full max-w-sm rounded-2xl bg-accent py-5 font-display text-xl font-black text-accent-foreground shadow-neon-accent">Enable tilt controls</button>
            <button onClick={() => switchToJoystick()} className="text-sm text-muted-foreground underline">Use joystick instead</button>
          </div>
        )}

        {mode === "tilt" && (
          <div data-testid="boost-zone" onPointerDown={zone} onContextMenu={(e) => e.preventDefault()} className="relative flex flex-1 touch-none flex-col items-center justify-center gap-4 px-6">
            {statusEl}
            <div className="pointer-events-none font-display text-3xl font-black tracking-widest opacity-15" style={{ color }}>{ghost ? "TAP TO BOMB" : "TAP TO BOOST"}</div>
          </div>
        )}

        {mode === "joystick" && (
          <div className="flex flex-1 flex-col">
            <div data-testid="boost-zone" onPointerDown={zone} onContextMenu={(e) => e.preventDefault()} className="relative flex flex-1 touch-none flex-col items-center justify-center gap-4 border-b border-border/40 px-6">
              {statusEl}
              <div className="pointer-events-none font-display text-3xl font-black tracking-widest opacity-15" style={{ color }}>{ghost ? "TAP TO BOMB" : "TAP TO BOOST"}</div>
            </div>
            <div className="flex flex-1 items-center justify-center">
              <Joystick color={color} onChange={(x, y) => (inputRef.current = { x, y })} />
            </div>
          </div>
        )}
      </div>

      {!boostReady && (
        <div className="pointer-events-none fixed inset-0 bg-black/45">
          <div key={boostKey} className={`absolute bottom-0 left-0 w-full animate-boost-fill ${ghost ? "h-8" : "h-2"}`} style={{ background: color, boxShadow: `0 0 12px ${color}`, animationDuration: ghost ? "5s" : undefined }} />
        </div>
      )}
      {ghost && <div className="pointer-events-none fixed inset-0 bg-purple-900/30" style={{ boxShadow: "inset 0 0 90px #a855f7aa" }} />}
      {frozen && (
        <div key={frozen.key} className="pointer-events-none fixed inset-0 flex items-center justify-center" style={{ background: "radial-gradient(ellipse at center, rgba(125,211,252,0.15) 30%, rgba(186,230,253,0.55) 100%)", boxShadow: "inset 0 0 80px #e0f2fe" }}>
          <div className="font-display text-6xl font-black text-sky-100 text-glow">FROZEN!</div>
        </div>
      )}
      {banner && (
        <div key={banner.key} className="pointer-events-none fixed inset-x-0 top-1/4 flex animate-chip-in flex-col items-center gap-2 px-4">
          <div className="text-7xl">{POWER_UI[banner.type].icon}</div>
          <div className="font-display text-5xl font-black text-glow" style={{ color: POWER_UI[banner.type].color }}>{POWER_UI[banner.type].label}!</div>
        </div>
      )}
      {flashKey > 0 && <div key={flashKey} className="pointer-events-none fixed inset-0 animate-boost-flash" style={{ background: color }} />}
      {hint && mode !== "none" && (
        <div className="pointer-events-none fixed inset-x-0 top-1/3 px-6 text-center font-display text-3xl font-black text-white text-glow">
          {mode === "joystick" ? "DRAG to steer · TAP the top to boost" : "TILT to steer · TAP ANYWHERE to boost"}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 flex touch-none flex-col items-center justify-center overflow-hidden bg-background text-foreground select-none neon-grid">
      {children}
    </div>
  );
}

function Joystick({ color, onChange }: { color: string; onChange: (x: number, y: number) => void }) {
  const padRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const MAX = 70;
  const update = (cx: number, cy: number) => {
    const el = padRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = cx - (r.left + r.width / 2);
    let dy = cy - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > MAX) { dx = (dx / len) * MAX; dy = (dy / len) * MAX; }
    if (thumbRef.current) thumbRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
    onChange(dx / MAX, dy / MAX);
  };
  const reset = () => {
    active.current = false;
    if (thumbRef.current) thumbRef.current.style.transform = "translate(0px, 0px)";
    onChange(0, 0);
  };
  return (
    <div
      ref={padRef}
      className="relative h-[200px] w-[200px] touch-none rounded-full border-2 bg-card/60"
      style={{ borderColor: color, boxShadow: `inset 0 0 30px ${color}44` }}
      onPointerDown={(e) => { active.current = true; e.currentTarget.setPointerCapture(e.pointerId); update(e.clientX, e.clientY); }}
      onPointerMove={(e) => { if (active.current) update(e.clientX, e.clientY); }}
      onPointerUp={reset}
      onPointerCancel={reset}
    >
      <div className="absolute top-1/2 left-1/2 -mt-[30px] -ml-[30px]">
        <div ref={thumbRef} className="h-[60px] w-[60px] rounded-full" style={{ background: color, boxShadow: `0 0 20px ${color}` }} />
      </div>
    </div>
  );
}

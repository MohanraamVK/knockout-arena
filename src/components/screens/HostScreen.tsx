import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  createWorld, spawnCars, step, updateFx, spawnConfetti, distToCenter,
  NEON_COLORS, ROUND_LEN, type Car,
} from "@/game/physics";
import { render } from "@/game/render";
import { steerBot, BOT_NAMES } from "@/game/bots";
import { ARENA_INFO, pickArena, type ArenaType } from "@/game/arenas";
import { updatePowerups, clearPowerups, POWER_INFO } from "@/game/powerups";
import { updateGhosts, clearGhosts } from "@/game/ghosts";
import { Announcer, pickMvp, type FeedRow, type Callout } from "@/game/announcer";
import { Sfx } from "@/game/audio";
import { Recorder, pickClips, topClips, type Clip } from "@/game/replay";
import { HighlightPlayer } from "./HighlightPlayer";
import { createVictory, updateVictory, victoryCam, type Victory } from "@/game/victory";
import { uniqueName, idleState, isActiveInput } from "@/game/players";
import {
  createTournament, applyRound, leaderboard, leadText, finalRoundCallouts, awards, podiumRanks, afterLeaderboard,
  BETWEEN_ROUNDS_S, type Tournament, type Row, type TPlayer, type Award,
} from "@/game/tournament";
import {
  makeCode, openRoom, send, MAX_PLAYERS, type Phase, type JoinMsg, type InputMsg,
} from "@/realtime/room";

interface PlayerRec { id: string; name: string; color: string; bot: boolean; joinedAt: number }
interface Score { name: string; color: string; wins: number }
interface Standing { id: string; name: string; color: string; place: number; ghostKos: number; kos: number }

const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

export function HostScreen() {
  const [code, setCode] = useState("");
  const [origin, setOrigin] = useState("");
  const [players, setPlayers] = useState<PlayerRec[]>([]);
  const [phase, setPhase] = useState<Phase>("lobby");
  const [countText, setCountText] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(ROUND_LEN);
  const [aliveCount, setAliveCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [powerups, setPowerups] = useState(true);
  const [ghostsOn, setGhostsOn] = useState(true);
  const [arenaChoice, setArenaChoice] = useState<ArenaType | "random">("random");
  const [roundArena, setRoundArena] = useState<ArenaType>("classic");
  const prevArenaRef = useRef<ArenaType | null>(null);
  const [mode, setMode] = useState<"quick" | "tournament">("quick");
  const [roundsSel, setRoundsSel] = useState(5);
  const tourRef = useRef<Tournament | null>(null);
  const selfsRef = useRef<Record<string, number>>({});
  const ghostStartRef = useRef<Record<string, number>>({});
  const [tourHud, setTourHud] = useState<{ round: number; total: number; top: { id: string; name: string; color: string; points: number }[] } | null>(null);
  const [between, setBetween] = useState<{ key: number; round: number; total: number; winner: Standing | null; rows: Row[]; lead: { text: string; color: string } } | null>(null);
  const [podium, setPodium] = useState<{ key: number; board: TPlayer[]; awards: Award[] } | null>(null);
  const [podiumStage, setPodiumStage] = useState(0);
  const ghostKosRef = useRef<Record<string, number>>({});
  const annRef = useRef(new Announcer());
  const slowRef = useRef<{ t: number; x: number; y: number; winner: Car | null; said: boolean } | null>(null);
  const startCountRef = useRef(0);
  const victoryRef = useRef<Victory | null>(null);
  const recRef = useRef<Recorder | null>(null);
  const tourClipsRef = useRef<Clip[]>([]);
  const [roundClips, setRoundClips] = useState<Clip[]>([]);
  const [playing, setPlaying] = useState<Clip[] | null>(null);
  const [victoryView, setVictoryView] = useState<{ key: number; name: string; color: string; tournament: boolean } | null>(null);
  const [scores, setScores] = useState<Record<string, Score>>({});
  const [rounds, setRounds] = useState(0);
  const [result, setResult] = useState<{ winner: Standing | null; standings: Standing[]; mvp: string | null } | null>(null);
  const [annView, setAnnView] = useState<{ feed: FeedRow[]; current: Callout | null }>({ feed: [], current: null });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef(createWorld());
  const playersRef = useRef(new Map<string, PlayerRec>());
  const inputsRef = useRef(new Map<string, { x: number; y: number; at: number }>());
  const activityRef = useRef(new Map<string, { msg: number; active: number }>());
  const idleFeedRef = useRef(new Set<string>());
  const phaseRef = useRef<Phase>("lobby");
  const chRef = useRef<RealtimeChannel | null>(null);
  const sfxRef = useRef(new Sfx());
  const cdRef = useRef({ left: 0, last: 0 });
  const seenRef = useRef(new Set<string>());
  const timeRef = useRef(ROUND_LEN);
  const aliveRef = useRef(0);

  useEffect(() => {
    setCode(makeCode());
    setOrigin(window.location.origin);
  }, []);

  const setPhaseBoth = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const lobbyList = () => [...playersRef.current.values()].map(({ id, name, color }) => ({ id, name, color }));
  const syncPlayers = () => {
    setPlayers([...playersRef.current.values()]);
    send(chRef.current, "lobby", { players: lobbyList() });
  };
  const carOf = (id: string) => worldRef.current.cars.find((c) => c.id === id);
  const sendYou = (id: string) => {
    const p = playersRef.current.get(id);
    if (!p || p.bot) return;
    const car = carOf(id);
    const inRound = phaseRef.current === "countdown" || phaseRef.current === "playing" || phaseRef.current === "roundover";
    send(chRef.current, "you", {
      id, color: p.color, name: p.name,
      alive: car ? car.alive : false,
      place: car ? car.place : 0,
      spectating: inRound && !car,
    });
  };
  const sendPhase = (extra: object = {}) => send(chRef.current, "phase", { phase: phaseRef.current, arena: ARENA_INFO[worldRef.current.arena].name, tournament: !!tourRef.current, ...extra });
  const freeColor = () => {
    const used = new Set([...playersRef.current.values()].map((p) => p.color));
    return NEON_COLORS.find((c) => !used.has(c)) ?? NEON_COLORS[0]!;
  };

  // Realtime room
  useEffect(() => {
    if (!code) return;
    const ch = openRoom(code, "host");
    chRef.current = ch;
    ch.on("broadcast", { event: "join" }, ({ payload }) => {
      const m = payload as JoinMsg;
      if (!m?.id) return;
      const existing = playersRef.current.get(m.id);
      if (!existing) {
        const name = uniqueName(String(m.name ?? "Player"), [...playersRef.current.values()].map((p) => p.name));
        if (playersRef.current.size >= MAX_PLAYERS) {
          send(ch, "full", { id: m.id });
          return;
        }
        playersRef.current.set(m.id, { id: m.id, name, color: freeColor(), bot: false, joinedAt: Date.now() });
      }
      syncPlayers();
      sendYou(m.id);
      send(ch, "phase", { phase: phaseRef.current, timeLeft: Math.ceil(timeRef.current) });
    })
      .on("broadcast", { event: "input" }, ({ payload }) => {
        const m = payload as InputMsg;
        if (!m?.id) return;
        const clamp = (v: unknown) => Math.max(-1, Math.min(1, Number(v) || 0));
        const nowMs = performance.now();
        inputsRef.current.set(m.id, { x: clamp(m.x), y: clamp(m.y), at: nowMs });
        const act = activityRef.current.get(m.id) ?? { msg: nowMs, active: nowMs };
        act.msg = nowMs;
        if (isActiveInput(clamp(m.x), clamp(m.y), !!m.boost)) act.active = nowMs;
        activityRef.current.set(m.id, act);
        const ghost = worldRef.current.ghosts.find((g) => g.id === m.id);
        if (ghost && phaseRef.current === "playing") {
          ghost.ix = clamp(m.x);
          if (m.boost) ghost.wantBomb = true;
          return;
        }
        if (m.boost) {
          const car = carOf(m.id);
          if (car && car.alive && phaseRef.current === "playing") car.wantBoost = true;
        }
        const car = carOf(m.id);
        if (car && !car.bot) { car.ix = clamp(m.x); car.iy = clamp(m.y); }
      })
      .on("presence", { event: "sync" }, () => {
        const present = new Set(Object.keys(ch.presenceState()));
        let changed = false;
        for (const p of [...playersRef.current.values()]) {
          if (p.bot) continue;
          if (present.has(p.id)) seenRef.current.add(p.id);
          else if (seenRef.current.has(p.id) || Date.now() - p.joinedAt > 8000) {
            playersRef.current.delete(p.id);
            inputsRef.current.delete(p.id);
            changed = true;
          }
        }
        if (changed) syncPlayers();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void ch.track({ role: "host" });
      });
    return () => {
      chRef.current = null;
      void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  /** Starts the winner animation when there is a winner, otherwise ends the round right away. */
  const finishRound = (from?: { zoom: number; x: number; y: number }) => {
    const world = worldRef.current;
    if (slowRef.current) recRef.current?.markFinal();
    slowRef.current = null;
    const alive = world.cars.filter((c) => c.alive);
    const winner = alive.length ? [...alive].sort((a, b) => distToCenter(a) - distToCenter(b))[0]! : null;
    if (!winner) { endRound(); return; }
    victoryRef.current = createVictory(winner, from ?? { zoom: 1, x: winner.x, y: winner.y });
    setVictoryView(null);
  };

  const endRound = () => {
    const world = worldRef.current;
    slowRef.current = null;
    victoryRef.current = null;
    setVictoryView(null);
    clearPowerups(world);
    for (const t of [...world.cars, ...world.ghosts]) if (t.idle) { t.idle = null; send(chRef.current, "idle", { id: t.id, idle: false }); }
    clearGhosts(world);
    const alive = world.cars.filter((c) => c.alive);
    if (alive.length > 1) {
      alive.sort((a, b) => distToCenter(a) - distToCenter(b)).forEach((c, i) => (c.place = i + 1));
    } else if (alive.length === 1) {
      alive[0]!.place = 1;
    }
    const sorted = [...world.cars].sort((a, b) => a.place - b.place);
    const standings: Standing[] = sorted.map((c) => ({ id: c.id, name: c.name, color: c.color, place: c.place, ghostKos: ghostKosRef.current[c.id] ?? 0, kos: annRef.current.kos[c.id] ?? 0 }));
    const winner = standings[0] ?? null;
    const clips = recRef.current ? pickClips(recRef.current.rec, 3) : [];
    recRef.current = null;
    setRoundClips(clips);
    if (tourRef.current) tourClipsRef.current.push(...clips);
    if (winner) {
      setScores((prev) => {
        const cur = prev[winner.id] ?? { name: winner.name, color: winner.color, wins: 0 };
        return { ...prev, [winner.id]: { ...cur, name: winner.name, wins: cur.wins + 1 } };
      });
    }
    setRounds((r) => r + 1);
    const tour = tourRef.current;
    if (tour) {
      const mvp = pickMvp(standings, annRef.current.kos);
      const rows = applyRound(tour, { standings, kos: { ...annRef.current.kos }, ghostKos: Object.fromEntries(Object.entries(ghostKosRef.current).map(([k, v]) => [k, v - (ghostStartRef.current[k] ?? 0)])), selfs: { ...selfsRef.current }, mvp });
      setTourHud(hudOf(tour));
      setPhaseBoth("roundover");
      sendPhase();
      send(chRef.current, "roundover", { winnerId: winner?.id ?? null, standings: standings.map(({ id, name, place }) => ({ id, name, place })) });
      for (const c of world.cars) sendYou(c.id);
      for (const r of rows) {
        const p = playersRef.current.get(r.id);
        if (p && !p.bot) send(chRef.current, "tournament", { id: r.id, round: tour.round, totalRounds: tour.totalRounds, points: r.points, rank: r.rank, gained: r.gained });
      }
      setBetween({ key: Date.now(), round: tour.round, total: tour.totalRounds, winner, rows, lead: leadText(tour) });
      sfxRef.current.victory();
      spawnConfetti(world, winner ? [winner.color, "#ffffff"] : NEON_COLORS);
      return;
    }
    setResult({ winner, standings, mvp: pickMvp(standings, annRef.current.kos) });
    setPhaseBoth("roundover");
    sendPhase();
    send(chRef.current, "roundover", {
      winnerId: winner?.id ?? null,
      standings: standings.map(({ id, name, place }) => ({ id, name, place })),
    });
    for (const c of world.cars) sendYou(c.id);
    sfxRef.current.victory();
    spawnConfetti(world, winner ? [winner.color, "#ffffff", ...NEON_COLORS] : NEON_COLORS);
  };

  // Main loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
    };
    resize();
    window.addEventListener("resize", resize);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const world = worldRef.current;
      const sfx = sfxRef.current;
      const ph = phaseRef.current;

      if (ph === "countdown") {
        const cd = cdRef.current;
        cd.left -= dt;
        const n = Math.ceil(cd.left);
        if (n !== cd.last && n > 0) {
          cd.last = n;
          sfx.beep(false);
          setCountText(String(n));
          sendPhase({ countdown: n });
        }
        if (cd.left <= 0) {
          setPhaseBoth("playing");
          const t0 = performance.now();
          activityRef.current.clear();
          recRef.current = new Recorder(world);
          idleFeedRef.current.clear();
          for (const c of world.cars) { c.idle = null; if (!c.bot) activityRef.current.set(c.id, { msg: t0, active: t0 }); }
          sfx.beep(true);
          setCountText("GO!");
          window.setTimeout(() => setCountText(null), 800);
          timeRef.current = ROUND_LEN;
          setTimeLeft(ROUND_LEN);
          sendPhase({ timeLeft: ROUND_LEN });
        }
      } else if (ph === "playing" && victoryRef.current) {
        const vic = victoryRef.current;
        const w = vic.car;
        for (const e of updateVictory(vic, world, dt)) {
          if (e === "start") sfx.victoryStart();
          else if (e === "crown") {
            sfx.crownLand();
            world.shake = Math.min(14, world.shake + 6);
            send(chRef.current, "victory", { id: w.id, name: w.name, color: w.color });
          } else if (e === "text") setVictoryView({ key: now, name: w.name, color: w.color, tournament: !!tourRef.current });
          else if (e === "fanfare") sfx.fanfare();
          else if (e === "done") endRound();
        }
      } else if (ph === "playing") {
        const slow = slowRef.current;
        if (slow) slow.t += dt;
        const gdt = slow ? (slow.t < 1.2 ? dt * 0.25 : 0) : dt;
        if (gdt > 0) {
        for (const c of world.cars) {
          if (!c.alive) continue;
          if (c.bot) steerBot(c, world, gdt);
          else {
            const inp = inputsRef.current.get(c.id);
            if (!inp || now - inp.at > 3000) { c.ix = 0; c.iy = 0; }
          }
        }
        // Idle detection for alive humans and ghosts
        const checkIdle = (id: string, name: string, color: string, target: { idle?: "idle" | "disc" | null }) => {
          const act = activityRef.current.get(id);
          if (!act) return;
          const st = idleState(now, act.msg, act.active);
          if (st === (target.idle ?? null)) return;
          const was = !!target.idle;
          target.idle = st;
          if (!!st !== was) send(chRef.current, "idle", { id, idle: !!st });
          if (st && !idleFeedRef.current.has(id)) {
            idleFeedRef.current.add(id);
            annRef.current.addFeed([{ text: `${name}'s`, color }, { text: "phone is idle 💤" }], true);
          }
        };
        for (const c of world.cars) if (!c.bot && c.alive) checkIdle(c.id, c.name, c.color, c);
        for (const g of world.ghosts) checkIdle(g.id, g.name, g.color, g);
        const cdBefore = new Map(world.cars.map((c) => [c, c.boostCd]));
        const ev = step(world, gdt);
        if (ev.bumps.length) sfx.boing();
        for (const c of world.cars) {
          if (!c.bot && c.alive && (cdBefore.get(c) ?? 0) > 0 && c.boostCd <= 0) send(chRef.current, "boostready", { id: c.id });
        }
        const pev = updatePowerups(world, gdt);
        for (const { car, type } of pev.collected) {
          sfx.chime();
          if (!car.bot) send(chRef.current, "powerup", { id: car.id, type, duration: POWER_INFO[type].duration });
        }
        if (pev.shockwaves.length) sfx.boom();
        const ann = annRef.current;
        ann.recordHits(ev.hits, world.t);
        for (const c of pev.shockwaves) ann.recordShock(world, c);
        for (const { car, type } of pev.collected) ann.pickup(car, type);
        const rec = recRef.current;
        if (rec) {
          for (const h of ev.hits) rec.hit(world.t, h.a, h.b, h.impact);
          for (const c of ev.boosts) rec.event(world.t, "boost", c.x, c.y);
          for (const { car } of pev.collected) rec.event(world.t, "pickup", car.x, car.y);
          for (const c of pev.shockwaves) rec.event(world.t, "shockwave", c.x, c.y);
        }
        const bombAt = new Map(world.bombs.map((b) => [b.ghostId, b]));
        const kosNow = ann.onEliminated(world, ev.eliminated);
        if (rec) for (const k of kosNow) rec.knockout(world.t, k.victim, k.killerId, k.kind);
        for (const k of kosNow) if (k.kind === "self") selfsRef.current[k.victim.id] = (selfsRef.current[k.victim.id] ?? 0) + 1;
        for (const { car, duration } of pev.frozen) if (!car.bot) send(chRef.current, "frozen", { id: car.id, duration });
        const gev = updateGhosts(world, gdt, ev.eliminated);
        if (rec) {
          for (const id of gev.exploded) { const b = bombAt.get(id); if (b) rec.event(world.t, "bomb", b.tx, b.ty); }
          rec.tick(world, gdt);
        }
        for (const g of gev.spawned) send(chRef.current, "ghost", { id: g.id });
        for (const id of gev.ready) send(chRef.current, "bombready", { id });
        for (const id of gev.exploded) { sfx.bomb(); send(chRef.current, "bombhit", { id }); }
        for (const id of gev.kos) ghostKosRef.current[id] = (ghostKosRef.current[id] ?? 0) + 1;
        for (const h of ev.hits) {
          sfx.thud(h.impact / 700);
          const strength = Math.min(1, h.impact / 600);
          for (const c of [h.a, h.b]) if (!c.bot) send(chRef.current, "hit", { id: c.id, strength });
        }
        if (ev.boosts.length) sfx.whoosh();
        for (const c of ev.eliminated) {
          sfx.eliminate();
          if (c.idle) { c.idle = null; send(chRef.current, "idle", { id: c.id, idle: false }); }
          if (!c.bot) sendCarYou(c);
        }
        const tl = Math.max(0, ROUND_LEN - world.t);
        if (Math.ceil(tl) !== Math.ceil(timeRef.current)) {
          setTimeLeft(Math.ceil(tl));
          sendPhase({ timeLeft: Math.ceil(tl) });
        }
        timeRef.current = tl;
        const alive = world.cars.filter((c) => c.alive).length;
        if (alive !== aliveRef.current) { aliveRef.current = alive; setAliveCount(alive); }
        if (!slow) ann.watch(world, startCountRef.current);
        if (!slow && alive <= 1) {
          const falling = ev.eliminated[ev.eliminated.length - 1];
          if (falling) slowRef.current = { t: 0, x: falling.x, y: falling.y, winner: world.cars.find((c) => c.alive) ?? null, said: false };
          else finishRound();
        } else if (!slow && tl <= 0) finishRound();
        }
        if (slow && slow.t >= 1.2 && !slow.said) {
          slow.said = true;
          annRef.current.sayNow(slow.winner ? `${slow.winner.name} WINS!` : "NO SURVIVORS!", slow.winner?.color ?? "#fb7185");
          sfx.stinger();
        }
        if (slow && slow.t >= 2.7) finishRound({ zoom: 1.3, x: slow.x, y: slow.y });
      }
      const sl = slowRef.current;
      updateFx(world, sl && sl.t < 1.2 ? dt * 0.25 : dt);
      const ann = annRef.current;
      const prevCallout = ann.current;
      if (ann.tick(now)) {
        if (ann.current && ann.current !== prevCallout && !(sl && sl.said)) sfx.stinger();
        setAnnView({ feed: [...ann.feed], current: ann.current });
      }
      let cam;
      if (sl) {
        const k = Math.min(1, sl.t / 0.5);
        const e = k * k * (3 - 2 * k);
        cam = { zoom: 1 + 0.3 * e, x: sl.x, y: sl.y };
      }
      const vicNow = victoryRef.current;
      if (vicNow) cam = victoryCam(vicNow);
      render(ctx, world, canvas.width, canvas.height, now / 1000, cam, vicNow ?? undefined);
      raf = requestAnimationFrame(frame);
    };
    const sendCarYou = (c: Car) => {
      const p = playersRef.current.get(c.id);
      send(chRef.current, "you", { id: c.id, color: c.color, name: c.name, alive: false, place: c.place, spectating: false });
      void p;
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRound = () => {
    sfxRef.current.init();
    const tour = tourRef.current;
    const list = tour
      ? tour.players.map((tp) => playersRef.current.get(tp.id)).filter((p): p is PlayerRec => !!p)
      : [...playersRef.current.values()].slice(0, MAX_PLAYERS);
    if (list.length < 2) { if (tour) endTournament(); return; }
    setBetween(null);
    setPodium(null);
    selfsRef.current = {};
    ghostStartRef.current = { ...ghostKosRef.current };
    const arena = pickArena(arenaChoice, prevArenaRef.current);
    prevArenaRef.current = arena;
    worldRef.current.arena = arena;
    setRoundArena(arena);
    spawnCars(worldRef.current, list);
    worldRef.current.powerupsOn = powerups;
    worldRef.current.ghostsOn = ghostsOn;
    inputsRef.current.clear();
    annRef.current.reset();
    if (tour) {
      for (const text of finalRoundCallouts(tour)) annRef.current.say(text, "#facc15");
      setTourHud(hudOf(tour));
    } else setTourHud(null);
    slowRef.current = null;
    startCountRef.current = list.length;
    aliveRef.current = list.length;
    setAliveCount(list.length);
    setResult(null);
    cdRef.current = { left: 3, last: 4 };
    setPhaseBoth("countdown");
    timeRef.current = ROUND_LEN;
    setTimeLeft(ROUND_LEN);
    sendPhase({ countdown: 3 });
    for (const p of list) sendYou(p.id);
  };

  const watchHighlights = (clips: Clip[]) => {
    if (!clips.length) return;
    sfxRef.current.init();
    setPlaying(clips);
    setPhaseBoth("highlights");
    sendPhase();
  };
  const closeHighlights = () => {
    setPlaying(null);
    setPhaseBoth("roundover");
    sendPhase();
  };

  const startTournament = () => {
    const list = [...playersRef.current.values()].slice(0, MAX_PLAYERS);
    if (list.length < 2) return;
    tourRef.current = createTournament(list, roundsSel);
    tourClipsRef.current = [];
    startRound();
  };
  const endTournament = () => {
    const tour = tourRef.current;
    if (!tour) return;
    tour.totalRounds = tour.round;
    setBetween(null);
    const board = leaderboard(tour);
    const rk = podiumRanks(tour);
    for (const p of board) if (!p.bot) send(chRef.current, "podium", { id: p.id, rank: rk[p.id], points: p.points });
    setPodium({ key: Date.now(), board, awards: awards(tour) });
  };
  const startGame = () => (mode === "tournament" ? startTournament() : startRound());

  const continueTournament = () => {
    const tour = tourRef.current;
    if (!tour) return;
    if (afterLeaderboard(tour) === "podium") endTournament();
    else startRound();
  };

  // Between-rounds auto-continue
  useEffect(() => {
    if (!between || phase !== "roundover") return;
    const t = window.setTimeout(() => continueTournament(), BETWEEN_ROUNDS_S * 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [between, phase]);

  // Podium reveal: 3rd, 2nd, then 1st
  useEffect(() => {
    if (!podium) return;
    setPodiumStage(0);
    const sfx = sfxRef.current;
    sfx.drumroll(2.6);
    const ts = [
      window.setTimeout(() => setPodiumStage(1), 700),
      window.setTimeout(() => setPodiumStage(2), 1600),
      window.setTimeout(() => {
        setPodiumStage(3);
        sfx.victory();
        const first = podium.board[0];
        spawnConfetti(worldRef.current, first ? [first.color, "#ffffff", "#facc15"] : NEON_COLORS);
        spawnConfetti(worldRef.current, NEON_COLORS);
      }, 2700),
    ];
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [podium]);

  const backToLobby = () => {
    tourRef.current = null;
    setTourHud(null);
    setBetween(null);
    setPodium(null);
    worldRef.current.cars = [];
    setResult(null);
    setPhaseBoth("lobby");
    sendPhase();
    for (const p of playersRef.current.values()) sendYou(p.id);
  };

  const addBot = () => {
    if (playersRef.current.size >= MAX_PLAYERS) return;
    const used = new Set([...playersRef.current.values()].map((p) => p.name));
    const base = BOT_NAMES.find((n) => !used.has(`🤖 ${n}`)) ?? "Bot";
    const id = `bot-${Math.random().toString(36).slice(2, 8)}`;
    playersRef.current.set(id, { id, name: `🤖 ${base}`, color: freeColor(), bot: true, joinedAt: Date.now() });
    syncPlayers();
  };
  const removeBots = () => {
    for (const p of [...playersRef.current.values()]) if (p.bot) playersRef.current.delete(p.id);
    syncPlayers();
  };
  const toggleMute = () => {
    sfxRef.current.muted = !muted;
    setMuted(!muted);
  };

  const joinUrl = code && origin ? `${origin}/play/${code}` : "";
  const scoreList = Object.entries(scores).sort((a, b) => b[1].wins - a[1].wins);
  const MuteBtn = (
    <button onClick={toggleMute} className="rounded-full border border-border bg-card/70 px-4 py-2 font-display text-sm text-foreground backdrop-blur hover:border-primary" aria-label={muted ? "Unmute" : "Mute"}>
      {muted ? "🔇 Muted" : "🔊 Sound"}
    </button>
  );

  return (
    <div className="fixed inset-0 overflow-hidden bg-background text-foreground">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {phase === "lobby" && (
        <div className="absolute inset-0 overflow-y-auto bg-background/80 backdrop-blur-sm">
          <div className="mx-auto grid min-h-full max-w-7xl gap-10 p-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="flex flex-col items-center justify-center gap-6 text-center">
              <Link to="/" className="font-display text-sm tracking-[0.3em] text-muted-foreground hover:text-primary">KNOCKOUT ARENA</Link>
              <div className="font-display text-sm tracking-[0.4em] text-muted-foreground">ROOM CODE</div>
              <div className="font-display text-[9rem] leading-none font-black tracking-[0.15em] text-primary text-glow">{code || "····"}</div>
              {joinUrl && (
                <div className="rounded-2xl bg-white p-4 shadow-neon">
                  <QRCodeSVG value={joinUrl} size={260} />
                </div>
              )}
              <div className="font-display text-2xl text-accent text-glow">Scan to join</div>
              <div className="text-sm text-muted-foreground">{joinUrl}</div>
            </div>

            <div className="flex flex-col gap-6 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-3xl font-bold">Players <span className="text-primary">{players.length}</span>/12</h2>
                {MuteBtn}
              </div>
              <div className="grid min-h-[200px] grid-cols-2 content-start gap-3 sm:grid-cols-3">
                {players.length === 0 && (
                  <div className="col-span-full rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
                    Waiting for players… scan the code with your phone, or add bots.
                  </div>
                )}
                {players.map((p) => (
                  <div key={p.id} className="animate-chip-in truncate rounded-full border-2 bg-card/60 px-4 py-3 text-center font-display text-lg font-bold" style={{ color: p.color, borderColor: p.color, boxShadow: `0 0 20px ${p.color}66, inset 0 0 12px ${p.color}33` }}>
                    {p.name}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3">
                <button onClick={addBot} disabled={players.length >= MAX_PLAYERS} className="rounded-xl border border-border bg-card px-5 py-3 font-display font-bold hover:border-primary disabled:opacity-40">+ Add bot</button>
                <button onClick={removeBots} disabled={!players.some((p) => p.bot)} className="rounded-xl border border-border bg-card px-5 py-3 font-display font-bold hover:border-destructive disabled:opacity-40">Remove bots</button>
                <button onClick={() => setPowerups((v) => !v)} aria-pressed={powerups} className={`rounded-xl border bg-card px-5 py-3 font-display font-bold ${powerups ? "border-accent text-accent" : "border-border text-muted-foreground"}`}>Power-ups: {powerups ? "ON" : "OFF"}</button>
                <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 font-display font-bold">
                  Arena:
                  <select value={arenaChoice} onChange={(e) => setArenaChoice(e.target.value as ArenaType | "random")} className="rounded-md bg-background px-2 py-1 text-accent">
                    <option value="random">Random</option>
                    <option value="classic">Classic</option>
                    <option value="bumpers">Bumpers</option>
                    <option value="spinner">Spinner</option>
                    <option value="ice">Ice Rink</option>
                    <option value="donut">Donut</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 font-display font-bold">
                  Mode:
                  <select value={mode} onChange={(e) => setMode(e.target.value as "quick" | "tournament")} className="rounded-md bg-background px-2 py-1 text-accent">
                    <option value="quick">Quick play</option>
                    <option value="tournament">Tournament</option>
                  </select>
                </label>
                {mode === "tournament" && (
                  <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 font-display font-bold">
                    Rounds:
                    <select value={roundsSel} onChange={(e) => setRoundsSel(Number(e.target.value))} className="rounded-md bg-background px-2 py-1 text-accent">
                      <option value={3}>3</option>
                      <option value={5}>5</option>
                      <option value={7}>7</option>
                    </select>
                  </label>
                )}
                <button onClick={() => setGhostsOn((v) => !v)} aria-pressed={ghostsOn} className={`rounded-xl border bg-card px-5 py-3 font-display font-bold ${ghostsOn ? "border-accent text-accent" : "border-border text-muted-foreground"}`}>Ghosts: {ghostsOn ? "ON" : "OFF"}</button>
                <button onClick={startGame} disabled={players.length < 2} className="ml-auto rounded-xl bg-primary px-8 py-3 font-display text-xl font-black text-primary-foreground shadow-neon transition hover:scale-105 disabled:scale-100 disabled:opacity-40 disabled:shadow-none">Start game ▶</button>
              </div>
              {players.length < 2 && <p className="text-sm text-muted-foreground">Need at least 2 cars (bots count) to start.</p>}
              {rounds > 0 && <Scoreboard list={scoreList} />}
            </div>
          </div>
        </div>
      )}

      {(phase === "countdown" || phase === "playing") && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-4 flex flex-col items-center">
            <div className={`font-display text-5xl font-black text-glow ${timeLeft <= 10 ? "text-destructive" : "text-primary"}`}>
              {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}
            </div>
            <div className="font-display text-lg text-accent">{aliveCount} alive</div>
          </div>
          {tourHud && (
            <>
              <div className="pointer-events-none absolute top-6 left-1/2 ml-28 rounded-full border border-primary/60 bg-card/70 px-3 py-1 font-display text-sm font-bold text-primary">ROUND {tourHud.round}/{tourHud.total}</div>
              <div className="pointer-events-none absolute top-4 left-4 w-56 rounded-xl border border-border bg-card/70 p-3 backdrop-blur">
                <div className="mb-1 font-display text-xs tracking-[0.3em] text-muted-foreground">LEADERBOARD</div>
                {tourHud.top.map((p, i) => (
                  <div key={p.id} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-2 font-display text-sm">
                    <span className="text-muted-foreground">{i + 1}</span>
                    <span className="truncate font-bold" style={{ color: p.color }}>{p.name}</span>
                    <span>{p.points}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="absolute top-4 right-4">{MuteBtn}</div>
          {joinUrl && (
            <div className="absolute bottom-4 left-4 flex items-center gap-3 rounded-xl border border-border bg-card/70 p-2 backdrop-blur">
              <div className="rounded bg-white p-1"><QRCodeSVG value={joinUrl} size={64} /></div>
              <div className="font-display text-2xl font-black tracking-widest text-primary">{code}</div>
            </div>
          )}
        </>
      )}

      {phase === "playing" && (
        <div className="pointer-events-none absolute top-20 right-4 z-20 flex w-[26rem] max-w-[40vw] flex-col items-end gap-2">
          {annView.feed.map((row) => (
            <div key={row.id} className={`animate-feed max-w-full truncate rounded-full border border-white/10 bg-black/60 font-display font-bold backdrop-blur-sm ${row.dim ? "px-3 py-1 text-xs opacity-70" : "px-4 py-1.5 text-base"}`}>
              {row.parts.map((p, i) => (
                <span key={i} className={i ? "ml-1.5" : ""} style={p.color ? { color: p.color, textShadow: `0 0 10px ${p.color}` } : { color: "#e5e7eb" }}>{p.text}</span>
              ))}
            </div>
          ))}
        </div>
      )}
      {annView.current && (phase === "playing" || phase === "countdown") && (
        <div className="pointer-events-none absolute inset-x-0 top-[12%] z-20 flex justify-center px-6">
          <div key={annView.current.id} className="animate-callout text-center">
            <div className="font-display text-7xl font-black text-glow" style={{ color: annView.current.color }}>{annView.current.text}</div>
            {annView.current.vs && (
              <div className="mt-2 font-display text-4xl font-black">
                <span className="text-glow" style={{ color: annView.current.vs[0].color }}>{annView.current.vs[0].text}</span>
                <span className="mx-4 text-white/70">vs</span>
                <span className="text-glow" style={{ color: annView.current.vs[1].color }}>{annView.current.vs[1].text}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {phase === "countdown" && (
        <div className="pointer-events-none absolute inset-x-0 top-10 text-center">
          <div className="font-display text-7xl font-black" style={{ color: ARENA_INFO[roundArena].accent, textShadow: `0 0 30px ${ARENA_INFO[roundArena].accent}` }}>{ARENA_INFO[roundArena].name}</div>
          <div className="mt-2 font-display text-2xl text-foreground/80">{ARENA_INFO[roundArena].name} — {ARENA_INFO[roundArena].desc}</div>
        </div>
      )}

      {victoryView && phase === "playing" && (
        <div className="pointer-events-none absolute inset-x-0 top-[62%] z-30 flex flex-col items-center text-center">
          <div className="font-display text-2xl font-bold tracking-[0.6em] text-yellow-300" style={{ textShadow: "0 0 18px #facc15" }}>WINNER</div>
          <div key={victoryView.key} className="animate-victory-glitch font-display text-8xl font-black" style={{ color: victoryView.color, textShadow: `0 0 30px ${victoryView.color}, 0 0 60px ${victoryView.color}` }}>{victoryView.name}</div>
          {victoryView.tournament && <div className="mt-2 font-display text-3xl font-black text-green-400" style={{ textShadow: "0 0 16px #4ade80" }}>+10 PTS</div>}
        </div>
      )}

      {countText && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div key={countText} className="animate-count font-display text-[14rem] font-black text-primary text-glow">{countText}</div>
        </div>
      )}

      {phase === "roundover" && between && !podium && (
        <BetweenRounds data={between} onNext={continueTournament} onEnd={endTournament} onHighlights={roundClips.length ? () => watchHighlights(roundClips) : undefined} />
      )}
      {phase === "roundover" && podium && (
        <Podium data={podium} stage={podiumStage} onAgain={startTournament} onLobby={backToLobby} canAgain={players.length >= 2} onHighlights={tourClipsRef.current.length ? () => watchHighlights(topClips(tourClipsRef.current, 5)) : undefined} />
      )}
      {phase === "highlights" && playing && (
        <HighlightPlayer clips={playing} sfx={sfxRef.current} onClose={closeHighlights} />
      )}

      {phase === "roundover" && result && !tourRef.current && (
        <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-background/40 p-6">
          <div className="flex w-full max-w-3xl flex-col items-center gap-6 text-center">
            <div className="font-display text-xl tracking-[0.4em] text-muted-foreground">WINNER</div>
            <div className="animate-count font-display text-7xl font-black text-glow md:text-8xl" style={{ color: result.winner?.color }}>
              {result.winner?.name ?? "Nobody"}
            </div>
            <div className="grid w-full gap-6 md:grid-cols-2">
              <div className="rounded-2xl border border-border bg-card/70 p-5 text-left">
                <h3 className="mb-3 font-display text-lg font-bold">Standings</h3>
                <ol className="space-y-1">
                  {result.standings.map((s) => (
                    <li key={s.id} className={`grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 ${result.mvp === s.id ? "rounded-lg bg-yellow-400/10" : ""}`}>
                      <span className="font-display text-muted-foreground">{ordinal(s.place)}{s.kos > 0 && <span className="ml-1 text-xs">💥{s.kos}</span>}</span>
                      <span className="truncate font-semibold" style={{ color: s.color }}>{result.mvp === s.id && <span title="MVP">👑 </span>}{s.name}{s.ghostKos > 0 && <span className="ml-2 text-sm text-muted-foreground">👻 {s.ghostKos}</span>}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <Scoreboard list={scoreList} highlight={result.winner?.id} />
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <button onClick={startRound} disabled={players.length < 2} className="rounded-xl bg-primary px-8 py-4 font-display text-xl font-black text-primary-foreground shadow-neon hover:scale-105 disabled:opacity-40">Play again</button>
              {roundClips.length > 0 && <button onClick={() => watchHighlights(roundClips)} className="rounded-xl border border-accent bg-card px-8 py-4 font-display text-xl font-bold text-accent hover:scale-105">▶ Watch highlights</button>}
              <button onClick={backToLobby} className="rounded-xl border border-border bg-card px-8 py-4 font-display text-xl font-bold hover:border-primary">Back to lobby</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Scoreboard({ list, highlight }: { list: [string, Score][]; highlight?: string | undefined }) {
  return (
    <div className="rounded-2xl border border-border bg-card/70 p-5 text-left">
      <h3 className="mb-3 font-display text-lg font-bold">Session wins</h3>
      {list.length === 0 && <p className="text-sm text-muted-foreground">No wins yet.</p>}
      <ul className="space-y-1">
        {list.map(([id, s]) => (
          <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <span className="truncate font-semibold" style={{ color: s.color }}>{s.name}</span>
            <span className="font-display">{s.wins}{id === highlight && <span className="ml-1 text-primary">+1</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function hudOf(t: Tournament) {
  return { round: Math.min(t.totalRounds, t.round + 1), total: t.totalRounds, top: leaderboard(t).slice(0, 3).map(({ id, name, color, points }) => ({ id, name, color, points })) };
}

function CountUp({ from, to, ms = 1200 }: { from: number; to: number; ms?: number }) {
  const [v, setV] = useState(from);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.max(0, Math.min(1, (now - t0) / ms));
      setV(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms]);
  return <>{v}</>;
}

const ROW_H = 52;
function BetweenRounds({ data, onNext, onEnd, onHighlights }: { onHighlights?: (() => void) | undefined; data: { key: number; round: number; total: number; winner: Standing | null; rows: Row[]; lead: { text: string; color: string } }; onNext: () => void; onEnd: () => void }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    const t = window.setTimeout(() => setSettled(true), 900);
    return () => window.clearTimeout(t);
  }, [data.key]);
  const prevOrder = [...data.rows].sort((a, b) => (a.points - a.gained) === (b.points - b.gained) ? a.prevRank - b.prevRank : (b.points - b.gained) - (a.points - a.gained));
  const pos = (id: string) => (settled ? data.rows : prevOrder).findIndex((r) => r.id === id);
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-background/60 p-6 backdrop-blur-sm">
      <div className="flex w-full max-w-2xl flex-col items-center gap-4 text-center">
        <div className="font-display text-xl tracking-[0.4em] text-muted-foreground">ROUND {data.round} OF {data.total}</div>
        <div className="animate-count font-display text-6xl font-black text-glow" style={{ color: data.winner?.color }}>{data.winner?.name ?? "Nobody"} <span className="text-3xl text-foreground">wins the round</span></div>
        <div className="font-display text-3xl font-black text-glow" style={{ color: data.lead.color }}>{data.lead.text}</div>
        <div className="relative w-full rounded-2xl border border-border bg-card/70 p-3" style={{ height: data.rows.length * ROW_H + 24 }}>
          {data.rows.map((r) => (
            <div key={r.id} className="absolute inset-x-3 grid grid-cols-[2.5rem_minmax(0,1fr)_4rem_4.5rem] items-center gap-3 rounded-lg px-3 font-display transition-[top] duration-700 ease-out" style={{ top: 12 + pos(r.id) * ROW_H, height: ROW_H - 6, background: `${r.color}14` }}>
              <span className="text-left text-xl text-muted-foreground">{settled ? r.rank : r.prevRank}</span>
              <span className="truncate text-left text-xl font-bold" style={{ color: r.color, textShadow: `0 0 10px ${r.color}88` }}>{r.name}</span>
              <span className="text-right text-lg font-bold text-green-400">+<CountUp from={0} to={r.gained} /></span>
              <span className="text-right text-2xl font-black"><CountUp from={r.points - r.gained} to={r.points} ms={1600} /></span>
            </div>
          ))}
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div key={data.key} className="h-full origin-left rounded-full bg-primary" style={{ animation: `grow-x ${BETWEEN_ROUNDS_S}s linear forwards` }} />
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <button onClick={onNext} className="rounded-xl bg-primary px-8 py-3 font-display text-xl font-black text-primary-foreground shadow-neon hover:scale-105">{afterLeaderboard({ round: data.round, totalRounds: data.total }) === "podium" ? "Show podium" : "Next round now"}</button>
          {onHighlights && <button onClick={onHighlights} className="rounded-xl border border-accent bg-card px-8 py-3 font-display text-xl font-bold text-accent">▶ Watch highlights</button>}
          <button onClick={onEnd} className="rounded-xl border border-border bg-card px-8 py-3 font-display text-xl font-bold hover:border-destructive">End tournament</button>
        </div>
      </div>
    </div>
  );
}

function Podium({ data, stage, onAgain, onLobby, canAgain, onHighlights }: { onHighlights?: (() => void) | undefined; data: { board: TPlayer[]; awards: Award[] }; stage: number; onAgain: () => void; onLobby: () => void; canAgain: boolean }) {
  const [first, second, third] = data.board;
  const slot = (p: TPlayer | undefined, place: 1 | 2 | 3, h: number, show: boolean) => (
    <div className="flex w-44 flex-col items-center justify-end overflow-hidden" style={{ minHeight: 420 }}>
      {p && (
        <div className="flex w-full flex-col items-center transition-all duration-700 ease-out" style={{ transform: show ? "translateY(0)" : "translateY(120%)", opacity: show ? 1 : 0 }}>
          {place === 1 && <div className="text-6xl">👑</div>}
          <div className="mb-2 h-12 w-12 rounded-full" style={{ background: p.color, boxShadow: `0 0 24px ${p.color}` }} />
          <div className="max-w-full truncate font-display text-2xl font-black" style={{ color: p.color, textShadow: `0 0 12px ${p.color}` }}>{p.name}</div>
          <div className="font-display text-lg">{p.points} pts</div>
          <div className="mt-2 flex w-full items-start justify-center rounded-t-xl border-2 pt-3 font-display text-5xl font-black" style={{ height: h, borderColor: p.color, background: `${p.color}26`, boxShadow: `0 0 30px ${p.color}66, inset 0 0 20px ${p.color}33`, color: p.color }}>{place}</div>
        </div>
      )}
    </div>
  );
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-background/60 p-6 backdrop-blur-sm">
      <div className="flex w-full max-w-3xl flex-col items-center gap-6 text-center">
        <div className="font-display text-xl tracking-[0.4em] text-muted-foreground">TOURNAMENT CHAMPION</div>
        <div className="flex items-end justify-center gap-4">
          {slot(second, 2, 150, stage >= 2)}
          {slot(first, 1, 210, stage >= 3)}
          {slot(third, 3, 100, stage >= 1)}
        </div>
        {stage >= 3 && data.awards.length > 0 && (
          <div className="flex w-full flex-wrap justify-center gap-3">
            {data.awards.map((a) => (
              <div key={a.title} className="animate-chip-in w-40 rounded-xl border border-border bg-card/70 p-3">
                <div className="text-2xl">{a.emoji}</div>
                <div className="text-xs text-muted-foreground">{a.title}</div>
                <div className="truncate font-display font-bold" style={{ color: a.color }}>{a.name}</div>
                <div className="font-display text-sm">{a.value}</div>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <button onClick={onAgain} disabled={!canAgain} className="rounded-xl bg-primary px-8 py-4 font-display text-xl font-black text-primary-foreground shadow-neon hover:scale-105 disabled:opacity-40">Play another tournament</button>
          {onHighlights && <button onClick={onHighlights} className="rounded-xl border border-accent bg-card px-8 py-4 font-display text-xl font-bold text-accent">▶ Tournament highlights</button>}
          <button onClick={onLobby} className="rounded-xl border border-border bg-card px-8 py-4 font-display text-xl font-bold hover:border-primary">Back to lobby</button>
        </div>
      </div>
    </div>
  );
}

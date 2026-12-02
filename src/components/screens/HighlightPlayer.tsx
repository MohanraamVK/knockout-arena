import { useEffect, useRef, useState } from "react";
import { render } from "@/game/render";
import {
  type Clip, makeReplayWorld, applySnapshot, replayEvents, playbackSpeed, updateFx, SLOW_BEFORE, SLOW_AFTER,
} from "@/game/replay";
import type { Sfx } from "@/game/audio";

const TITLE_S = 0.6;
const KIND: Record<string, { emoji: string; label: string }> = {
  hit: { emoji: "💥", label: "KNOCKOUT" },
  shock: { emoji: "⚡", label: "SHOCKWAVE KNOCKOUT" },
  bomb: { emoji: "👻", label: "GHOST KNOCKOUT" },
  self: { emoji: "🫠", label: "SELF-ELIMINATION" },
};

function Caption({ clip, n }: { clip: Clip; n: number }) {
  const who = (id: string | null) => clip.rec.roster.find((r) => r.id === id);
  const v = who(clip.ko.victimId);
  const k = clip.ko.kind === "self" ? undefined : who(clip.ko.killerId);
  const kind = KIND[clip.ko.kind] ?? KIND["hit"]!;
  const span = (r?: { name: string; color: string }) => r && <span style={{ color: r.color, textShadow: `0 0 12px ${r.color}` }}>{r.name.toUpperCase()}</span>;
  return (
    <div className="font-display text-3xl font-black text-white">
      #{n} — {k ? <>{span(k)} {kind.emoji} {span(v)}</> : <>{span(v)} {kind.emoji}</>} — {kind.label}
      {clip.tags.length > 0 && <div className="mt-1 text-lg tracking-widest text-yellow-300">{clip.tags.join(" · ")}</div>}
    </div>
  );
}

/** Full-screen highlight playback built on the game renderer. */
export function HighlightPlayer({ clips, sfx, onClose }: { clips: Clip[]; sfx: Sfx; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [idx, setIdx] = useState(0);
  const [title, setTitle] = useState(true);
  const skipRef = useRef(false);
  const clip = clips[idx];

  useEffect(() => {
    if (!clip) { onClose(); return; }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    resize();
    window.addEventListener("resize", resize);
    const world = makeReplayWorld(clip.rec);
    let t = clip.start;
    applySnapshot(world, clip.rec, t);
    let titleLeft = TITLE_S;
    let started = false;
    let koSounded = false;
    let last = performance.now();
    let raf = 0;
    skipRef.current = false;
    setTitle(true);
    const victim = () => world.cars.find((c) => c.id === clip.ko.victimId);
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (skipRef.current) { setIdx((i) => i + 1); return; }
      if (titleLeft > 0) {
        titleLeft -= dt;
        if (titleLeft <= 0) { setTitle(false); sfx.rewind(); started = true; }
      } else if (started) {
        const sp = playbackSpeed(t, clip.ko.t);
        const nt = Math.min(clip.end, t + dt * sp);
        applySnapshot(world, clip.rec, nt);
        for (const imp of replayEvents(world, clip.rec, t, nt)) sfx.thud(imp / 700);
        if (!koSounded && nt >= clip.ko.t) { koSounded = true; sfx.thud(1); }
        t = nt;
        updateFx(world, dt * sp);
        if (t >= clip.end) { setIdx((i) => i + 1); return; }
      }
      // camera: ease to 1.4x on the victim during the slow part
      const slowStart = clip.ko.t - SLOW_BEFORE;
      const k = Math.max(0, Math.min(1, (t - slowStart) / 0.4)) * Math.max(0, Math.min(1, (clip.ko.t + SLOW_AFTER + 0.4 - t) / 0.4));
      const e = k * k * (3 - 2 * k);
      const v = victim();
      const cam = v ? { zoom: 1 + 0.4 * e, x: v.x, y: v.y, center: e } : undefined;
      render(ctx, world, canvas.width, canvas.height, now / 1000, cam);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  if (!clip) return null;
  return (
    <div className="absolute inset-0 z-40 bg-black">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <div className="replay-fx pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[8vh] bg-black" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[14vh] bg-black" />
      <div className="pointer-events-none absolute top-[9vh] left-6 flex items-center gap-2 rounded-md bg-black/60 px-3 py-1 font-display text-xl font-black tracking-widest text-white">
        <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" style={{ boxShadow: "0 0 10px #ef4444" }} /> REPLAY
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-[2vh] px-6 text-center"><Caption clip={clip} n={idx + 1} /></div>
      {title && (
        <div className="absolute inset-0 flex items-center justify-center bg-black">
          <div key={idx} className="animate-count font-display text-7xl font-black text-primary text-glow">HIGHLIGHT #{idx + 1}</div>
        </div>
      )}
      <div className="absolute top-[9vh] right-6 flex gap-2">
        <button onClick={() => (skipRef.current = true)} className="rounded-xl border border-border bg-card/80 px-5 py-2 font-display font-bold hover:border-primary">Skip clip</button>
        <button onClick={onClose} className="rounded-xl border border-border bg-card/80 px-5 py-2 font-display font-bold hover:border-destructive">Close</button>
      </div>
    </div>
  );
}

import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { normalizeCode } from "@/realtime/room";

export function LandingScreen() {
  const [code, setCode] = useState("");
  const navigate = useNavigate();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 bg-background px-6 py-12 text-foreground neon-grid">
      <div className="text-center">
        <h1 className="font-display text-5xl font-black tracking-wider text-primary text-glow sm:text-7xl md:text-8xl">
          KNOCKOUT<br /><span className="text-accent">ARENA</span>
        </h1>
        <p className="mt-6 text-lg text-muted-foreground sm:text-2xl">Your phone is the controller</p>
      </div>
      <div className="flex w-full max-w-md flex-col gap-6">
        <Link to="/host" className="rounded-2xl bg-primary py-5 text-center font-display text-2xl font-black text-primary-foreground shadow-neon transition hover:scale-[1.03]">
          Host a game
        </Link>
        <form
          className="flex flex-col gap-3 rounded-2xl border border-border bg-card/60 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 4) void navigate({ to: "/play/$code", params: { code } });
          }}
        >
          <label htmlFor="code" className="font-display text-sm tracking-widest text-muted-foreground">JOIN WITH CODE</label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
            <input id="code" value={code} onChange={(e) => setCode(normalizeCode(e.target.value))} placeholder="ABCD" autoCapitalize="characters" autoComplete="off" className="min-w-0 rounded-xl border-2 border-accent bg-background px-4 py-3 text-center font-display text-3xl tracking-[0.4em] uppercase outline-hidden focus:shadow-neon-accent" />
            <button type="submit" disabled={code.length !== 4} className="rounded-xl bg-accent px-6 font-display text-xl font-black text-accent-foreground disabled:opacity-40">Join</button>
          </div>
        </form>
        <p className="text-center text-sm text-muted-foreground">Open “Host a game” on a laptop or projector, then everyone scans the QR code with their phone.</p>
      </div>
    </main>
  );
}

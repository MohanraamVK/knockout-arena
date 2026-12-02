# Knockout Arena Offlabel

Build "KNOCKOUT ARENA": a real-time multiplayer party game. A laptop/projector is the game screen and every player's PHONE is the controller. It's like a Nintendo party game in a browser: players scan a QR code, get a glowing neon bumper car, tilt their phone to steer, and try to knock each other off a shrinking circular arena. Last car standing wins.

== TECH ==
- React + Vite + TypeScript + Tailwind.
- Use Lovable Cloud (Supabase) REALTIME ONLY: Broadcast for messages and Presence for who is connected. No database tables, no auth, no login.
- Game screen: render with a single HTML <canvas> using requestAnimationFrame and delta-time. Keep all game state in useRef, NOT React state (React is only for overlays/menus) so it stays at 60 fps.
- QR code: use the "qrcode.react" package.
- Fonts: "Orbitron" (headings, numbers) and "Inter" (body) from Google Fonts.
- Sounds: synthesize with the Web Audio API (no audio files).

== PAGES / ROUTES ==
1. "/" Landing: big neon title "KNOCKOUT ARENA", subtitle "Your phone is the controller". Two big buttons: "Host a game" (for the big screen) and "Join with code" (4-letter code input).
2. "/host" Host / game screen (meant for a laptop on a projector).
3. "/play/:code" Phone controller.

== ROOMS & NETWORKING ==
- The host creates a random 4-letter room code (uppercase, exclude confusing letters I, O, L, 0, 1). Realtime channel name: "room:CODE".
- The host shows the code HUGE plus a large QR code linking to `${window.location.origin}/play/CODE`.
- Each phone gets a random player id stored in sessionStorage (so a page refresh rejoins as the same player).
- The HOST IS AUTHORITATIVE: all physics and rules run only on the host. Phones only send input.
- Messages (broadcast events):
  - phone → host `join` {id, name}
  - phone → host `input` {id, x, y, boost}. x and y are -1..1 steering. Send at most 12 times per second, and only when the value changed or as a heartbeat every 500 ms. boost is true for a single message when the button is tapped.
  - host → all `lobby` {players: [{id, name, color}]}
  - host → all `phase` {phase: "lobby" | "countdown" | "playing" | "roundover", countdown?, timeLeft?}
  - host → one player `you` {id, color, alive, place} (include the id; phones ignore messages for other ids)
  - host → one player `hit` {id, strength}, used for vibration
  - host → all `roundover` {winnerId, standings: [{id, name, place}]}
- Max 12 players (show "Room full" on extra phones). If a phone sends no input for 3 s, treat its input as zero. If a player leaves (presence), remove them from the lobby; mid-round, their car just drifts.
- Players who join mid-round see "Round in progress, you'll join the next round" and are added at the next round.

== HOST SCREEN ==
LOBBY:
- Left: huge room code and QR, with the text "Scan to join" and the join URL in small text.
- Right: grid of joined players as glowing name chips in their colour, with a joining animation.
- Buttons: "Add bot" (adds a computer-controlled car, for testing alone or filling the arena; max 12 total), "Remove bots", "Start game" (needs 2+ cars incl. bots), and a mute toggle.
- Show a session scoreboard (wins per player across rounds) once one round has been played.

COUNTDOWN: big "3, 2, 1, GO!" in the centre with beeps; cars visible but frozen.

GAMEPLAY (logical world 1600×900, scaled to fit the window, centred, letterboxed):
- Arena: a circle at the centre, starting radius 400. After 10 s it shrinks steadily to radius 160 over the next 50 s.
- Cars: circles with radius 22, spawned evenly around a ring at 60% of the arena radius, facing the centre.
- Movement: acceleration = input vector × 900 units/s² (input magnitude capped at 1); max speed 420; velocity damping 1.8 per second.
- Boost: tapping boost gives an impulse of 650 in the input direction (or the car's current heading if the input is zero) and doubles the car's mass for 0.3 s. Cooldown 2.5 s.
- Collisions: circle–circle with restitution 1.2 (extra bouncy, so knocks feel powerful) and positional separation so cars never overlap. Send a `hit` to both players with strength based on impact speed.
- Elimination: when a car's centre goes beyond arena radius + 11, it falls off. Animate it shrinking, spinning and fading over 0.5 s, record its place, and send `you` with alive=false.
- Round ends when 1 or 0 cars remain, or after 75 s (then the car closest to the centre wins).
- HUD: round timer top centre, "X alive" counter, small room code + QR in a corner, mute toggle.
- Bots: steer toward the nearest other car, but if they're near the edge steer back toward the centre. Boost randomly when within 120 units of a target.

ROUND OVER: winner's name huge in their colour with confetti particles, full standings (1st, 2nd, 3rd…), a +1 win on the session scoreboard, and buttons "Play again" (same players, new countdown) and "Back to lobby". Send `roundover` to the phones.

VISUAL STYLE (NEON ARCADE):
- Background #07070f with a faint perspective grid and subtle vignette.
- Arena: glowing cyan ring (#22d3ee) with an outer magenta glow (#e879f9). The arena floor is a slightly lighter dark disc with a soft radial gradient. The ring pulses as it shrinks; the area outside it glows red once shrinking starts.
- Cars: filled circles in the player's neon colour with canvas shadowBlur glow, a white notch showing heading, the player's name in a small label above, and a short fading particle trail.
- Effects: sparks at collisions, a small screen shake on big hits, a bright ring flash on boost, a fall-off animation.
- 12 distinct neon colours: #22d3ee, #e879f9, #a3e635, #facc15, #fb7185, #60a5fa, #f97316, #34d399, #c084fc, #f472b6, #2dd4bf, #fde047.
- Sounds (Web Audio, created on the first click of "Start game"): countdown beeps, a thud for bumps (volume by impact), a whoosh for boost, a descending tone for elimination, a victory arpeggio.

== PHONE CONTROLLER (/play/:code) ==
- Mobile-first, full screen, dark neon style. No scrolling, no pinch zoom, no text selection: touch-action: none, overscroll-behavior: none, viewport user-scalable=no. Request a Screen Wake Lock (ignore failure).
- Step 1: enter a name (max 12 chars), then "Join". Show the assigned colour as a big glowing banner with the name.
- Step 2: "Enable tilt controls" button. On iOS call DeviceOrientationEvent.requestPermission() inside the tap handler; on Android just start listening. Tilt mapping with the phone held flat-ish in portrait: gamma (left/right) → x, beta (forward/back) → y. Calibrate the neutral position at the moment tilt is enabled, plus a "Recalibrate" button. Dead zone 3°, full input at 25°, clamp to -1..1.
- If no deviceorientation events arrive within 1.5 s after enabling, or permission is denied, automatically switch to JOYSTICK mode. There is always a "Use joystick / Use tilt" toggle.
- Joystick: a 200 px circular pad in the lower-middle with a draggable thumb (pointer events) that outputs an x/y vector.
- Always show: a small live indicator dot showing the current steering direction, and a big round BOOST button at the bottom with a circular cooldown animation (2.5 s).
- Status text that follows the game phase: "Waiting for the host to start…", "3… 2… 1… GO!", "Tilt to steer!", "You're out! 4th place", "YOU WON! 🏆", "Round in progress, next round soon".
- Vibration (if navigator.vibrate exists): 30–80 ms on hit scaled by strength, 300 ms when eliminated, a pattern [100, 50, 100, 50, 300] on winning.
- If the room code doesn't exist (no host answering within 3 s), show "Room not found" with a button back to "/".

== QUALITY ==
- Phones should feel instant: apply input on the host as soon as it arrives.
- Everything must work on Android Chrome and iPhone Safari over HTTPS.
- Handle the host tab being refreshed: it creates a new room, and old phones show "Host disconnected" with a rejoin option.
- Keep code organised: src/game/physics.ts, src/game/render.ts, src/game/bots.ts, src/game/audio.ts, src/realtime/room.ts, src/pages/Host.tsx, src/pages/Play.tsx, src/pages/Landing.tsx.

DONE WHEN: I can open /host on my laptop, scan the QR with 2 phones, see both cars, start the game, steer by tilting, boost into each other, get knocked off, see a winner screen, and press Play again. I can also add 3 bots and play against them alone.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://knockout-arena-offlabel.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/cebadcd3-8a46-41f8-92c8-4a16671c0057).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

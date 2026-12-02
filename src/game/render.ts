import { type World, type PowerType, WORLD_W, WORLD_H, CX, CY, CAR_R, FALL_TIME, SHRINK_START, BOOST_COOLDOWN, carRadius } from "./physics";
import { PICKUP_R, POWER_INFO } from "./powerups";
import { type Victory, victoryDim, crownDrop, GOLD } from "./victory";
import { ARENA_INFO, BUMPER_R, HOLE_R, SPIN_SPEED } from "./arenas";
import { ghostPos, BOMB_COOLDOWN, BOMB_FLIGHT, BOMB_RADIUS, GHOST_PURPLE } from "./ghosts";

function drawArenaFloor(ctx: CanvasRenderingContext2D, world: World, R: number, time: number): void {
  const fg = ctx.createRadialGradient(CX, CY, 0, CX, CY, R);
  if (world.arena === "ice") { fg.addColorStop(0, "#5b7fa3"); fg.addColorStop(1, "#2c4766"); }
  else { fg.addColorStop(0, "#1a1a33"); fg.addColorStop(1, "#0e0e1f"); }
  ctx.save();
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.clip();
  if (world.arena === "spinner") {
    const rot = world.t * SPIN_SPEED;
    for (let i = 0; i < 12; i++) {
      const a0 = rot + (i * Math.PI * 2) / 12;
      ctx.fillStyle = i % 2 ? "rgba(251,146,60,0.08)" : "rgba(255,255,255,0.025)";
      ctx.beginPath();
      ctx.moveTo(CX, CY);
      ctx.arc(CX, CY, R, a0, a0 + Math.PI / 6);
      ctx.closePath();
      ctx.fill();
    }
  } else if (world.arena === "ice") {
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996;
      const r = 40 + ((i * 97) % 340);
      const x = CX + Math.cos(a) * r;
      const y = CY + Math.sin(a) * r;
      const L = 30 + ((i * 53) % 70);
      const d = a * 1.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(d) * L * 0.5 + 8, y + Math.sin(d) * L * 0.5, x + Math.cos(d) * L, y + Math.sin(d) * L);
      ctx.stroke();
    }
    const sx = CX - R + ((time * 60) % (R * 2 + 300)) - 150;
    const sh = ctx.createLinearGradient(sx - 120, CY - R, sx + 120, CY + R);
    sh.addColorStop(0, "rgba(255,255,255,0)");
    sh.addColorStop(0.5, "rgba(255,255,255,0.16)");
    sh.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sh;
    ctx.fillRect(CX - R, CY - R, R * 2, R * 2);
  }
  ctx.restore();
  if (world.arena === "donut") {
    const pit = ctx.createRadialGradient(CX, CY, 0, CX, CY, HOLE_R);
    pit.addColorStop(0, "#000000");
    pit.addColorStop(0.75, "#07020d");
    pit.addColorStop(1, "#2a0a35");
    ctx.save();
    ctx.fillStyle = pit;
    ctx.beginPath();
    ctx.arc(CX, CY, HOLE_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = MAGENTA;
    ctx.shadowBlur = 28 + 10 * Math.sin(time * 3);
    ctx.strokeStyle = MAGENTA;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }
}

function drawChevrons(ctx: CanvasRenderingContext2D, world: World, R: number, color: string): void {
  const rot = world.t * SPIN_SPEED;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 3;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  for (let i = 0; i < 16; i++) {
    const a = rot + (i * Math.PI * 2) / 16;
    const r = R - 18;
    ctx.save();
    ctx.translate(CX + Math.cos(a) * r, CY + Math.sin(a) * r);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(-5, -8);
    ctx.lineTo(5, 0);
    ctx.lineTo(-5, 8);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawBumpers(ctx: CanvasRenderingContext2D, world: World, time: number): void {
  for (const b of world.bumpers) {
    const f = b.flash > 0 ? b.flash / 0.18 : 0;
    ctx.save();
    ctx.shadowColor = f > 0 ? "#ffffff" : "#facc15";
    ctx.shadowBlur = 20 + 30 * f + 6 * Math.sin(time * 4);
    ctx.fillStyle = f > 0 ? `rgba(255,255,255,${0.5 + 0.5 * f})` : "#3a2f05";
    ctx.beginPath();
    ctx.arc(b.x, b.y, BUMPER_R * (1 + 0.12 * f), 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = f > 0 ? "#ffffff" : "#facc15";
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, BUMPER_R * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  const h = w * 0.62;
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = GOLD;
  ctx.shadowBlur = 24;
  const g = ctx.createLinearGradient(0, -h, 0, 0);
  g.addColorStop(0, "#fff7ae");
  g.addColorStop(1, "#eab308");
  ctx.fillStyle = g;
  ctx.strokeStyle = "#a16207";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.lineTo(-w / 2, -h * 0.55);
  ctx.lineTo(-w / 4, -h * 0.2);
  ctx.lineTo(0, -h);
  ctx.lineTo(w / 4, -h * 0.2);
  ctx.lineTo(w / 2, -h * 0.55);
  ctx.lineTo(w / 2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 8;
  for (const [gx, col] of [[-w / 3, "#ef4444"], [0, "#22d3ee"], [w / 3, "#a3e635"]] as const) {
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.beginPath();
    ctx.arc(gx, -h * 0.18, w * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawVictory(ctx: CanvasRenderingContext2D, v: Victory, time: number): void {
  const c = v.car;
  const cr = carRadius(c);
  const dim = victoryDim(v);
  ctx.save();
  // dark overlay with a lit hole around the winner
  const hole = ctx.createRadialGradient(c.x, c.y, cr * 1.6, c.x, c.y, cr * 4.5);
  hole.addColorStop(0, "rgba(0,0,0,0)");
  hole.addColorStop(1, `rgba(0,0,0,${dim})`);
  ctx.fillStyle = hole;
  ctx.fillRect(c.x - 4000, c.y - 4000, 8000, 8000);
  // spotlight cone from above
  const top = c.y - 900;
  const cone = ctx.createLinearGradient(c.x, top, c.x, c.y + cr);
  cone.addColorStop(0, `rgba(255,250,220,${0.02 * (dim / 0.7)})`);
  cone.addColorStop(1, `rgba(255,250,220,${0.28 * (dim / 0.7)})`);
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(c.x - 40, top);
  ctx.lineTo(c.x + 40, top);
  ctx.lineTo(c.x + cr * 2.6, c.y + cr * 0.6);
  ctx.lineTo(c.x - cr * 2.6, c.y + cr * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgba(255,250,220,${0.18 * (dim / 0.7)})`;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + cr * 0.5, cr * 2.6, cr * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  // extra glow in the winner's colour
  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(c.x, c.y, cr * 0.5, c.x, c.y, cr * 3);
  glow.addColorStop(0, `${c.color}aa`);
  glow.addColorStop(1, `${c.color}00`);
  ctx.globalAlpha = Math.min(1, v.t / 0.6) * (0.75 + 0.25 * Math.sin(time * 8));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c.x, c.y, cr * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const drop = crownDrop(v.t);
  if (drop != null) drawCrown(ctx, c.x, c.y - cr - 4 - drop, cr * 1.5);
}

function drawIdleTag(ctx: CanvasRenderingContext2D, x: number, y: number, kind: "idle" | "disc"): void {
  const text = kind === "disc" ? "📵 DISCONNECTED?" : "💤 IDLE";
  const size = fpx(12);
  ctx.save();
  ctx.font = `700 ${size}px Inter, sans-serif`;
  const w = ctx.measureText(text).width + size;
  const h = size * 1.6;
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = "rgba(60,60,72,0.9)";
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = "#d4d4d8";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

function drawGhosts(ctx: CanvasRenderingContext2D, world: World, time: number): void {
  for (const b of world.bombs) {
    const k = Math.min(1, b.t / BOMB_FLIGHT);
    // target circle
    ctx.save();
    ctx.strokeStyle = GHOST_PURPLE;
    ctx.globalAlpha = 0.5 + 0.3 * Math.sin(time * 14);
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.tx, b.ty, BOMB_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const x = b.sx + (b.tx - b.sx) * k;
    const y = b.sy + (b.ty - b.sy) * k - Math.sin(k * Math.PI) * 40;
    ctx.save();
    ctx.shadowColor = GHOST_PURPLE;
    ctx.shadowBlur = 22;
    ctx.fillStyle = "#3b0764";
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GHOST_PURPLE;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "#fde68a";
    ctx.beginPath();
    ctx.moveTo(x + 6, y - 8);
    ctx.lineTo(x + 11, y - 15);
    ctx.stroke();
    ctx.fillStyle = Math.random() > 0.5 ? "#fef08a" : "#fb923c";
    ctx.beginPath();
    ctx.arc(x + 12 + (Math.random() - 0.5) * 3, y - 16 + (Math.random() - 0.5) * 3, 2 + Math.random() * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const g of world.ghosts) {
    const p = ghostPos(world, g);
    const bob = Math.sin(time * 3 + g.angle * 5) * 5;
    const x = p.x;
    const y = p.y + bob;
    const fade = Math.min(1, g.age / 0.4);
    ctx.save();
    ctx.globalAlpha = 0.4 * fade;
    ctx.fillStyle = g.color;
    ctx.shadowColor = g.color;
    ctx.shadowBlur = 20;
    // wavy outline body
    ctx.beginPath();
    const R = CAR_R;
    ctx.arc(x, y - 2, R, Math.PI, 0);
    const n = 6;
    for (let i = 0; i <= n; i++) {
      const px = x + R - (2 * R * i) / n;
      const py = y + R * 0.9 + Math.sin(time * 8 + i * 1.7) * 4;
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.8 * fade;
    ctx.strokeStyle = g.color;
    ctx.lineWidth = 2;
    ctx.stroke();
    // eyes
    ctx.globalAlpha = fade;
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ffffff";
    for (const ex of [-7, 7]) { ctx.beginPath(); ctx.ellipse(x + ex, y - 5, 4, 5.5, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#07070f";
    const lx = Math.cos(g.angle + Math.PI) * 1.5;
    const ly = Math.sin(g.angle + Math.PI) * 1.5;
    for (const ex of [-7, 7]) { ctx.beginPath(); ctx.arc(x + ex + lx, y - 4 + ly, 2, 0, Math.PI * 2); ctx.fill(); }
    // cooldown ring
    ctx.strokeStyle = GHOST_PURPLE;
    ctx.shadowColor = GHOST_PURPLE;
    if (g.cd <= 0) {
      const pl = 0.5 + 0.5 * Math.sin(time * 5);
      ctx.globalAlpha = (0.6 + 0.4 * pl) * fade;
      ctx.shadowBlur = 12 + 12 * pl;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, R + 9, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.15 * fade;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, R + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.45 * fade;
      ctx.beginPath();
      ctx.arc(x, y, R + 9, -Math.PI / 2, -Math.PI / 2 + (1 - g.cd / BOMB_COOLDOWN) * Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.85 * fade;
    ctx.shadowBlur = 6;
    ctx.shadowColor = g.color;
    ctx.font = `600 ${fpx(12)}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#e9d5ff";
    ctx.fillText(g.name, x, y - R - 14);
    if (g.idle) drawIdleTag(ctx, x, y - R - 14 - fpx(12) - 6, g.idle);
    ctx.restore();
  }
}

const ICE_TINT = "#bae6fd";

/** Simple icon centred at 0,0 roughly within radius s. */
function drawIcon(ctx: CanvasRenderingContext2D, type: PowerType, s: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.5, s * 0.22);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (type === "shield") {
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.85, -s * 0.6);
    ctx.quadraticCurveTo(s * 0.8, s * 0.5, 0, s);
    ctx.quadraticCurveTo(-s * 0.8, s * 0.5, -s * 0.85, -s * 0.6);
    ctx.closePath();
    ctx.stroke();
  } else if (type === "mega") {
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.8, 0);
    ctx.lineTo(s * 0.3, 0);
    ctx.lineTo(s * 0.3, s);
    ctx.lineTo(-s * 0.3, s);
    ctx.lineTo(-s * 0.3, 0);
    ctx.lineTo(-s * 0.8, 0);
    ctx.closePath();
    ctx.fill();
  } else if (type === "shockwave") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r0 = i % 2 ? s * 0.45 : s * 0.3;
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
    }
    ctx.stroke();
  } else {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const dx = Math.cos(a) * s;
      const dy = Math.sin(a) * s;
      ctx.moveTo(-dx, -dy);
      ctx.lineTo(dx, dy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawPickups(ctx: CanvasRenderingContext2D, world: World, time: number): void {
  for (const p of world.pickups) {
    const info = POWER_INFO[p.type];
    const pop = p.age < 0.3 ? Math.sin((p.age / 0.3) * Math.PI * 0.75) * 1.35 : 1;
    const pulse = 1 + 0.08 * Math.sin(time * 5 + p.x);
    const bob = Math.sin(time * 3 + p.y) * 4;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.scale(pop * pulse, pop * pulse);
    ctx.shadowColor = info.color;
    ctx.shadowBlur = 24;
    ctx.save();
    ctx.rotate(time * 1.5);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.cos(a) * PICKUP_R;
      const y = Math.sin(a) * PICKUP_R;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(7,7,15,0.75)";
    ctx.fill();
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    ctx.shadowBlur = 8;
    drawIcon(ctx, p.type, PICKUP_R * 0.55, info.color);
    ctx.restore();
  }
}

const BG = "#07070f";
/** World units that equal 14 on-screen px at the current zoom (set each frame). */
let minText = 0;
const fpx = (base: number) => Math.max(base, minText);
const CYAN = "#22d3ee";
const MAGENTA = "#e879f9";

function drawGrid(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.strokeStyle = "rgba(34,211,238,0.07)";
  ctx.lineWidth = 1;
  const vpX = CX;
  const vpY = 120;
  for (let x = -3200; x <= WORLD_W + 3200; x += 110) {
    ctx.beginPath();
    ctx.moveTo(vpX, vpY);
    ctx.lineTo(x, WORLD_H + 700);
    ctx.stroke();
  }
  for (let k = 1; k <= 14; k++) {
    const y = vpY + (WORLD_H + 700 - vpY) * Math.pow(k / 14, 2);
    ctx.beginPath();
    ctx.moveTo(-1400, y);
    ctx.lineTo(WORLD_W + 1400, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** center: 0 = zoom about the focus point, 1 = focus point ends exactly at the screen centre. */
export interface Camera { zoom: number; x: number; y: number; center?: number }

export function render(ctx: CanvasRenderingContext2D, world: World, cw: number, ch: number, time: number, cam?: Camera, victory?: Victory): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, cw, ch);
  // Logical view fits the arena + ghost ring + margin: half-height = startR + 115 (ghost names need room above the +50 ghost ring).
  const vh = Math.max(WORLD_H, 2 * (world.startR + 115));
  const vw = vh * (WORLD_W / WORLD_H);
  const s = Math.min(cw / vw, ch / vh);
  const ox = (cw - vw * s) / 2 - (CX - vw / 2) * s;
  const oy = (ch - vh * s) / 2 - (CY - vh / 2) * s;
  const sx = (Math.random() - 0.5) * world.shake;
  const sy = (Math.random() - 0.5) * world.shake;
  const z = cam?.zoom ?? 1;
  const fx = ox + (cam?.x ?? 0) * s;
  const fy = oy + (cam?.y ?? 0) * s;
  minText = 14 / (s * z);
  const kc = cam?.center ?? 0;
  const t1x = z * (ox + sx * s) + (1 - z) * fx;
  const t1y = z * (oy + sy * s) + (1 - z) * fy;
  const t2x = cw / 2 - s * z * (cam?.x ?? CX) + z * sx * s;
  const t2y = ch / 2 - s * z * (cam?.y ?? CY) + z * sy * s;
  ctx.setTransform(s * z, 0, 0, s * z, t1x + (t2x - t1x) * kc, t1y + (t2y - t1y) * kc);

  drawGrid(ctx);
  const R = world.radius;
  const shrinking = world.t > SHRINK_START && world.cars.length > 0;

  if (shrinking) {
    const g = ctx.createRadialGradient(CX, CY, R, CX, CY, R + 260);
    const a = 0.22 + 0.08 * Math.sin(time * 6);
    g.addColorStop(0, `rgba(251,60,90,${a})`);
    g.addColorStop(1, "rgba(251,60,90,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(CX, CY, R + 260, 0, Math.PI * 2);
    ctx.fill();
  }

  drawArenaFloor(ctx, world, R, time);

  // ring
  const accent = ARENA_INFO[world.arena].accent;
  const pulse = shrinking ? 0.5 + 0.5 * Math.sin(time * 8) : 0.5 + 0.2 * Math.sin(time * 2);
  ctx.save();
  ctx.shadowColor = MAGENTA;
  ctx.shadowBlur = 40;
  ctx.strokeStyle = "rgba(232,121,249,0.55)";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(CX, CY, R + 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 20 + 25 * pulse;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5 + 2 * pulse;
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (world.arena === "spinner") drawChevrons(ctx, world, R, accent);
  drawBumpers(ctx, world, time);

  drawPickups(ctx, world, time);

  // trails
  for (const c of world.cars) {
    if (!c.alive) continue;
    c.trail.forEach((p, i) => {
      const k = i / c.trail.length;
      ctx.globalAlpha = k * 0.35;
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, carRadius(c) * (0.3 + 0.5 * k), 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.globalAlpha = 1;

  // cars
  for (const c of world.cars) {
    let scale = 1;
    let alpha = 1;
    let spin = 0;
    if (!c.alive) {
      if (c.fallT <= 0 || c.fallT >= FALL_TIME) continue;
      const k = c.fallT / FALL_TIME;
      scale = 1 - k;
      alpha = 1 - k;
      spin = k * Math.PI * 4;
    }
    const R0 = CAR_R;
    const cr = carRadius(c);
    const frozen = c.alive && c.frozenT > 0;
    const body = frozen ? ICE_TINT : c.color;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(c.heading + spin);
    ctx.scale(scale * c.rScale, scale * c.rScale);
    ctx.shadowColor = body;
    ctx.shadowBlur = 28;
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, R0, 0, Math.PI * 2);
    ctx.fill();
    if (frozen) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(7,7,15,0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, CAR_R * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(CAR_R - 2, 0);
    ctx.lineTo(CAR_R - 12, -6);
    ctx.lineTo(CAR_R - 12, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (c.alive && c.shieldT > 0) {
      const sp = 0.5 + 0.5 * Math.sin(time * 9);
      ctx.save();
      ctx.globalAlpha = c.shieldT < 1 ? 0.4 + 0.6 * sp : 0.85;
      const g = ctx.createRadialGradient(c.x, c.y, cr * 0.8, c.x, c.y, cr + 16);
      g.addColorStop(0, "rgba(165,243,252,0)");
      g.addColorStop(1, "rgba(165,243,252,0.35)");
      ctx.fillStyle = g;
      ctx.shadowColor = "#a5f3fc";
      ctx.shadowBlur = 24;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, cr + 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (c.alive) {
      // boost indicator
      ctx.save();
      ctx.strokeStyle = c.color;
      ctx.shadowColor = c.color;
      if (c.boostCd <= 0) {
        const p = 0.5 + 0.5 * Math.sin(time * 5);
        ctx.globalAlpha = 0.6 + 0.4 * p;
        ctx.shadowBlur = 14 + 14 * p;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(c.x, c.y, cr + 7 + 2 * p, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const k = 1 - c.boostCd / BOOST_COOLDOWN;
        ctx.globalAlpha = 0.15;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, cr + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.arc(c.x, c.y, cr + 7, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.font = `600 ${fpx(15)}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = c.color;
      ctx.shadowBlur = 8;
      ctx.fillText(c.name, c.x, c.y - cr - 10);
      ctx.restore();
      if (c.idle) drawIdleTag(ctx, c.x, c.y - cr - 10 - fpx(15) - 8, c.idle);
      // active timed power-up icons with shrinking timer arcs
      const act: [PowerType, number][] = [];
      if (c.shieldT > 0) act.push(["shield", c.shieldT]);
      if (c.megaT > 0) act.push(["mega", c.megaT]);
      act.forEach(([type, left], i) => {
        const info = POWER_INFO[type];
        const ix = c.x + (i - (act.length - 1) / 2) * 24;
        const iy = c.y - cr - 38;
        ctx.save();
        ctx.translate(ix, iy);
        ctx.fillStyle = "rgba(7,7,15,0.7)";
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = info.color;
        ctx.shadowColor = info.color;
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 10, -Math.PI / 2, -Math.PI / 2 + (left / info.duration) * Math.PI * 2);
        ctx.stroke();
        drawIcon(ctx, type, 5, info.color);
        ctx.restore();
      });
    }
  }

  // rings fx
  for (const r of world.rings) {
    ctx.save();
    ctx.globalAlpha = r.life / r.max;
    ctx.strokeStyle = "#ffffff";
    ctx.shadowColor = r.color;
    ctx.shadowBlur = 20;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawGhosts(ctx, world, time);
  if (victory) drawVictory(ctx, victory, time);

  // floating texts
  for (const f of world.floaters) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.life / 0.3);
    ctx.font = `900 ${fpx(26)}px Orbitron, Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = f.color;
    ctx.shadowColor = f.color;
    ctx.shadowBlur = 16;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }

  // particles
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    if (p.gravity > 0) {
      ctx.fillRect(p.x, p.y, p.size, p.size * 0.6);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // vignette
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const v = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.6)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, cw, ch);
}

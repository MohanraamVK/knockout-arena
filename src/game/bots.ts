import { arenaSteer, holeRadius } from "./arenas";
import { type Car, type World, CX, CY, distToCenter } from "./physics";

export const BOT_NAMES = ["Zap", "Bolt", "Nova", "Rex", "Pixel", "Turbo", "Volt", "Blip", "Jinx", "Orbit", "Glitch", "Rocket"];

export function steerBot(car: Car, world: World, dt: number): void {
  const dc = distToCenter(car);
  const h = holeRadius(world);
  const edge = dc > world.radius - 70 || (h > 0 && dc < h + 50);
  let target: Car | null = null;
  let best = Infinity;
  for (const o of world.cars) {
    if (o === car || !o.alive) continue;
    const d = Math.hypot(o.x - car.x, o.y - car.y);
    if (d < best) { best = d; target = o; }
  }
  let tx = CX;
  let ty = CY;
  if (!edge && target) { tx = target.x + target.vx * 0.2; ty = target.y + target.vy * 0.2; }
  if (!edge) {
    for (const p of world.pickups) {
      const d = Math.hypot(p.x - car.x, p.y - car.y);
      if (d < best) { best = d; tx = p.x; ty = p.y; target = null; }
    }
  }
  const dx = tx - car.x;
  const dy = ty - car.y;
  const m = Math.hypot(dx, dy) || 1;
  const wobble = Math.sin(world.t * 2 + car.x * 0.01) * 0.15;
  car.ix = dx / m + wobble * (-dy / m);
  car.iy = dy / m + wobble * (dx / m);
  const adj = arenaSteer(world, car, car.ix, car.iy);
  car.ix = adj.ix;
  car.iy = adj.iy;
  if (!edge && target && best < 120 && car.boostCd <= 0 && Math.random() < dt * 2.5) car.wantBoost = true;
}

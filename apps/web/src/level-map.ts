import type { KatamariLevelDef, LevelSurfaceDef, ObjectCost } from '@jeffscottward/katamari-schema';

/** World point at the middle of the canvas and pixels per metre. */
export interface MapView {
  x: number;
  z: number;
  scale: number;
}

export function fitLevel(level: KatamariLevelDef, width: number, height: number): MapView {
  const { minX, maxX, minZ, maxZ } = level.bounds;
  return {
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
    scale: Math.min(width / (maxX - minX + 1), height / (maxZ - minZ + 1)),
  };
}

const SOUND_COLORS: Record<string, string> = {
  metal: '#94a3b8',
  wood: '#d97706',
  plastic: '#38bdf8',
  ceramic: '#f1f5f9',
  soft: '#f472b6',
  organic: '#4ade80',
  glass: '#67e8f9',
  electronic: '#a78bfa',
};

export interface MapSelection {
  kind: 'object' | 'surface' | 'spawn';
  index: number;
}

const isRound = (s: LevelSurfaceDef) => s.kind === 'hill' || s.kind === 'pond';
/** Hidden surfaces only stop the ball. A hidden hill or pond is still part of the ground. */
export const isOnMap = (s: LevelSurfaceDef) => !s.hidden || isRound(s);

/** Draws a level from above. Used by the editor and by the level cards of the gallery. */
export function drawLevelMap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  level: KatamariLevelDef,
  view: MapView,
  lookup: (objectId: string) => ObjectCost | undefined,
  selected: MapSelection | null = null,
  grid = false,
): void {
  const px = (x: number) => width / 2 + (x - view.x) * view.scale;
  const pz = (z: number) => height / 2 + (z - view.z) * view.scale;
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, width, height);

  const { minX, maxX, minZ, maxZ } = level.bounds;
  // From low to high, so that painted ground covers the surface it lies on and nothing above it.
  const ground = [...(level.ground ?? [])].sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.layer ?? 0) - (b.layer ?? 0));
  const paintBelow = (y: number) => {
    if (ground.length === 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px(minX), pz(minZ), (maxX - minX) * view.scale, (maxZ - minZ) * view.scale);
    ctx.clip();
    while (ground.length > 0 && (ground[0]!.y ?? 0) < y) {
      const { color, points } = ground.shift()!;
      ctx.beginPath();
      points.forEach(([x, z], i) => (i === 0 ? ctx.moveTo(px(x), pz(z)) : ctx.lineTo(px(x), pz(z))));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();
  };
  // The edge of a pond is level with the ground around it, and the pond is seen on top of that.
  const topOf = (s: LevelSurfaceDef) => s.position[1] + s.size[1] / 2 + (s.kind === 'pond' ? 0.01 : 0);
  const surfaces = level.surfaces.map((s, i) => ({ s, i })).filter(({ s }) => isOnMap(s));
  if (level.ground) surfaces.sort((a, b) => topOf(a.s) - topOf(b.s));
  for (const { s, i } of surfaces) {
    paintBelow(topOf(s) - 0.001);
    const [x, , z] = s.position;
    const [sx, , sz] = s.size;
    const left = px(x - sx / 2);
    const top = pz(z - sz / 2);
    const w = sx * view.scale;
    const d = sz * view.scale;
    // The color of a pond is that of its bed.
    ctx.fillStyle = s.kind === 'pond' ? '#4aa8d8' : s.color;
    if (isRound(s)) {
      ctx.beginPath();
      ctx.ellipse(px(x), pz(z), w / 2, d / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else ctx.fillRect(left, top, w, d);
    if (s.kind === 'platform' || s.kind === 'ramp' || s.kind === 'wall') {
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left, top, w, d);
    }
    if (s.kind === 'ramp') {
      // The arrow points up the ramp.
      const angle = { '+x': 0, '+z': Math.PI / 2, '-x': Math.PI, '-z': -Math.PI / 2 }[s.rampDirection ?? '+x'];
      const r = Math.min(w, d) * 0.3;
      ctx.save();
      ctx.translate(left + w / 2, top + d / 2);
      ctx.rotate(angle);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = Math.max(1.5, r * 0.2);
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.moveTo(r * 0.3, -r * 0.6);
      ctx.lineTo(r, 0);
      ctx.lineTo(r * 0.3, r * 0.6);
      ctx.stroke();
      ctx.restore();
    }
    if (selected?.kind === 'surface' && selected.index === i) outline(ctx, left, top, w, d);
  }
  paintBelow(Infinity);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
  const side = Math.max(3, view.scale * 0.6);
  for (const { position: [x, , z] } of level.scenery ?? []) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    ctx.fillRect(px(x) - side / 2, pz(z) - side / 2, side, side);
  }

  if (grid) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = view.scale < 12 ? 5 : 1;
    for (let x = Math.ceil(minX / step) * step; x <= maxX; x += step) {
      ctx.moveTo(px(x), pz(minZ));
      ctx.lineTo(px(x), pz(maxZ));
    }
    for (let z = Math.ceil(minZ / step) * step; z <= maxZ; z += step) {
      ctx.moveTo(px(minX), pz(z));
      ctx.lineTo(px(maxX), pz(z));
    }
    ctx.stroke();
  }

  level.placements.forEach((p, i) => {
    const def = lookup(p.objectId)?.def;
    const radius = Math.max(3, (((def?.sizeCm ?? 10) * (p.scaleMultiplier ?? 1)) / 200) * view.scale);
    const [x, , z] = p.position;
    ctx.beginPath();
    ctx.arc(px(x), pz(z), radius, 0, Math.PI * 2);
    ctx.fillStyle = def ? (def.powerUp ? '#facc15' : (SOUND_COLORS[def.sounds.sfxCategory ?? 'plastic'] ?? '#38bdf8')) : '#ef4444';
    ctx.fill();
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    if (radius > 9) {
      const a = p.rotationY ?? 0;
      ctx.beginPath();
      ctx.moveTo(px(x), pz(z));
      ctx.lineTo(px(x) + Math.sin(a) * radius, pz(z) + Math.cos(a) * radius);
      ctx.stroke();
    }
    if (selected?.kind === 'object' && selected.index === i) outline(ctx, px(x) - radius, pz(z) - radius, radius * 2, radius * 2);
  });

  const [sx, , sz] = level.playerSpawn.position;
  const r = Math.max(7, view.scale * 0.3);
  ctx.save();
  ctx.translate(px(sx), pz(sz));
  ctx.rotate(-level.playerSpawn.yaw);
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.3);
  ctx.lineTo(r, r);
  ctx.lineTo(0, r * 0.5);
  ctx.lineTo(-r, r);
  ctx.closePath();
  ctx.fillStyle = '#22c55e';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#f8fafc';
  ctx.stroke();
  ctx.restore();
  if (selected?.kind === 'spawn') outline(ctx, px(sx) - r * 1.4, pz(sz) - r * 1.4, r * 2.8, r * 2.8);
}

function outline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number): void {
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(x - 4, y - 4, w + 8, d + 8);
  ctx.setLineDash([]);
}

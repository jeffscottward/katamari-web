import type { KatamariLevelDef, LevelPlacementDef, MotionPathDef, Vec2Tuple } from './types.js';

interface PatternBase {
  id: string;
  zoneId: string;
}

interface RepeatedPattern extends PatternBase {
  /** Object IDs, used in turn. */
  objects: string[];
  /** Where the objects look: away from the middle, to the middle, along the line, or all to `yaw`. */
  face?: 'out' | 'in' | 'along' | 'fixed';
  yaw?: number;
  scale?: number;
}

export interface SceneMemberDef {
  objectId: string;
  x: number;
  z: number;
  /** Only for flying objects; everything else stands on the ground. */
  y?: number;
  rotationY?: number;
  scale?: number;
  motion?: MotionPathDef;
}

/** Items that belong together. `expandPattern` turns a pattern into placements. */
export type LevelPatternDef =
  | (RepeatedPattern & { kind: 'row'; from: Vec2Tuple; to: Vec2Tuple; count: number })
  | (RepeatedPattern & {
      kind: 'ring';
      center: Vec2Tuple;
      radius: number | Vec2Tuple;
      count: number;
      startDeg?: number;
      sweepDeg?: number;
    })
  | (RepeatedPattern & {
      kind: 'grid';
      origin: Vec2Tuple;
      cols: number;
      rows: number;
      stepX: number;
      stepZ: number;
    })
  | (RepeatedPattern & {
      kind: 'spiral';
      center: Vec2Tuple;
      fromRadius: number;
      toRadius: number;
      turns: number;
      count: number;
      startDeg?: number;
    })
  | (RepeatedPattern & { kind: 'trail'; points: Vec2Tuple[]; spacingM: number })
  | (PatternBase & { kind: 'scene'; members: SceneMemberDef[] });

const round = (n: number, digits = 3) => Number(n.toFixed(digits));
/** Yaw of an object whose front is +Z, so that it looks along (dx, dz). */
export const yawTowards = (dx: number, dz: number) => Math.atan2(dx, dz);

interface Spot {
  x: number;
  z: number;
  /** Direction of the line at this spot. */
  along: Vec2Tuple;
  /** Direction away from the middle of the pattern. */
  out: Vec2Tuple;
}

function spots(p: Exclude<LevelPatternDef, { kind: 'scene' }>): Spot[] {
  if (p.kind === 'row') {
    const [x0, z0] = p.from;
    const [dx, dz] = [p.to[0] - x0, p.to[1] - z0];
    return Array.from({ length: p.count }, (_, i) => {
      const t = p.count === 1 ? 0.5 : i / (p.count - 1);
      return { x: x0 + dx * t, z: z0 + dz * t, along: [dx, dz], out: [dz, -dx] };
    });
  }
  if (p.kind === 'ring' || p.kind === 'spiral') {
    const start = ((p.startDeg ?? 0) * Math.PI) / 180;
    const sweep = p.kind === 'ring' ? ((p.sweepDeg ?? 360) * Math.PI) / 180 : p.turns * Math.PI * 2;
    // A full ring closes, so its last object does not stand on the first.
    const closed = p.kind === 'ring' && Math.abs(p.sweepDeg ?? 360) >= 360;
    const steps = Math.max(1, closed ? p.count : p.count - 1);
    return Array.from({ length: p.count }, (_, i) => {
      const t = i / steps;
      const a = start + sweep * t;
      const [rx, rz] =
        p.kind === 'spiral'
          ? [p.fromRadius + (p.toRadius - p.fromRadius) * t, p.fromRadius + (p.toRadius - p.fromRadius) * t]
          : typeof p.radius === 'number'
            ? [p.radius, p.radius]
            : p.radius;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return { x: p.center[0] + c * rx, z: p.center[1] + s * rz, along: [-s * rx, c * rz], out: [c, s] };
    });
  }
  if (p.kind === 'grid') {
    const middle: Vec2Tuple = [
      p.origin[0] + ((p.cols - 1) * p.stepX) / 2,
      p.origin[1] + ((p.rows - 1) * p.stepZ) / 2,
    ];
    return Array.from({ length: p.cols * p.rows }, (_, i) => {
      const x = p.origin[0] + (i % p.cols) * p.stepX;
      const z = p.origin[1] + Math.floor(i / p.cols) * p.stepZ;
      return { x, z, along: [p.stepX, 0], out: [x - middle[0], z - middle[1]] };
    });
  }
  const out: Spot[] = [];
  let next = 0;
  let walked = 0;
  for (let i = 1; i < p.points.length; i += 1) {
    const [ax, az] = p.points[i - 1]!;
    const [bx, bz] = p.points[i]!;
    const length = Math.hypot(bx - ax, bz - az);
    for (; next <= walked + length + 1e-9; next += p.spacingM) {
      const t = length === 0 ? 0 : (next - walked) / length;
      const along: Vec2Tuple = [bx - ax, bz - az];
      out.push({ x: ax + along[0] * t, z: az + along[1] * t, along, out: [along[1], -along[0]] });
    }
    walked += length;
  }
  return out;
}

/** The objects of a pattern in a fixed order. Heights are 0: the simulation puts each object on the surface below it. */
export function expandPattern(p: LevelPatternDef): LevelPlacementDef[] {
  if (p.kind === 'scene') {
    return p.members.map((m) => ({
      objectId: m.objectId,
      position: [round(m.x), round(m.y ?? 0), round(m.z)],
      rotationY: round(m.rotationY ?? 0),
      ...(m.scale !== undefined ? { scaleMultiplier: m.scale } : {}),
      ...(m.motion ? { motion: m.motion } : {}),
      patternId: p.id,
    }));
  }
  const face = p.face ?? 'fixed';
  return spots(p).map((s, i) => {
    const [dx, dz] = face === 'in' ? [-s.out[0], -s.out[1]] : face === 'out' ? s.out : s.along;
    const yaw = (face === 'fixed' ? 0 : yawTowards(dx, dz)) + (p.yaw ?? 0);
    return {
      objectId: p.objects[i % p.objects.length]!,
      position: [round(s.x), 0, round(s.z)],
      rotationY: round(yaw),
      ...(p.scale !== undefined ? { scaleMultiplier: p.scale } : {}),
      patternId: p.id,
    };
  });
}

/** A level that brings its own look: painted ground, lines, scenery, or land that is not flat. */
export function isStageLevel(level: KatamariLevelDef): boolean {
  return (
    (level.ground?.length ?? 0) + (level.scenery?.length ?? 0) + (level.lines?.length ?? 0) > 0 ||
    level.surfaces.some((s) => s.kind === 'hill' || s.kind === 'pond' || s.model !== undefined)
  );
}

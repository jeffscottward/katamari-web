import type { Quat, Vec3 } from './math3d.js';
import { rotateVecByQuat } from './math3d.js';

/**
 * Every number that sets how lumpy the ball gets and how it rolls. `docs/design/ball.md` explains them.
 * Lengths are shares of the core radius, so a small and a large ball feel the same.
 */
export const LUMPS = {
  /** No part of an item stands further above the core than this. */
  cap: 0.5,
  /** Share of the depth of an item that sinks into the ball when it sticks. */
  embed: 0.3,
  /** An item too wide for the cap shrinks until this share of its depth is outside, but never below `minFit`. */
  show: 0.2,
  minFit: 0.6,
  /** The middle of a pole may lie this far below the surface, because its ends stand out on both sides. */
  poleSink: 0.15,
  /** Old lumps sink with (size at pickup / size now) to this power while the ball grows. */
  settle: 0.7,
  /** 1 rolls on the sharp edges of a box, 0 on the round shape inside it. Round objects always use 0. */
  edges: 0.6,
  /** Share of the highest lump in `compositeRadiusM`: one steady number for pickup reach, stairs, camera and pusher. */
  body: 0.75,
  /** Most that the ball rises in one step on top of the way it rolled, so an item that sticks below it does not jerk it up. */
  rise: 0.04,
  /** Share of a lump that walls and items that are too big feel. */
  sides: 0.35,
  /** Pull of a lump with a slope of 1 as a share of the normal drive, and its limit as a share of the drive that the player gives. */
  pull: 0.6,
  pullLimit: 0.35,
  /** Share of that pull across the way of a rolling ball. */
  veer: 0.25,
  /** Half of the angle over which the slope of a lump is measured, in radians. */
  slopeSpan: 0.2,
  /** Without input the ball stays on a lump that is flatter than this slope. */
  restSlope: 0.12,
  /** Behind a lump the ball falls with this many times gravity, so that it follows its lumps also at speed. */
  fall: 2,
  /** From about this turn rate (radians per second) the lumps pass too fast to follow: the ball then rides at their mean height. */
  blurRate: 26,
  /** Highest hop off a lump. */
  hop: 0.06,
} as const;

/** Keeps lumps up to half of the cap as they are and flattens higher ones in a smooth curve that never passes the cap. */
export function softLump(share: number): number {
  const half = LUMPS.cap / 2;
  return share <= half ? Math.max(0, share) : half + half * (1 - Math.exp((half - share) / half));
}

/** The part of a collected item that the shape of the ball needs. Directions belong to the ball and turn with it. */
export interface Lump {
  /** From the centre of the ball to the centre of the item. */
  readonly dir: Vec3;
  /** Length of `dir` in metres; it changes when the ball grows. */
  distM: number;
  /** Size of the item on the ball as a share of its real size. */
  readonly fit: number;
  /** Half of the box, each as a vector along its own side. */
  readonly sides: readonly [Vec3, Vec3, Vec3];
  /** 1 for a box, 0 for a round object. */
  readonly edges: number;
  /** Reach of the box along `dir` and to its corners. */
  readonly depthM: number;
  readonly cornerM: number;
  /** Height above the core at pickup, and the core at that time. */
  readonly heightM: number;
  readonly coreM: number;
  /** From the centre of the ball to the outermost point of the item now. */
  farM: number;
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Distance of the farthest corner of a box whose centre lies at `distM`. */
const cornerAt = (distM: number, depthM: number, cornerM: number) =>
  Math.sqrt(distM * distM + 2 * distM * depthM + cornerM * cornerM);

/** Where the centre has to be so that the farthest corner is at `far`; never behind the centre of the ball. */
const distForFar = (far: number, depthM: number, cornerM: number) =>
  Math.max(0, Math.sqrt(Math.max(0, far * far - cornerM * cornerM + depthM * depthM)) - depthM);

/**
 * The rolling shape of the ball: the core sphere and the box of every collected item, wrapped as if in a cloth.
 * On a floor only the wrapped (convex) outline can touch, so one number per direction describes the contact.
 */
export class BallShape {
  private readonly lumps: Lump[] = [];
  private coreM = 1;
  /** Distance from the centre to the outermost point of any item, at least the core. */
  maxReachM = 1;

  reset(coreM: number): void {
    this.lumps.length = 0;
    this.setCore(coreM);
  }

  /** Sticks an item on: `offset` and `turn` are its place and rotation in the frame of the ball, `half` its real half size. */
  add(offset: Vec3, turn: Quat, half: Vec3, round: boolean, coreM: number): Lump {
    const length = Math.hypot(offset.x, offset.y, offset.z);
    const dir = length > 1e-6 ? { x: offset.x / length, y: offset.y / length, z: offset.z / length } : { x: 0, y: 1, z: 0 };
    const real: [Vec3, Vec3, Vec3] = [
      rotateVecByQuat({ x: half.x, y: 0, z: 0 }, turn),
      rotateVecByQuat({ x: 0, y: half.y, z: 0 }, turn),
      rotateVecByQuat({ x: 0, y: 0, z: half.z }, turn),
    ];
    const edges = round ? 0 : LUMPS.edges;
    const along = real.map((side) => dot(side, dir));
    const depth = round ? Math.hypot(...along) : along.reduce((sum, v) => sum + Math.abs(v), 0);
    const corner = round ? Math.max(half.x, half.y, half.z) : Math.hypot(half.x, half.y, half.z);
    const [longest, second] = [half.x, half.y, half.z].sort((a, b) => b - a) as [number, number, number];
    const slim = 1 - second / longest;
    const place = (fit: number) => {
      const [d, c] = [depth * fit, corner * fit];
      const height = coreM * softLump(cornerAt(coreM + d * (1 - 2 * LUMPS.embed), d, c) / coreM - 1);
      const dist = distForFar(coreM + height, d, c);
      return { height, dist, visible: c <= coreM + height && dist + d >= coreM * (1 - LUMPS.poleSink * slim) + 2 * d * LUMPS.show * (1 - slim) };
    };
    let fit = 1;
    if (!place(1).visible) {
      // An item larger than the ball, after a size power-up, must at least fit inside the cap.
      let low = Math.min(LUMPS.minFit, coreM / corner);
      let high = 1;
      for (let i = 0; i < 8; i += 1) {
        const middle = (low + high) / 2;
        if (place(middle).visible) low = middle;
        else high = middle;
      }
      fit = low;
    }
    const scaled = real.map((s) => ({ x: s.x * fit, y: s.y * fit, z: s.z * fit })) as [Vec3, Vec3, Vec3];
    const { height, dist } = place(fit);
    const lump: Lump = {
      dir, distM: dist, fit, sides: scaled, edges, depthM: depth * fit, cornerM: corner * fit, heightM: height, coreM, farM: coreM + height,
    };
    this.lumps.push(lump);
    this.setCore(coreM);
    return lump;
  }

  remove(lump: Lump): void {
    const at = this.lumps.indexOf(lump);
    if (at >= 0) this.lumps.splice(at, 1);
  }

  /** The ball has a new size: every item moves outward with the surface and its lump gets flatter. */
  setCore(coreM: number): void {
    this.coreM = coreM;
    for (const lump of this.lumps) {
      const height = Math.min(LUMPS.cap * coreM, lump.heightM * Math.min(1, lump.coreM / coreM) ** LUMPS.settle);
      lump.distM = distForFar(coreM + height, lump.depthM, lump.cornerM);
      lump.farM = coreM + height;
    }
    // Highest first, so that `reach` can stop early.
    this.lumps.sort((a, b) => b.farM - a.farM);
    this.maxReachM = this.lumps[0]?.farM ?? coreM;
  }

  /**
   * How far the wrapped shape reaches in a direction (a unit vector in the frame of the ball). For the direction to
   * the ground it is the height of the centre above the ground.
   */
  reach(x: number, y: number, z: number): number {
    let best = this.coreM;
    for (const lump of this.lumps) {
      if (lump.farM <= best) break;
      const centre = (lump.dir.x * x + lump.dir.y * y + lump.dir.z * z) * lump.distM;
      if (centre + lump.cornerM <= best) continue;
      const [a, b, c] = lump.sides;
      const p = Math.abs(a.x * x + a.y * y + a.z * z);
      const q = Math.abs(b.x * x + b.y * y + b.z * z);
      const r = Math.abs(c.x * x + c.y * y + c.z * z);
      const size = lump.edges * (p + q + r) + (1 - lump.edges) * Math.sqrt(p * p + q * q + r * r);
      if (centre + size > best) best = centre + size;
    }
    // Only an item that is larger than the whole ball can pass the cap.
    return Math.min(best, this.coreM * (1 + LUMPS.cap));
  }

  /** Lowest and highest reach over evenly spread directions, as shares of the core. Zero difference is a perfect sphere. */
  unevenness(samples = 200): { min: number; max: number; spread: number } {
    const values: number[] = [];
    for (let i = 0; i < samples; i += 1) {
      const y = 1 - (2 * i + 1) / samples;
      const r = Math.sqrt(1 - y * y);
      const a = i * Math.PI * (3 - Math.sqrt(5));
      values.push(this.reach(r * Math.cos(a), y, r * Math.sin(a)) / this.coreM);
    }
    const mean = values.reduce((sum, v) => sum + v, 0) / samples;
    const spread = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / samples) / mean;
    return { min: Math.min(...values), max: Math.max(...values), spread };
  }
}

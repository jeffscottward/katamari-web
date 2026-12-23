/** Helpers that every stage source uses: outlines, buildings with a footprint, fences, and item patterns. X runs east, Z runs south. */
const PI = Math.PI;
const r2 = (v) => Number(v.toFixed(2));

export const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const oval = (x, z, rx, rz, n = 28) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 2 * PI) * rx, z + Math.sin((i / n) * 2 * PI) * rz].map(r2));
export const rounded = (x0, z0, x1, z1, r) => [[x0 + r, z0], [x1 - r, z0], [x1 - r * 0.3, z0 + r * 0.3], [x1, z0 + r], [x1, z1 - r], [x1 - r * 0.3, z1 - r * 0.3], [x1 - r, z1], [x0 + r, z1], [x0 + r * 0.3, z1 - r * 0.3], [x0, z1 - r], [x0, z0 + r], [x0 + r * 0.3, z0 + r * 0.3]];
/** A strip of constant width along a line. */
export const ribbon = (pts, w) => {
  const side = (s) => pts.map(([x, z], i) => {
    const [ax, az] = pts[Math.max(0, i - 1)], [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az);
    return [x - ((bz - az) / l) * s, z + ((bx - ax) / l) * s].map(r2);
  });
  return [...side(w / 2), ...side(-w / 2).reverse()];
};
/** Painted outline of a rectangle. */
export const paintedBox = (x0, z0, x1, z1, color, widthM = 0.07) => ({ points: rect(x0, z0, x1, z1), closed: true, widthM, color });
/** Path around a rectangle, for things that move. */
export const loop = (w, d, speedMps, phase = 0, style = 'walk') => ({ points: [[0, 0, 0], [w, 0, 0], [w, 0, d], [0, 0, d]], speedMps, phase, style });

const P = (id) => `bundlebop:${id}`;
const list = (o) => (Array.isArray(o) ? o : [o]).map(P);

/** Empty lists of scenery, surfaces and patterns, with the functions that fill them. */
export function createStage() {
  const scenery = [], surfaces = [], patterns = [];
  let n = 0;
  /** The footprint of a building: it stops the ball and is not drawn. */
  const solid = (x, z, w, d, h, { y = 0, kind = 'wall', color = '#c9b79c', id } = {}) => surfaces.push({ id: id ?? `block-${++n}`, kind, position: [x, y + h / 2, z], size: [w, h, d], color, hidden: true, ...(kind === 'platform' ? { climbable: true } : {}) });
  const put = (model, x, z, rotationY = 0, y = 0, scale) => scenery.push({ model: P(model), position: [x, y, z], ...(rotationY ? { rotationY: Number(rotationY.toFixed(4)) } : {}), ...(scale ? { scale } : {}) });
  /**
   * Repeats a 2 m piece from a to b, and blocks the way there. A ball that is much larger than the fence
   * rolls over it, and one that flies clears it. `kind: 'wall'` stops both. `stretch` makes the pieces higher.
   */
  const fence = (model, x0, z0, x1, z1, h, { y = 0, kind = 'platform', stretch = 1 } = {}) => {
    const len = Math.hypot(x1 - x0, z1 - z0), count = Math.max(1, Math.round(len / 2)), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i < count; i++) { const t = (i + 0.5) / count; put(model, Number((x0 + (x1 - x0) * t).toFixed(3)), Number((z0 + (z1 - z0) * t).toFixed(3)), alongX ? 0 : PI / 2, y, [len / count / 2, stretch, 1]); }
    solid((x0 + x1) / 2, (z0 + z1) / 2, alongX ? len : 0.24, alongX ? 0.24 : len, h, { y, kind, color: '#8fae7a' });
  };
  const add = (zoneId, id, kind, objects, rest) => patterns.push({ id, zoneId, kind, objects: list(objects), ...rest });
  return {
    scenery, surfaces, patterns, solid, put, fence,
    row: (zone, id, objects, from, to, count, rest) => add(zone, id, 'row', objects, { from, to, count, ...rest }),
    ring: (zone, id, objects, center, radius, count, rest) => add(zone, id, 'ring', objects, { center, radius, count, ...rest }),
    grid: (zone, id, objects, origin, cols, rows, stepX, stepZ, rest) => add(zone, id, 'grid', objects, { origin, cols, rows, stepX, stepZ, ...rest }),
    spiral: (zone, id, objects, center, fromRadius, toRadius, turns, count, rest) => add(zone, id, 'spiral', objects, { center, fromRadius, toRadius, turns, count, ...rest }),
    trail: (zone, id, objects, points, spacingM, rest) => add(zone, id, 'trail', objects, { points, spacingM, ...rest }),
    /** Members: [object, x, z, yaw, scale, motion, y] */
    scene: (zoneId, id, members) => patterns.push({ id, zoneId, kind: 'scene', members: members.map(([o, x, z, rotationY = 0, scale, motion, y]) => ({ objectId: P(o), x, z, rotationY, ...(scale ? { scale } : {}), ...(motion ? { motion } : {}), ...(y ? { y } : {}) })) }),
  };
}

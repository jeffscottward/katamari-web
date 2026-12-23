import type { ExplorationGrid, KatamariSnapshot, WorldItemState } from '@jeffscottward/katamari-engine';
import { projectWorldToRadar } from '@jeffscottward/katamari-engine';
import { DEFAULT_PICKUP_RATIO, MAX_PICKUP_RATIO } from '@jeffscottward/katamari-schema';

export interface MinimapBlipPoint {
  x: number;
  z: number;
  colorHex: string;
}

export interface MinimapRenderOptions {
  rotateWithCamera: boolean;
  cameraYaw: number;
  remotes?: readonly MinimapBlipPoint[];
  ghost?: { x: number; z: number } | null;
}

/**
 * GTA 6-style circular corner radar minimap.
 * Draws ONLY explored fog-of-war cells from ExplorationGrid, surface color accents,
 * pickability-coded collectible blips, power-up diamonds, easter-egg stars,
 * player katamari cone, and rotating compass N indicator.
 */
export class CircularMinimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private lastDrawMs = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context for circular minimap');
    }
    this.ctx = context;
  }

  render(
    snapshot: KatamariSnapshot,
    items: readonly WorldItemState[],
    exploration: ExplorationGrid,
    opts: MinimapRenderOptions,
    nowMs = performance.now(),
    force = false,
  ): void {
    // Throttle radar redraws to ~24 fps for silky mobile perf
    if (!force && nowMs - this.lastDrawMs < 40) return;
    this.lastDrawMs = nowMs;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = Math.max(76, Math.round(this.canvas.clientWidth || 136));
    const pixelSize = Math.round(cssSize * dpr);
    if (this.canvas.width !== pixelSize || this.canvas.height !== pixelSize) {
      this.canvas.width = pixelSize;
      this.canvas.height = pixelSize;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);

    const cx = cssSize * 0.5;
    const cy = cssSize * 0.5;
    const radius = cssSize * 0.5 - 5;

    ctx.clearRect(0, 0, cssSize, cssSize);

    // Circular dark-glass radar background + clip
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    grad.addColorStop(0, '#0f2938');
    grad.addColorStop(1, '#051019');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cssSize, cssSize);

    // Subtle range rings
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    for (const frac of [0.35, 0.7]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Dynamic zoom range scales gently with katamari diameter
    const rangeM = Math.max(7.5, Math.min(14, 7.2 + snapshot.compositeRadiusM * 6.5));
    const pxPerM = radius / rangeM;
    const yaw = opts.rotateWithCamera ? opts.cameraYaw : 0;

    // 1. Draw explored terrain cells ONLY (unexplored stays dark fog!)
    const tilePx = Math.max(3, exploration.cellSizeM * pxPerM + 1.1);
    for (let r = 0; r < exploration.rows; r++) {
      for (let c = 0; c < exploration.cols; c++) {
        const idx = r * exploration.cols + c;
        if (exploration.cells[idx] !== 1) continue;
        const center = exploration.getCellWorldCenter(c, r);
        const dx = center.x - snapshot.position.x;
        const dz = center.z - snapshot.position.z;
        if (dx * dx + dz * dz > (rangeM + 1.2) * (rangeM + 1.2)) continue;

        const { radarX, radarY } = projectWorldToRadar(dx, dz, yaw);
        const sx = cx + radarX * pxPerM;
        const sy = cy + radarY * pxPerM;

        const meta = exploration.meta[idx];
        if (meta?.kind === 'platform') {
          ctx.fillStyle = 'rgba(52, 211, 153, 0.42)';
        } else if (meta?.kind === 'ramp') {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.5)';
        } else if (meta?.kind === 'launcher') {
          ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
        } else if (meta?.kind === 'rug') {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
        } else if (meta?.kind === 'hill') {
          ctx.fillStyle = 'rgba(132, 204, 22, 0.45)';
        } else if (meta?.kind === 'pond') {
          ctx.fillStyle = 'rgba(37, 99, 235, 0.6)';
        } else {
          ctx.fillStyle = 'rgba(14, 116, 144, 0.32)';
        }
        ctx.fillRect(sx - tilePx * 0.5, sy - tilePx * 0.5, tilePx, tilePx);
      }
    }

    // 2. Draw explored world-item blips
    const surge = snapshot.activePowerUps.find((p) => p.kind === 'size-surge');
    for (const item of items) {
      if (item.state !== 'world') continue;
      if (!exploration.isPointExplored(item.position.x, item.position.z)) continue;

      const dx = item.position.x - snapshot.position.x;
      const dz = item.position.z - snapshot.position.z;
      if (dx * dx + dz * dz > rangeM * rangeM) continue;

      const { radarX, radarY } = projectWorldToRadar(dx, dz, yaw);
      const sx = cx + radarX * pxPerM;
      const sy = cy + radarY * pxPerM;

      if (item.def.powerUp) {
        // Cyan diamond for power-up
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4.5);
        ctx.lineTo(sx + 4.5, sy);
        ctx.lineTo(sx, sy + 4.5);
        ctx.lineTo(sx - 4.5, sy);
        ctx.closePath();
        ctx.fill();
      } else if (item.def.easterEgg) {
        // Gold star dot for easter egg
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        const baseRatio = item.def.pickupRatioOverride ?? DEFAULT_PICKUP_RATIO;
        const effRatio = surge
          ? Math.max(baseRatio, Math.min(MAX_PICKUP_RATIO, baseRatio * surge.strength))
          : baseRatio;
        const pickable = item.sizeCm <= snapshot.diameterCm * effRatio;
        ctx.fillStyle = pickable ? '#4ade80' : '#f43f5e';
        ctx.beginPath();
        ctx.arc(sx, sy, pickable ? 2.4 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2b. Draw multiplayer rival balls & active Ghost beacon (always visible across radar range!)
    if (opts.remotes && opts.remotes.length > 0) {
      for (const r of opts.remotes) {
        const dx = r.x - snapshot.position.x;
        const dz = r.z - snapshot.position.z;
        const dist = Math.hypot(dx, dz);
        const clampedDist = Math.min(dist, rangeM - 0.35);
        const scale = dist > 1e-4 ? clampedDist / dist : 0;
        const { radarX, radarY } = projectWorldToRadar(dx * scale, dz * scale, yaw);
        const sx = cx + radarX * pxPerM;
        const sy = cy + radarY * pxPerM;
        ctx.fillStyle = r.colorHex;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    if (opts.ghost) {
      const dx = opts.ghost.x - snapshot.position.x;
      const dz = opts.ghost.z - snapshot.position.z;
      const dist = Math.hypot(dx, dz);
      const clampedDist = Math.min(dist, rangeM - 0.35);
      const scale = dist > 1e-4 ? clampedDist / dist : 0;
      const { radarX, radarY } = projectWorldToRadar(dx * scale, dz * scale, yaw);
      const sx = cx + radarX * pxPerM;
      const sy = cy + radarY * pxPerM;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.beginPath();
      ctx.arc(sx, sy, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a5f3fc';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // 3. Player katamari facing wedge + arrow at radar center
    const playerRelAngle = opts.rotateWithCamera ? 0 : -(snapshot.facingYaw);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(playerRelAngle);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, Math.min(26, radius * 0.44), -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.2, 5.5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5.2, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore(); // end circular clip

    // Outer metallic/cyan bezel ring
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating North ("N") compass badge on the bezel
    const northProj = projectWorldToRadar(0, -1, yaw);
    const nx = cx + northProj.radarX * (radius - 1);
    const ny = cy + northProj.radarY * (radius - 1);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 9px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    ctx.restore();
  }
}

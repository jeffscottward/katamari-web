import type { LevelBoundsDef, SurfaceKind } from '@jeffscottward/katamari-schema';

export interface ExplorationCellMeta {
  topY: number;
  color: string;
  kind: SurfaceKind;
}

export interface ExplorationStats {
  exploredCount: number;
  totalCells: number;
  exploredRatio: number;
  version: number;
}

/**
 * Projects a world horizontal delta (dx, dz) into circular minimap coordinates
 * matching Katamari's forward vector (-sin(yaw), -cos(yaw)) and right vector (cos(yaw), -sin(yaw)).
 * Returns radarX (+right) and radarY (-up = forward).
 */
export function projectWorldToRadar(
  dx: number,
  dz: number,
  yawRad: number,
): { radarX: number; radarY: number } {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return {
    radarX: dx * c - dz * s,
    radarY: dx * s + dz * c,
  };
}

/**
 * Pure TypeScript 2D exploration fog-of-war grid covering a level's bounds.
 * Shared as the single source of truth by both the circular HUD minimap
 * and the rotatable isometric 3D pause automap (zero fog leakage).
 */
export class ExplorationGrid {
  readonly cellSizeM: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly cols: number;
  readonly rows: number;
  readonly totalCells: number;
  readonly cells: Uint8Array;
  readonly meta: ExplorationCellMeta[];

  exploredCount = 0;
  version = 0;

  constructor(
    bounds: LevelBoundsDef,
    sampleCellMeta: (wx: number, wz: number) => ExplorationCellMeta,
    cellSizeM = 0.8,
  ) {
    this.cellSizeM = cellSizeM;
    this.minX = bounds.minX;
    this.maxX = bounds.maxX;
    this.minZ = bounds.minZ;
    this.maxZ = bounds.maxZ;
    this.cols = Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / cellSizeM));
    this.rows = Math.max(1, Math.ceil((bounds.maxZ - bounds.minZ) / cellSizeM));
    this.totalCells = this.cols * this.rows;
    this.cells = new Uint8Array(this.totalCells);
    this.meta = new Array<ExplorationCellMeta>(this.totalCells);

    for (let r = 0; r < this.rows; r++) {
      const wz = this.minZ + (r + 0.5) * this.cellSizeM;
      for (let c = 0; c < this.cols; c++) {
        const wx = this.minX + (c + 0.5) * this.cellSizeM;
        this.meta[r * this.cols + c] = sampleCellMeta(wx, wz);
      }
    }
  }

  reset(): void {
    this.cells.fill(0);
    this.exploredCount = 0;
    this.version += 1;
  }

  worldToCell(wx: number, wz: number): { col: number; row: number } {
    const col = Math.max(0, Math.min(this.cols - 1, Math.floor((wx - this.minX) / this.cellSizeM)));
    const row = Math.max(0, Math.min(this.rows - 1, Math.floor((wz - this.minZ) / this.cellSizeM)));
    return { col, row };
  }

  getCellWorldCenter(col: number, row: number): { x: number; z: number } {
    return {
      x: this.minX + (col + 0.5) * this.cellSizeM,
      z: this.minZ + (row + 0.5) * this.cellSizeM,
    };
  }

  isCellExplored(col: number, row: number): boolean {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
    return this.cells[row * this.cols + col] === 1;
  }

  isPointExplored(wx: number, wz: number): boolean {
    if (wx < this.minX || wx > this.maxX || wz < this.minZ || wz > this.maxZ) return false;
    const { col, row } = this.worldToCell(wx, wz);
    return this.cells[row * this.cols + col] === 1;
  }

  /** Reveals all grid cells whose centers fall within `radiusM` of (wx, wz). Returns count newly revealed. */
  revealCircle(wx: number, wz: number, radiusM: number): number {
    const rSq = radiusM * radiusM;
    const minCol = Math.max(0, Math.floor((wx - radiusM - this.minX) / this.cellSizeM));
    const maxCol = Math.min(this.cols - 1, Math.floor((wx + radiusM - this.minX) / this.cellSizeM));
    const minRow = Math.max(0, Math.floor((wz - radiusM - this.minZ) / this.cellSizeM));
    const maxRow = Math.min(this.rows - 1, Math.floor((wz + radiusM - this.minZ) / this.cellSizeM));

    let newlyRevealed = 0;
    for (let r = minRow; r <= maxRow; r++) {
      const cz = this.minZ + (r + 0.5) * this.cellSizeM;
      const dz = cz - wz;
      const dzSq = dz * dz;
      for (let c = minCol; c <= maxCol; c++) {
        const idx = r * this.cols + c;
        if (this.cells[idx] === 1) continue;
        const cx = this.minX + (c + 0.5) * this.cellSizeM;
        const dx = cx - wx;
        if (dx * dx + dzSq <= rSq) {
          this.cells[idx] = 1;
          this.exploredCount += 1;
          newlyRevealed += 1;
        }
      }
    }
    if (newlyRevealed > 0) {
      this.version += 1;
    }
    return newlyRevealed;
  }

  getStats(): ExplorationStats {
    return {
      exploredCount: this.exploredCount,
      totalCells: this.totalCells,
      exploredRatio: this.totalCells > 0 ? this.exploredCount / this.totalCells : 0,
      version: this.version,
    };
  }
}

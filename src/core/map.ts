import { MAP_CONFIG, MAP_GEN_CONFIG, SIMULATION_CONFIG } from '../data/config';
import { MAP_SIZE_SPECS, type MapSizeId } from '../data/match';
import { SeededRng } from './rng';
import type { TilePos } from './types';

export type TerrainType = 'grass' | 'forest' | 'water' | 'cliff';

export interface MapGenOptions {
  readonly mapSize?: MapSizeId;
  readonly width?: number;
  readonly height?: number;
  readonly playerCount?: number;
  readonly spawns?: readonly TilePos[];
  readonly spawnClearRadius?: number;
  readonly forestClusterPairs?: number;
  readonly waterClusterPairs?: number;
  readonly cliffClusterPairs?: number;
  readonly clusterMinRadius?: number;
  readonly clusterMaxRadius?: number;
}

export class GameMap {
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly spawns: readonly TilePos[];
  private readonly tiles: TerrainType[];
  /** Dynamic occupancy mask for buildings and live resource nodes (1 = blocked, 0 = clear). */
  private readonly blocked: Uint8Array;

  constructor(
    width: number,
    height: number,
    seed: number,
    spawns: readonly TilePos[],
    tiles: TerrainType[]
  ) {
    if (tiles.length !== width * height) {
      throw new RangeError(`Expected ${width * height} tiles, received ${tiles.length}.`);
    }
    this.width = width;
    this.height = height;
    this.seed = seed;
    this.spawns = spawns;
    this.tiles = tiles;
    this.blocked = new Uint8Array(width * height);
  }

  inBounds(tx: number, ty: number): boolean {
    return (
      Number.isInteger(tx) &&
      Number.isInteger(ty) &&
      tx >= 0 &&
      tx < this.width &&
      ty >= 0 &&
      ty < this.height
    );
  }

  getTile(tx: number, ty: number): TerrainType | null {
    if (!this.inBounds(tx, ty)) {
      return null;
    }
    return this.tiles[ty * this.width + tx] ?? null;
  }

  setTerrain(tx: number, ty: number, terrain: TerrainType): void {
    if (!this.inBounds(tx, ty)) {
      return;
    }
    this.tiles[ty * this.width + tx] = terrain;
  }

  setTileBlocked(tx: number, ty: number, isBlocked: boolean): void {
    if (!this.inBounds(tx, ty)) {
      return;
    }
    this.blocked[ty * this.width + tx] = isBlocked ? 1 : 0;
  }

  isTileBlocked(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) {
      return true;
    }
    return this.blocked[ty * this.width + tx] === 1;
  }

  isTerrainPassable(tx: number, ty: number): boolean {
    return this.getTile(tx, ty) === 'grass';
  }

  isPassable(tx: number, ty: number): boolean {
    return this.getTile(tx, ty) === 'grass' && !this.isTileBlocked(tx, ty);
  }

  getAllTiles(): readonly TerrainType[] {
    return this.tiles;
  }
}

export function computeDefaultSpawns(
  width: number,
  height: number,
  playerCount: number,
  margin: number
): TilePos[] {
  const m = Math.max(5, Math.min(margin, Math.floor(Math.min(width, height) / 4)));
  const corners: TilePos[] = [
    { tx: m, ty: height - 1 - m }, // P0: South-West
    { tx: width - 1 - m, ty: m }, // P1: North-East
    { tx: m, ty: m }, // P2: North-West
    { tx: width - 1 - m, ty: height - 1 - m }, // P3: South-East
  ];
  const clampedCount = Math.max(2, Math.min(4, playerCount));
  return corners.slice(0, clampedCount);
}

function tileDistSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function isNearAnySpawn(
  tx: number,
  ty: number,
  spawns: readonly TilePos[],
  clearRadiusSq: number
): boolean {
  for (const s of spawns) {
    if (tileDistSq(tx, ty, s.tx, s.ty) <= clearRadiusSq) {
      return true;
    }
  }
  return false;
}

function paintCluster(
  tiles: TerrainType[],
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  terrain: TerrainType,
  rng: SeededRng,
  spawns: readonly TilePos[],
  clearRadiusSq: number
): void {
  const rCeil = Math.ceil(radius);
  for (let dy = -rCeil; dy <= rCeil; dy += 1) {
    for (let dx = -rCeil; dx <= rCeil; dx += 1) {
      const tx = cx + dx;
      const ty = cy + dy;
      if (tx < 0 || tx >= width || ty < 0 || ty >= height) {
        continue;
      }

      const normDist = Math.hypot(dx, dy) / radius;
      const jitter = rng.nextFloat(-0.22, 0.22);
      if (normDist + jitter > 1.0) {
        continue;
      }

      const mx = width - 1 - tx;
      const my = height - 1 - ty;

      if (
        isNearAnySpawn(tx, ty, spawns, clearRadiusSq) ||
        isNearAnySpawn(mx, my, spawns, clearRadiusSq)
      ) {
        continue;
      }

      tiles[ty * width + tx] = terrain;
      tiles[my * width + mx] = terrain;
    }
  }
}

function hasPassablePath(
  tiles: readonly TerrainType[],
  width: number,
  height: number,
  start: TilePos,
  goal: TilePos
): boolean {
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const startIdx = start.ty * width + start.tx;
  const goalIdx = goal.ty * width + goal.tx;
  if (tiles[startIdx] !== 'grass' || tiles[goalIdx] !== 'grass') {
    return false;
  }

  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  while (head < tail) {
    const idx = queue[head++]!;
    if (idx === goalIdx) {
      return true;
    }
    const cx = idx % width;
    const cy = Math.floor(idx / width);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
        continue;
      }
      const nIdx = ny * width + nx;
      if (visited[nIdx] === 1 || tiles[nIdx] !== 'grass') {
        continue;
      }
      visited[nIdx] = 1;
      queue[tail++] = nIdx;
    }
  }

  return false;
}

function carveCorridor(
  tiles: TerrainType[],
  width: number,
  height: number,
  from: TilePos,
  to: TilePos
): void {
  const steps = Math.max(Math.abs(to.tx - from.tx), Math.abs(to.ty - from.ty), 1);
  for (let i = 0; i <= steps; i += 1) {
    const tFrac = i / steps;
    const cx = Math.round(from.tx + (to.tx - from.tx) * tFrac);
    const cy = Math.round(from.ty + (to.ty - from.ty) * tFrac);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx >= 0 && tx < width && ty >= 0 && ty < height) {
          tiles[ty * width + tx] = 'grass';
        }
      }
    }
  }
}

/**
 * Generates a deterministic, symmetrically balanced flat terrain map (48x48 to 128x128)
 * supporting 2 to 4 players with clear starting zones and guaranteed passable connectivity.
 */
export function generateMap(
  seed: number = SIMULATION_CONFIG.defaultSeed,
  options: MapGenOptions = {}
): GameMap {
  const sizeSpec = options.mapSize ? MAP_SIZE_SPECS[options.mapSize] : null;
  const width = options.width ?? sizeSpec?.width ?? MAP_CONFIG.width;
  const height = options.height ?? sizeSpec?.height ?? MAP_CONFIG.height;
  const playerCount = options.playerCount ?? options.spawns?.length ?? 2;

  const spawns: readonly TilePos[] =
    options.spawns ??
    (width === MAP_CONFIG.width && height === MAP_CONFIG.height && playerCount === 2
      ? [{ ...MAP_CONFIG.spawns[0] }, { ...MAP_CONFIG.spawns[1] }]
      : computeDefaultSpawns(width, height, playerCount, sizeSpec?.spawnMargin ?? 10));

  const spawnClearRadius =
    options.spawnClearRadius ?? sizeSpec?.spawnClearRadius ?? MAP_GEN_CONFIG.spawnClearRadius;
  const forestClusterPairs =
    options.forestClusterPairs ?? sizeSpec?.forestClusterPairs ?? MAP_GEN_CONFIG.forestClusterPairs;
  const waterClusterPairs =
    options.waterClusterPairs ?? sizeSpec?.waterClusterPairs ?? MAP_GEN_CONFIG.waterClusterPairs;
  const cliffClusterPairs =
    options.cliffClusterPairs ?? sizeSpec?.cliffClusterPairs ?? MAP_GEN_CONFIG.cliffClusterPairs;
  const minRadius = options.clusterMinRadius ?? MAP_GEN_CONFIG.clusterMinRadius;
  const maxRadius = options.clusterMaxRadius ?? MAP_GEN_CONFIG.clusterMaxRadius;

  const rng = new SeededRng(seed);
  const tiles: TerrainType[] = Array.from({ length: width * height }, () => 'grass');
  const clearRadiusSq = spawnClearRadius * spawnClearRadius;

  const placeFeaturePairs = (count: number, terrain: TerrainType): void => {
    for (let i = 0; i < count; i += 1) {
      const cx = rng.nextInt(2, width - 2);
      const cy = rng.nextInt(2, Math.max(3, Math.floor(height / 2) + 6));
      const radius = rng.nextFloat(minRadius, maxRadius);
      paintCluster(tiles, width, height, cx, cy, radius, terrain, rng, spawns, clearRadiusSq);
    }
  };

  placeFeaturePairs(waterClusterPairs, 'water');
  placeFeaturePairs(cliffClusterPairs, 'cliff');
  placeFeaturePairs(forestClusterPairs, 'forest');

  // Ensure every spawn is connected to spawns[0] by passable grassland
  const anchor = spawns[0]!;
  for (let i = 1; i < spawns.length; i += 1) {
    const target = spawns[i]!;
    if (!hasPassablePath(tiles, width, height, anchor, target)) {
      carveCorridor(tiles, width, height, anchor, target);
    }
  }

  return new GameMap(width, height, rng.initialSeed, spawns, tiles);
}

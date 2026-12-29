import {
  RESOURCE_GEN_CONFIG,
  RESOURCE_SOURCE_STATS,
  defaultSourceKindForType,
  type ResourceSourceKind,
  type ResourceType,
} from '../data/resources';
import type { GameMap } from './map';
import type { SeededRng } from './rng';
import type { GridPos, TilePos } from './types';

export interface ResourceNode {
  readonly id: number;
  readonly type: ResourceType;
  readonly sourceKind: ResourceSourceKind;
  readonly tx: number;
  readonly ty: number;
  readonly initialAmount: number;
  readonly gatherRate: number;
  readonly blocksMovement: boolean;
  remaining: number;
}

export function createResourceNode(
  id: number,
  type: ResourceType,
  tx: number,
  ty: number,
  amount?: number,
  sourceKind: ResourceSourceKind = defaultSourceKindForType(type)
): ResourceNode {
  const sourceStats = RESOURCE_SOURCE_STATS[sourceKind];
  const resolvedAmount = amount ?? sourceStats.initialAmount;
  return {
    id,
    type,
    sourceKind,
    tx,
    ty,
    initialAmount: resolvedAmount,
    gatherRate: sourceStats.gatherRate,
    blocksMovement: sourceStats.blocksMovement,
    remaining: resolvedAmount,
  };
}

/** Euclidean distance from point (x, y) to the 1x1 resource tile AABB. */
export function distanceToResourceAABB(x: number, y: number, node: ResourceNode): number {
  const clampedX = Math.max(node.tx, Math.min(node.tx + 1, x));
  const clampedY = Math.max(node.ty, Math.min(node.ty + 1, y));
  return Math.hypot(x - clampedX, y - clampedY);
}

/** Returns all passable 8-neighbor tiles immediately surrounding a 1x1 resource node (plus own tile if non-blocking carcass). */
export function getResourceAdjacentPassableTiles(map: GameMap, node: ResourceNode): TilePos[] {
  const result: TilePos[] = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0 && node.blocksMovement) continue;
      const tx = node.tx + dx;
      const ty = node.ty + dy;
      if (map.isPassable(tx, ty)) {
        result.push({ tx, ty });
      }
    }
  }
  return result;
}

const CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export interface ClusterSpec {
  readonly type: ResourceType;
  readonly count: number;
  readonly minDist: number;
  readonly maxDist: number;
  readonly angleRad: number;
}

/**
 * Finds a contiguous symmetric pair of tiles for a resource cluster around Player 0's TC
 * and mirrors every placed tile across (width - 1 - tx, height - 1 - ty) for Player 1.
 */
export function placeSymmetricResourceCluster(
  map: GameMap,
  tc0Center: GridPos,
  tc1Center: GridPos,
  spec: ClusterSpec,
  rng: SeededRng,
  onPlaceTile: (type: ResourceType, tx: number, ty: number) => void
): number {
  const minClearSq = RESOURCE_GEN_CONFIG.tcClearRadius ** 2;

  const isValidPairTile = (tx: number, ty: number): boolean => {
    const mx = map.width - 1 - tx;
    const my = map.height - 1 - ty;
    if (tx === mx && ty === my) return false;
    if (tx < 1 || tx >= map.width - 1 || ty < 1 || ty >= map.height - 1) return false;
    if (mx < 1 || mx >= map.width - 1 || my < 1 || my >= map.height - 1) return false;
    if (!map.isPassable(tx, ty) || !map.isPassable(mx, my)) return false;

    const d0Sq = (tx + 0.5 - tc0Center.x) ** 2 + (ty + 0.5 - tc0Center.y) ** 2;
    const d1Sq = (tx + 0.5 - tc1Center.x) ** 2 + (ty + 0.5 - tc1Center.y) ** 2;
    if (d0Sq < minClearSq || d1Sq < minClearSq) return false;

    const md0Sq = (mx + 0.5 - tc0Center.x) ** 2 + (my + 0.5 - tc0Center.y) ** 2;
    const md1Sq = (mx + 0.5 - tc1Center.x) ** 2 + (my + 0.5 - tc1Center.y) ** 2;
    if (md0Sq < minClearSq || md1Sq < minClearSq) return false;

    return true;
  };

  let anchor: TilePos | null = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const angleSpread = attempt < 12 ? 0.35 : Math.PI;
    const angle = spec.angleRad + rng.nextFloat(-angleSpread, angleSpread);
    const dist = rng.nextFloat(spec.minDist, spec.maxDist + (attempt > 20 ? 3 : 0));
    const tx = Math.round(tc0Center.x + Math.cos(angle) * dist - 0.5);
    const ty = Math.round(tc0Center.y + Math.sin(angle) * dist - 0.5);
    if (isValidPairTile(tx, ty)) {
      anchor = { tx, ty };
      break;
    }
  }

  if (!anchor) {
    return 0;
  }

  const placed: TilePos[] = [];
  const visited = new Set<number>();
  const queue: TilePos[] = [anchor];
  visited.add(anchor.ty * map.width + anchor.tx);

  while (queue.length > 0 && placed.length < spec.count) {
    const curr = queue.shift()!;
    if (!isValidPairTile(curr.tx, curr.ty)) {
      continue;
    }
    placed.push(curr);

    const dirOrder = [...CARDINAL_DIRS];
    for (let i = dirOrder.length - 1; i > 0; i -= 1) {
      const j = rng.nextInt(0, i + 1);
      const tmp = dirOrder[i]!;
      dirOrder[i] = dirOrder[j]!;
      dirOrder[j] = tmp;
    }

    for (const [dx, dy] of dirOrder) {
      const nx = curr.tx + dx;
      const ny = curr.ty + dy;
      const key = ny * map.width + nx;
      if (!visited.has(key) && isValidPairTile(nx, ny)) {
        visited.add(key);
        queue.push({ tx: nx, ty: ny });
      }
    }
  }

  for (const tile of placed) {
    const mx = map.width - 1 - tile.tx;
    const my = map.height - 1 - tile.ty;
    onPlaceTile(spec.type, tile.tx, tile.ty);
    onPlaceTile(spec.type, mx, my);
  }

  return placed.length;
}

/**
 * Places a contiguous resource cluster around a single Town Center (used for 3-4 player maps
 * and extra midfield resource deposits on large/huge maps).
 */
export function placeResourceClusterAroundCenter(
  map: GameMap,
  tcCenter: GridPos,
  allTcCenters: readonly GridPos[],
  spec: ClusterSpec,
  rng: SeededRng,
  onPlaceTile: (type: ResourceType, tx: number, ty: number) => void
): number {
  const minClearSq = RESOURCE_GEN_CONFIG.tcClearRadius ** 2;

  const isValidTile = (tx: number, ty: number): boolean => {
    if (tx < 1 || tx >= map.width - 1 || ty < 1 || ty >= map.height - 1) return false;
    if (!map.isPassable(tx, ty)) return false;
    for (const c of allTcCenters) {
      const dSq = (tx + 0.5 - c.x) ** 2 + (ty + 0.5 - c.y) ** 2;
      if (dSq < minClearSq) return false;
    }
    return true;
  };

  let anchor: TilePos | null = null;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const angleSpread = attempt < 15 ? 0.35 : Math.PI;
    const angle = spec.angleRad + rng.nextFloat(-angleSpread, angleSpread);
    const dist = rng.nextFloat(spec.minDist, spec.maxDist + (attempt > 24 ? 3 : 0));
    const tx = Math.round(tcCenter.x + Math.cos(angle) * dist - 0.5);
    const ty = Math.round(tcCenter.y + Math.sin(angle) * dist - 0.5);
    if (isValidTile(tx, ty)) {
      anchor = { tx, ty };
      break;
    }
  }

  if (!anchor) {
    return 0;
  }

  const placed: TilePos[] = [];
  const visited = new Set<number>();
  const queue: TilePos[] = [anchor];
  visited.add(anchor.ty * map.width + anchor.tx);

  while (queue.length > 0 && placed.length < spec.count) {
    const curr = queue.shift()!;
    if (!isValidTile(curr.tx, curr.ty)) continue;
    placed.push(curr);

    const dirOrder = [...CARDINAL_DIRS];
    for (let i = dirOrder.length - 1; i > 0; i -= 1) {
      const j = rng.nextInt(0, i + 1);
      const tmp = dirOrder[i]!;
      dirOrder[i] = dirOrder[j]!;
      dirOrder[j] = tmp;
    }

    for (const [dx, dy] of dirOrder) {
      const nx = curr.tx + dx;
      const ny = curr.ty + dy;
      const key = ny * map.width + nx;
      if (!visited.has(key) && isValidTile(nx, ny)) {
        visited.add(key);
        queue.push({ tx: nx, ty: ny });
      }
    }
  }

  for (const tile of placed) {
    onPlaceTile(spec.type, tile.tx, tile.ty);
  }
  return placed.length;
}

/**
 * Carves one symmetric shallow fishing pond (2x2 water + 1-tile passable grass ring around it)
 * for 2-player maps.
 */
export function placeSymmetricFishingPond(
  map: GameMap,
  tc0Center: GridPos,
  tc1Center: GridPos,
  angleRad: number,
  rng: SeededRng,
  onPlaceFish: (tx: number, ty: number) => void
): number {
  const pondOffsets: readonly (readonly [number, number])[] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];

  const isValidPondOrigin = (ox: number, oy: number): boolean => {
    for (let dy = -1; dy <= 2; dy += 1) {
      for (let dx = -1; dx <= 2; dx += 1) {
        const tx = ox + dx;
        const ty = oy + dy;
        const mx = map.width - 1 - tx;
        const my = map.height - 1 - ty;
        if (tx < 2 || tx >= map.width - 2 || ty < 2 || ty >= map.height - 2) return false;
        if (mx < 2 || mx >= map.width - 2 || my < 2 || my >= map.height - 2) return false;
        if (!map.isPassable(tx, ty) || !map.isPassable(mx, my)) return false;
        const d0 = Math.hypot(tx + 0.5 - tc0Center.x, ty + 0.5 - tc0Center.y);
        const d1 = Math.hypot(tx + 0.5 - tc1Center.x, ty + 0.5 - tc1Center.y);
        if (d0 < 7 || d1 < 7) return false;
      }
    }
    return true;
  };

  let origin: TilePos | null = null;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const spread = attempt < 18 ? 0.5 : Math.PI;
    const angle = angleRad + rng.nextFloat(-spread, spread);
    const dist = rng.nextFloat(
      RESOURCE_GEN_CONFIG.pondMinDist,
      RESOURCE_GEN_CONFIG.pondMaxDist + (attempt > 30 ? 3 : 0)
    );
    const ox = Math.round(tc0Center.x + Math.cos(angle) * dist - 1);
    const oy = Math.round(tc0Center.y + Math.sin(angle) * dist - 1);
    if (isValidPondOrigin(ox, oy)) {
      origin = { tx: ox, ty: oy };
      break;
    }
  }

  if (!origin) {
    return 0;
  }

  const pondTiles0: TilePos[] = [];
  for (const [dx, dy] of pondOffsets) {
    const tx = origin.tx + dx;
    const ty = origin.ty + dy;
    const mx = map.width - 1 - tx;
    const my = map.height - 1 - ty;
    map.setTerrain(tx, ty, 'water');
    map.setTerrain(mx, my, 'water');
    pondTiles0.push({ tx, ty });
  }

  const fishCount = Math.min(RESOURCE_GEN_CONFIG.pondFishCount, pondTiles0.length);
  for (let i = 0; i < fishCount; i += 1) {
    const t = pondTiles0[i]!;
    const mx = map.width - 1 - t.tx;
    const my = map.height - 1 - t.ty;
    onPlaceFish(t.tx, t.ty);
    onPlaceFish(mx, my);
  }

  return fishCount;
}

/**
 * Carves one shallow 2x2 fishing pond near a single player's Town Center (for 3-4 player maps).
 */
export function placeFishingPondAroundCenter(
  map: GameMap,
  tcCenter: GridPos,
  allTcCenters: readonly GridPos[],
  angleRad: number,
  rng: SeededRng,
  onPlaceFish: (tx: number, ty: number) => void
): number {
  const pondOffsets: readonly (readonly [number, number])[] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];

  const isValidOrigin = (ox: number, oy: number): boolean => {
    for (let dy = -1; dy <= 2; dy += 1) {
      for (let dx = -1; dx <= 2; dx += 1) {
        const tx = ox + dx;
        const ty = oy + dy;
        if (tx < 2 || tx >= map.width - 2 || ty < 2 || ty >= map.height - 2) return false;
        if (!map.isPassable(tx, ty)) return false;
        for (const c of allTcCenters) {
          if (Math.hypot(tx + 0.5 - c.x, ty + 0.5 - c.y) < 7) return false;
        }
      }
    }
    return true;
  };

  let origin: TilePos | null = null;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const spread = attempt < 18 ? 0.5 : Math.PI;
    const angle = angleRad + rng.nextFloat(-spread, spread);
    const dist = rng.nextFloat(
      RESOURCE_GEN_CONFIG.pondMinDist,
      RESOURCE_GEN_CONFIG.pondMaxDist + (attempt > 30 ? 3 : 0)
    );
    const ox = Math.round(tcCenter.x + Math.cos(angle) * dist - 1);
    const oy = Math.round(tcCenter.y + Math.sin(angle) * dist - 1);
    if (isValidOrigin(ox, oy)) {
      origin = { tx: ox, ty: oy };
      break;
    }
  }

  if (!origin) return 0;

  const pondTiles: TilePos[] = [];
  for (const [dx, dy] of pondOffsets) {
    const tx = origin.tx + dx;
    const ty = origin.ty + dy;
    map.setTerrain(tx, ty, 'water');
    pondTiles.push({ tx, ty });
  }

  const fishCount = Math.min(RESOURCE_GEN_CONFIG.pondFishCount, pondTiles.length);
  for (let i = 0; i < fishCount; i += 1) {
    const t = pondTiles[i]!;
    onPlaceFish(t.tx, t.ty);
  }
  return fishCount;
}

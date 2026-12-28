import { RESOURCE_GEN_CONFIG, RESOURCE_STATS, type ResourceType } from '../data/resources';
import type { GameMap } from './map';
import type { SeededRng } from './rng';
import type { GridPos, TilePos } from './types';

export interface ResourceNode {
  readonly id: number;
  readonly type: ResourceType;
  readonly tx: number;
  readonly ty: number;
  readonly initialAmount: number;
  remaining: number;
}

export function createResourceNode(
  id: number,
  type: ResourceType,
  tx: number,
  ty: number,
  amount: number = RESOURCE_STATS[type].initialAmount
): ResourceNode {
  return {
    id,
    type,
    tx,
    ty,
    initialAmount: amount,
    remaining: amount,
  };
}

/** Euclidean distance from point (x, y) to the 1x1 resource tile AABB. */
export function distanceToResourceAABB(x: number, y: number, node: ResourceNode): number {
  const clampedX = Math.max(node.tx, Math.min(node.tx + 1, x));
  const clampedY = Math.max(node.ty, Math.min(node.ty + 1, y));
  return Math.hypot(x - clampedX, y - clampedY);
}

/** Returns all passable 8-neighbor tiles immediately surrounding a 1x1 resource node. */
export function getResourceAdjacentPassableTiles(map: GameMap, node: ResourceNode): TilePos[] {
  const result: TilePos[] = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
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

  // Try candidate anchor tiles around the requested angle and distance band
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

  // Expand a compact contiguous cluster of `spec.count` tiles via BFS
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

    // Shuffle cardinal neighbors deterministically so clusters look organic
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

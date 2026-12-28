import { MOVEMENT_CONFIG } from '../data/config';
import type { GameMap } from './map';
import { findNearestPassableTile } from './pathfinding';
import type { GridPos } from './types';

const CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes distinct, BFS-reachable passable destination slots around a move target.
 *
 * Each unit in a group receives a unique passable tile center (>= 1.0 tile apart),
 * guaranteeing:
 *  - Every slot lies on the same connected side of walls/water/cliffs as the anchor.
 *  - Zero overlapping destination points (max unit diameter is 0.64 < 1.0 tile).
 *  - When sorted farthest-first from the approaching squad centroid, front units
 *    walk to the back of the formation so trailing units never jam at chokepoint exits.
 */
export function computeFormationTargets(
  map: GameMap,
  target: GridPos,
  count: number,
  approachFrom?: GridPos
): GridPos[] {
  if (count <= 0) {
    return [];
  }

  const pad = MOVEMENT_CONFIG.mapEdgePadding;
  const clampedTarget: GridPos = {
    x: clampFloat(target.x, pad, map.width - pad),
    y: clampFloat(target.y, pad, map.height - pad),
  };

  const anchorTile = findNearestPassableTile(map, clampedTarget.x, clampedTarget.y);
  if (!anchorTile) {
    return [];
  }

  if (count === 1) {
    const isOrigPassable = map.isPassable(
      Math.floor(clampedTarget.x),
      Math.floor(clampedTarget.y)
    );
    return [
      isOrigPassable
        ? clampedTarget
        : { x: anchorTile.tx + 0.5, y: anchorTile.ty + 0.5 },
    ];
  }

  // BFS outward from anchorTile to collect reachable passable tiles in expanding rings
  const width = map.width;
  const total = width * map.height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const anchorIdx = anchorTile.ty * width + anchorTile.tx;
  visited[anchorIdx] = 1;
  queue[tail++] = anchorIdx;

  // Collect slightly more tiles than needed so we can pick the tightest Euclidean cluster
  const collectLimit = Math.min(total, Math.max(count * 3, count + 24));
  const candidates: GridPos[] = [];

  while (head < tail && candidates.length < collectLimit) {
    const idx = queue[head++]!;
    const tx = idx % width;
    const ty = Math.floor(idx / width);
    candidates.push({ x: tx + 0.5, y: ty + 0.5 });

    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= map.height) {
        continue;
      }
      const nIdx = ny * width + nx;
      if (visited[nIdx] === 1 || !map.isPassable(nx, ny)) {
        continue;
      }
      visited[nIdx] = 1;
      queue[tail++] = nIdx;
    }
  }

  // Pick the `count` closest reachable tiles to the clicked point
  candidates.sort((a, b) => {
    const da = (a.x - clampedTarget.x) ** 2 + (a.y - clampedTarget.y) ** 2;
    const db = (b.x - clampedTarget.x) ** 2 + (b.y - clampedTarget.y) ** 2;
    if (da !== db) return da - db;
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });

  const chosen = candidates.slice(0, count);

  // If squad approach centroid is provided, order slots farthest-first from approach
  // so leading units clear the entry side for trailing units (critical for 1-tile gaps).
  if (approachFrom) {
    chosen.sort((a, b) => {
      const da = (a.x - approachFrom.x) ** 2 + (a.y - approachFrom.y) ** 2;
      const db = (b.x - approachFrom.x) ** 2 + (b.y - approachFrom.y) ** 2;
      if (da !== db) return db - da;
      if (a.y !== b.y) return a.y - b.y;
      return a.x - b.x;
    });
  }

  return chosen;
}

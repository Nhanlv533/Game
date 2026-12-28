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
 * When `occupiedTileIndices` is supplied (tiles occupied by idle non-commanded allies),
 * unoccupied passable tiles are strongly preferred so units park neatly around an
 * existing crowd instead of walking indefinitely into occupied tiles.
 */
export function computeFormationTargets(
  map: GameMap,
  target: GridPos,
  count: number,
  approachFrom?: GridPos,
  occupiedTileIndices?: ReadonlySet<number>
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

  const width = map.width;
  const anchorIdx = anchorTile.ty * width + anchorTile.tx;
  const anchorOccupied = occupiedTileIndices?.has(anchorIdx) ?? false;

  if (count === 1 && !anchorOccupied) {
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
  const total = width * map.height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  visited[anchorIdx] = 1;
  queue[tail++] = anchorIdx;

  const occupiedCount = occupiedTileIndices?.size ?? 0;
  const collectFreeTarget = count + 24;
  const maxVisit = Math.min(total, Math.max((count + occupiedCount) * 3, count + 64));

  const freeCandidates: GridPos[] = [];
  const occupiedCandidates: GridPos[] = [];
  let visitedCount = 0;

  while (
    head < tail &&
    visitedCount < maxVisit &&
    freeCandidates.length < collectFreeTarget
  ) {
    const idx = queue[head++]!;
    visitedCount += 1;
    const tx = idx % width;
    const ty = Math.floor(idx / width);
    const pos = { x: tx + 0.5, y: ty + 0.5 };

    if (occupiedTileIndices?.has(idx)) {
      occupiedCandidates.push(pos);
    } else {
      freeCandidates.push(pos);
    }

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

  const sortByTargetDist = (list: GridPos[]): void => {
    list.sort((a, b) => {
      const da = (a.x - clampedTarget.x) ** 2 + (a.y - clampedTarget.y) ** 2;
      const db = (b.x - clampedTarget.x) ** 2 + (b.y - clampedTarget.y) ** 2;
      if (da !== db) return da - db;
      if (a.y !== b.y) return a.y - b.y;
      return a.x - b.x;
    });
  };

  sortByTargetDist(freeCandidates);
  sortByTargetDist(occupiedCandidates);

  const chosen = [...freeCandidates, ...occupiedCandidates].slice(0, count);

  if (approachFrom && chosen.length > 1) {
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

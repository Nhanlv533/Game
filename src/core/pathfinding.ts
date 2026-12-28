import { MOVEMENT_CONFIG } from '../data/config';
import type { GameMap } from './map';
import type { GridPos, TilePos } from './types';

const SQRT2 = Math.SQRT2;
const OCTILE_DIFF = SQRT2 - 1;

const NEIGHBORS = [
  { dx: 1, dy: 0, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: SQRT2 },
  { dx: 1, dy: -1, cost: SQRT2 },
  { dx: -1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: -1, cost: SQRT2 },
] as const;

const CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

class MinHeap {
  private readonly nodes: number[] = [];
  private readonly priorities: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: number, priority: number): void {
    const idx = this.nodes.length;
    this.nodes.push(node);
    this.priorities.push(priority);
    this.siftUp(idx);
  }

  pop(): number {
    const top = this.nodes[0]!;
    const lastNode = this.nodes.pop()!;
    const lastPriority = this.priorities.pop()!;
    if (this.nodes.length > 0) {
      this.nodes[0] = lastNode;
      this.priorities[0] = lastPriority;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.priorities[i]! >= this.priorities[parent]!) {
        break;
      }
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(index: number): void {
    let i = index;
    const len = this.nodes.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;

      if (left < len && this.priorities[left]! < this.priorities[smallest]!) {
        smallest = left;
      }
      if (right < len && this.priorities[right]! < this.priorities[smallest]!) {
        smallest = right;
      }
      if (smallest === i) {
        break;
      }
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const tmpNode = this.nodes[a]!;
    this.nodes[a] = this.nodes[b]!;
    this.nodes[b] = tmpNode;

    const tmpPri = this.priorities[a]!;
    this.priorities[a] = this.priorities[b]!;
    this.priorities[b] = tmpPri;
  }
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function octileHeuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) + OCTILE_DIFF * Math.min(dx, dy);
}

/**
 * Finds the nearest passable tile to (tx, ty) using BFS.
 * Returns null only if the entire map has no passable tiles.
 */
export function findNearestPassableTile(
  map: GameMap,
  tx: number,
  ty: number
): TilePos | null {
  const startX = clampInt(Math.floor(tx), 0, map.width - 1);
  const startY = clampInt(Math.floor(ty), 0, map.height - 1);

  if (map.isPassable(startX, startY)) {
    return { tx: startX, ty: startY };
  }

  const total = map.width * map.height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const startIdx = startY * map.width + startX;
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  while (head < tail) {
    const curr = queue[head++]!;
    const cx = curr % map.width;
    const cy = Math.floor(curr / map.width);

    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) {
        continue;
      }
      const nIdx = ny * map.width + nx;
      if (visited[nIdx] === 1) {
        continue;
      }
      if (map.isPassable(nx, ny)) {
        return { tx: nx, ty: ny };
      }
      visited[nIdx] = 1;
      queue[tail++] = nIdx;
    }
  }

  return null;
}

/**
 * Conservative swept line-of-sight check between two grid points.
 * Samples points along the segment and ensures a circle of clearanceRadius around each sample
 * never touches an impassable tile (preserving safe centering through 1-tile chokepoints).
 */
export function hasClearLineOfSight(
  map: GameMap,
  from: GridPos,
  to: GridPos,
  clearanceRadius: number = 0.42
): boolean {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 0.25));

  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const px = from.x + (to.x - from.x) * frac;
    const py = from.y + (to.y - from.y) * frac;

    const minTx = Math.floor(px - clearanceRadius);
    const maxTx = Math.floor(px + clearanceRadius);
    const minTy = Math.floor(py - clearanceRadius);
    const maxTy = Math.floor(py + clearanceRadius);

    for (let ty = minTy; ty <= maxTy; ty += 1) {
      for (let tx = minTx; tx <= maxTx; tx += 1) {
        if (!map.isPassable(tx, ty)) {
          return false;
        }
      }
    }
  }

  return true;
}

function smoothWaypoints(map: GameMap, rawPath: GridPos[]): GridPos[] {
  if (rawPath.length <= 2) {
    return rawPath;
  }

  const smoothed: GridPos[] = [rawPath[0]!];
  let anchorIdx = 0;

  while (anchorIdx < rawPath.length - 1) {
    let farthest = anchorIdx + 1;
    for (let candidate = rawPath.length - 1; candidate > anchorIdx + 1; candidate -= 1) {
      if (hasClearLineOfSight(map, rawPath[anchorIdx]!, rawPath[candidate]!)) {
        farthest = candidate;
        break;
      }
    }
    smoothed.push(rawPath[farthest]!);
    anchorIdx = farthest;
  }

  return smoothed;
}

/**
 * 8-directional A* pathfinder on the logical tile grid with strict no-corner-cutting
 * and conservative line-of-sight waypoint smoothing.
 * Returns a sequence of continuous grid waypoints ending at the reachable goal (excluding start).
 * Returns an empty array if the goal is completely unreachable.
 */
export function findPath(map: GameMap, start: GridPos, goal: GridPos): GridPos[] {
  const pad = MOVEMENT_CONFIG.mapEdgePadding;
  const clampedGoal: GridPos = {
    x: clampFloat(goal.x, pad, map.width - pad),
    y: clampFloat(goal.y, pad, map.height - pad),
  };

  const startTile = findNearestPassableTile(map, start.x, start.y);
  const goalTile = findNearestPassableTile(map, clampedGoal.x, clampedGoal.y);
  if (!startTile || !goalTile) {
    return [];
  }

  const originalGoalPassable = map.isPassable(
    Math.floor(clampedGoal.x),
    Math.floor(clampedGoal.y)
  );
  const finalPoint: GridPos = originalGoalPassable
    ? clampedGoal
    : {
        x: goalTile.tx + 0.5,
        y: goalTile.ty + 0.5,
      };

  if (startTile.tx === goalTile.tx && startTile.ty === goalTile.ty) {
    return [finalPoint];
  }

  const width = map.width;
  const total = width * map.height;
  const startIdx = startTile.ty * width + startTile.tx;
  const goalIdx = goalTile.ty * width + goalTile.tx;

  const gScore = new Float64Array(total);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);

  const open = new MinHeap();
  gScore[startIdx] = 0;
  open.push(startIdx, octileHeuristic(startTile.tx, startTile.ty, goalTile.tx, goalTile.ty));

  let found = false;

  while (open.size > 0) {
    const current = open.pop();
    if (current === goalIdx) {
      found = true;
      break;
    }
    if (closed[current] === 1) {
      continue;
    }
    closed[current] = 1;

    const cx = current % width;
    const cy = Math.floor(current / width);
    const currentG = gScore[current]!;

    for (const { dx, dy, cost } of NEIGHBORS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!map.isPassable(nx, ny)) {
        continue;
      }

      // Strict no-corner-cutting for diagonal steps
      if (dx !== 0 && dy !== 0) {
        if (!map.isPassable(cx + dx, cy) || !map.isPassable(cx, cy + dy)) {
          continue;
        }
      }

      const nextIdx = ny * width + nx;
      if (closed[nextIdx] === 1) {
        continue;
      }

      const tentativeG = currentG + cost;
      if (tentativeG < gScore[nextIdx]!) {
        cameFrom[nextIdx] = current;
        gScore[nextIdx] = tentativeG;
        const f = tentativeG + octileHeuristic(nx, ny, goalTile.tx, goalTile.ty);
        open.push(nextIdx, f);
      }
    }
  }

  if (!found) {
    return [];
  }

  const reversed: GridPos[] = [];
  let cursor = goalIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    const tx = cursor % width;
    const ty = Math.floor(cursor / width);
    reversed.push({ x: tx + 0.5, y: ty + 0.5 });
    cursor = cameFrom[cursor]!;
  }
  reversed.reverse();

  // Replace the last tile center with the exact continuous finalPoint if safely passable
  if (reversed.length > 0) {
    reversed[reversed.length - 1] = finalPoint;
  }

  // Smooth waypoints including start as the initial sight anchor, then strip start
  const withStart: GridPos[] = [
    { x: startTile.tx + 0.5, y: startTile.ty + 0.5 },
    ...reversed,
  ];
  const smoothed = smoothWaypoints(map, withStart);
  return smoothed.slice(1);
}

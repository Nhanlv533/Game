import { describe, expect, it } from 'vitest';
import { GameMap, type TerrainType } from '../../src/core/map';
import { findNearestPassableTile, findPath } from '../../src/core/pathfinding';

function buildCustomMap(
  width: number,
  height: number,
  paint: (set: (tx: number, ty: number, terrain: TerrainType) => void) => void
): GameMap {
  const tiles: TerrainType[] = Array.from({ length: width * height }, () => 'grass');
  paint((tx, ty, terrain) => {
    if (tx >= 0 && tx < width && ty >= 0 && ty < height) {
      tiles[ty * width + tx] = terrain;
    }
  });
  return new GameMap(
    width,
    height,
    1,
    [
      { tx: 1, ty: 1 },
      { tx: width - 2, ty: height - 2 },
    ],
    tiles
  );
}

describe('A* pathfinding', () => {
  it('finds a direct path on open grass', () => {
    const map = buildCustomMap(16, 16, () => {});
    const path = findPath(map, { x: 2.5, y: 2.5 }, { x: 12.5, y: 9.5 });

    expect(path.length).toBeGreaterThanOrEqual(1);
    const last = path[path.length - 1]!;
    expect(last.x).toBeCloseTo(12.5, 5);
    expect(last.y).toBeCloseTo(9.5, 5);
  });

  it('routes around a U-shaped obstacle barrier without crossing impassable tiles', () => {
    const map = buildCustomMap(20, 20, (set) => {
      for (let y = 4; y <= 14; y += 1) set(10, y, 'cliff');
      for (let x = 5; x <= 10; x += 1) {
        set(x, 4, 'cliff');
        set(x, 14, 'cliff');
      }
    });

    const path = findPath(map, { x: 7.5, y: 9.5 }, { x: 15.5, y: 9.5 });
    expect(path.length).toBeGreaterThan(1);

    for (const wp of path) {
      expect(map.isPassable(Math.floor(wp.x), Math.floor(wp.y))).toBe(true);
    }
    const last = path[path.length - 1]!;
    expect(last.x).toBeCloseTo(15.5, 5);
    expect(last.y).toBeCloseTo(9.5, 5);
  });

  it('forbids diagonal corner-cutting between two diagonally touching walls', () => {
    // Diagonal wall from (0,10) to (10,0) with touching corners — no cardinal gap exists
    const map = buildCustomMap(12, 12, (set) => {
      for (let i = 0; i < 12; i += 1) {
        set(i, 11 - i, 'water');
      }
    });

    const path = findPath(map, { x: 1.5, y: 1.5 }, { x: 10.5, y: 10.5 });
    expect(path).toEqual([]);
  });

  it('routes cleanly through a 1-tile-wide gap in a full wall', () => {
    const map = buildCustomMap(20, 20, (set) => {
      for (let y = 0; y < 20; y += 1) {
        if (y !== 10) set(10, y, 'forest');
      }
    });

    const start = { x: 3.5, y: 3.5 };
    const path = findPath(map, start, { x: 16.5, y: 16.5 });
    expect(path.length).toBeGreaterThan(1);

    // Sample points along every path segment to verify it crosses column 10 exclusively via (10, 10)
    const fullPoints = [start, ...path];
    let crossedGap = false;
    for (let i = 0; i < fullPoints.length - 1; i += 1) {
      const a = fullPoints[i]!;
      const b = fullPoints[i + 1]!;
      const steps = Math.max(4, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 8));
      for (let s = 0; s <= steps; s += 1) {
        const px = a.x + ((b.x - a.x) * s) / steps;
        const py = a.y + ((b.y - a.y) * s) / steps;
        const tx = Math.floor(px);
        const ty = Math.floor(py);
        expect(map.isPassable(tx, ty)).toBe(true);
        if (tx === 10 && ty === 10) {
          crossedGap = true;
        }
      }
    }
    expect(crossedGap).toBe(true);
  });

  it('snaps an impassable goal to the nearest passable tile', () => {
    const map = buildCustomMap(16, 16, (set) => {
      for (let y = 6; y <= 10; y += 1) {
        for (let x = 6; x <= 10; x += 1) {
          set(x, y, 'water');
        }
      }
    });

    const nearest = findNearestPassableTile(map, 8, 8);
    expect(nearest).not.toBeNull();
    expect(map.isPassable(nearest!.tx, nearest!.ty)).toBe(true);

    const path = findPath(map, { x: 2.5, y: 2.5 }, { x: 8.5, y: 8.5 });
    expect(path.length).toBeGreaterThan(0);
    const end = path[path.length - 1]!;
    expect(map.isPassable(Math.floor(end.x), Math.floor(end.y))).toBe(true);
  });

  it('returns empty path safely when goal is completely walled off', () => {
    const map = buildCustomMap(16, 16, (set) => {
      for (let y = 6; y <= 10; y += 1) {
        set(6, y, 'cliff');
        set(10, y, 'cliff');
      }
      for (let x = 6; x <= 10; x += 1) {
        set(x, 6, 'cliff');
        set(x, 10, 'cliff');
      }
    });

    const path = findPath(map, { x: 2.5, y: 2.5 }, { x: 8.5, y: 8.5 });
    expect(path).toEqual([]);
  });
});

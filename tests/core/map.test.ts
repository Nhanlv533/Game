import { describe, expect, it } from 'vitest';
import { generateMap } from '../../src/core/map';
import { MAP_CONFIG, MAP_GEN_CONFIG } from '../../src/data/config';

describe('GameMap & generateMap', () => {
  it('generates deterministic 64x64 maps from the same seed and differs across seeds', () => {
    const mapA = generateMap(20260101);
    const mapB = generateMap(20260101);
    const mapC = generateMap(99999999);

    expect(mapA.width).toBe(MAP_CONFIG.width);
    expect(mapA.height).toBe(MAP_CONFIG.height);
    expect(mapA.getAllTiles()).toEqual(mapB.getAllTiles());
    expect(mapA.getAllTiles()).not.toEqual(mapC.getAllTiles());
  });

  it('keeps both spawn zones clear and passable', () => {
    const map = generateMap(20260101);
    const r = MAP_GEN_CONFIG.spawnClearRadius;

    for (const spawn of map.spawns) {
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (dx * dx + dy * dy <= r * r) {
            const tx = spawn.tx + dx;
            const ty = spawn.ty + dy;
            if (map.inBounds(tx, ty)) {
              expect(map.isPassable(tx, ty)).toBe(true);
            }
          }
        }
      }
    }
  });

  it('produces point-symmetric balanced terrain across both halves of the map', () => {
    const map = generateMap(424242);

    for (let ty = 0; ty < map.height; ty += 1) {
      for (let tx = 0; tx < map.width; tx += 1) {
        const mirrorX = map.width - 1 - tx;
        const mirrorY = map.height - 1 - ty;
        expect(map.getTile(tx, ty)).toBe(map.getTile(mirrorX, mirrorY));
      }
    }
  });

  it('generates obstacles and always preserves a passable path between spawns', () => {
    const seeds = [1, 42, 1337, 20260101, 777777];

    for (const seed of seeds) {
      const map = generateMap(seed);
      const tiles = map.getAllTiles();
      expect(tiles.includes('forest')).toBe(true);
      expect(tiles.includes('water')).toBe(true);
      expect(tiles.includes('cliff')).toBe(true);

      // BFS connectivity between player 0 and player 1 spawns
      const visited = new Uint8Array(map.width * map.height);
      const queue: number[] = [];
      const start = map.spawns[0]!;
      const goal = map.spawns[1]!;
      const startIdx = start.ty * map.width + start.tx;
      const goalIdx = goal.ty * map.width + goal.tx;
      visited[startIdx] = 1;
      queue.push(startIdx);

      let reached = false;
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (curr === goalIdx) {
          reached = true;
          break;
        }
        const cx = curr % map.width;
        const cy = Math.floor(curr / map.width);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!map.isPassable(nx, ny)) continue;
          const nIdx = ny * map.width + nx;
          if (visited[nIdx] === 1) continue;
          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }

      expect(reached).toBe(true);
    }
  });

  it('handles out-of-bounds and non-integer queries safely', () => {
    const map = generateMap(10);

    expect(map.inBounds(0, 0)).toBe(true);
    expect(map.inBounds(63, 63)).toBe(true);
    expect(map.inBounds(-1, 0)).toBe(false);
    expect(map.inBounds(0, -1)).toBe(false);
    expect(map.inBounds(64, 0)).toBe(false);
    expect(map.inBounds(0, 64)).toBe(false);
    expect(map.inBounds(1.5, 2)).toBe(false);

    expect(map.getTile(-1, 0)).toBeNull();
    expect(map.getTile(64, 64)).toBeNull();
    expect(map.isPassable(-1, 0)).toBe(false);
  });
});

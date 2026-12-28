import { describe, expect, it } from 'vitest';
import { GameMap, type TerrainType } from '../../src/core/map';
import { GameWorld } from '../../src/core/world';
import type { UnitType } from '../../src/data/units';

const DT_SEC = 1 / 20;

function buildMap(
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
    42,
    [
      { tx: 4, ty: Math.floor(height / 2) },
      { tx: width - 5, ty: Math.floor(height / 2) },
    ],
    tiles
  );
}

function spawnMixedSquad(world: GameWorld, startX: number, startY: number): number[] {
  const types: UnitType[] = [
    'villager',
    'villager',
    'villager',
    'villager',
    'villager',
    'infantry',
    'infantry',
    'infantry',
    'infantry',
    'infantry',
    'infantry',
    'archer',
    'archer',
    'archer',
    'archer',
    'archer',
    'cavalry',
    'cavalry',
    'cavalry',
    'cavalry',
  ];

  const ids: number[] = [];
  for (let i = 0; i < types.length; i += 1) {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const u = world.spawnUnit(0, types[i]!, startX + col + 0.5, startY + row + 0.5);
    ids.push(u.id);
  }
  return ids;
}

function assertNoOverlapAndValidTerrain(world: GameWorld, tolerance = 0.025): void {
  const units = world.getUnits();
  for (let i = 0; i < units.length; i += 1) {
    const a = units[i]!;
    expect(Number.isFinite(a.x)).toBe(true);
    expect(Number.isFinite(a.y)).toBe(true);
    expect(a.x).toBeGreaterThan(0);
    expect(a.x).toBeLessThan(world.map.width);
    expect(a.y).toBeGreaterThan(0);
    expect(a.y).toBeLessThan(world.map.height);
    expect(world.map.isPassable(Math.floor(a.x), Math.floor(a.y))).toBe(true);

    for (let j = i + 1; j < units.length; j += 1) {
      const b = units[j]!;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      expect(dist).toBeGreaterThanOrEqual(a.radius + b.radius - tolerance);
    }
  }
}

describe('GameWorld unit movement, chokepoints, separation, and settling', () => {
  it('moves 20 units around an obstacle without sticking or overlapping', () => {
    const map = buildMap(36, 32, (set) => {
      // Wide central cliff/forest block forcing units to route around
      for (let y = 10; y <= 21; y += 1) {
        for (let x = 15; x <= 18; x += 1) {
          set(x, y, y % 2 === 0 ? 'cliff' : 'forest');
        }
      }
    });

    const world = new GameWorld(map, 100);
    const ids = spawnMixedSquad(world, 5, 14);
    expect(ids.length).toBe(20);

    world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: ids,
      target: { x: 26.5, y: 16.5 },
    });

    for (let tick = 0; tick < 800; tick += 1) {
      world.step(DT_SEC);
      // Periodically ensure units never walk into obstacle tiles during travel
      if (tick % 20 === 0) {
        for (const u of world.getUnits()) {
          expect(map.isPassable(Math.floor(u.x), Math.floor(u.y))).toBe(true);
        }
      }
    }

    for (const u of world.getUnits()) {
      expect(u.state).toBe('idle');
      expect(u.x).toBeGreaterThan(20);
      expect(Math.hypot(u.x - 26.5, u.y - 16.5)).toBeLessThan(5.5);
    }

    assertNoOverlapAndValidTerrain(world);
  });

  it('guides 20 units cleanly through a 1-tile-wide chokepoint without deadlocking', () => {
    const map = buildMap(36, 32, (set) => {
      // Solid vertical barrier spanning the entire height with ONLY a single 1-tile gap at (16, 16)
      for (let y = 0; y < 32; y += 1) {
        if (y !== 16) {
          set(16, y, 'cliff');
        }
      }
    });

    const world = new GameWorld(map, 200);
    const ids = spawnMixedSquad(world, 7, 14);
    expect(ids.length).toBe(20);

    world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: ids,
      target: { x: 25.5, y: 16.5 },
    });

    for (let tick = 0; tick < 1200; tick += 1) {
      world.step(DT_SEC);
    }

    // All 20 units must cross through the 1-tile gap to the right side and settle cleanly
    for (const u of world.getUnits()) {
      expect(u.x).toBeGreaterThan(17.5);
      expect(u.state).toBe('idle');
      expect(Math.hypot(u.x - 25.5, u.y - 16.5)).toBeLessThan(6.0);
    }

    assertNoOverlapAndValidTerrain(world);
  });

  it('stands completely still with zero jitter and zero endless pushing after arrival', () => {
    const map = buildMap(32, 32, () => {});
    const world = new GameWorld(map, 300);
    const ids = spawnMixedSquad(world, 4, 14);

    world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: ids,
      target: { x: 18.5, y: 16.5 },
    });

    for (let tick = 0; tick < 600; tick += 1) {
      world.step(DT_SEC);
    }

    for (const u of world.getUnits()) {
      expect(u.state).toBe('idle');
      expect(u.vx).toBe(0);
      expect(u.vy).toBe(0);
    }

    // Snapshot exact positions after arrival
    const snapshot = world.getUnits().map((u) => ({ id: u.id, x: u.x, y: u.y }));

    // Simulate 5 additional seconds (100 ticks) and confirm absolute stillness
    for (let tick = 0; tick < 100; tick += 1) {
      world.step(DT_SEC);
    }

    for (let i = 0; i < snapshot.length; i += 1) {
      const before = snapshot[i]!;
      const after = world.getUnit(before.id)!;
      expect(after.state).toBe('idle');
      expect(after.vx).toBe(0);
      expect(after.vy).toBe(0);
      expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1e-6);
    }

    assertNoOverlapAndValidTerrain(world);
  });

  it('handles continuous mid-walk re-commanding cleanly without errors or freezing', () => {
    const map = buildMap(40, 40, (set) => {
      for (let y = 14; y <= 24; y += 1) {
        set(20, y, 'water');
      }
    });

    const world = new GameWorld(map, 400);
    const ids = spawnMixedSquad(world, 6, 18);

    const waypoints = [
      { x: 15.5, y: 10.5 },
      { x: 25.5, y: 12.5 },
      { x: 20.5, y: 19.5 }, // intentionally impassable water tile
      { x: 10.5, y: 28.5 },
      { x: 30.5, y: 28.5 },
      { x: -5, y: 50 }, // intentionally out of bounds
      { x: 12.5, y: 12.5 },
      { x: 28.5, y: 20.5 },
    ];

    // Spam new move commands every 6 ticks (0.3s) while units are in motion
    for (let round = 0; round < 24; round += 1) {
      const wp = waypoints[round % waypoints.length]!;
      world.enqueueCommand({
        type: 'move',
        playerId: 0,
        unitIds: ids,
        target: wp,
      });
      for (let t = 0; t < 6; t += 1) {
        world.step(DT_SEC);
      }
    }

    // Issue final destination and verify all 20 units cleanly arrive and settle
    const finalTarget = { x: 29.5, y: 19.5 };
    world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: ids,
      target: finalTarget,
    });

    for (let tick = 0; tick < 900; tick += 1) {
      world.step(DT_SEC);
    }

    for (const u of world.getUnits()) {
      expect(u.state).toBe('idle');
      expect(Math.hypot(u.x - finalTarget.x, u.y - finalTarget.y)).toBeLessThan(6.0);
    }

    assertNoOverlapAndValidTerrain(world);
  });

  it('enforces stop command and player ownership on commands', () => {
    const map = buildMap(24, 24, () => {});
    const world = new GameWorld(map, 500);
    const ownUnit = world.spawnUnit(0, 'infantry', 5.5, 5.5);
    const enemyUnit = world.spawnUnit(1, 'infantry', 10.5, 10.5);

    // Player 0 tries to move both units -> only Player 0's unit should respond
    world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: [ownUnit.id, enemyUnit.id],
      target: { x: 15.5, y: 5.5 },
    });

    for (let tick = 0; tick < 10; tick += 1) {
      world.step(DT_SEC);
    }

    expect(ownUnit.state).toBe('moving');
    expect(ownUnit.x).toBeGreaterThan(5.8);
    expect(enemyUnit.state).toBe('idle');
    expect(enemyUnit.x).toBeCloseTo(10.5, 6);

    // Stop command halts ownUnit immediately
    world.enqueueCommand({
      type: 'stop',
      playerId: 0,
      unitIds: [ownUnit.id],
    });
    world.step(DT_SEC);

    const posAtStop = { x: ownUnit.x, y: ownUnit.y };
    expect(ownUnit.state).toBe('idle');
    expect(ownUnit.vx).toBe(0);
    expect(ownUnit.vy).toBe(0);

    for (let tick = 0; tick < 20; tick += 1) {
      world.step(DT_SEC);
    }
    expect(ownUnit.x).toBe(posAtStop.x);
    expect(ownUnit.y).toBe(posAtStop.y);
  });
});

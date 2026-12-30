import { describe, expect, it } from 'vitest';
import { GameWorld, generateMap } from '../../src/core';
import { AGE_2_CONFIG } from '../../src/data/ages';
import { BUILDING_STATS, type BuildingType } from '../../src/data/buildings';
import { computeUnitDamage, COUNTER_MULTIPLIER } from '../../src/data/combat';
import { UNIT_STATS, type UnitType } from '../../src/data/units';
import { BUILDING_SIGHT_RANGE, UNIT_SIGHT_RANGE } from '../../src/data/vision';

describe('Stage 8 — 200-Unit Simulation Benchmark, Sound Events & Balance Audit', () => {
  it('simulates 200 active units (100 vs 100) smoothly within real-time frame budget with zero NaN or OOB', () => {
    const map = generateMap(20260808, { mapSize: 'medium', playerCount: 2 });
    const world = new GameWorld(map, 20260808);
    const spawned = world.setup200UnitBenchmark();

    expect(spawned.length).toBe(200);
    expect(world.getUnits().length).toBe(200);

    const startVersion = world.fog.getVersion();
    const ticks = 160; // 8 full seconds of 200-unit marching & massive combat
    let totalSoundEvents = 0;

    const t0 = performance.now();
    for (let i = 0; i < ticks; i += 1) {
      world.step(0.05);
      const events = world.drainSoundEvents(0);
      totalSoundEvents += events.length;
    }
    const elapsedMs = performance.now() - t0;
    const avgTickMs = elapsedMs / ticks;

    // Average simulation tick for 200 active units must stay well below 20ms (50+ FPS budget)
    expect(avgTickMs).toBeLessThan(15);

    // Fog version must have advanced and combat sound events must have fired
    expect(world.fog.getVersion()).toBeGreaterThan(startVersion);
    expect(totalSoundEvents).toBeGreaterThan(0);

    // Every surviving unit must stay finite and strictly inside map bounds
    for (const u of world.getUnits()) {
      expect(Number.isFinite(u.x)).toBe(true);
      expect(Number.isFinite(u.y)).toBe(true);
      expect(u.x).toBeGreaterThanOrEqual(0);
      expect(u.x).toBeLessThanOrEqual(map.width);
      expect(u.y).toBeGreaterThanOrEqual(0);
      expect(u.y).toBeLessThanOrEqual(map.height);
    }
  }, 15_000);

  it('filters spatial combat sound events through Fog of War so unseen enemy battles do not leak audio', () => {
    const map = generateMap(909, { mapSize: 'small', playerCount: 2 });
    const world = new GameWorld(map, 909);
    world.setupInitialMatch();

    // Place a building for Player 1 in their Fog-hidden corner -> Player 0 must NOT hear Player 1's build/train cues
    const spawn1 = map.spawns[1]!;
    const p1Villagers = world.getUnits().filter((u) => u.playerId === 1 && u.type === 'villager');
    world.enqueueCommand({
      type: 'build',
      playerId: 1,
      unitIds: [p1Villagers[0]!.id],
      buildingType: 'house',
      tile: { tx: spawn1.tx - 4, ty: spawn1.ty + 2 },
    });
    world.step(0.05);

    const p0Sounds = world.drainSoundEvents(0);
    expect(p0Sounds.some((ev) => ev.kind === 'build_place')).toBe(false);
  });

  it('preserves full balance data integrity across units, buildings, counters, sight, and Age 2', () => {
    const unitTypes: UnitType[] = ['villager', 'infantry', 'archer', 'cavalry'];
    for (const ut of unitTypes) {
      expect(UNIT_STATS[ut].maxHp).toBeGreaterThan(0);
      expect(UNIT_STATS[ut].speed).toBeGreaterThan(0);
      expect(UNIT_STATS[ut].armor).toBeGreaterThanOrEqual(0);
      expect(UNIT_SIGHT_RANGE[ut]).toBeGreaterThanOrEqual(4);
    }

    const buildingTypes: BuildingType[] = [
      'town_center',
      'house',
      'storage',
      'farm',
      'barracks',
      'archery_range',
      'stable',
      'tower',
    ];
    for (const bt of buildingTypes) {
      expect(BUILDING_STATS[bt].maxHp).toBeGreaterThan(0);
      expect(BUILDING_SIGHT_RANGE[bt]).toBeGreaterThanOrEqual(4);
    }

    // Counter triangle x1.5 minus defender armor: infantry(8) > cavalry(arm 2)=10, cavalry(10) > archer(arm 0)=15, archer(6) > infantry(arm 1)=8
    expect(COUNTER_MULTIPLIER).toBe(1.5);
    expect(computeUnitDamage(8, 'infantry', 'cavalry')).toBe(10);
    expect(computeUnitDamage(10, 'cavalry', 'archer')).toBe(15);
    expect(computeUnitDamage(6, 'archer', 'infantry')).toBe(8);

    // Age 2 balance (500 Food, 0 Gold, 60s)
    expect(AGE_2_CONFIG.cost.food).toBe(500);
    expect(AGE_2_CONFIG.cost.gold ?? 0).toBe(0);
    expect(AGE_2_CONFIG.researchTimeSec).toBe(60);
  });
});

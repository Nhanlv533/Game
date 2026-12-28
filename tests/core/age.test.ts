import { describe, expect, it } from 'vitest';
import { GameMap, GameWorld } from '../../src/core';
import { AGE_2_CONFIG } from '../../src/data/ages';
import { SIMULATION_CONFIG } from '../../src/data/config';
import { UNIT_STATS } from '../../src/data/units';

const DT = 1 / SIMULATION_CONFIG.tickRate;

function createOpenWorld(size = 24): GameWorld {
  const tiles = Array.from({ length: size * size }, () => 'grass' as const);
  const map = new GameMap(
    size,
    size,
    3001,
    [
      { tx: 6, ty: 6 },
      { tx: size - 7, ty: size - 7 },
    ],
    tiles
  );
  return new GameWorld(map, 3001);
}

function stepSeconds(world: GameWorld, seconds: number): void {
  const ticks = Math.ceil(seconds * SIMULATION_CONFIG.tickRate);
  for (let i = 0; i < ticks; i += 1) {
    world.step(DT);
  }
}

describe('Stage 6: Age 2 Advancement, Queue Lock, 100% Cancel Refund & +10% Unit Bonus', () => {
  it('blocks Age 2 while TC has villagers in queue, blocks training while researching, and refunds 100% on cancel', () => {
    const world = createOpenWorld();
    const tc = world.addBuilding(0, 'town_center', 5, 5, true);
    world.setPlayerResources(0, { wood: 300, food: 700, gold: 300, stone: 100 });

    // Queue a villager first
    world.enqueueCommand({ type: 'train', playerId: 0, buildingId: tc.id, unitType: 'villager' });
    world.step(DT);
    expect(tc.trainQueue.length).toBe(1);

    // Attempting Age 2 while villager is queued must be blocked with age_queue_blocked
    world.enqueueCommand({ type: 'advanceAge', playerId: 0, buildingId: tc.id });
    world.step(DT);
    expect(tc.ageResearchActive).toBe(false);
    expect(world.drainNotifications(0).some((n) => n.code === 'age_queue_blocked')).toBe(true);

    // Cancel villager queue, then start Age 2
    world.enqueueCommand({ type: 'cancelTrain', playerId: 0, buildingId: tc.id, queueIndex: 0 });
    world.enqueueCommand({ type: 'advanceAge', playerId: 0, buildingId: tc.id });
    world.step(DT);
    expect(tc.ageResearchActive).toBe(true);

    const foodAfterStart = world.getPlayerResources(0).food;
    const goldAfterStart = world.getPlayerResources(0).gold;

    // Training villagers while researching Age 2 must be rejected
    world.enqueueCommand({ type: 'train', playerId: 0, buildingId: tc.id, unitType: 'villager' });
    world.step(DT);
    expect(tc.trainQueue.length).toBe(0);

    // Advance halfway (30s), then cancel -> must refund 100% of 500F + 200G
    stepSeconds(world, 30);
    expect(tc.ageResearchProgress).toBeGreaterThan(0.45);
    world.enqueueCommand({ type: 'cancelAdvanceAge', playerId: 0, buildingId: tc.id });
    world.step(DT);

    expect(tc.ageResearchActive).toBe(false);
    expect(tc.ageResearchProgress).toBe(0);
    expect(world.getPlayerResources(0).food).toBe(foodAfterStart + AGE_2_CONFIG.cost.food);
    expect(world.getPlayerResources(0).gold).toBe(goldAfterStart + AGE_2_CONFIG.cost.gold);
  });

  it('completes Age 2 in 60s, unlocks Age 2 buildings, notifies only advancing player, and grants +10% HP/ATK to existing and new units', () => {
    const world = createOpenWorld();
    const tc0 = world.addBuilding(0, 'town_center', 5, 5, true);
    world.addBuilding(1, 'town_center', 16, 16, true);
    world.setPlayerResources(0, { wood: 500, food: 600, gold: 300, stone: 200 });

    // Existing damaged infantry (50 / 70 HP, 8 ATK)
    const existingInf = world.spawnUnit(0, 'infantry', 4, 4);
    existingInf.hp = 50;

    // Enemy unit should NOT be buffed
    const enemyInf = world.spawnUnit(1, 'infantry', 15, 15);

    expect(world.canPlaceBuilding(0, 'archery_range', 10, 4).valid).toBe(false);
    expect(world.canPlaceBuilding(0, 'stable', 10, 4).valid).toBe(false);
    expect(world.canPlaceBuilding(0, 'farm', 10, 4).valid).toBe(false);

    world.enqueueCommand({ type: 'advanceAge', playerId: 0, buildingId: tc0.id });
    stepSeconds(world, AGE_2_CONFIG.researchTimeSec + 0.5);

    expect(world.getPlayerAge(0)).toBe(2);
    expect(world.getPlayerAge(1)).toBe(1);
    expect(tc0.ageResearchActive).toBe(false);

    // Notification goes ONLY to player 0
    expect(world.drainNotifications(0).some((n) => n.code === 'age_2_reached')).toBe(true);
    expect(world.drainNotifications(1).some((n) => n.code === 'age_2_reached')).toBe(false);

    // Existing infantry gained +10% maxHp (70 -> 77), +7 current HP (50 -> 57), +10% attack (8 -> 9)
    expect(existingInf.maxHp).toBe(Math.round(UNIT_STATS.infantry.maxHp * 1.1));
    expect(existingInf.hp).toBe(50 + (existingInf.maxHp - UNIT_STATS.infantry.maxHp));
    expect(existingInf.attack).toBe(Math.round(UNIT_STATS.infantry.attack * 1.1));

    // Enemy infantry unaffected
    expect(enemyInf.maxHp).toBe(UNIT_STATS.infantry.maxHp);
    expect(enemyInf.attack).toBe(UNIT_STATS.infantry.attack);

    // Newly spawned unit in Age 2 also gets +10% HP & ATK
    const newCav = world.spawnUnit(0, 'cavalry', 3, 8);
    expect(newCav.maxHp).toBe(Math.round(UNIT_STATS.cavalry.maxHp * 1.1));
    expect(newCav.hp).toBe(newCav.maxHp);
    expect(newCav.attack).toBe(Math.round(UNIT_STATS.cavalry.attack * 1.1));

    // Age 2 buildings now unlocked
    expect(world.canPlaceBuilding(0, 'archery_range', 10, 4).valid).toBe(true);
    expect(world.canPlaceBuilding(0, 'stable', 10, 4).valid).toBe(true);
    expect(world.canPlaceBuilding(0, 'farm', 10, 4).valid).toBe(true);
    expect(world.canPlaceBuilding(0, 'tower', 10, 4).valid).toBe(true);
    expect(world.canPlaceBuilding(0, 'town_center', 10, 4).valid).toBe(true);
  });
});

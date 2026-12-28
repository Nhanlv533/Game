import { describe, expect, it } from 'vitest';
import { GameMap, GameWorld } from '../../src/core';
import { BUILDING_CONFIG, BUILDING_STATS } from '../../src/data/buildings';
import { SIMULATION_CONFIG } from '../../src/data/config';
import { UNIT_STATS } from '../../src/data/units';

const DT = 1 / SIMULATION_CONFIG.tickRate;

function createOpenWorld(size = 32): GameWorld {
  const tiles = Array.from({ length: size * size }, () => 'grass' as const);
  const map = new GameMap(
    size,
    size,
    1001,
    [
      { tx: 6, ty: 6 },
      { tx: size - 7, ty: size - 7 },
    ],
    tiles
  );
  return new GameWorld(map, 1001);
}

function stepSeconds(world: GameWorld, seconds: number): void {
  const ticks = Math.ceil(seconds * SIMULATION_CONFIG.tickRate);
  for (let i = 0; i < ticks; i += 1) {
    world.step(DT);
  }
}

describe('Stage 4: Construction, Repair, Population Cap, Training Queue & Rally Points', () => {
  it('blocks overlapping buildings, farms, resources, terrain, out-of-bounds, and units; enforces Age 2 and resources', () => {
    const world = createOpenWorld(24);
    const tc = world.addBuilding(0, 'town_center', 5, 5, true);
    const v = world.spawnUnit(0, 'villager', 4.5, 4.5);
    world.addResourceNode('wood', 10, 10, 150);
    world.map.setTerrain(14, 14, 'water');
    world.map.setTerrain(16, 16, 'cliff');

    // Overlapping existing Town Center (5..7, 5..7)
    expect(world.canPlaceBuilding(0, 'house', 6, 6)).toEqual({
      valid: false,
      reason: 'placement_blocked',
    });

    // Overlapping resource node at (10, 10)
    expect(world.canPlaceBuilding(0, 'house', 9, 9)).toEqual({
      valid: false,
      reason: 'placement_blocked',
    });

    // Overlapping water or cliff
    expect(world.canPlaceBuilding(0, 'house', 13, 13)).toEqual({
      valid: false,
      reason: 'placement_blocked',
    });
    expect(world.canPlaceBuilding(0, 'house', 15, 15)).toEqual({
      valid: false,
      reason: 'placement_blocked',
    });

    // Out-of-bounds
    expect(world.canPlaceBuilding(0, 'house', 23, 23)).toEqual({
      valid: false,
      reason: 'placement_blocked',
    });

    // Unit standing inside footprint at (4, 4)
    expect(world.canPlaceBuilding(0, 'house', 4, 4)).toEqual({
      valid: false,
      reason: 'placement_blocked',
    });

    // Age 2 buildings locked in Age 1
    expect(world.canPlaceBuilding(0, 'farm', 12, 5)).toEqual({
      valid: false,
      reason: 'requires_age_2',
    });
    expect(world.canPlaceBuilding(0, 'town_center', 12, 5)).toEqual({
      valid: false,
      reason: 'requires_age_2',
    });
    expect(world.canPlaceBuilding(0, 'archery_range', 12, 5)).toEqual({
      valid: false,
      reason: 'requires_age_2',
    });

    // Walkable Farm still blocks overlapping buildings
    world.setPlayerAge(0, 2);
    world.addBuilding(0, 'farm', 12, 5, true);
    expect(world.map.isPassable(12, 5)).toBe(true);
    expect(world.canPlaceBuilding(0, 'house', 12, 5)).toEqual({
      valid: false,
      reason: 'placement_blocked',
    });

    // Insufficient resources notification via command
    world.setPlayerResources(0, { wood: 10, food: 0, gold: 0, stone: 0 });
    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [v.id],
      buildingType: 'house',
      tile: { tx: 18, ty: 5 },
    });
    world.step(DT);
    expect(world.drainNotifications(0).map((n) => n.code)).toContain('insufficient_resources');
    expect(world.getBuildingAtTile(18, 5)).toBeUndefined();
    expect(tc.isComplete).toBe(true);
  });

  it('constructs foundation from 1 HP, speeds up with multiple builders, and supports Shift-queued chaining', () => {
    const world = createOpenWorld(28);
    world.addBuilding(0, 'town_center', 4, 4, true);
    world.setPlayerResources(0, { wood: 200, food: 200, gold: 100, stone: 100 });

    const v1 = world.spawnUnit(0, 'villager', 7.5, 9.5);
    const v2 = world.spawnUnit(0, 'villager', 10.5, 9.5);

    // Place 1st house at (10, 10) with v1 only -> baseline time = 15s
    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [v1.id],
      buildingType: 'house',
      tile: { tx: 10, ty: 10 },
    });
    world.step(DT);

    const house1 = world.getBuildingAtTile(10, 10);
    expect(house1).toBeDefined();
    expect(house1!.isComplete).toBe(false);
    expect(house1!.hp).toBe(1);
    // Deducted 30 wood immediately
    expect(world.getPlayerResources(0).wood).toBe(170);
    // Incomplete house does NOT grant +4 pop yet
    const tcPop = BUILDING_STATS.town_center.populationBonus;
    expect(world.getPopulation(0).cap).toBe(tcPop);
    // Tiles blocked immediately
    expect(world.map.isPassable(10, 10)).toBe(false);

    // Queue a 2nd house at (13, 10) with Shift (queue: true) for v1 & v2
    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [v1.id, v2.id],
      buildingType: 'house',
      tile: { tx: 13, ty: 10 },
      queue: true,
    });
    world.step(DT);

    const house2 = world.getBuildingAtTile(13, 10);
    expect(house2).toBeDefined();
    // v1 stayed on house1 and queued house2; v2 immediately went to house2
    expect(v1.targetBuildingId).toBe(house1!.id);
    expect(v1.queuedBuildIds).toEqual([house2!.id]);
    expect(v2.targetBuildingId).toBe(house2!.id);

    // Run simulation: both houses should finish cleanly and pop cap becomes tcPop + 4 + 4
    stepSeconds(world, 25);
    expect(house1!.isComplete).toBe(true);
    expect(house1!.hp).toBe(BUILDING_STATS.house.maxHp);
    expect(house2!.isComplete).toBe(true);
    expect(world.getPopulation(0).cap).toBe(tcPop + BUILDING_STATS.house.populationBonus * 2);

    // Verify 2 builders build 1.5x faster than 1 builder on a fresh Barracks (30s / 1.5 = 20s)
    const v3 = world.spawnUnit(0, 'villager', 17.5, 10.5);
    const v4 = world.spawnUnit(0, 'villager', 17.5, 11.5);
    world.setPlayerResources(0, { wood: 300, food: 0, gold: 0, stone: 0 });

    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [v3.id, v4.id],
      buildingType: 'barracks',
      tile: { tx: 18, ty: 10 },
    });
    // Both start adjacent, so after 21s (well under 30s single-builder time) Barracks must be complete!
    stepSeconds(world, 21.5);
    const barracks = world.getBuildingAtTile(18, 10);
    expect(barracks).toBeDefined();
    expect(barracks!.isComplete).toBe(true);
  });

  it('auto-deposits cargo on Storage completion, accepts all 4 resources, and refunds partial wood on cancel', () => {
    const world = createOpenWorld(28);
    world.addBuilding(0, 'town_center', 2, 2, true);
    world.setPlayerResources(0, { wood: 250, food: 0, gold: 0, stone: 0 });

    // Villager already carrying 8 wood builds a Storage right next to them
    const v = world.spawnUnit(0, 'villager', 13.5, 14.5);
    v.carryType = 'wood';
    v.carryAmount = 8;

    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [v.id],
      buildingType: 'storage',
      tile: { tx: 14, ty: 14 },
    });
    stepSeconds(world, 22);

    const storage = world.getBuildingAtTile(14, 14);
    expect(storage?.isComplete).toBe(true);
    // 250 - 100 (storage cost) + 8 (auto-deposited cargo) = 158
    expect(world.getPlayerResources(0).wood).toBe(158);
    expect(v.carryAmount).toBe(0);

    // Storage accepts gold dropoff directly
    v.carryType = 'gold';
    v.carryAmount = 10;
    world.enqueueCommand({
      type: 'dropoff',
      playerId: 0,
      unitIds: [v.id],
      buildingId: storage!.id,
    });
    stepSeconds(world, 2);
    expect(world.getPlayerResources(0).gold).toBe(10);

    // Cancel foundation mid-construction -> proportional refund floor(cost * (1 - progress)) & tiles unblocked
    const woodBeforeBarracks = world.getPlayerResources(0).wood;
    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [v.id],
      buildingType: 'barracks',
      tile: { tx: 18, ty: 14 },
    });
    stepSeconds(world, 15); // ~50% of 30s build time (some walking time too)
    const partialBarracks = world.getBuildingAtTile(18, 14)!;
    expect(partialBarracks).toBeDefined();
    expect(partialBarracks.isComplete).toBe(false);
    const expectedRefund = Math.floor(
      BUILDING_STATS.barracks.cost.wood * (1 - partialBarracks.buildProgress)
    );

    world.enqueueCommand({
      type: 'cancelConstruction',
      playerId: 0,
      buildingId: partialBarracks.id,
    });
    world.step(DT);

    expect(world.getBuilding(partialBarracks.id)).toBeUndefined();
    expect(world.map.isPassable(18, 14)).toBe(true);
    expect(world.getPlayerResources(0).wood).toBe(
      woodBeforeBarracks - BUILDING_STATS.barracks.cost.wood + expectedRefund
    );
    expect(v.state).toBe('idle');
  });

  it('repairs damaged buildings proportionally at 50% cost and stops with notification if out of resources', () => {
    const world = createOpenWorld(24);
    const barracks = world.addBuilding(0, 'barracks', 10, 10, true);
    // Damage barracks to 50% HP (600 / 1200) -> 50% repair of 150W at 0.5x = 37.5W -> 37W charged
    barracks.hp = 600;
    world.setPlayerResources(0, { wood: 100, food: 0, gold: 0, stone: 0 });

    const v1 = world.spawnUnit(0, 'villager', 9.5, 10.5);
    const v2 = world.spawnUnit(0, 'villager', 9.5, 11.5);

    world.enqueueCommand({
      type: 'repair',
      playerId: 0,
      unitIds: [v1.id, v2.id],
      buildingId: barracks.id,
    });
    stepSeconds(world, 14);

    expect(barracks.hp).toBe(barracks.maxHp);
    expect(v1.state).toBe('idle');
    expect(v2.state).toBe('idle');
    // 100 - 37 = 63 wood remaining (within 1 wood of 37.5 exact proportional cost)
    const spentWood = 100 - world.getPlayerResources(0).wood;
    expect(spentWood).toBeGreaterThanOrEqual(37);
    expect(spentWood).toBeLessThanOrEqual(38);

    // Now test running out of wood mid-repair
    barracks.hp = 200;
    world.setPlayerResources(0, { wood: 5, food: 0, gold: 0, stone: 0 });
    world.enqueueCommand({
      type: 'repair',
      playerId: 0,
      unitIds: [v1.id],
      buildingId: barracks.id,
    });
    stepSeconds(world, 10);

    expect(world.getPlayerResources(0).wood).toBe(0);
    expect(barracks.hp).toBeLessThan(barracks.maxHp);
    expect(v1.state).toBe('idle');
    expect(world.drainNotifications(0).map((n) => n.code)).toContain('insufficient_resources');
  });

  it('supports Age 2 walkable Farm with max 1 worker, 250 food harvest, and clean removal on depletion', () => {
    const world = createOpenWorld(24);
    world.setPlayerAge(0, 2);
    world.addBuilding(0, 'town_center', 5, 5, true);
    world.setPlayerResources(0, { wood: 100, food: 0, gold: 0, stone: 0 });

    const v1 = world.spawnUnit(0, 'villager', 8.5, 6.5);
    const v2 = world.spawnUnit(0, 'villager', 8.5, 7.5);

    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [v1.id],
      buildingType: 'farm',
      tile: { tx: 9, ty: 5 },
    });
    stepSeconds(world, 15);

    const farm = world.getBuildingAtTile(9, 5);
    expect(farm).toBeDefined();
    expect(farm!.isComplete).toBe(true);
    expect(farm!.walkable).toBe(true);
    expect(world.map.isPassable(9, 5)).toBe(true);
    // Builder auto-assigned to farm
    expect(farm!.assignedFarmerId).toBe(v1.id);

    // Second villager trying to work the same occupied farm gets farm_occupied
    world.enqueueCommand({
      type: 'workFarm',
      playerId: 0,
      unitIds: [v2.id],
      buildingId: farm!.id,
    });
    world.step(DT);
    expect(world.drainNotifications(0).map((n) => n.code)).toContain('farm_occupied');

    // Run until all 250 food is harvested and returned to Town Center
    stepSeconds(world, 520);
    expect(world.getBuilding(farm!.id)).toBeUndefined();
    expect(world.getPlayerResources(0).food).toBe(BUILDING_CONFIG.farmFoodAmount);
    expect(v1.state).toBe('idle');
  });

  it('enforces max 10 training queue, 95% floored cancel refund, pop-cap pause & auto-resume, 50 hard cap, and rally points', () => {
    const world = createOpenWorld(32);
    const tc = world.addBuilding(0, 'town_center', 6, 6, true);
    const barracks = world.addBuilding(0, 'barracks', 12, 6, true);
    // Spawn 6 villagers against TC +8 cap (6/8) so 2 train -> 8/8 and 3rd pauses at 100%
    for (let i = 0; i < 6; i += 1) {
      world.spawnUnit(0, 'villager', 5.5, 6.5 + i * 0.6);
    }
    expect(world.getPopulation(0)).toEqual({ used: 6, cap: 8, maxCap: 50 });

    // Queue 10 villagers -> 11th rejected with queue_full
    world.setPlayerResources(0, { wood: 500, food: 1000, gold: 500, stone: 0 });
    for (let i = 0; i < 11; i += 1) {
      world.enqueueCommand({
        type: 'train',
        playerId: 0,
        buildingId: tc.id,
        unitType: 'villager',
      });
    }
    world.step(DT);
    expect(tc.trainQueue.length).toBe(BUILDING_CONFIG.maxQueueSize);
    expect(world.getPlayerResources(0).food).toBe(1000 - 10 * UNIT_STATS.villager.cost.food);
    expect(world.drainNotifications(0).map((n) => n.code)).toContain('queue_full');

    // Cancel 7 queued villagers -> each refunds floor(50 * 0.95) = 47 food
    const foodBeforeCancel = world.getPlayerResources(0).food;
    for (let i = 0; i < 7; i += 1) {
      world.enqueueCommand({
        type: 'cancelTrain',
        playerId: 0,
        buildingId: tc.id,
        queueIndex: 9 - i,
      });
    }
    world.step(DT);
    expect(tc.trainQueue.length).toBe(3);
    expect(world.getPlayerResources(0).food).toBe(foodBeforeCancel + 7 * 47);

    // Also test Infantry 95% floored refund (60F, 20G -> 57F, 19G)
    world.enqueueCommand({
      type: 'train',
      playerId: 0,
      buildingId: barracks.id,
      unitType: 'infantry',
    });
    world.step(DT);
    const fAfterTrainInf = world.getPlayerResources(0).food;
    const gAfterTrainInf = world.getPlayerResources(0).gold;
    world.enqueueCommand({
      type: 'cancelTrain',
      playerId: 0,
      buildingId: barracks.id,
      queueIndex: 0,
    });
    world.step(DT);
    expect(world.getPlayerResources(0).food).toBe(fAfterTrainInf + 57);
    expect(world.getPlayerResources(0).gold).toBe(gAfterTrainInf + 19);

    // Set Town Center rally point to a Wood resource node so newly trained villagers auto-gather!
    const woodNode = world.addResourceNode('wood', 10, 12, 150)!;
    world.enqueueCommand({
      type: 'setRallyPoint',
      playerId: 0,
      buildingId: tc.id,
      target: { x: woodNode.tx + 0.5, y: woodNode.ty + 0.5 },
      resourceId: woodNode.id,
    });

    // Advance 65s: 2 villagers spawn (6 -> 8/8), 3rd reaches 100% and pauses due to pop cap!
    stepSeconds(world, 65);
    expect(world.getPopulation(0).used).toBe(8);
    expect(tc.trainQueue.length).toBe(1);
    expect(tc.trainProgress).toBe(1);
    expect(tc.pausedByPopCap).toBe(true);
    expect(world.drainNotifications(0).map((n) => n.code)).toContain('population_capped');

    // Newly spawned villagers should be working/moving to the rallied wood node
    const ralliedVillagers = world
      .getUnits()
      .filter((u) => u.playerId === 0 && u.targetResourceId === woodNode.id);
    expect(ralliedVillagers.length).toBeGreaterThanOrEqual(2);

    // Complete a House (+4 pop -> 8/12): the paused 3rd villager immediately spawns on the next tick!
    world.addBuilding(0, 'house', 2, 2, true);
    world.step(DT);
    expect(world.getPopulation(0)).toEqual({ used: 9, cap: 12, maxCap: 50 });
    expect(tc.trainQueue.length).toBe(0);
    expect(tc.pausedByPopCap).toBe(false);

    // Barracks rally point to ground tile -> spawned Infantry moves there
    world.enqueueCommand({
      type: 'setRallyPoint',
      playerId: 0,
      buildingId: barracks.id,
      target: { x: 20.5, y: 12.5 },
    });
    world.enqueueCommand({
      type: 'train',
      playerId: 0,
      buildingId: barracks.id,
      unitType: 'infantry',
    });
    stepSeconds(world, 34);
    const infantry = world.getUnits().find((u) => u.type === 'infantry');
    expect(infantry).toBeDefined();
    expect(Math.hypot(infantry!.x - 20.5, infantry!.y - 12.5)).toBeLessThan(1.5);

    // Hard population cap strictly clamped at 50 even with 15 Houses (5 + 15*4 = 65 -> 50)
    for (let i = 0; i < 15; i += 1) {
      world.addBuilding(0, 'house', (i % 5) * 3, 20 + Math.floor(i / 5) * 3, true);
    }
    expect(world.getPopulation(0).cap).toBe(BUILDING_CONFIG.maxPopulation);
  });
});

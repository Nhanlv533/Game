import { describe, expect, it } from 'vitest';
import { GameMap, generateMap, type TerrainType } from '../../src/core/map';
import { findPath } from '../../src/core/pathfinding';
import { GameWorld } from '../../src/core/world';
import {
  RESOURCE_GATHER_CONFIG,
  RESOURCE_TYPES,
  STARTING_RESOURCES,
} from '../../src/data/resources';

const DT_SEC = 1 / 20;

function buildOpenMap(
  width: number,
  height: number,
  paint?: (set: (tx: number, ty: number, terrain: TerrainType) => void) => void
): GameMap {
  const tiles: TerrainType[] = Array.from({ length: width * height }, () => 'grass');
  if (paint) {
    paint((tx, ty, terrain) => {
      if (tx >= 0 && tx < width && ty >= 0 && ty < height) {
        tiles[ty * width + tx] = terrain;
      }
    });
  }
  return new GameMap(
    width,
    height,
    1234,
    [
      { tx: 6, ty: 6 },
      { tx: width - 7, ty: height - 7 },
    ],
    tiles
  );
}

function assertConservation(
  world: GameWorld,
  expectedGrandTotal: Record<'wood' | 'food' | 'gold' | 'stone', number>,
  expectZeroDiscarded = false
): void {
  const acc = world.getResourceAccounting();
  for (const type of RESOURCE_TYPES) {
    expect(acc.grandTotal[type]).toBe(expectedGrandTotal[type]);
    if (expectZeroDiscarded) {
      expect(acc.discarded[type]).toBe(0);
    }
  }
}

function assertNoUnitOverlap(world: GameWorld, tolerance = 0.03): void {
  const units = world.getUnits();
  for (let i = 0; i < units.length; i += 1) {
    const a = units[i]!;
    expect(world.map.isPassable(Math.floor(a.x), Math.floor(a.y))).toBe(true);
    for (let j = i + 1; j < units.length; j += 1) {
      const b = units[j]!;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      expect(dist).toBeGreaterThanOrEqual(a.radius + b.radius - tolerance);
    }
  }
}

describe('Stage 3 Economy: resources, gathering, dropoff, depletion, and conservation', () => {
  it('initializes symmetric Town Centers, starting resources, balanced nodes, and A* blocking', () => {
    const map = generateMap(20260101);
    const world = new GameWorld(map, 20260101);
    world.setupInitialMatch();

    // Both players start with 1 Town Center (3x3), standard starting villagers (5), and exact starting stockpiles
    expect(world.getBuildings().length).toBe(2);
    expect(world.getUnits().filter((u) => u.playerId === 0).length).toBe(
      RESOURCE_GATHER_CONFIG.standardStartingVillagers
    );
    expect(world.getUnits().filter((u) => u.playerId === 1).length).toBe(
      RESOURCE_GATHER_CONFIG.standardStartingVillagers
    );
    expect(world.getPlayerResources(0)).toEqual(STARTING_RESOURCES);
    expect(world.getPlayerResources(1)).toEqual(STARTING_RESOURCES);

    // Every resource node has a symmetric mirror twin with the exact same type & amount
    const counts = { wood: 0, food: 0, gold: 0, stone: 0 };
    for (const node of world.getResources()) {
      counts[node.type] += 1;
      const mx = map.width - 1 - node.tx;
      const my = map.height - 1 - node.ty;
      const twin = world.getResourceAtTile(mx, my);
      expect(twin).toBeDefined();
      expect(twin?.type).toBe(node.type);
      expect(twin?.initialAmount).toBe(node.initialAmount);
      expect(map.isPassable(node.tx, node.ty)).toBe(false);
    }

    expect(counts.wood).toBeGreaterThanOrEqual(16);
    expect(counts.food).toBeGreaterThanOrEqual(10);
    expect(counts.gold).toBeGreaterThanOrEqual(14);
    expect(counts.stone).toBeGreaterThanOrEqual(12);

    // Town Center footprint blocks A* pathfinding
    const tc0 = world.getBuildings()[0]!;
    for (let dy = 0; dy < tc0.height; dy += 1) {
      for (let dx = 0; dx < tc0.width; dx += 1) {
        expect(map.isPassable(tc0.tx + dx, tc0.ty + dy)).toBe(false);
      }
    }
    const routeAroundTc = findPath(
      map,
      { x: tc0.tx - 1.5, y: tc0.ty + 1.5 },
      { x: tc0.tx + tc0.width + 1.5, y: tc0.ty + 1.5 }
    );
    expect(routeAroundTc.length).toBeGreaterThan(1);
    for (const wp of routeAroundTc) {
      expect(map.isPassable(Math.floor(wp.x), Math.floor(wp.y))).toBe(true);
    }
  });

  it('loops villager gathering -> returning -> depositing -> repeating automatically', () => {
    const map = buildOpenMap(24, 24);
    const world = new GameWorld(map, 1);
    world.addBuilding(0, 'town_center', 5, 5);
    const goldNode = world.addResourceNode('gold', 11, 6, 600)!;
    const villager = world.spawnUnit(0, 'villager', 8.5, 6.5);

    const initialTotal = { ...world.getResourceAccounting().grandTotal };

    world.enqueueCommand({
      type: 'gather',
      playerId: 0,
      unitIds: [villager.id],
      resourceId: goldNode.id,
    });

    // Simulate 70 seconds (1400 ticks) -> enough for at least 2 full 10-gold round trips
    for (let tick = 0; tick < 1400; tick += 1) {
      world.step(DT_SEC);
      if (tick % 100 === 0) {
        assertConservation(world, initialTotal, true);
      }
    }

    expect(world.getPlayerResources(0).gold).toBeGreaterThanOrEqual(STARTING_RESOURCES.gold + 20);
    expect(goldNode.remaining).toBeLessThanOrEqual(580);
    assertConservation(world, initialTotal, true);
  });

  it('queues 8 villagers around 1 tightly bounded node cleanly without overlap or deadlock', () => {
    const map = buildOpenMap(24, 24, (set) => {
      // Surround gold node at (12, 10) on 7 of 8 neighbors, leaving only entrance (11, 10)
      set(11, 9, 'cliff');
      set(12, 9, 'cliff');
      set(13, 9, 'cliff');
      set(13, 10, 'cliff');
      set(13, 11, 'cliff');
      set(12, 11, 'cliff');
      set(11, 11, 'cliff');
    });

    const world = new GameWorld(map, 2);
    world.addBuilding(0, 'town_center', 5, 9);
    const goldNode = world.addResourceNode('gold', 12, 10, 600)!;

    const villagerIds: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const v = world.spawnUnit(0, 'villager', 9.5 - (i % 2), 8.5 + Math.floor(i / 2));
      villagerIds.push(v.id);
    }

    const initialTotal = { ...world.getResourceAccounting().grandTotal };

    world.enqueueCommand({
      type: 'gather',
      playerId: 0,
      unitIds: villagerIds,
      resourceId: goldNode.id,
    });

    let sawWaitingQueue = false;
    for (let tick = 0; tick < 1800; tick += 1) {
      world.step(DT_SEC);
      if (world.getUnits().some((u) => u.state === 'waiting_for_resource')) {
        sawWaitingQueue = true;
      }
      if (tick % 150 === 0) {
        assertNoUnitOverlap(world);
        assertConservation(world, initialTotal, true);
      }
    }

    expect(sawWaitingQueue).toBe(true);
    // Single entrance rotating villagers over 90s must deposit multiple trips without deadlocking
    expect(world.getPlayerResources(0).gold).toBeGreaterThanOrEqual(STARTING_RESOURCES.gold + 40);
    assertNoUnitOverlap(world);
    assertConservation(world, initialTotal, true);
  });

  it('makes depleted tile passable, returns partial cargo first, then auto-finds nearest same-type node', () => {
    const map = buildOpenMap(24, 24);
    const world = new GameWorld(map, 3);
    world.addBuilding(0, 'town_center', 4, 10);
    // Node 1 has 24 food: 2 full trips of 10 + 1 partial trip of 4 that depletes it
    const berry1 = world.addResourceNode('food', 9, 11, 24)!;
    const berry2 = world.addResourceNode('food', 13, 11, 150)!;
    const villager = world.spawnUnit(0, 'villager', 7.5, 11.5);

    const initialTotal = { ...world.getResourceAccounting().grandTotal };
    expect(map.isPassable(berry1.tx, berry1.ty)).toBe(false);

    world.enqueueCommand({
      type: 'gather',
      playerId: 0,
      unitIds: [villager.id],
      resourceId: berry1.id,
    });

    let returnedPartialAfterDepletion = false;
    let depletedTick = -1;

    for (let tick = 0; tick < 2000; tick += 1) {
      world.step(DT_SEC);

      if (depletedTick === -1 && !world.getResource(berry1.id)) {
        depletedTick = tick;
        // Tile must immediately become passable and A* can walk right through it!
        expect(map.isPassable(berry1.tx, berry1.ty)).toBe(true);
        const pathThrough = findPath(map, { x: 8.5, y: 11.5 }, { x: 10.5, y: 11.5 });
        expect(pathThrough.length).toBeGreaterThan(0);

        // Villager had 4 food when node depleted -> must return partial load to TC first
        expect(villager.state).toBe('returning_resource');
        expect(villager.carryAmount).toBe(4);
        returnedPartialAfterDepletion = true;
      }

      if (tick % 100 === 0) {
        assertConservation(world, initialTotal, true);
      }
    }

    expect(depletedTick).toBeGreaterThan(0);
    expect(returnedPartialAfterDepletion).toBe(true);
    // After depositing the 24 food from berry1, villager must have automatically moved to berry2 and harvested more!
    expect(berry2.remaining).toBeLessThan(150);
    expect(world.getPlayerResources(0).food).toBeGreaterThanOrEqual(STARTING_RESOURCES.food + 34);
    assertConservation(world, initialTotal, true);
  });

  it('handles mid-gather interruptions: move/stop keeps cargo, manual dropoff goes idle, type switch discards only on first harvest', () => {
    const map = buildOpenMap(28, 28);
    const world = new GameWorld(map, 4);
    const tc = world.addBuilding(0, 'town_center', 5, 10);
    const tree1 = world.addResourceNode('wood', 10, 11, 100)!;
    const tree2 = world.addResourceNode('wood', 12, 11, 100)!;
    const gold = world.addResourceNode('gold', 18, 11, 600)!;
    const villager = world.spawnUnit(0, 'villager', 9.5, 11.5);

    const initialTotal = { ...world.getResourceAccounting().grandTotal };

    // 1. Harvest some wood (until carrying 4 wood)
    world.enqueueCommand({
      type: 'gather',
      playerId: 0,
      unitIds: [villager.id],
      resourceId: tree1.id,
    });
    for (let t = 0; t < 400 && villager.carryAmount < 4; t += 1) {
      world.step(DT_SEC);
    }
    expect(villager.carryType).toBe('wood');
    expect(villager.carryAmount).toBe(4);

    // 2. Interrupt with move -> cargo MUST be preserved
    world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: [villager.id],
      target: { x: 9.5, y: 14.5 },
    });
    for (let t = 0; t < 40; t += 1) world.step(DT_SEC);
    expect(villager.carryType).toBe('wood');
    expect(villager.carryAmount).toBe(4);

    // 3. Interrupt with stop -> cargo STILL preserved
    world.enqueueCommand({ type: 'stop', playerId: 0, unitIds: [villager.id] });
    world.step(DT_SEC);
    expect(villager.state).toBe('idle');
    expect(villager.carryAmount).toBe(4);

    // 4. Switch to SAME resource type (tree2) -> keeps 4 wood and gathers more!
    world.enqueueCommand({
      type: 'gather',
      playerId: 0,
      unitIds: [villager.id],
      resourceId: tree2.id,
    });
    for (let t = 0; t < 300 && villager.carryAmount < 6; t += 1) {
      world.step(DT_SEC);
    }
    expect(villager.carryType).toBe('wood');
    expect(villager.carryAmount).toBe(6);

    // 5. Manual right-click on TC (dropoff) -> deposits 6 wood and goes IDLE (does not auto-resume)
    world.enqueueCommand({
      type: 'dropoff',
      playerId: 0,
      unitIds: [villager.id],
      buildingId: tc.id,
    });
    for (let t = 0; t < 300; t += 1) world.step(DT_SEC);
    expect(world.getPlayerResources(0).wood).toBe(STARTING_RESOURCES.wood + 6);
    expect(villager.carryAmount).toBe(0);
    expect(villager.state).toBe('idle');
    assertConservation(world, initialTotal, true);

    // 6. Gather 5 wood again, then order to DIFFERENT resource type (gold)
    world.enqueueCommand({
      type: 'gather',
      playerId: 0,
      unitIds: [villager.id],
      resourceId: tree1.id,
    });
    for (let t = 0; t < 400 && villager.carryAmount < 5; t += 1) {
      world.step(DT_SEC);
    }
    expect(villager.carryType).toBe('wood');
    expect(villager.carryAmount).toBe(5);

    // Order villager to gold (far away): while walking, old wood MUST NOT be discarded yet!
    world.enqueueCommand({
      type: 'gather',
      playerId: 0,
      unitIds: [villager.id],
      resourceId: gold.id,
    });
    for (let t = 0; t < 15; t += 1) world.step(DT_SEC);
    expect(villager.state).toBe('moving_to_resource');
    expect(villager.carryType).toBe('wood');
    expect(villager.carryAmount).toBe(5);
    expect(world.getDiscardedResources().wood).toBe(0);

    // Once villager reaches gold and starts harvesting, 5 wood is discarded and gold is harvested
    for (let t = 0; t < 500; t += 1) world.step(DT_SEC);
    expect(world.getDiscardedResources().wood).toBe(5);
    expect(villager.carryType).toBe('gold');
    expect(villager.carryAmount).toBeGreaterThan(0);
    // Conservation holds with exact 0 error including discarded column!
    assertConservation(world, initialTotal, false);
  });

  it('runs a long 3,600-tick multi-villager simulation across all 4 resources with zero stuck villagers and exact conservation', () => {
    const map = generateMap(20260101);
    const world = new GameWorld(map, 20260101);
    world.setupInitialMatch({ player0Villagers: 12, player1Villagers: 3 });

    const initialTotal = { ...world.getResourceAccounting().grandTotal };
    const p0Villagers = world.getUnits().filter((u) => u.playerId === 0);
    expect(p0Villagers.length).toBe(12);

    const tc0 = world.getBuildings().find((b) => b.playerId === 0)!;
    const tcCenter = { x: tc0.tx + 1.5, y: tc0.ty + 1.5 };

    // Assign 3 villagers to each of the 4 resource types (nearest reachable cluster to TC0)
    const types = ['wood', 'food', 'gold', 'stone'] as const;
    for (let tIdx = 0; tIdx < types.length; tIdx += 1) {
      const resType = types[tIdx]!;
      const nearestNode = world
        .getResources()
        .filter((r) => r.type === resType)
        .sort(
          (a, b) =>
            Math.hypot(a.tx + 0.5 - tcCenter.x, a.ty + 0.5 - tcCenter.y) -
            Math.hypot(b.tx + 0.5 - tcCenter.x, b.ty + 0.5 - tcCenter.y)
        )[0]!;

      const squad = p0Villagers.slice(tIdx * 3, tIdx * 3 + 3).map((u) => u.id);
      world.enqueueCommand({
        type: 'gather',
        playerId: 0,
        unitIds: squad,
        resourceId: nearestNode.id,
      });
    }

    const initialNodeCount = world.getResources().length;
    const prevResources = { ...world.getPlayerResources(0) };

    // Run 3,600 ticks (3 full minutes of game time at 20 ticks/sec)
    for (let tick = 1; tick <= 3600; tick += 1) {
      world.step(DT_SEC);

      if (tick % 200 === 0) {
        assertConservation(world, initialTotal, true);
        assertNoUnitOverlap(world);
      }
    }

    const finalRes = world.getPlayerResources(0);
    // All 4 resource stockpiles must have grown significantly
    expect(finalRes.wood).toBeGreaterThan(prevResources.wood + 80);
    expect(finalRes.food).toBeGreaterThan(prevResources.food + 100);
    expect(finalRes.gold).toBeGreaterThan(prevResources.gold + 80);
    expect(finalRes.stone).toBeGreaterThan(prevResources.stone + 60);

    // At least one node (e.g. 100-wood tree or 150-food berry bush) should have fully depleted and unlocked its tile
    expect(world.getResources().length).toBeLessThan(initialNodeCount);

    // No villager should be stuck walking indefinitely; every villager is actively working or cleanly idle
    for (const v of p0Villagers) {
      expect(v.noProgressTicks).toBeLessThan(180);
    }

    assertConservation(world, initialTotal, true);
    assertNoUnitOverlap(world);
  });

  it('tracks all 8 persistent villagerRole outfits/tools across jobs and preserves the last role when idle or moving', () => {
    const map = buildOpenMap(28, 28, (set) => {
      set(18, 12, 'water');
    });
    const world = new GameWorld(map, 42);
    world.addBuilding(0, 'town_center', 5, 10, true);
    const tree = world.addResourceNode('wood', 10, 10, 100, 'tree')!;
    const gold = world.addResourceNode('gold', 12, 10, 600, 'gold')!;
    const stone = world.addResourceNode('stone', 14, 10, 500, 'stone')!;
    const berry = world.addResourceNode('food', 16, 10, 150, 'berry')!;
    const fish = world.addResourceNode('food', 18, 12, 220, 'fish')!;
    const animal = world.spawnWildlife('chicken', 11.5, 15.5);
    const farm = world.addBuilding(0, 'farm', 10, 18, true);
    const villager = world.spawnUnit(0, 'villager', 9.5, 11.5);

    // Newly spawned villager starts with empty hands ('none')
    expect(villager.villagerRole).toBe('none');

    // Wood -> lumberjack
    world.enqueueCommand({ type: 'gather', playerId: 0, unitIds: [villager.id], resourceId: tree.id });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('lumberjack');

    // Move & Stop -> keeps last role ('lumberjack') AoE-style
    world.enqueueCommand({ type: 'move', playerId: 0, unitIds: [villager.id], target: { x: 9.5, y: 12.5 } });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('lumberjack');
    world.enqueueCommand({ type: 'stop', playerId: 0, unitIds: [villager.id] });
    world.step(DT_SEC);
    expect(villager.state).toBe('idle');
    expect(villager.villagerRole).toBe('lumberjack');

    // Gold & Stone -> miner
    world.enqueueCommand({ type: 'gather', playerId: 0, unitIds: [villager.id], resourceId: gold.id });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('miner');
    world.enqueueCommand({ type: 'gather', playerId: 0, unitIds: [villager.id], resourceId: stone.id });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('miner');

    // Berry -> forager
    world.enqueueCommand({ type: 'gather', playerId: 0, unitIds: [villager.id], resourceId: berry.id });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('forager');

    // Fish -> fisher
    world.enqueueCommand({ type: 'gather', playerId: 0, unitIds: [villager.id], resourceId: fish.id });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('fisher');

    // Hunt -> hunter
    world.enqueueCommand({ type: 'hunt', playerId: 0, unitIds: [villager.id], wildlifeId: animal.id });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('hunter');

    // Build -> builder
    world.enqueueCommand({
      type: 'build',
      playerId: 0,
      unitIds: [villager.id],
      buildingType: 'house',
      tile: { tx: 10, ty: 14 },
    });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('builder');

    // Farm -> farmer (persists after stopping too)
    world.enqueueCommand({ type: 'workFarm', playerId: 0, unitIds: [villager.id], buildingId: farm.id });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('farmer');
    world.enqueueCommand({ type: 'stop', playerId: 0, unitIds: [villager.id] });
    world.step(DT_SEC);
    expect(villager.villagerRole).toBe('farmer');
  });
});

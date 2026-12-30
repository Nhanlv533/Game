import { describe, expect, it } from 'vitest';
import {
  FOG_EXPLORED,
  FOG_UNEXPLORED,
  FOG_VISIBLE,
  GameMap,
  GameWorld,
  generateMap,
} from '../../src/core';
import { createDefaultMatchConfig, createPresetMatchConfig } from '../../src/data/match';
import { VISION_CONFIG } from '../../src/data/vision';

describe('Stage 7 — Fog of War, shared vision, ghosts, alerts & idle villagers', () => {
  it('starts in standard fog: own base is visible while enemy base & units are completely hidden', () => {
    const config = createDefaultMatchConfig(101);
    const map = generateMap(config.seed, { mapSize: 'small', playerCount: 2 });
    const world = new GameWorld(map, config.seed);
    world.setupInitialMatch({ matchConfig: { ...config, mapSize: 'small', fogMode: 'standard' } });

    const spawn0 = map.spawns[0]!;
    const spawn1 = map.spawns[1]!;

    expect(world.getFogMode()).toBe('standard');
    expect(world.getFogState(0, spawn0.tx, spawn0.ty)).toBe(FOG_VISIBLE);
    expect(world.getFogState(0, spawn1.tx, spawn1.ty)).toBe(FOG_UNEXPLORED);
    expect(world.isTileExploredBy(0, spawn1.tx, spawn1.ty)).toBe(false);

    const enemyTc = world.getBuildings().find((b) => b.playerId === 1 && b.type === 'town_center');
    expect(enemyTc).toBeDefined();
    expect(world.isBuildingVisibleTo(0, enemyTc!)).toBe(false);

    const enemyUnits = world.getUnits().filter((u) => u.playerId === 1);
    expect(enemyUnits.length).toBeGreaterThan(0);
    for (const enemy of enemyUnits) {
      expect(world.isUnitVisibleTo(0, enemy)).toBe(false);
    }

    // Own units & TC are always visible
    const ownUnits = world.getUnits().filter((u) => u.playerId === 0);
    for (const u of ownUnits) {
      expect(world.isUnitVisibleTo(0, u)).toBe(true);
    }
  });

  it('transitions tiles unexplored -> visible -> explored when a scout moves through and leaves', () => {
    const map = generateMap(202, { mapSize: 'small', playerCount: 2 });
    const world = new GameWorld(map, 202);
    world.setupInitialMatch();

    const targetX = Math.floor(map.width / 2);
    const targetY = Math.floor(map.height / 2);
    expect(world.getFogState(0, targetX, targetY)).toBe(FOG_UNEXPLORED);

    const scout = world.spawnUnit(0, 'cavalry', targetX + 0.5, targetY + 0.5);
    world.recomputeFog();
    expect(world.getFogState(0, targetX, targetY)).toBe(FOG_VISIBLE);

    // Move scout far back home and recompute -> mid-map becomes EXPLORED (not UNEXPLORED)
    const spawn0 = map.spawns[0]!;
    scout.x = spawn0.tx + 0.5;
    scout.y = spawn0.ty + 0.5;
    world.recomputeFog();

    expect(world.getFogState(0, targetX, targetY)).toBe(FOG_EXPLORED);
    expect(world.isTileExploredBy(0, targetX, targetY)).toBe(true);
    expect(world.isTileVisibleTo(0, targetX, targetY)).toBe(false);
  });

  it('remembers enemy building ghosts in Explored fog and clears them once re-scouted after destruction', () => {
    const map = generateMap(303, { mapSize: 'small', playerCount: 2 });
    const world = new GameWorld(map, 303);
    world.setupInitialMatch();

    const enemyTc = world.getBuildings().find((b) => b.playerId === 1 && b.type === 'town_center')!;
    expect(world.isBuildingVisibleTo(0, enemyTc)).toBe(false);
    expect(world.getHiddenBuildingGhosts(0).length).toBe(0);

    // Scout visits enemy TC
    const scout = world.spawnUnit(0, 'cavalry', enemyTc.tx + 1.5, enemyTc.ty + 1.5);
    world.recomputeFog();
    expect(world.isBuildingVisibleTo(0, enemyTc)).toBe(true);
    // While live-visible, building is NOT returned as a hidden ghost
    expect(world.getHiddenBuildingGhosts(0).some((g) => g.id === enemyTc.id)).toBe(false);

    // Scout retreats -> enemy TC becomes a hidden ghost in Explored fog
    const spawn0 = map.spawns[0]!;
    scout.x = spawn0.tx + 0.5;
    scout.y = spawn0.ty + 0.5;
    world.recomputeFog();
    expect(world.isBuildingVisibleTo(0, enemyTc)).toBe(false);
    const ghosts = world.getHiddenBuildingGhosts(0);
    expect(ghosts.some((g) => g.id === enemyTc.id && g.type === 'town_center')).toBe(true);

    // Place & scout an enemy foundation, then enemy cancels it while hidden -> ghost stays until re-scouted
    const enemyHouse = world.addBuilding(1, 'house', enemyTc.tx - 4, enemyTc.ty, false);
    scout.x = enemyHouse.tx + 1;
    scout.y = enemyHouse.ty + 1;
    world.recomputeFog();
    expect(world.isBuildingVisibleTo(0, enemyHouse)).toBe(true);

    // Move scout away so foundation becomes a remembered ghost
    scout.x = spawn0.tx + 0.5;
    scout.y = spawn0.ty + 0.5;
    world.recomputeFog();
    expect(world.getHiddenBuildingGhosts(0).some((g) => g.id === enemyHouse.id)).toBe(true);

    // Enemy cancels foundation while unseen
    world.enqueueCommand({ type: 'cancelConstruction', playerId: 1, buildingId: enemyHouse.id });
    world.step(0.05);
    expect(world.getBuilding(enemyHouse.id)).toBeUndefined();
    // Ghost remains remembered because area is still un-scouted!
    expect(world.getHiddenBuildingGhosts(0).some((g) => g.id === enemyHouse.id)).toBe(true);

    // Re-scout the footprint -> ghost disappears!
    scout.x = enemyHouse.tx + 1;
    scout.y = enemyHouse.ty + 1;
    world.recomputeFog();
    expect(world.getHiddenBuildingGhosts(0).some((g) => g.id === enemyHouse.id)).toBe(false);
  });

  it('shares vision between allies in 2v2 while keeping enemies hidden', () => {
    const config = createPresetMatchConfig('2v2', 'normal', 'small', 404, 'standard');
    const map = generateMap(config.seed, { mapSize: 'small', playerCount: 4 });
    const world = new GameWorld(map, config.seed);
    world.setupInitialMatch({ matchConfig: config });

    // Player 0 and Player 1 are Team 1; Player 2 and Player 3 are Team 2
    expect(world.areAllies(0, 1)).toBe(true);
    expect(world.areEnemies(0, 2)).toBe(true);

    const allySpawn = map.spawns[1]!;
    const enemySpawn = map.spawns[2]!;

    expect(world.getFogState(0, allySpawn.tx, allySpawn.ty)).toBe(FOG_VISIBLE);
    expect(world.getFogState(0, enemySpawn.tx, enemySpawn.ty)).toBe(FOG_UNEXPLORED);
  });

  it('supports explored and revealed fog modes fairly', () => {
    const config = createDefaultMatchConfig(505);
    const map = generateMap(config.seed, { mapSize: 'small', playerCount: 2 });
    const spawn1 = map.spawns[1]!;

    // Explored mode: terrain/resources pre-explored, enemy units/buildings still hidden
    const exploredWorld = new GameWorld(map, config.seed);
    exploredWorld.setupInitialMatch({
      matchConfig: { ...config, mapSize: 'small', fogMode: 'explored' },
    });
    expect(exploredWorld.getFogState(0, spawn1.tx, spawn1.ty)).toBe(FOG_EXPLORED);
    const enemyTcExplored = exploredWorld
      .getBuildings()
      .find((b) => b.playerId === 1 && b.type === 'town_center')!;
    expect(exploredWorld.isBuildingVisibleTo(0, enemyTcExplored)).toBe(false);

    // Revealed mode: entire map visible to both human and AI
    const revealedWorld = new GameWorld(map, config.seed);
    revealedWorld.setupInitialMatch({
      matchConfig: { ...config, mapSize: 'small', fogMode: 'revealed' },
    });
    expect(revealedWorld.getFogState(0, spawn1.tx, spawn1.ty)).toBe(FOG_VISIBLE);
    const enemyTcRevealed = revealedWorld
      .getBuildings()
      .find((b) => b.playerId === 1 && b.type === 'town_center')!;
    expect(revealedWorld.isBuildingVisibleTo(0, enemyTcRevealed)).toBe(true);
  });

  it('temporarily reveals an off-sight attacker and emits a combat alert ping that expires', () => {
    const tiles = Array.from({ length: 32 * 32 }, () => 'grass' as const);
    const map = new GameMap(
      32,
      32,
      606,
      [
        { tx: 4, ty: 4 },
        { tx: 27, ty: 27 },
      ],
      tiles
    );
    const world = new GameWorld(map, 606);
    world.addBuilding(0, 'town_center', 2, 2, true);
    world.addBuilding(1, 'town_center', 25, 25, true);

    // Incomplete house foundation has sight 4 (visible up to tx = 15 + 1 + 4 = 20).
    // Enemy archer (range 5) stands at x = 21.3 (tx = 21, outside sight 4, distance 4.3 <= 5 to building edge).
    const foundation = world.addBuilding(0, 'house', 15, 15, false);
    foundation.hp = 200;
    const sniper = world.spawnUnit(1, 'archer', 21.3, 16.0);
    world.recomputeFog();
    expect(world.isUnitVisibleTo(0, sniper)).toBe(false);

    // Order enemy archer to attack foundation
    world.enqueueCommand({
      type: 'attack',
      playerId: 1,
      unitIds: [sniper.id],
      targetBuildingId: foundation.id,
    });

    // Step until the arrow lands and damages the foundation
    let sawReveal = false;
    let sawAlert = false;
    for (let i = 0; i < 60; i += 1) {
      world.step(0.05);
      if (world.isUnitVisibleTo(0, sniper)) {
        sawReveal = true;
      }
      if (world.getCombatAlerts(0).length > 0) {
        sawAlert = true;
      }
      if (sawReveal && sawAlert) break;
    }

    expect(sawReveal).toBe(true);
    expect(sawAlert).toBe(true);

    // Retreat & stop sniper, then step past reveal & alert expiration
    sniper.state = 'idle';
    sniper.targetBuildingId = null;
    sniper.x = 28;
    sniper.y = 28;
    const expireSteps = Math.ceil(
      (Math.max(VISION_CONFIG.attackerRevealSec, VISION_CONFIG.combatAlertDurationSec) + 0.5) / 0.05
    );
    for (let i = 0; i < expireSteps; i += 1) {
      world.step(0.05);
    }
    expect(world.isUnitVisibleTo(0, sniper)).toBe(false);
    expect(world.getCombatAlerts(0).length).toBe(0);
  });

  it('reveals the full map when the match ends', () => {
    const map = generateMap(707, { mapSize: 'small', playerCount: 2 });
    const world = new GameWorld(map, 707);
    world.setupInitialMatch();

    const spawn1 = map.spawns[1]!;
    expect(world.getFogState(0, spawn1.tx, spawn1.ty)).toBe(FOG_UNEXPLORED);

    world.enqueueCommand({ type: 'surrender', playerId: 0 });
    world.step(0.05);

    expect(world.getMatchOutcome().status).toBe('ended');
    expect(world.getFogState(0, spawn1.tx, spawn1.ty)).toBe(FOG_VISIBLE);
  });

  it('tracks idle villagers accurately and excludes moving/working villagers', () => {
    const map = generateMap(808, { mapSize: 'small', playerCount: 2 });
    const world = new GameWorld(map, 808);
    world.setupInitialMatch();

    const initialIdle = world.getIdleVillagers(0);
    expect(initialIdle.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < initialIdle.length; i += 1) {
      expect(initialIdle[i]!.id).toBeGreaterThan(initialIdle[i - 1]!.id);
    }

    const first = initialIdle[0]!;
    world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: [first.id],
      target: { x: first.x + 4, y: first.y + 4 },
    });
    world.step(0.05);

    const afterMoveIdle = world.getIdleVillagers(0);
    expect(afterMoveIdle.length).toBe(initialIdle.length - 1);
    expect(afterMoveIdle.some((u) => u.id === first.id)).toBe(false);
  });
});

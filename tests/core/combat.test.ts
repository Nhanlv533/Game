import { describe, expect, it } from 'vitest';
import { GameMap, GameWorld } from '../../src/core';
import {
  COMBAT_CONFIG,
  COUNTER_MULTIPLIER,
  TOWER_COMBAT_STATS,
  computeUnitDamage,
  getCounterMultiplier,
} from '../../src/data/combat';
import { SIMULATION_CONFIG } from '../../src/data/config';
import { UNIT_STATS } from '../../src/data/units';

const DT = 1 / SIMULATION_CONFIG.tickRate;

function createOpenWorld(size = 32): GameWorld {
  const tiles = Array.from({ length: size * size }, () => 'grass' as const);
  const map = new GameMap(
    size,
    size,
    2025,
    [
      { tx: 6, ty: 6 },
      { tx: size - 7, ty: size - 7 },
    ],
    tiles
  );
  return new GameWorld(map, 2025);
}

function stepSeconds(world: GameWorld, seconds: number): void {
  const ticks = Math.ceil(seconds * SIMULATION_CONFIG.tickRate);
  for (let i = 0; i < ticks; i += 1) {
    world.step(DT);
  }
}

describe('Stage 5: Combat, Counter Triangle, Projectiles, Watchtowers & Victory/Defeat', () => {
  it('applies exact 1.5x counter triangle (infantry > cavalry > archer > infantry) in formulas and live combat', () => {
    expect(getCounterMultiplier('infantry', 'cavalry')).toBe(COUNTER_MULTIPLIER);
    expect(getCounterMultiplier('cavalry', 'archer')).toBe(COUNTER_MULTIPLIER);
    expect(getCounterMultiplier('archer', 'infantry')).toBe(COUNTER_MULTIPLIER);

    // Reverse / non-counter matchups are 1.0x
    expect(getCounterMultiplier('cavalry', 'infantry')).toBe(1);
    expect(getCounterMultiplier('archer', 'cavalry')).toBe(1);
    expect(getCounterMultiplier('infantry', 'archer')).toBe(1);
    expect(getCounterMultiplier('infantry', 'infantry')).toBe(1);
    expect(getCounterMultiplier('villager', 'cavalry')).toBe(1);

    expect(computeUnitDamage(UNIT_STATS.infantry.attack, 'infantry', 'cavalry')).toBe(
      UNIT_STATS.infantry.attack * 1.5 - UNIT_STATS.cavalry.armor
    );
    expect(computeUnitDamage(UNIT_STATS.cavalry.attack, 'cavalry', 'archer')).toBe(
      UNIT_STATS.cavalry.attack * 1.5 - UNIT_STATS.archer.armor
    );
    expect(computeUnitDamage(UNIT_STATS.archer.attack, 'archer', 'infantry')).toBe(
      UNIT_STATS.archer.attack * 1.5 - UNIT_STATS.infantry.armor
    );

    // Live hit check: Infantry hits Cavalry for 10 damage (8 * 1.5 - 2 armor = 10 -> 110 -> 100)
    const world1 = createOpenWorld(20);
    const inf = world1.spawnUnit(0, 'infantry', 10, 10);
    const cav = world1.spawnUnit(1, 'cavalry', 10.9, 10);
    world1.enqueueCommand({ type: 'attack', playerId: 0, unitIds: [inf.id], targetUnitId: cav.id });
    world1.step(DT);
    expect(cav.hp).toBe(
      UNIT_STATS.cavalry.maxHp - computeUnitDamage(UNIT_STATS.infantry.attack, 'infantry', 'cavalry')
    );

    // Live hit check: Cavalry hits Archer for 15 damage (10 * 1.5 - 0 armor = 15 -> 40 -> 25)
    const world2 = createOpenWorld(20);
    const cav2 = world2.spawnUnit(0, 'cavalry', 10, 10);
    const arc2 = world2.spawnUnit(1, 'archer', 10.9, 10);
    world2.enqueueCommand({ type: 'attack', playerId: 0, unitIds: [cav2.id], targetUnitId: arc2.id });
    world2.step(DT);
    expect(arc2.hp).toBe(
      UNIT_STATS.archer.maxHp - computeUnitDamage(UNIT_STATS.cavalry.attack, 'cavalry', 'archer')
    );

    // Live arrow hit check: Archer fires straight arrow at Infantry -> 8 damage (6 * 1.5 - 1 armor = 8 -> 70 -> 62)
    const world3 = createOpenWorld(24);
    const arc3 = world3.spawnUnit(0, 'archer', 8, 10);
    const inf3 = world3.spawnUnit(1, 'infantry', 12, 10);
    world3.enqueueCommand({ type: 'attack', playerId: 0, unitIds: [arc3.id], targetUnitId: inf3.id });
    world3.step(DT); // Fires arrow
    expect(world3.getProjectiles().length).toBe(1);
    stepSeconds(world3, 0.5);
    expect(inf3.hp).toBe(
      UNIT_STATS.infantry.maxHp - computeUnitDamage(UNIT_STATS.archer.attack, 'archer', 'infantry')
    );
  });

  it('reduces incoming unit and tower damage by defender armor with a minimum of 1 damage', () => {
    // Villager (3 ATK) vs Cavalry (2 ARM) -> 1 damage; explicit high armor clamps to 1
    expect(computeUnitDamage(UNIT_STATS.villager.attack, 'villager', 'cavalry')).toBe(1);
    expect(computeUnitDamage(1, 'villager', 'cavalry', 99)).toBe(1);

    // Watchtower (10 ATK) arrow vs Cavalry (2 ARM) -> 8 damage on single arrow hit
    const world = createOpenWorld(24);
    world.addBuilding(0, 'tower', 8, 8, true); // center (9, 9)
    const cav = world.spawnUnit(1, 'cavalry', 12, 9);
    // Let tower fire 1 arrow (interval is 1.5s, arrow reaches dist 3 in ~0.32s)
    stepSeconds(world, 0.6);
    expect(cav.hp).toBe(
      UNIT_STATS.cavalry.maxHp - Math.max(1, TOWER_COMBAT_STATS.attack - UNIT_STATS.cavalry.armor)
    );
  });

  it('uses physical straight-line projectiles that fast cavalry can dodge and never damage allies', () => {
    // 1. Dodging: Archer at (6, 10) fires at Cavalry at (10.8, 10); Cavalry sprints north perpendicularly
    const world = createOpenWorld(24);
    const archer = world.spawnUnit(0, 'archer', 6, 10);
    const cav = world.spawnUnit(1, 'cavalry', 10.8, 10);

    world.enqueueCommand({ type: 'attack', playerId: 0, unitIds: [archer.id], targetUnitId: cav.id });
    world.enqueueCommand({ type: 'move', playerId: 1, unitIds: [cav.id], target: { x: 10.8, y: 4 } });

    // Tick 1: archer fires arrow aimed at (10.8, 10); cavalry starts moving north
    world.step(DT);
    expect(world.getProjectiles().length).toBe(1);

    // Stop archer immediately so only that first arrow flies
    world.enqueueCommand({ type: 'stop', playerId: 0, unitIds: [archer.id] });

    // Wait for arrow to finish flight (~(4.8 + 1.5)/8.5 = 0.74s)
    stepSeconds(world, 1.0);
    expect(world.getProjectiles().length).toBe(0);
    expect(cav.hp).toBe(UNIT_STATS.cavalry.maxHp);

    // 2. No friendly fire: allied villager stands directly on line between Archer and Enemy
    const worldFF = createOpenWorld(24);
    const arcFF = worldFF.spawnUnit(0, 'archer', 6, 10);
    const ally = worldFF.spawnUnit(0, 'villager', 8, 10);
    const enemy = worldFF.spawnUnit(1, 'villager', 10, 10);

    worldFF.enqueueCommand({ type: 'attack', playerId: 0, unitIds: [arcFF.id], targetUnitId: enemy.id });
    worldFF.step(DT);
    worldFF.enqueueCommand({ type: 'stop', playerId: 0, unitIds: [arcFF.id] });

    stepSeconds(worldFF, 0.8);
    // Ally in the line of fire must take 0 damage, enemy behind ally must be hit
    expect(ally.hp).toBe(UNIT_STATS.villager.maxHp);
    expect(enemy.hp).toBe(UNIT_STATS.villager.maxHp - UNIT_STATS.archer.attack);
  });

  it('auto-aggros idle combat units within aggroRange while Villagers remain passive unless ordered', () => {
    const world = createOpenWorld(28);

    // Villager vs nearby enemy villager (2 tiles apart) — neither should auto-aggro
    const v0 = world.spawnUnit(0, 'villager', 6, 6);
    const v1 = world.spawnUnit(1, 'villager', 8, 6);

    // Combat unit vs enemy within aggroRange (5 tiles apart) — should auto-aggro
    const inf0 = world.spawnUnit(0, 'infantry', 18, 10);
    const eTarget = world.spawnUnit(1, 'villager', 23, 10);

    // Distant infantry vs distant enemy (> aggroRange) — should stay idle
    const farInf = world.spawnUnit(0, 'infantry', 6, 22);
    const farEnemy = world.spawnUnit(1, 'villager', 6 + COMBAT_CONFIG.aggroRange + 4, 22);

    // Walking 4 tiles at 1.1 tiles/s (~3.6s) + 5 strikes at 1.2s (~4.8s) = ~8.5s
    stepSeconds(world, 12);

    // Both idle villagers remained completely passive
    expect(v0.hp).toBe(UNIT_STATS.villager.maxHp);
    expect(v1.hp).toBe(UNIT_STATS.villager.maxHp);
    expect(v0.state).toBe('idle');
    expect(v1.state).toBe('idle');

    // Combat unit auto-aggroed and killed the nearby enemy
    expect(world.getUnit(eTarget.id)).toBeUndefined();
    expect(inf0.hp).toBe(UNIT_STATS.infantry.maxHp);

    // Far combat unit stayed idle
    expect(farInf.state).toBe('idle');
    expect(farEnemy.hp).toBe(UNIT_STATS.villager.maxHp);

    // Explicitly ordering Villager to attack DOES deal damage
    world.enqueueCommand({ type: 'attack', playerId: 0, unitIds: [v0.id], targetUnitId: v1.id });
    stepSeconds(world, 2.5);
    expect(v1.hp).toBeLessThan(UNIT_STATS.villager.maxHp);
  });

  it('supports Attack-Move: marches, stops to eliminate enemy in path, then reaches destination', () => {
    const world = createOpenWorld(30);
    const inf = world.spawnUnit(0, 'infantry', 4, 15);
    const blocker = world.spawnUnit(1, 'villager', 12, 15);

    world.enqueueCommand({
      type: 'attackMove',
      playerId: 0,
      unitIds: [inf.id],
      target: { x: 22, y: 15 },
    });

    stepSeconds(world, 30);

    // Enemy blocking the path was eliminated
    expect(world.getUnit(blocker.id)).toBeUndefined();
    // Infantry resumed and reached near (22, 15) and settled to idle
    expect(Math.hypot(inf.x - 22, inf.y - 15)).toBeLessThan(1.5);
    expect(inf.state).toBe('idle');
  });

  it('fires arrows automatically from completed Watchtowers within range 6 and ignores unfinished/out-of-range targets', () => {
    const world = createOpenWorld(28);
    // Completed tower at (8, 8) -> center at (9, 9)
    world.addBuilding(0, 'tower', 8, 8, true);
    // Unfinished tower at (8, 20) -> center at (9, 21)
    world.addBuilding(0, 'tower', 8, 20, false);

    // Enemy within range 6 of completed tower: (13, 9) -> dist 4.0 from center (9,9)
    const nearEnemy = world.spawnUnit(1, 'villager', 13, 9);
    // Enemy out of range of completed tower: (18, 9) -> dist 9.0 > 6
    const farEnemy = world.spawnUnit(1, 'villager', 18, 9);
    // Enemy close to unfinished tower: (12, 21) -> dist 3.0
    const unfinishedNearEnemy = world.spawnUnit(1, 'villager', 12, 21);

    // Advance enough for 4 shots (4 * 10 dmg = 40 HP villager)
    stepSeconds(world, TOWER_COMBAT_STATS.attackIntervalSec * 5);

    expect(world.getUnit(nearEnemy.id)).toBeUndefined();
    expect(farEnemy.hp).toBe(UNIT_STATS.villager.maxHp);
    expect(unfinishedNearEnemy.hp).toBe(UNIT_STATS.villager.maxHp);
  });

  it('triggers Victory when last completed enemy Town Center is destroyed (ignoring unfinished foundations) and handles Defeat/Surrender', () => {
    // 1. Victory with 2 completed TCs + 1 unfinished TC foundation
    const world = createOpenWorld(32);
    world.addBuilding(0, 'town_center', 4, 4, true);
    const enemyTc1 = world.addBuilding(1, 'town_center', 14, 14, true);
    const enemyTc2 = world.addBuilding(1, 'town_center', 22, 22, true);
    const enemyUnfinishedTc = world.addBuilding(1, 'town_center', 22, 6, false);

    // Give attackers right next to enemyTc1 and enemyTc2
    const squad: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const u = world.spawnUnit(0, 'cavalry', 13.2, 14 + i * 0.5);
      squad.push(u.id);
    }

    // Weaken enemyTc1 so it falls quickly
    enemyTc1.hp = 50;
    world.enqueueCommand({
      type: 'attack',
      playerId: 0,
      unitIds: squad,
      targetBuildingId: enemyTc1.id,
    });
    stepSeconds(world, 3);

    expect(world.getBuilding(enemyTc1.id)).toBeUndefined();
    // Still playing because enemyTc2 is completed
    expect(world.getMatchOutcome()).toMatchObject({ status: 'playing', winner: null, reason: null });

    // Now weaken and destroy enemyTc2 (even though enemyUnfinishedTc still existed before collapse!)
    enemyTc2.hp = 40;
    const killer = world.spawnUnit(0, 'cavalry', 21.4, 23);
    world.enqueueCommand({
      type: 'attack',
      playerId: 0,
      unitIds: [killer.id],
      targetBuildingId: enemyTc2.id,
    });
    stepSeconds(world, 8);

    expect(world.getBuilding(enemyTc2.id)).toBeUndefined();
    expect(world.isPlayerEliminated(1)).toBe(true);
    expect(world.getBuilding(enemyUnfinishedTc.id)).toBeUndefined();
    expect(world.getMatchOutcome()).toMatchObject({
      status: 'ended',
      winner: 0,
      reason: 'town_center_destroyed',
    });

    // Simulation freezes after match ends
    const endTick = world.getTick();
    stepSeconds(world, 2);
    expect(world.getTick()).toBe(endTick);

    // 2. Defeat when Player 0's last completed Town Center falls
    const worldDefeat = createOpenWorld(24);
    const myTc = worldDefeat.addBuilding(0, 'town_center', 6, 6, true);
    worldDefeat.addBuilding(1, 'town_center', 16, 16, true);
    myTc.hp = 20;
    const raider = worldDefeat.spawnUnit(1, 'cavalry', 5.4, 7);
    worldDefeat.enqueueCommand({
      type: 'attack',
      playerId: 1,
      unitIds: [raider.id],
      targetBuildingId: myTc.id,
    });
    stepSeconds(worldDefeat, 5);
    expect(worldDefeat.getMatchOutcome()).toMatchObject({
      status: 'ended',
      winner: 1,
      reason: 'town_center_destroyed',
    });

    // 3. Surrender command triggers Defeat immediately
    const worldSurrender = createOpenWorld(20);
    worldSurrender.addBuilding(0, 'town_center', 4, 4, true);
    worldSurrender.addBuilding(1, 'town_center', 14, 14, true);
    worldSurrender.enqueueCommand({ type: 'surrender', playerId: 0 });
    worldSurrender.step(DT);
    expect(worldSurrender.getMatchOutcome()).toMatchObject({
      status: 'ended',
      winner: 1,
      reason: 'surrender',
    });
  });
});

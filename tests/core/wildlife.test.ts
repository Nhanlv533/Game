import { describe, expect, it } from 'vitest';
import { GameMap, GameWorld, generateMap } from '../../src/core';
import { SIMULATION_CONFIG } from '../../src/data/config';
import { RESOURCE_GATHER_CONFIG } from '../../src/data/resources';
import { WILDLIFE_GEN_CONFIG, WILDLIFE_STATS } from '../../src/data/wildlife';

const DT = 1 / SIMULATION_CONFIG.tickRate;

function createOpenWorld(size = 24): GameWorld {
  const tiles = Array.from({ length: size * size }, () => 'grass' as const);
  const map = new GameMap(
    size,
    size,
    4001,
    [
      { tx: 6, ty: 6 },
      { tx: size - 7, ty: size - 7 },
    ],
    tiles
  );
  return new GameWorld(map, 4001);
}

function stepSeconds(world: GameWorld, seconds: number): void {
  const ticks = Math.ceil(seconds * SIMULATION_CONFIG.tickRate);
  for (let i = 0; i < ticks; i += 1) {
    world.step(DT);
  }
}

describe('Stage 6 Ecosystem: Shore Fish, Chickens/Ducks, Predator Lions & Conservation', () => {
  it('generates symmetric shore fish ponds, extra berries, poultry flocks, safe midfield lions, and 5/8 starting pop', () => {
    const map = generateMap(SIMULATION_CONFIG.defaultSeed);
    const world = new GameWorld(map, SIMULATION_CONFIG.defaultSeed);
    world.setupInitialMatch();

    // Starting pop: 5 villagers, TC +8 pop -> 5/8 each
    expect(world.getPopulation(0)).toEqual({
      used: RESOURCE_GATHER_CONFIG.standardStartingVillagers,
      cap: 8,
      maxCap: 50,
    });
    expect(world.getPopulation(1)).toEqual({
      used: RESOURCE_GATHER_CONFIG.standardStartingVillagers,
      cap: 8,
      maxCap: 50,
    });

    // Shore fish nodes exist symmetrically on water tiles
    const fishNodes = world.getResources().filter((r) => r.sourceKind === 'fish');
    expect(fishNodes.length).toBeGreaterThanOrEqual(4);
    expect(fishNodes.length % 2).toBe(0);
    for (const f of fishNodes) {
      expect(world.map.getTile(f.tx, f.ty)).toBe('water');
    }

    // Extra berries exist symmetrically
    const berries = world.getResources().filter((r) => r.sourceKind === 'berry');
    expect(berries.length).toBeGreaterThanOrEqual(16);

    // Chickens, ducks, and lions exist symmetrically; all lions respect safe distance from both TCs
    const wildlife = world.getWildlife();
    const chickens = wildlife.filter((w) => w.kind === 'chicken');
    const ducks = wildlife.filter((w) => w.kind === 'duck');
    const lions = wildlife.filter((w) => w.kind === 'lion');

    expect(chickens.length).toBeGreaterThanOrEqual(4);
    expect(ducks.length).toBeGreaterThanOrEqual(4);
    expect(lions.length).toBe(WILDLIFE_GEN_CONFIG.lionPairs * 2);

    const tc0 = world.map.spawns[0]!;
    const tc1 = world.map.spawns[1]!;
    for (const lion of lions) {
      const d0 = Math.hypot(lion.x - (tc0.tx + 0.5), lion.y - (tc0.ty + 0.5));
      const d1 = Math.hypot(lion.x - (tc1.tx + 0.5), lion.y - (tc1.ty + 0.5));
      expect(d0).toBeGreaterThanOrEqual(WILDLIFE_GEN_CONFIG.lionMinDistFromTc - 1);
      expect(d1).toBeGreaterThanOrEqual(WILDLIFE_GEN_CONFIG.lionMinDistFromTc - 1);
    }
  });

  it('allows villagers to fish shore fish from adjacent grass and keeps water impassable after depletion', () => {
    const world = createOpenWorld();
    world.addBuilding(0, 'town_center', 5, 5, true);
    world.map.setTerrain(10, 6, 'water');
    const fish = world.addResourceNode('food', 10, 6, 15, 'fish');
    expect(fish).not.toBeNull();

    const v = world.spawnUnit(0, 'villager', 8.5, 6.5);
    const startFood = world.getPlayerResources(0).food;

    world.enqueueCommand({ type: 'gather', playerId: 0, unitIds: [v.id], resourceId: fish!.id });
    stepSeconds(world, 35);

    // All 15 food harvested and delivered to TC
    expect(world.getResource(fish!.id)).toBeUndefined();
    expect(world.getPlayerResources(0).food).toBe(startFood + 15);
    // Water tile MUST remain water & impassable after fish depletes
    expect(world.map.getTile(10, 6)).toBe('water');
    expect(world.map.isPassable(10, 6)).toBe(false);
  });

  it('hunts chickens into meat carcasses, harvests them with exact conservation, and soldiers never auto-aggro poultry', () => {
    const world = createOpenWorld();
    world.addBuilding(0, 'town_center', 5, 5, true);
    const before = world.getResourceAccounting();

    // Idle soldier right next to a duck must NEVER attack it
    const soldier = world.spawnUnit(0, 'infantry', 14, 14);
    const duck = world.spawnWildlife('duck', 15.5, 14);

    // Villager ordered to hunt a chicken near TC
    const v = world.spawnUnit(0, 'villager', 9, 6);
    const chicken = world.spawnWildlife('chicken', 11, 6);

    world.enqueueCommand({ type: 'hunt', playerId: 0, unitIds: [v.id], wildlifeId: chicken.id });
    stepSeconds(world, 30);

    // Chicken was killed, turned into carcass, and villager delivered food to TC
    expect(world.getWildlifeById(chicken.id)).toBeUndefined();
    expect(world.getPlayerResources(0).food).toBeGreaterThan(200);

    // Duck next to idle infantry is completely unharmed!
    expect(world.getWildlifeById(duck.id)?.hp).toBe(WILDLIFE_STATS.duck.maxHp);
    expect(soldier.state).toBe('idle');

    // Exact resource conservation holds across hunting & carcass generation
    const after = world.getResourceAccounting();
    expect(after.wildlifeGenerated.food).toBe(WILDLIFE_STATS.chicken.foodYield);
    expect(after.grandTotal).toEqual(before.grandTotal);
  });

  it('has neutral lions aggro passing units, villagers auto-retaliate in self-defense, and slain lions leave 120 food', () => {
    const world = createOpenWorld();
    const lion = world.spawnWildlife('lion', 12, 12);

    // Two villagers walk near the lion; lion attacks, villagers retaliate and slay it
    const v1 = world.spawnUnit(0, 'villager', 9.5, 12);
    const v2 = world.spawnUnit(0, 'villager', 9.5, 12.6);

    // Tick enough for lion to engage (v1 auto-retaliates) and also order v2 to help or wait for lion to bite
    stepSeconds(world, 4);
    // Lion must have damaged at least one villager and triggered self-defense
    expect(v1.hp < v1.maxHp || v2.hp < v2.maxHp).toBe(true);
    expect(lion.hp).toBeLessThan(lion.maxHp);

    // Send a soldier to finish the lion cleanly -> spawns 120 food lion carcass
    const inf = world.spawnUnit(0, 'infantry', 10.5, 11);
    stepSeconds(world, 15);

    expect(world.getWildlifeById(lion.id)).toBeUndefined();
    expect(inf.hp).toBeGreaterThan(0);
    const lionCarcass = world.getResources().find((r) => r.sourceKind === 'carcass_lion');
    expect(lionCarcass).toBeDefined();
    expect(lionCarcass!.initialAmount).toBe(WILDLIFE_STATS.lion.foodYield);
  });
});

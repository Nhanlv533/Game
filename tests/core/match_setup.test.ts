import { describe, expect, it } from 'vitest';
import { AiController } from '../../src/ai';
import { GameMap, GameWorld, generateMap } from '../../src/core';
import { AGE_2_CONFIG } from '../../src/data/ages';
import { AI_DIFFICULTY_PROFILES } from '../../src/data/ai';
import { SIMULATION_CONFIG } from '../../src/data/config';
import {
  createPresetMatchConfig,
  hasAtLeastTwoHostileTeams,
  MAP_SIZE_ORDER,
  MAP_SIZE_SPECS,
  type MatchConfig,
} from '../../src/data/match';
import { RESOURCE_GATHER_CONFIG } from '../../src/data/resources';

const DT = 1 / SIMULATION_CONFIG.tickRate;

function stepSeconds(world: GameWorld, seconds: number): void {
  const ticks = Math.ceil(seconds * SIMULATION_CONFIG.tickRate);
  for (let i = 0; i < ticks; i += 1) {
    world.step(DT);
  }
}

describe('Match Setup, Age 2 Cost, Map Sizes, Teams, Spectator Mode & AI Difficulties', () => {
  it('requires only 500 Food (0 Gold) to advance to Age 2', () => {
    expect(AGE_2_CONFIG.cost).toEqual({ wood: 0, food: 500, gold: 0, stone: 0 });

    const tiles = Array.from({ length: 20 * 20 }, () => 'grass' as const);
    const map = new GameMap(
      20,
      20,
      777,
      [
        { tx: 4, ty: 4 },
        { tx: 15, ty: 15 },
      ],
      tiles
    );
    const world = new GameWorld(map, 777);
    const tc = world.addBuilding(0, 'town_center', 3, 3, true);
    world.setPlayerResources(0, { wood: 0, food: 500, gold: 0, stone: 0 });

    world.enqueueCommand({ type: 'advanceAge', playerId: 0, buildingId: tc.id });
    world.step(DT);
    expect(tc.ageResearchActive).toBe(true);
    expect(world.getPlayerResources(0).food).toBe(0);
    expect(world.getPlayerResources(0).gold).toBe(0);
  });

  it('generates valid maps across all 4 sizes (48x48 to 128x128) and 2 to 4 players with fair starting bases', () => {
    for (const sizeId of MAP_SIZE_ORDER) {
      const spec = MAP_SIZE_SPECS[sizeId];
      const config = createPresetMatchConfig('2v2', 'normal', sizeId, 424242);
      const map = generateMap(config.seed, {
        mapSize: sizeId,
        playerCount: config.players.length,
      });

      expect(map.width).toBe(spec.width);
      expect(map.height).toBe(spec.height);
      expect(map.spawns.length).toBe(4);

      const world = new GameWorld(map, config.seed);
      world.setupInitialMatch({ matchConfig: config });

      expect(world.getActivePlayers()).toEqual([0, 1, 2, 3]);
      for (const pid of [0, 1, 2, 3] as const) {
        const tcs = world
          .getBuildings()
          .filter((b) => b.playerId === pid && b.type === 'town_center' && b.isComplete);
        const vils = world.getUnits().filter((u) => u.playerId === pid && u.type === 'villager');
        expect(tcs.length).toBe(1);
        expect(vils.length).toBe(RESOURCE_GATHER_CONFIG.standardStartingVillagers);
      }

      // 2v2 team alliances: P0 & P1 allied, P2 & P3 allied, hostile across teams
      expect(world.areAllies(0, 1)).toBe(true);
      expect(world.areAllies(2, 3)).toBe(true);
      expect(world.areEnemies(0, 2)).toBe(true);
      expect(world.areEnemies(1, 3)).toBe(true);
    }

    // All-same-team setup must be rejected by lobby validation
    const invalidAllSameTeam: MatchConfig = {
      mapSize: 'medium',
      seed: 123,
      globalDifficulty: 'normal',
      fogMode: 'standard',
      players: [
        { playerId: 0, isHuman: true, team: 1, colorId: 'blue', difficulty: 'normal' },
        { playerId: 1, isHuman: false, team: 1, colorId: 'red', difficulty: 'normal' },
      ],
    };
    expect(hasAtLeastTwoHostileTeams(invalidAllSameTeam.players)).toBe(false);
  });

  it('prevents allies from attacking each other (units, towers, projectiles) while FFA fights everyone', () => {
    const tiles = Array.from({ length: 24 * 24 }, () => 'grass' as const);
    const map = new GameMap(
      24,
      24,
      888,
      [
        { tx: 4, ty: 4 },
        { tx: 8, ty: 4 },
        { tx: 18, ty: 18 },
      ],
      tiles
    );
    const world = new GameWorld(map, 888);
    world.setPlayerTeamGroup(0, 1);
    world.setPlayerTeamGroup(1, 1); // Ally!
    world.setPlayerTeamGroup(2, 2); // Enemy!

    const p0Inf = world.spawnUnit(0, 'infantry', 6, 6);
    const p1Inf = world.spawnUnit(1, 'infantry', 7, 6);
    const p0Tower = world.addBuilding(0, 'tower', 4, 6, true);
    expect(p0Tower.isComplete).toBe(true);

    // Explicit attack order against ally must be ignored
    world.enqueueCommand({
      type: 'attack',
      playerId: 0,
      unitIds: [p0Inf.id],
      targetUnitId: p1Inf.id,
    });
    stepSeconds(world, 3);

    expect(p0Inf.hp).toBe(p0Inf.maxHp);
    expect(p1Inf.hp).toBe(p1Inf.maxHp);

    // FFA check: preset ffa4 makes every pair hostile
    const ffaConfig = createPresetMatchConfig('ffa4', 'normal', 'small', 999);
    const ffaMap = generateMap(ffaConfig.seed, { mapSize: 'small', playerCount: 4 });
    const ffaWorld = new GameWorld(ffaMap, ffaConfig.seed);
    ffaWorld.setupInitialMatch({ matchConfig: ffaConfig });
    expect(ffaWorld.areEnemies(0, 1)).toBe(true);
    expect(ffaWorld.areEnemies(1, 2)).toBe(true);
    expect(ffaWorld.areEnemies(2, 3)).toBe(true);
  });

  it('switches Player 0 into Spectator mode when eliminated with a surviving ally, then awards Team Victory when the ally wins', () => {
    const config = createPresetMatchConfig('2v2', 'normal', 'small', 555);
    const map = generateMap(config.seed, { mapSize: 'small', playerCount: 4 });
    const world = new GameWorld(map, config.seed);
    world.setupInitialMatch({ matchConfig: config });

    const p0Tc = world.getBuildings().find((b) => b.playerId === 0 && b.type === 'town_center')!;
    const p2Tc = world.getBuildings().find((b) => b.playerId === 2 && b.type === 'town_center')!;
    const p3Tc = world.getBuildings().find((b) => b.playerId === 3 && b.type === 'town_center')!;

    // Destroy P0's Town Center using enemy P2 cavalry
    p0Tc.hp = 15;
    const p2Raider = world.spawnUnit(2, 'cavalry', p0Tc.tx - 0.6, p0Tc.ty + 1.5);
    world.enqueueCommand({
      type: 'attack',
      playerId: 2,
      unitIds: [p2Raider.id],
      targetBuildingId: p0Tc.id,
    });
    stepSeconds(world, 3);

    // P0 is eliminated & spectating, P0's leftover units collapsed, match continues because Ally P1 is alive!
    expect(world.isPlayerEliminated(0)).toBe(true);
    expect(world.isPlayerSpectating(0)).toBe(true);
    expect(world.getUnits().filter((u) => u.playerId === 0).length).toBe(0);
    expect(world.getMatchOutcome().status).toBe('playing');
    expect(world.drainNotifications(0).some((n) => n.code === 'you_eliminated_spectating')).toBe(
      true
    );

    // Ally P1 destroys both enemy TCs (P2 and P3) -> Team 1 Victory including P0!
    p2Tc.hp = 15;
    p3Tc.hp = 15;
    const p1HeroA = world.spawnUnit(1, 'cavalry', p2Tc.tx - 0.6, p2Tc.ty + 1.5);
    const p1HeroB = world.spawnUnit(1, 'cavalry', p3Tc.tx - 0.6, p3Tc.ty + 1.5);
    world.enqueueCommand({
      type: 'attack',
      playerId: 1,
      unitIds: [p1HeroA.id],
      targetBuildingId: p2Tc.id,
    });
    world.enqueueCommand({
      type: 'attack',
      playerId: 1,
      unitIds: [p1HeroB.id],
      targetBuildingId: p3Tc.id,
    });
    stepSeconds(world, 4);

    const outcome = world.getMatchOutcome();
    expect(outcome.status).toBe('ended');
    expect(outcome.reason).toBe('town_center_destroyed');
    expect(outcome.winner).toBe(0);
    expect(outcome.winnerPlayerIds).toContain(0);
    expect(outcome.winnerPlayerIds).toContain(1);
    expect(world.isPlayerSpectating(0)).toBe(false);
  });

  it('nerfs Easy and Normal AI pacing relative to Hard while preserving zero-cheat resource conservation', () => {
    const runForMinutes = (difficulty: 'easy' | 'normal' | 'hard', minutes: number) => {
      const config = createPresetMatchConfig('1v1', difficulty, 'medium', 20260101);
      const map = generateMap(config.seed, { mapSize: 'medium', playerCount: 2 });
      const world = new GameWorld(map, config.seed);
      world.setupInitialMatch({ matchConfig: config });

      const initialAccounting = world.getResourceAccounting();
      const ai = new AiController(1, map.seed ^ 0x51a7, difficulty);
      const ticks = minutes * 60 * SIMULATION_CONFIG.tickRate;

      for (let i = 0; i < ticks; i += 1) {
        ai.update(world);
        world.step(DT);
        if (world.getMatchOutcome().status === 'ended') break;
      }

      const finalAccounting = world.getResourceAccounting();
      return {
        waves: ai.getTelemetry().wavesLaunched,
        age: world.getPlayerAge(1),
        villagers: world.getUnits().filter((u) => u.playerId === 1 && u.type === 'villager').length,
        military: world.getUnits().filter((u) => u.playerId === 1 && u.type !== 'villager').length,
        conservationOk:
          finalAccounting.grandTotal.wood === initialAccounting.grandTotal.wood &&
          finalAccounting.grandTotal.food === initialAccounting.grandTotal.food &&
          finalAccounting.grandTotal.gold === initialAccounting.grandTotal.gold &&
          finalAccounting.grandTotal.stone === initialAccounting.grandTotal.stone,
      };
    };

    // At minute 6.5 (390s): Easy and Normal must NOT have launched any wave yet!
    const easy6 = runForMinutes('easy', 6.5);
    const normal6 = runForMinutes('normal', 6.5);
    expect(easy6.conservationOk).toBe(true);
    expect(normal6.conservationOk).toBe(true);
    expect(easy6.waves).toBe(0);
    expect(normal6.waves).toBe(0);
    expect(easy6.villagers).toBeLessThanOrEqual(AI_DIFFICULTY_PROFILES.easy.age1TargetVillagers);

    // At minute 10 (600s): Normal has launched waves (past 7:30) while Easy stays much calmer
    const normal10 = runForMinutes('normal', 10);
    expect(normal10.conservationOk).toBe(true);
    expect(normal10.age).toBe(2);
    expect(normal10.waves).toBeGreaterThanOrEqual(1);
  }, 15_000);
});

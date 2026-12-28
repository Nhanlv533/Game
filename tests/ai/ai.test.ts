import { describe, expect, it } from 'vitest';
import { AiController } from '../../src/ai';
import { GameWorld, generateMap, getBuildingCenter } from '../../src/core';
import { SIMULATION_CONFIG } from '../../src/data/config';

const DT = 1 / SIMULATION_CONFIG.tickRate;

describe('Stage 6 AI Opponent: Zero-Cheat Economy, Age 2, Scouting & 5-Minute Attack Wave', () => {
  it('gathers, builds, reaches Age 2, scouts player base, attacks past minute 5, and NEVER cheats resources', () => {
    const map = generateMap(SIMULATION_CONFIG.defaultSeed);
    const world = new GameWorld(map, SIMULATION_CONFIG.defaultSeed);
    world.setupInitialMatch();

    const initialAccounting = world.getResourceAccounting();
    const ai = new AiController(1, map.seed ^ 0x51a7);
    const p0Tc = world.getBuildings().find((b) => b.playerId === 0 && b.type === 'town_center')!;
    const p0TcCenter = getBuildingCenter(p0Tc);

    let aiReachedAge2Sec: number | null = null;
    let firstAttackWaveSec: number | null = null;
    let firstContactNearPlayerBaseSec: number | null = null;

    // Simulate up to 15 in-game minutes (900s = 18,000 ticks); Player 0 stays completely AFK
    const maxTicks = 15 * 60 * SIMULATION_CONFIG.tickRate;
    for (let t = 0; t < maxTicks; t += 1) {
      ai.update(world);
      world.step(DT);

      const sec = world.getTick() / SIMULATION_CONFIG.tickRate;

      if (aiReachedAge2Sec === null && world.getPlayerAge(1) === 2) {
        aiReachedAge2Sec = sec;
      }

      const telemetry = ai.getTelemetry();
      if (firstAttackWaveSec === null && telemetry.wavesLaunched > 0) {
        firstAttackWaveSec = sec;
      }

      if (firstContactNearPlayerBaseSec === null) {
        const aiCombatNearP0 = world.getUnits().some(
          (u) =>
            u.playerId === 1 &&
            u.type !== 'villager' &&
            Math.hypot(u.x - p0TcCenter.x, u.y - p0TcCenter.y) <= 10
        );
        if (aiCombatNearP0 || p0Tc.hp < p0Tc.maxHp) {
          firstContactNearPlayerBaseSec = sec;
        }
      }

      if (world.getMatchOutcome().status === 'ended') {
        break;
      }
    }

    const aiBuildings = world.getBuildings().filter((b) => b.playerId === 1);
    const hasMilitaryBuilding = aiBuildings.some(
      (b) => b.type === 'barracks' || b.type === 'archery_range' || b.type === 'stable'
    );

    // 1. AI builds economy & military infrastructure
    expect(hasMilitaryBuilding).toBe(true);
    expect(aiBuildings.some((b) => b.type === 'house')).toBe(true);

    // 2. AI advances legitimately to Age 2
    expect(aiReachedAge2Sec).not.toBeNull();
    expect(aiReachedAge2Sec!).toBeLessThan(600);

    // 3. AI scouts and discovers player base without map-hack, then launches attack waves
    expect(ai.getTelemetry().discoveredEnemyBuildings).toBeGreaterThan(0);
    expect(firstAttackWaveSec).not.toBeNull();
    expect(firstAttackWaveSec!).toBeGreaterThanOrEqual(300); // Past minute 5
    expect(firstAttackWaveSec!).toBeLessThan(660); // Well inside 15-minute requirement

    // 4. AI army actually marches into Player 0's base and engages before minute 15
    expect(firstContactNearPlayerBaseSec).not.toBeNull();
    expect(firstContactNearPlayerBaseSec!).toBeLessThan(900);

    // 5. ZERO RESOURCE CHEATING: exact conservation across all 4 resources!
    const finalAccounting = world.getResourceAccounting();
    expect(finalAccounting.grandTotal).toEqual(initialAccounting.grandTotal);
  });
});

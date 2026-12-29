export type AiDifficulty = 'easy' | 'normal' | 'hard';

export interface AiDifficultyProfile {
  readonly id: AiDifficulty;
  /** Number of simulation ticks between AI decision cycles (20 ticks = 1s). */
  readonly decisionIntervalTicks: number;
  /** Target villager count in Age 1 before saving for Age 2. */
  readonly age1TargetVillagers: number;
  /** Target villager count in Age 2. */
  readonly age2TargetVillagers: number;
  /** Minimum villagers before AI builds its first Barracks. */
  readonly barracksMinVillagers: number;
  /** Maximum military production buildings in Age 2 (1 = Barracks only, 2 = +Archery, 3 = +Stable). */
  readonly maxMilitaryBuildings: number;
  /** Whether AI builds defensive Watchtowers in Age 2. */
  readonly buildWatchtower: boolean;
  /** Maximum Farms AI builds in Age 2. */
  readonly maxFarms: number;
  /** Minimum in-game seconds before launching Wave 1. */
  readonly firstWaveMinSec: number;
  /** Cooldown in seconds between consecutive attack waves. */
  readonly waveCooldownSec: number;
  /** Escalating wave unit counts. */
  readonly waveSizes: readonly number[];
  /** Delay in seconds before starting Age 2 upgrade even when affordable (simulates human pacing). */
  readonly minAge2StartSec: number;
}

export const AI_DIFFICULTY_PROFILES: Record<AiDifficulty, AiDifficultyProfile> = {
  easy: {
    id: 'easy',
    decisionIntervalTicks: 30, // 1.5s per decision
    age1TargetVillagers: 7,
    age2TargetVillagers: 10,
    barracksMinVillagers: 7,
    maxMilitaryBuildings: 1,
    buildWatchtower: false,
    maxFarms: 3,
    firstWaveMinSec: 600, // 10:00
    waveCooldownSec: 150,
    waveSizes: [3, 4, 6],
    minAge2StartSec: 360, // 6:00
  },
  normal: {
    id: 'normal',
    decisionIntervalTicks: 20, // 1.0s per decision
    age1TargetVillagers: 9,
    age2TargetVillagers: 12,
    barracksMinVillagers: 7,
    maxMilitaryBuildings: 2,
    buildWatchtower: false,
    maxFarms: 4,
    firstWaveMinSec: 450, // 7:30
    waveCooldownSec: 120,
    waveSizes: [4, 6, 9],
    minAge2StartSec: 240, // 4:00
  },
  hard: {
    id: 'hard',
    decisionIntervalTicks: 10, // 0.5s per decision (original Stage 6 AI)
    age1TargetVillagers: 11,
    age2TargetVillagers: 16,
    barracksMinVillagers: 7,
    maxMilitaryBuildings: 3,
    buildWatchtower: true,
    maxFarms: 5,
    firstWaveMinSec: 300, // 5:00
    waveCooldownSec: 95,
    waveSizes: [5, 8, 12],
    minAge2StartSec: 0,
  },
} as const;

export const AI_DIFFICULTY_ORDER: readonly AiDifficulty[] = ['easy', 'normal', 'hard'];

export const AI_CONFIG = {
  /** Shared vision radii for fog-respecting discovery. */
  unitSightRange: 8.5,
  buildingSightRange: 8.5,
  tcSightRange: 10.5,
  /** Build a house when free pop slots <= this threshold. */
  housePopBuffer: 2,
  /** Maximum active houses under construction simultaneously. */
  maxConcurrentHouses: 1,
  /** Villager allocation ratios [food, wood, gold, stone] by phase. */
  ratiosAge1Early: { food: 0.6, wood: 0.35, gold: 0.05, stone: 0 },
  ratiosAge1Advancing: { food: 0.65, wood: 0.25, gold: 0.1, stone: 0 },
  ratiosAge2: { food: 0.44, wood: 0.3, gold: 0.21, stone: 0.05 },
  /** Resource search radius around AI base. */
  resourceScanRadius: 24,
  /** Minimum distance from dropoff before considering a forward Storage building. */
  storageMinDist: 9,
  /** Minimum local berries/poultry/fish left before building Age 2 Farms. */
  farmTriggerNaturalFood: 4,
  /** Radius around AI base considered under threat for base defense reflex. */
  defenseRadius: 14,
  /** Arrival distance to mark a scout waypoint visited. */
  scoutArrivalRadius: 3.5,
  /** Spiral search radius (tiles) around Town Center when finding building placement spots. */
  buildSearchMaxRadius: 11,
  /** Minimum tile gap from TC center when placing non-farm buildings. */
  buildMinDistFromTc: 3.5,
  /** Backwards-compatible default hard values for existing callers/tests. */
  decisionIntervalTicks: AI_DIFFICULTY_PROFILES.hard.decisionIntervalTicks,
  firstWaveMinSec: AI_DIFFICULTY_PROFILES.hard.firstWaveMinSec,
  waveSizes: AI_DIFFICULTY_PROFILES.hard.waveSizes,
} as const;

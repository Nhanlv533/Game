export const AI_CONFIG = {
  /** Number of simulation ticks between AI decision cycles (10 ticks = 0.5s game time). */
  decisionIntervalTicks: 10,
  /** Vision radius around AI units for fog-respecting discovery. */
  unitSightRange: 8.5,
  /** Vision radius around AI buildings (non-TC). */
  buildingSightRange: 8.5,
  /** Vision radius around AI Town Center. */
  tcSightRange: 10.5,
  /** Target villager count in Age 1 before saving for Age 2. */
  age1TargetVillagers: 11,
  /** Target villager count in Age 2. */
  age2TargetVillagers: 16,
  /** Build a house when free pop slots <= this threshold. */
  housePopBuffer: 2,
  /** Maximum active houses under construction simultaneously. */
  maxConcurrentHouses: 1,
  /** Minimum villagers before AI builds its first Barracks. */
  barracksMinVillagers: 7,
  /** Villager allocation ratios [food, wood, gold, stone] by phase. */
  ratiosAge1Early: { food: 0.55, wood: 0.35, gold: 0.1, stone: 0 },
  ratiosAge1Advancing: { food: 0.5, wood: 0.25, gold: 0.25, stone: 0 },
  ratiosAge2: { food: 0.42, wood: 0.3, gold: 0.23, stone: 0.05 },
  /** Resource search radius around AI base. */
  resourceScanRadius: 24,
  /** Minimum distance from dropoff before considering a forward Storage building. */
  storageMinDist: 9,
  /** Minimum local berries/poultry/fish left before building Age 2 Farms. */
  farmTriggerNaturalFood: 4,
  /** Maximum simultaneous Farms for AI in Age 2. */
  maxFarms: 5,
  /** Radius around AI base considered under threat for base defense reflex. */
  defenseRadius: 14,
  /** Wave sizes escalating over the match (Wave 1 launches right after minute 5!). */
  waveSizes: [5, 8, 12] as readonly number[],
  /** Minimum in-game seconds before launching Wave 1 (ensures Age 2 mixed wave right past minute 5). */
  firstWaveMinSec: 300,
  /** Cooldown in seconds between consecutive attack waves. */
  waveCooldownSec: 95,
  /** Maximum time in seconds an attack squad stays committed before idle stragglers can regroup. */
  scoutArrivalRadius: 3.5,
  /** Spiral search radius (tiles) around Town Center when finding building placement spots. */
  buildSearchMaxRadius: 11,
  /** Minimum tile gap from TC center when placing non-farm buildings. */
  buildMinDistFromTc: 3.5,
} as const;

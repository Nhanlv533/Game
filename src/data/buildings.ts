import type { ResourceCost, UnitType } from './units';

export type BuildingType =
  | 'town_center'
  | 'house'
  | 'storage'
  | 'farm'
  | 'barracks'
  | 'archery_range'
  | 'stable'
  | 'tower';

export const BUILD_MENU_ORDER: readonly BuildingType[] = [
  'house',
  'storage',
  'barracks',
  'farm',
  'archery_range',
  'stable',
  'tower',
  'town_center',
];

export interface BuildingStats {
  readonly type: BuildingType;
  /** Footprint width in grid tiles. */
  readonly width: number;
  /** Footprint height in grid tiles. */
  readonly height: number;
  readonly cost: ResourceCost;
  readonly maxHp: number;
  /** Construction duration in seconds for 1 villager. */
  readonly buildTimeSec: number;
  readonly populationBonus: number;
  /** Minimum age required to construct this building. */
  readonly requiredAge: 1 | 2;
  /** Whether villagers can drop off all 4 resource types at this building. */
  readonly isDropoff: boolean;
  /** Whether units can walk over this building (true for farms). */
  readonly walkable: boolean;
  /** Units trainable at this building once completed. */
  readonly trainableUnits: readonly UnitType[];
  /** Optional hotkey shown on villager command panel. */
  readonly hotkey?: string;
}

export const BUILDING_CONFIG = {
  /** Global hard population cap. */
  maxPopulation: 50,
  /** Maximum queued units per production building. */
  maxQueueSize: 10,
  /** Refund multiplier when cancelling a queued unit (95%, floored). */
  queueCancelRefundRate: 0.95,
  /** Extra build/repair speed added per additional villager (1.0x + 0.5x per extra). */
  extraBuilderRateFactor: 0.5,
  /** Total cost fraction to repair 100% HP of a building (50% of build cost). */
  repairCostMultiplier: 0.5,
  /** Reach padding from building AABB edge for building/repairing (covers diagonal corners). */
  buildReachPadding: 0.6,
  /** Total food contained in one completed Farm. */
  farmFoodAmount: 250,
  /** Maximum villagers working a single Farm simultaneously. */
  farmMaxWorkers: 1,
} as const;

export const BUILDING_STATS: Record<BuildingType, BuildingStats> = {
  town_center: {
    type: 'town_center',
    width: 3,
    height: 3,
    cost: { wood: 275, food: 0, gold: 0, stone: 100 },
    maxHp: 2400,
    buildTimeSec: 60,
    populationBonus: 8,
    requiredAge: 2,
    isDropoff: true,
    walkable: false,
    trainableUnits: ['villager'],
  },
  house: {
    type: 'house',
    width: 2,
    height: 2,
    cost: { wood: 30, food: 0, gold: 0, stone: 0 },
    maxHp: 500,
    buildTimeSec: 15,
    populationBonus: 4,
    requiredAge: 1,
    isDropoff: false,
    walkable: false,
    trainableUnits: [],
    hotkey: 'Q',
  },
  storage: {
    type: 'storage',
    width: 2,
    height: 2,
    cost: { wood: 100, food: 0, gold: 0, stone: 0 },
    maxHp: 600,
    buildTimeSec: 20,
    populationBonus: 0,
    requiredAge: 1,
    isDropoff: true,
    walkable: false,
    trainableUnits: [],
    hotkey: 'W',
  },
  barracks: {
    type: 'barracks',
    width: 3,
    height: 3,
    cost: { wood: 150, food: 0, gold: 0, stone: 0 },
    maxHp: 1200,
    buildTimeSec: 30,
    populationBonus: 0,
    requiredAge: 1,
    isDropoff: false,
    walkable: false,
    trainableUnits: ['infantry'],
    hotkey: 'E',
  },
  farm: {
    type: 'farm',
    width: 2,
    height: 2,
    cost: { wood: 60, food: 0, gold: 0, stone: 0 },
    maxHp: 200,
    buildTimeSec: 12,
    populationBonus: 0,
    requiredAge: 2,
    isDropoff: false,
    walkable: true,
    trainableUnits: [],
    hotkey: 'R',
  },
  archery_range: {
    type: 'archery_range',
    width: 3,
    height: 3,
    cost: { wood: 175, food: 0, gold: 0, stone: 0 },
    maxHp: 1200,
    buildTimeSec: 30,
    populationBonus: 0,
    requiredAge: 2,
    isDropoff: false,
    walkable: false,
    trainableUnits: ['archer'],
  },
  stable: {
    type: 'stable',
    width: 3,
    height: 3,
    cost: { wood: 175, food: 0, gold: 0, stone: 0 },
    maxHp: 1200,
    buildTimeSec: 30,
    populationBonus: 0,
    requiredAge: 2,
    isDropoff: false,
    walkable: false,
    trainableUnits: ['cavalry'],
  },
  tower: {
    type: 'tower',
    width: 1,
    height: 1,
    cost: { wood: 50, food: 0, gold: 0, stone: 125 },
    maxHp: 1000,
    buildTimeSec: 35,
    populationBonus: 0,
    requiredAge: 2,
    isDropoff: false,
    walkable: false,
    trainableUnits: [],
  },
};

export type ResourceType = 'wood' | 'food' | 'gold' | 'stone';

export type ResourceSourceKind =
  | 'tree'
  | 'berry'
  | 'fish'
  | 'gold'
  | 'stone'
  | 'carcass_chicken'
  | 'carcass_duck'
  | 'carcass_lion';

export const RESOURCE_TYPES: readonly ResourceType[] = ['wood', 'food', 'gold', 'stone'];

export interface ResourcePool {
  wood: number;
  food: number;
  gold: number;
  stone: number;
}

export interface ResourceNodeStats {
  readonly type: ResourceType;
  /** Initial resource units in one 1x1 node tile. */
  readonly initialAmount: number;
  /** Harvest rate in resource units per second per villager. */
  readonly gatherRate: number;
  /** Maximum units a villager carries per trip. */
  readonly carryCapacity: number;
  /** Visual color for carry indicator dot and minimap/HUD accents. */
  readonly color: number;
}

export const RESOURCE_STATS: Record<ResourceType, ResourceNodeStats> = {
  wood: {
    type: 'wood',
    initialAmount: 100,
    gatherRate: 0.58,
    carryCapacity: 10,
    color: 0x8d6e63,
  },
  food: {
    type: 'food',
    initialAmount: 150,
    gatherRate: 0.65,
    carryCapacity: 10,
    color: 0xe74c3c,
  },
  gold: {
    type: 'gold',
    initialAmount: 600,
    gatherRate: 0.58,
    carryCapacity: 10,
    color: 0xf1c40f,
  },
  stone: {
    type: 'stone',
    initialAmount: 450,
    gatherRate: 0.52,
    carryCapacity: 10,
    color: 0xbdc3c7,
  },
};

export interface ResourceSourceStats {
  readonly kind: ResourceSourceKind;
  readonly resourceType: ResourceType;
  readonly initialAmount: number;
  readonly gatherRate: number;
  /** Whether this node blocks unit movement on its tile (true for trees/berries/gold/stone; false for carcasses). */
  readonly blocksMovement: boolean;
}

export const RESOURCE_SOURCE_STATS: Record<ResourceSourceKind, ResourceSourceStats> = {
  tree: {
    kind: 'tree',
    resourceType: 'wood',
    initialAmount: RESOURCE_STATS.wood.initialAmount,
    gatherRate: RESOURCE_STATS.wood.gatherRate,
    blocksMovement: true,
  },
  berry: {
    kind: 'berry',
    resourceType: 'food',
    initialAmount: RESOURCE_STATS.food.initialAmount,
    gatherRate: RESOURCE_STATS.food.gatherRate,
    blocksMovement: true,
  },
  fish: {
    kind: 'fish',
    resourceType: 'food',
    initialAmount: 200,
    gatherRate: 0.78,
    blocksMovement: true,
  },
  gold: {
    kind: 'gold',
    resourceType: 'gold',
    initialAmount: RESOURCE_STATS.gold.initialAmount,
    gatherRate: RESOURCE_STATS.gold.gatherRate,
    blocksMovement: true,
  },
  stone: {
    kind: 'stone',
    resourceType: 'stone',
    initialAmount: RESOURCE_STATS.stone.initialAmount,
    gatherRate: RESOURCE_STATS.stone.gatherRate,
    blocksMovement: true,
  },
  carcass_chicken: {
    kind: 'carcass_chicken',
    resourceType: 'food',
    initialAmount: 100,
    gatherRate: 0.91,
    blocksMovement: false,
  },
  carcass_duck: {
    kind: 'carcass_duck',
    resourceType: 'food',
    initialAmount: 100,
    gatherRate: 0.91,
    blocksMovement: false,
  },
  carcass_lion: {
    kind: 'carcass_lion',
    resourceType: 'food',
    initialAmount: 120,
    gatherRate: 0.91,
    blocksMovement: false,
  },
};

export function defaultSourceKindForType(type: ResourceType): ResourceSourceKind {
  switch (type) {
    case 'wood':
      return 'tree';
    case 'food':
      return 'berry';
    case 'gold':
      return 'gold';
    case 'stone':
      return 'stone';
  }
}

export const STARTING_RESOURCES: Readonly<ResourcePool> = {
  wood: 200,
  food: 200,
  gold: 100,
  stone: 100,
};

export const RESOURCE_GATHER_CONFIG = {
  /** Distance from resource tile AABB edge within which a villager can harvest (covers diagonal + arrival margin). */
  gatherReachPadding: 0.6,
  /** Distance from dropoff building AABB edge within which a villager deposits cargo (covers diagonal + arrival margin). */
  dropoffReachPadding: 0.6,
  /** Search radius (tiles) to automatically find the nearest same-type node when one depletes. */
  autoSearchRadius: 12,
  /** Ticks between checking for a newly vacated gather slot while waiting in queue. */
  waitSlotPollTicks: 10,
  /** Temporary Stage 3 Player 0 villager count (preserved for Stage 3 economy tests). */
  stage3Player0Villagers: 6,
  /** Standard starting villager count (5 villagers with TC +8 pop). */
  standardStartingVillagers: 5,
} as const;

/**
 * Symmetric balanced resource cluster layout around each player's Town Center.
 * Every cluster placed for Player 0 is mirrored across (width - 1 - tx, height - 1 - ty) for Player 1.
 */
export const RESOURCE_GEN_CONFIG = {
  /** Minimum distance (tiles) from TC center to keep TC exit unobstructed. */
  tcClearRadius: 3.2,
  /** Nearby starting woodline cluster offset candidates (tiles from TC center). */
  nearWoodCount: 8,
  nearWoodMinDist: 5,
  nearWoodMaxDist: 7,
  /** Primary berry bush cluster near each TC. */
  berryCount: 6,
  berryMinDist: 4,
  berryMaxDist: 6,
  /** Secondary berry bush cluster slightly further out for sustained early food. */
  secondaryBerryCount: 5,
  secondaryBerryMinDist: 10,
  secondaryBerryMaxDist: 14,
  /** Guaranteed symmetric fishing pond per player (water tiles + shore fish spots). */
  pondMinDist: 10,
  pondMaxDist: 14,
  pondFishCount: 4,
  /** Primary & secondary gold mine clusters per player. */
  primaryGoldCount: 4,
  primaryGoldMinDist: 5,
  primaryGoldMaxDist: 7,
  secondaryGoldCount: 3,
  secondaryGoldMinDist: 12,
  secondaryGoldMaxDist: 16,
  /** Primary & secondary stone mine clusters per player. */
  primaryStoneCount: 3,
  primaryStoneMinDist: 6,
  primaryStoneMaxDist: 8,
  secondaryStoneCount: 3,
  secondaryStoneMinDist: 13,
  secondaryStoneMaxDist: 17,
} as const;

export const CHEAT_RESOURCE_CONFIG = {
  /** Minimum resource amount allowed per cheat command. */
  minAmount: 1,
  /** Maximum resource amount allowed per cheat command to prevent accidental overflow. */
  maxAmount: 100_000,
} as const;

export function createResourcePool(initial: Readonly<ResourcePool> = STARTING_RESOURCES): ResourcePool {
  return {
    wood: initial.wood,
    food: initial.food,
    gold: initial.gold,
    stone: initial.stone,
  };
}

export function createEmptyResourcePool(): ResourcePool {
  return { wood: 0, food: 0, gold: 0, stone: 0 };
}

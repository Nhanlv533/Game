import type { ResourceCost } from './units';

export type BuildingType = 'town_center';

export interface BuildingStats {
  readonly type: BuildingType;
  /** Footprint width in grid tiles. */
  readonly width: number;
  /** Footprint height in grid tiles. */
  readonly height: number;
  readonly cost: ResourceCost;
  readonly maxHp: number;
  readonly populationBonus: number;
  /** Whether villagers can drop off all 4 resource types at this building. */
  readonly isDropoff: boolean;
  /** Whether units can walk over this building (true only for farms in Stage 4). */
  readonly walkable: boolean;
}

export const BUILDING_STATS: Record<BuildingType, BuildingStats> = {
  town_center: {
    type: 'town_center',
    width: 3,
    height: 3,
    cost: { wood: 275, food: 0, gold: 0, stone: 100 },
    maxHp: 2400,
    populationBonus: 5,
    isDropoff: true,
    walkable: false,
  },
};

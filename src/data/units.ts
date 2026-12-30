import type { PlayerId } from '../core/types';

export type UnitType = 'villager' | 'infantry' | 'archer' | 'cavalry';

export type VillagerRole =
  | 'none'
  | 'farmer'
  | 'lumberjack'
  | 'miner'
  | 'builder'
  | 'forager'
  | 'fisher'
  | 'hunter';

export const VILLAGER_ROLES: readonly VillagerRole[] = [
  'none',
  'farmer',
  'lumberjack',
  'miner',
  'builder',
  'forager',
  'fisher',
  'hunter',
];

export interface ResourceCost {
  readonly wood: number;
  readonly food: number;
  readonly gold: number;
  readonly stone: number;
}

export interface UnitStats {
  readonly type: UnitType;
  readonly cost: ResourceCost;
  /** Training duration in seconds at its production building. */
  readonly trainTimeSec: number;
  readonly maxHp: number;
  readonly attack: number;
  readonly armor: number;
  readonly range: number;
  /** Seconds between consecutive attacks. */
  readonly attackIntervalSec: number;
  /** True for ranged units that fire physical projectiles. */
  readonly isRanged: boolean;
  /** Movement speed in grid tiles per second. */
  readonly speed: number;
  /** Collision radius in grid tiles (kept <= 0.32 so units pass cleanly through 1-tile gaps). */
  readonly radius: number;
  /** Visual height in screen/world pixels for Stage 2-7 geometric shapes. */
  readonly visualHeight: number;
  /** Visual width/radius in world pixels for Stage 2-7 geometric shapes. */
  readonly visualRadius: number;
}

export const UNIT_STATS: Record<UnitType, UnitStats> = {
  villager: {
    type: 'villager',
    cost: { wood: 0, food: 50, gold: 0, stone: 0 },
    trainTimeSec: 20,
    maxHp: 40,
    attack: 3,
    armor: 0,
    range: 1,
    attackIntervalSec: 1.5,
    isRanged: false,
    speed: 1.2,
    radius: 0.26,
    visualHeight: 16,
    visualRadius: 7,
  },
  infantry: {
    type: 'infantry',
    cost: { wood: 0, food: 60, gold: 20, stone: 0 },
    trainTimeSec: 22,
    maxHp: 70,
    attack: 8,
    armor: 1,
    range: 1,
    attackIntervalSec: 1.2,
    isRanged: false,
    speed: 1.1,
    radius: 0.28,
    visualHeight: 19,
    visualRadius: 8,
  },
  archer: {
    type: 'archer',
    cost: { wood: 40, food: 0, gold: 40, stone: 0 },
    trainTimeSec: 24,
    maxHp: 40,
    attack: 6,
    armor: 0,
    range: 5,
    attackIntervalSec: 1.4,
    isRanged: true,
    speed: 1.1,
    radius: 0.26,
    visualHeight: 18,
    visualRadius: 7,
  },
  cavalry: {
    type: 'cavalry',
    cost: { wood: 0, food: 70, gold: 60, stone: 0 },
    trainTimeSec: 28,
    maxHp: 110,
    attack: 10,
    armor: 2,
    range: 1,
    attackIntervalSec: 1.35,
    isRanged: false,
    speed: 1.8,
    radius: 0.32,
    visualHeight: 22,
    visualRadius: 10,
  },
};

import { PLAYER_COLORS as MATCH_PLAYER_COLORS, type PlayerColorId } from './match';

export interface PlayerVisualPalette {
  readonly primary: number;
  readonly secondary: number;
  readonly outline: number;
}

export function getVisualPaletteForColor(colorId: PlayerColorId): PlayerVisualPalette {
  const c = MATCH_PLAYER_COLORS[colorId];
  return {
    primary: c.fill,
    secondary: c.trim,
    outline: c.dark,
  };
}

export const PLAYER_COLORS: Record<PlayerId, PlayerVisualPalette> = {
  0: getVisualPaletteForColor('blue'),
  1: getVisualPaletteForColor('red'),
  2: getVisualPaletteForColor('gold'),
  3: getVisualPaletteForColor('purple'),
};

/**
 * Initial 20-unit sandbox army used in Stage 2 unit/stress tests.
 */
export const STAGE2_INITIAL_ARMY: readonly { readonly type: UnitType; readonly count: number }[] = [
  { type: 'villager', count: 5 },
  { type: 'infantry', count: 6 },
  { type: 'archer', count: 5 },
  { type: 'cavalry', count: 4 },
];

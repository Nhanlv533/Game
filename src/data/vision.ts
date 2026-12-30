import type { BuildingType } from './buildings';
import type { UnitType } from './units';

export type FogMode = 'standard' | 'explored' | 'revealed';

export const FOG_MODE_ORDER: readonly FogMode[] = ['standard', 'explored', 'revealed'];

export const UNIT_SIGHT_RANGE: Record<UnitType, number> = {
  villager: 6,
  infantry: 7,
  archer: 8,
  cavalry: 9,
};

export const BUILDING_SIGHT_RANGE: Record<BuildingType, number> = {
  town_center: 10,
  house: 6,
  storage: 6,
  farm: 6,
  barracks: 6,
  archery_range: 6,
  stable: 6,
  tower: 9,
};

export const VISION_CONFIG = {
  /** Sight radius of an unfinished building foundation (tiles). */
  incompleteBuildingSight: 4,
  /** Recompute fog grid every N simulation ticks (4 ticks = 5 Hz / 200ms). */
  updateIntervalTicks: 4,
  /** Duration in seconds that an attacker outside sight is briefly revealed when firing/striking. */
  attackerRevealSec: 2.0,
  /** Sight radius revealed around an off-sight attacker (tiles). */
  attackerRevealRadius: 2.5,
  /** Duration in seconds for a red combat alert ping on the minimap. */
  combatAlertDurationSec: 4.5,
  /** Minimum cooldown in seconds between nearby combat alert pings so minimap stays clean. */
  combatAlertMergeRadius: 7,
  combatAlertCooldownSec: 2.5,
} as const;

export const FOG_VISUAL_CONFIG = {
  /** Opaque dark shroud for unexplored tiles. */
  unexploredColor: 0x0b1119,
  unexploredAlpha: 1.0,
  /** Dimmed translucent shroud for explored-but-not-visible tiles. */
  exploredColor: 0x090f18,
  exploredAlpha: 0.48,
  /** Tint/alpha for last-seen enemy building ghosts in explored fog. */
  ghostBuildingAlpha: 0.52,
} as const;

export const MINIMAP_CONFIG = {
  /** Logical canvas size for the isometric diamond minimap. */
  canvasWidth: 224,
  canvasHeight: 126,
  /** Margin inside the minimap canvas around the diamond edges. */
  paddingPx: 6,
  /** Redraw cadence in milliseconds for crisp, low-overhead updates. */
  redrawIntervalMs: 100,
  /** Colors for terrain & entities on the minimap. */
  unexploredColor: '#0a0f16',
  grassVisible: '#4f7a41',
  grassExplored: '#283d23',
  waterVisible: '#2d7296',
  waterExplored: '#17384a',
  cliffVisible: '#7f7c74',
  cliffExplored: '#3e3d3a',
  woodColor: '#255228',
  woodExplored: '#173018',
  foodColor: '#d9534f',
  goldColor: '#f1c40f',
  stoneColor: '#cfd8dc',
  cameraStroke: '#ffffff',
  alertColor: '#ff4d4f',
} as const;

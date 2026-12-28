import { BUILDING_CONFIG, BUILDING_STATS, type BuildingType } from '../data/buildings';
import { createEmptyResourcePool, type ResourcePool } from '../data/resources';
import type { UnitType } from '../data/units';
import type { GameMap } from './map';
import type { GridPos, PlayerId, TilePos } from './types';

export interface RallyPoint {
  readonly target: GridPos;
  readonly resourceId: number | null;
}

export interface Building {
  readonly id: number;
  readonly playerId: PlayerId;
  readonly type: BuildingType;
  /** Top-left integer tile coordinate of the building footprint. */
  readonly tx: number;
  readonly ty: number;
  readonly width: number;
  readonly height: number;
  hp: number;
  readonly maxHp: number;
  readonly isDropoff: boolean;
  readonly walkable: boolean;
  /** Whether construction has reached 100%. */
  isComplete: boolean;
  /** Construction progress in [0, 1]. */
  buildProgress: number;
  /** Active training queue (up to BUILDING_CONFIG.maxQueueSize). */
  trainQueue: UnitType[];
  /** Progress in [0, 1] for trainQueue[0]. */
  trainProgress: number;
  /** True when trainQueue[0] is ready at 100% but waiting for population cap. */
  pausedByPopCap: boolean;
  /** Optional rally point where newly trained units move/gather on spawn. */
  rallyPoint: RallyPoint | null;
  /** Remaining food for completed Farm buildings (0 for non-farms). */
  farmFoodRemaining: number;
  /** Villager ID currently assigned to this Farm (max 1). */
  assignedFarmerId: number | null;
  /** Fractional accumulator for integer resource deduction during repair. */
  repairCostRemainder: ResourcePool;
  /** Seconds remaining until a defensive building (Tower) can fire again. */
  attackCooldown: number;
  /** True while this Town Center is researching Age 2. */
  ageResearchActive: boolean;
  /** Progress in [0, 1] for Age 2 research at this Town Center. */
  ageResearchProgress: number;
}

export function createBuilding(
  id: number,
  playerId: PlayerId,
  type: BuildingType,
  tx: number,
  ty: number,
  isComplete: boolean = true
): Building {
  const stats = BUILDING_STATS[type];
  return {
    id,
    playerId,
    type,
    tx,
    ty,
    width: stats.width,
    height: stats.height,
    hp: isComplete ? stats.maxHp : 1,
    maxHp: stats.maxHp,
    isDropoff: stats.isDropoff,
    walkable: stats.walkable,
    isComplete,
    buildProgress: isComplete ? 1 : 0,
    trainQueue: [],
    trainProgress: 0,
    pausedByPopCap: false,
    rallyPoint: null,
    farmFoodRemaining: isComplete && type === 'farm' ? BUILDING_CONFIG.farmFoodAmount : 0,
    assignedFarmerId: null,
    repairCostRemainder: createEmptyResourcePool(),
    attackCooldown: 0,
    ageResearchActive: false,
    ageResearchProgress: 0,
  };
}

export function getBuildingCenter(building: Building): GridPos {
  return {
    x: building.tx + building.width * 0.5,
    y: building.ty + building.height * 0.5,
  };
}

export function buildingContainsTile(building: Building, tx: number, ty: number): boolean {
  return (
    tx >= building.tx &&
    tx < building.tx + building.width &&
    ty >= building.ty &&
    ty < building.ty + building.height
  );
}

/** Euclidean distance from point (x, y) to the building's tile AABB. */
export function distanceToBuildingAABB(x: number, y: number, building: Building): number {
  const clampedX = Math.max(building.tx, Math.min(building.tx + building.width, x));
  const clampedY = Math.max(building.ty, Math.min(building.ty + building.height, y));
  return Math.hypot(x - clampedX, y - clampedY);
}

/** Collects all passable integer tiles bordering a building's outer perimeter. */
export function getBuildingPerimeterTiles(map: GameMap, building: Building): TilePos[] {
  const result: TilePos[] = [];
  const minX = building.tx - 1;
  const maxX = building.tx + building.width;
  const minY = building.ty - 1;
  const maxY = building.ty + building.height;

  for (let ty = minY; ty <= maxY; ty += 1) {
    for (let tx = minX; tx <= maxX; tx += 1) {
      if (buildingContainsTile(building, tx, ty)) {
        continue;
      }
      if (map.isPassable(tx, ty)) {
        result.push({ tx, ty });
      }
    }
  }
  return result;
}

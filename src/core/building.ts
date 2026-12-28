import { BUILDING_STATS, type BuildingType } from '../data/buildings';
import type { GameMap } from './map';
import type { GridPos, PlayerId, TilePos } from './types';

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
}

export function createBuilding(
  id: number,
  playerId: PlayerId,
  type: BuildingType,
  tx: number,
  ty: number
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
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    isDropoff: stats.isDropoff,
    walkable: stats.walkable,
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

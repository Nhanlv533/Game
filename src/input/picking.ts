import type { Building, PlayerId, ResourceNode, Unit, Wildlife } from '../core';
import { ISO_CONFIG } from '../data/config';
import type { ResourceSourceKind } from '../data/resources';
import type { UnitType } from '../data/units';
import type { WildlifeKind } from '../data/wildlife';
import {
  gridToWorld,
  screenToWorld,
  tileCenterToWorld,
  worldToScreen,
  type CameraView,
} from '../render/iso';

export interface ScreenRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export type PickedEntity =
  | { readonly kind: 'own_unit'; readonly unit: Unit }
  | { readonly kind: 'enemy_unit'; readonly unit: Unit }
  | { readonly kind: 'wildlife'; readonly animal: Wildlife }
  | { readonly kind: 'building'; readonly building: Building }
  | { readonly kind: 'resource'; readonly resource: ResourceNode };

export interface PickCandidates {
  readonly units: readonly Unit[];
  readonly wildlife: readonly Wildlife[];
  readonly buildings: readonly Building[];
  readonly resources: readonly ResourceNode[];
}

interface WorldBoundsOffset {
  readonly halfWidth: number;
  readonly topOffset: number;
  readonly bottomOffset: number;
}

const UNIT_WORLD_BOUNDS: Record<UnitType, WorldBoundsOffset> = {
  villager: { halfWidth: 9, topOffset: 30, bottomOffset: 2 },
  infantry: { halfWidth: 10, topOffset: 33, bottomOffset: 2 },
  archer: { halfWidth: 10, topOffset: 31, bottomOffset: 2 },
  cavalry: { halfWidth: 17, topOffset: 37, bottomOffset: 3 },
};

const WILDLIFE_WORLD_BOUNDS: Record<WildlifeKind, WorldBoundsOffset> = {
  chicken: { halfWidth: 8, topOffset: 15, bottomOffset: 2 },
  duck: { halfWidth: 9, topOffset: 14, bottomOffset: 2 },
  lion: { halfWidth: 13, topOffset: 19, bottomOffset: 2 },
};

const RESOURCE_WORLD_BOUNDS: Record<ResourceSourceKind, WorldBoundsOffset> = {
  tree: { halfWidth: 16, topOffset: 52, bottomOffset: 5 },
  berry: { halfWidth: 15, topOffset: 19, bottomOffset: 6 },
  fish: { halfWidth: 15, topOffset: 8, bottomOffset: 9 },
  gold: { halfWidth: 18, topOffset: 22, bottomOffset: 8 },
  stone: { halfWidth: 18, topOffset: 22, bottomOffset: 8 },
  carcass_chicken: { halfWidth: 9, topOffset: 8, bottomOffset: 5 },
  carcass_duck: { halfWidth: 9, topOffset: 8, bottomOffset: 5 },
  carcass_lion: { halfWidth: 12, topOffset: 10, bottomOffset: 5 },
};

function worldBoxToScreenRect(
  wx: number,
  wy: number,
  bounds: WorldBoundsOffset,
  view: CameraView
): ScreenRect {
  const tl = worldToScreen(wx - bounds.halfWidth, wy - bounds.topOffset, view);
  const br = worldToScreen(wx + bounds.halfWidth, wy + bounds.bottomOffset, view);
  return {
    left: Math.min(tl.sx, br.sx),
    right: Math.max(tl.sx, br.sx),
    top: Math.min(tl.sy, br.sy),
    bottom: Math.max(tl.sy, br.sy),
  };
}

export function pointInScreenRect(
  sx: number,
  sy: number,
  rect: ScreenRect,
  padPx: number = 0
): boolean {
  return (
    sx >= rect.left - padPx &&
    sx <= rect.right + padPx &&
    sy >= rect.top - padPx &&
    sy <= rect.bottom + padPx
  );
}

export function screenRectsIntersect(a: ScreenRect, b: ScreenRect): boolean {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

export function getUnitScreenRect(unit: Unit, view: CameraView): ScreenRect {
  const world = gridToWorld(unit.x, unit.y, ISO_CONFIG);
  return worldBoxToScreenRect(world.wx, world.wy, UNIT_WORLD_BOUNDS[unit.type], view);
}

export function getWildlifeScreenRect(animal: Wildlife, view: CameraView): ScreenRect {
  const world = gridToWorld(animal.x, animal.y, ISO_CONFIG);
  return worldBoxToScreenRect(world.wx, world.wy, WILDLIFE_WORLD_BOUNDS[animal.kind], view);
}

export function getResourceScreenRect(node: ResourceNode, view: CameraView): ScreenRect {
  const world = tileCenterToWorld(node.tx, node.ty, ISO_CONFIG);
  return worldBoxToScreenRect(world.wx, world.wy, RESOURCE_WORLD_BOUNDS[node.sourceKind], view);
}

function pointInIsoDiamond(
  wx: number,
  wy: number,
  cx: number,
  cy: number,
  hw: number,
  hh: number
): boolean {
  if (hw <= 0 || hh <= 0) return false;
  return Math.abs(wx - cx) / hw + Math.abs(wy - cy) / hh <= 1;
}

/**
 * Tight silhouette hit-test for buildings:
 * - Farm (flat 2x2): strictly the isometric tilled diamond (never corner empty grass).
 * - Unfinished foundations: isometric dirt plot or scaffolding frame.
 * - Completed raised buildings: isometric base footprint or tight wall/roof silhouette.
 */
export function hitTestBuilding(
  building: Building,
  sx: number,
  sy: number,
  view: CameraView,
  padPx: number = 0
): boolean {
  const center = gridToWorld(
    building.tx + building.width * 0.5,
    building.ty + building.height * 0.5,
    ISO_CONFIG
  );
  const pt = screenToWorld(sx, sy, view);
  const padW = padPx / Math.max(0.25, view.zoom);
  const tileHW = ISO_CONFIG.tileWidth * 0.5;
  const tileHH = ISO_CONFIG.tileHeight * 0.5;

  if (!building.isComplete) {
    const hw = tileHW * building.width * 0.92;
    const hh = tileHH * building.height * 0.92;
    if (pointInIsoDiamond(pt.wx, pt.wy, center.wx, center.wy, hw + padW, hh + padW * 0.5)) {
      return true;
    }
    const poleH = building.width === 1 ? 22 : building.width === 2 ? 26 : 32;
    return (
      Math.abs(pt.wx - center.wx) <= hw * 0.74 + padW &&
      pt.wy >= center.wy - poleH - padW &&
      pt.wy <= center.wy + hh * 0.72 + padW
    );
  }

  if (building.type === 'farm') {
    const hw = tileHW * 1.92;
    const hh = tileHH * 1.92;
    return pointInIsoDiamond(pt.wx, pt.wy, center.wx, center.wy, hw + padW, hh + padW * 0.5);
  }

  if (building.type === 'tower') {
    const hw = tileHW * 0.78;
    const hh = tileHH * 0.78;
    if (pointInIsoDiamond(pt.wx, pt.wy, center.wx, center.wy, hw + padW, hh + padW * 0.5)) {
      return true;
    }
    return (
      Math.abs(pt.wx - center.wx) <= 21 + padW &&
      pt.wy >= center.wy - 68 - padW &&
      pt.wy <= center.wy + hh + padW
    );
  }

  if (building.type === 'house' || building.type === 'storage') {
    const scale = building.type === 'house' ? 1.48 : 1.56;
    const hw = tileHW * scale;
    const hh = tileHH * scale;
    if (pointInIsoDiamond(pt.wx, pt.wy, center.wx, center.wy, hw + padW, hh + padW * 0.5)) {
      return true;
    }
    const roofTop = building.type === 'house' ? 54 : 50;
    return (
      Math.abs(pt.wx - center.wx) <= hw * 0.86 + padW &&
      pt.wy >= center.wy - roofTop - padW &&
      pt.wy <= center.wy + hh * 0.82 + padW
    );
  }

  // 3x3 buildings (town_center, barracks, archery_range, stable)
  const hw = tileHW * 2.52;
  const hh = tileHH * 2.52;
  if (pointInIsoDiamond(pt.wx, pt.wy, center.wx, center.wy, hw + padW, hh + padW * 0.5)) {
    return true;
  }
  const roofTop = building.type === 'town_center' ? 84 : 60;
  return (
    Math.abs(pt.wx - center.wx) <= hw * 0.8 + padW &&
    pt.wy >= center.wy - roofTop - padW &&
    pt.wy <= center.wy + hh * 0.82 + padW
  );
}

/**
 * Picks the front-most visible unit directly under (sx, sy) using tight sprite bounds.
 * Returns null if no unit's hitbox contains (sx, sy) (zero magnetic snapping).
 */
export function pickUnitTight(
  sx: number,
  sy: number,
  view: CameraView,
  units: readonly Unit[],
  playerId: PlayerId,
  ownerFilter: 'own' | 'enemy' | 'any',
  padPx: number = 0
): Unit | null {
  let best: Unit | null = null;
  let bestDepth = -Infinity;
  let bestTie = -Infinity;

  for (const unit of units) {
    if (unit.hp <= 0) continue;
    const isOwn = unit.playerId === playerId;
    if (ownerFilter === 'own' && !isOwn) continue;
    if (ownerFilter === 'enemy' && isOwn) continue;

    const rect = getUnitScreenRect(unit, view);
    if (!pointInScreenRect(sx, sy, rect, padPx)) continue;

    const depth = unit.x + unit.y;
    if (depth > bestDepth || (depth === bestDepth && unit.id > bestTie)) {
      bestDepth = depth;
      bestTie = unit.id;
      best = unit;
    }
  }
  return best;
}

/**
 * Picks the front-most visible wild animal directly under (sx, sy) using tight sprite bounds.
 */
export function pickWildlifeTight(
  sx: number,
  sy: number,
  view: CameraView,
  wildlife: readonly Wildlife[],
  padPx: number = 0
): Wildlife | null {
  let best: Wildlife | null = null;
  let bestDepth = -Infinity;
  let bestTie = -Infinity;

  for (const animal of wildlife) {
    if (animal.hp <= 0) continue;
    const rect = getWildlifeScreenRect(animal, view);
    if (!pointInScreenRect(sx, sy, rect, padPx)) continue;

    const depth = animal.x + animal.y;
    if (depth > bestDepth || (depth === bestDepth && animal.id > bestTie)) {
      bestDepth = depth;
      bestTie = animal.id;
      best = animal;
    }
  }
  return best;
}

/**
 * Picks the front-most visible entity directly under (sx, sy) for left-click selection.
 * Strictly requires cursor inside the sprite hitbox (0px magnetic pull), preferring
 * entities rendered visually on top (units/wildlife layer > buildings & resources sorted by depth).
 */
export function pickTopEntityAtScreen(
  sx: number,
  sy: number,
  view: CameraView,
  playerId: PlayerId,
  candidates: PickCandidates
): PickedEntity | null {
  // Layer 2 (front-most rendered layer in UnitRenderer): Units & Wildlife sorted by isometric depth
  let bestActor: PickedEntity | null = null;
  let bestActorDepth = -Infinity;
  let bestActorOwnBonus = -1;

  for (const unit of candidates.units) {
    if (unit.hp <= 0) continue;
    if (!pointInScreenRect(sx, sy, getUnitScreenRect(unit, view), 0)) continue;
    const depth = unit.x + unit.y;
    const isOwn = unit.playerId === playerId ? 1 : 0;
    if (
      depth > bestActorDepth + 0.05 ||
      (Math.abs(depth - bestActorDepth) <= 0.05 && isOwn > bestActorOwnBonus)
    ) {
      bestActorDepth = depth;
      bestActorOwnBonus = isOwn;
      bestActor = isOwn ? { kind: 'own_unit', unit } : { kind: 'enemy_unit', unit };
    }
  }

  for (const animal of candidates.wildlife) {
    if (animal.hp <= 0) continue;
    if (!pointInScreenRect(sx, sy, getWildlifeScreenRect(animal, view), 0)) continue;
    const depth = animal.x + animal.y;
    if (depth > bestActorDepth + 0.05) {
      bestActorDepth = depth;
      bestActorOwnBonus = 0;
      bestActor = { kind: 'wildlife', animal };
    }
  }

  if (bestActor) {
    return bestActor;
  }

  // Layer 1 (WorldEntityRenderer): Buildings & Resources sorted by exact painter depth
  let bestWorld: PickedEntity | null = null;
  let bestWorldDepth = -Infinity;

  for (const building of candidates.buildings) {
    if (!hitTestBuilding(building, sx, sy, view, 0)) continue;
    const depth = building.walkable
      ? building.tx + building.ty - 10
      : building.tx + building.width - 0.5 + (building.ty + building.height - 0.5);
    if (depth > bestWorldDepth) {
      bestWorldDepth = depth;
      bestWorld = { kind: 'building', building };
    }
  }

  for (const resource of candidates.resources) {
    if (resource.remaining <= 0) continue;
    if (!pointInScreenRect(sx, sy, getResourceScreenRect(resource, view), 0)) continue;
    const depth = resource.tx + resource.ty + 0.4;
    if (depth > bestWorldDepth) {
      bestWorldDepth = depth;
      bestWorld = { kind: 'resource', resource };
    }
  }

  return bestWorld;
}

/**
 * Picks a building or resource under (sx, sy) for right-click contextual orders
 * (clicking on tall tree canopies or building roofs cleanly targets them).
 */
export function pickWorldTargetTight(
  sx: number,
  sy: number,
  view: CameraView,
  buildings: readonly Building[],
  resources: readonly ResourceNode[],
  padPx: number = 0
):
  | { readonly kind: 'building'; readonly building: Building }
  | { readonly kind: 'resource'; readonly resource: ResourceNode }
  | null {
  let best:
    | { readonly kind: 'building'; readonly building: Building }
    | { readonly kind: 'resource'; readonly resource: ResourceNode }
    | null = null;
  let bestDepth = -Infinity;

  for (const building of buildings) {
    if (!hitTestBuilding(building, sx, sy, view, padPx)) continue;
    const depth = building.walkable
      ? building.tx + building.ty - 10
      : building.tx + building.width - 0.5 + (building.ty + building.height - 0.5);
    if (depth > bestDepth) {
      bestDepth = depth;
      best = { kind: 'building', building };
    }
  }

  for (const resource of resources) {
    if (resource.remaining <= 0) continue;
    if (!pointInScreenRect(sx, sy, getResourceScreenRect(resource, view), padPx)) continue;
    const depth = resource.tx + resource.ty + 0.4;
    if (depth > bestDepth) {
      bestDepth = depth;
      best = { kind: 'resource', resource };
    }
  }

  return best;
}

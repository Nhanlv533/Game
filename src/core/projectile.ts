import type { UnitType } from '../data/units';
import type { Building } from './building';
import type { PlayerId } from './types';

export interface Projectile {
  readonly id: number;
  readonly playerId: PlayerId;
  /** Attacker unit type for x1.5 counter math, or null when fired by a Tower. */
  readonly attackerUnitType: UnitType | null;
  readonly baseDamage: number;
  readonly originX: number;
  readonly originY: number;
  x: number;
  y: number;
  readonly vx: number;
  readonly vy: number;
  readonly speed: number;
  readonly maxDistance: number;
  traveled: number;
  readonly hitRadius: number;
}

export function createProjectile(
  id: number,
  playerId: PlayerId,
  attackerUnitType: UnitType | null,
  baseDamage: number,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  speed: number,
  maxDistance: number,
  hitRadius: number
): Projectile {
  const dx = targetX - startX;
  const dy = targetY - startY;
  const dist = Math.hypot(dx, dy);
  const ux = dist > 1e-6 ? dx / dist : 1;
  const uy = dist > 1e-6 ? dy / dist : 0;

  return {
    id,
    playerId,
    attackerUnitType,
    baseDamage,
    originX: startX,
    originY: startY,
    x: startX,
    y: startY,
    vx: ux * speed,
    vy: uy * speed,
    speed,
    maxDistance,
    traveled: 0,
    hitRadius,
  };
}

/**
 * Minimum distance from point (px, py) to line segment (x1, y1)-(x2, y2).
 * Used for swept projectile hit detection so fast arrows never tunnel through units.
 */
export function distancePointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-10) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Checks whether segment (x1, y1)-(x2, y2) passes within `radius` of a building's tile AABB.
 */
export function segmentIntersectsBuilding(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  building: Building,
  radius: number
): boolean {
  const minX = building.tx - radius;
  const maxX = building.tx + building.width + radius;
  const minY = building.ty - radius;
  const maxY = building.ty + building.height + radius;

  // Slab intersection test on expanded AABB
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-9) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - x1) * inv;
    let t2 = (maxX - x1) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dy) < 1e-9) {
    if (y1 < minY || y1 > maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - y1) * inv;
    let t2 = (maxY - y1) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMin <= tMax && tMax >= 0 && tMin <= 1;
}

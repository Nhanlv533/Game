import { UNIT_STATS, type UnitType } from './units';

/**
 * Counter multiplier matrix (x1.5 damage):
 * infantry > cavalry > archer > infantry.
 */
export const COUNTER_MULTIPLIER = 1.5;

export const UNIT_COUNTER_MAP: Readonly<Record<UnitType, UnitType | null>> = {
  villager: null,
  infantry: 'cavalry',
  cavalry: 'archer',
  archer: 'infantry',
};

export function getCounterMultiplier(attacker: UnitType, defender: UnitType): number {
  return UNIT_COUNTER_MAP[attacker] === defender ? COUNTER_MULTIPLIER : 1;
}

export function computeUnitDamage(
  baseAttack: number,
  attackerType: UnitType,
  defenderType: UnitType,
  defenderArmor: number = UNIT_STATS[defenderType].armor
): number {
  const raw = Math.round(baseAttack * getCounterMultiplier(attackerType, defenderType));
  return Math.max(1, raw - defenderArmor);
}

export const COMBAT_CONFIG = {
  /** Radius (in grid tiles) within which idle/attack-moving combat units acquire enemies. */
  aggroRange: 6.5,
  /** Maximum distance a unit will chase an auto-acquired target before returning to guard. */
  autoChaseLeashRange: 9.5,
  /** Extra padding on melee reach beyond unit radii so fighting units don't jitter. */
  meleeReachPadding: 0.45,
  /** Extra padding on melee reach against building AABBs. */
  buildingMeleeReachPadding: 0.55,
  /** Physical arrow speed (grid tiles per second) fired by archers. */
  archerProjectileSpeed: 8.5,
  /** Physical arrow speed (grid tiles per second) fired by watchtowers. */
  towerProjectileSpeed: 9.5,
  /** Collision radius (grid tiles) of a flying arrow. */
  projectileHitRadius: 0.22,
  /** Extra distance beyond nominal weapon range before an arrow despawns. */
  projectileRangeOvershoot: 1.5,
  /** Duration in ticks that a melee attack slash visual stays visible. */
  attackFlashTicks: 5,
  /** How often (in ticks) chasing units refresh their A* path to a moving target. */
  chaseRepathTicks: 10,
} as const;

export const TOWER_COMBAT_STATS = {
  attack: 10,
  range: 6,
  attackIntervalSec: 1.6,
  projectileSpeed: COMBAT_CONFIG.towerProjectileSpeed,
} as const;

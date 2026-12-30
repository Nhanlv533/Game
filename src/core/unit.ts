import type { ResourceType } from '../data/resources';
import { UNIT_STATS, type UnitType, type VillagerRole } from '../data/units';
import type { GridPos, PlayerId } from './types';

export type { VillagerRole };

export type UnitState =
  | 'idle'
  | 'moving'
  | 'moving_to_resource'
  | 'waiting_for_resource'
  | 'gathering'
  | 'returning_resource'
  | 'moving_to_build'
  | 'building'
  | 'moving_to_repair'
  | 'repairing'
  | 'moving_to_farm'
  | 'farming'
  | 'attacking'
  | 'attack_moving';

export interface Unit {
  readonly id: number;
  readonly playerId: PlayerId;
  readonly type: UnitType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly radius: number;
  readonly speed: number;
  hp: number;
  maxHp: number;
  attack: number;
  armor: number;
  readonly range: number;
  state: UnitState;
  path: GridPos[];
  pathIndex: number;
  goal: GridPos | null;
  noProgressTicks: number;
  bestDistToWaypoint: number;
  repathAttempts: number;
  // Stage 3 villager economy state
  carryType: ResourceType | null;
  carryAmount: number;
  gatherProgress: number;
  targetResourceId: number | null;
  lastResourceType: ResourceType | null;
  lastResourcePos: GridPos | null;
  targetDropoffId: number | null;
  resumeGatherAfterDropoff: boolean;
  waitPollTicks: number;
  /** Persistent villager outfit/tool role remembered across idle/move until reassigned. */
  villagerRole: VillagerRole;
  // Stage 4 construction, repair, and farming state
  targetBuildingId: number | null;
  queuedBuildIds: number[];
  // Stage 5 combat state
  targetUnitId: number | null;
  attackCooldown: number;
  attackMoveTarget: GridPos | null;
  /** True when the player explicitly ordered this unit to attack its current target. */
  isExplicitTarget: boolean;
  /** Guard origin for auto-aggro leash so idle guards don't chase across the whole map. */
  chaseOrigin: GridPos | null;
  chaseRepathTicks: number;
  /** Visual slash flash countdown (in ticks) for melee attacks. */
  attackFlashTicks: number;
  attackFlashTarget: GridPos | null;
  // Stage 6 wildlife hunting / self-defense state
  targetWildlifeId: number | null;
  huntingWildlife: boolean;
}

export function createUnit(
  id: number,
  playerId: PlayerId,
  type: UnitType,
  x: number,
  y: number
): Unit {
  const stats = UNIT_STATS[type];
  return {
    id,
    playerId,
    type,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: stats.radius,
    speed: stats.speed,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    attack: stats.attack,
    armor: stats.armor,
    range: stats.range,
    state: 'idle',
    path: [],
    pathIndex: 0,
    goal: null,
    noProgressTicks: 0,
    bestDistToWaypoint: Infinity,
    repathAttempts: 0,
    carryType: null,
    carryAmount: 0,
    gatherProgress: 0,
    targetResourceId: null,
    lastResourceType: null,
    lastResourcePos: null,
    targetDropoffId: null,
    resumeGatherAfterDropoff: false,
    waitPollTicks: 0,
    villagerRole: 'none',
    targetBuildingId: null,
    queuedBuildIds: [],
    targetUnitId: null,
    attackCooldown: 0,
    attackMoveTarget: null,
    isExplicitTarget: false,
    chaseOrigin: null,
    chaseRepathTicks: 0,
    attackFlashTicks: 0,
    attackFlashTarget: null,
    targetWildlifeId: null,
    huntingWildlife: false,
  };
}

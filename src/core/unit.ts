import type { ResourceType } from '../data/resources';
import { UNIT_STATS, type UnitType } from '../data/units';
import type { GridPos, PlayerId } from './types';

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
  | 'farming';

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
  // Stage 4 construction, repair, and farming state
  targetBuildingId: number | null;
  queuedBuildIds: number[];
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
    targetBuildingId: null,
    queuedBuildIds: [],
  };
}

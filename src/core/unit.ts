import { UNIT_STATS, type UnitType } from '../data/units';
import type { GridPos, PlayerId } from './types';

export type UnitState = 'idle' | 'moving';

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
  };
}

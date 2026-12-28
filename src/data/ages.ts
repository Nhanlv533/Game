import type { ResourceCost } from './units';

export const AGE_2_CONFIG = {
  /** Cost to advance from Age 1 to Age 2 at a Town Center. */
  cost: {
    wood: 0,
    food: 500,
    gold: 200,
    stone: 0,
  } as ResourceCost,
  /** Research duration in seconds inside a Town Center. */
  researchTimeSec: 60,
  /** Refund ratio when cancelling an in-progress Age 2 upgrade (100%). */
  cancelRefundRate: 1.0,
  /** Stat bonus multiplier applied to all units (existing + newly trained) upon reaching Age 2 (+10%). */
  unitHpMultiplier: 1.1,
  unitAttackMultiplier: 1.1,
} as const;

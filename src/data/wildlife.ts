export type WildlifeKind = 'chicken' | 'duck' | 'lion';

export interface WildlifeStats {
  readonly kind: WildlifeKind;
  readonly maxHp: number;
  readonly attack: number;
  readonly attackIntervalSec: number;
  readonly range: number;
  readonly speed: number;
  readonly radius: number;
  /** Food left in the carcass when killed (villagers can harvest it). */
  readonly foodYield: number;
  /** Gather rate in food units per second when harvesting this carcass. */
  readonly gatherRate: number;
  /** Whether this animal actively aggros nearby units (true for lion, false for chicken/duck). */
  readonly aggressive: boolean;
  /** Aggro detection radius in tiles (predators only). */
  readonly aggroRange: number;
  /** Max distance from home anchor before predator breaks off pursuit and returns home. */
  readonly leashRange: number;
  /** Wander radius around home anchor in tiles. */
  readonly wanderRadius: number;
}

export const WILDLIFE_STATS: Record<WildlifeKind, WildlifeStats> = {
  chicken: {
    kind: 'chicken',
    maxHp: 5,
    attack: 0,
    attackIntervalSec: 0,
    range: 0,
    speed: 0.45,
    radius: 0.2,
    foodYield: 100,
    gatherRate: 0.91,
    aggressive: false,
    aggroRange: 0,
    leashRange: 4,
    wanderRadius: 2.4,
  },
  duck: {
    kind: 'duck',
    maxHp: 5,
    attack: 0,
    attackIntervalSec: 0,
    range: 0,
    speed: 0.5,
    radius: 0.2,
    foodYield: 100,
    gatherRate: 0.91,
    aggressive: false,
    aggroRange: 0,
    leashRange: 4.5,
    wanderRadius: 2.8,
  },
  lion: {
    kind: 'lion',
    maxHp: 45,
    attack: 6,
    attackIntervalSec: 1.25,
    range: 1,
    speed: 1.35,
    radius: 0.28,
    foodYield: 120,
    gatherRate: 0.91,
    aggressive: true,
    aggroRange: 4.5,
    leashRange: 8.0,
    wanderRadius: 2.2,
  },
};

export const WILDLIFE_GEN_CONFIG = {
  /** Near-base chicken flock count per player (mirrored symmetrically). */
  chickenCountPerPlayer: 4,
  chickenMinDist: 4.5,
  chickenMaxDist: 7.5,
  /** Secondary duck flock count per player (mirrored symmetrically). */
  duckCountPerPlayer: 4,
  duckMinDist: 8.5,
  duckMaxDist: 13.0,
  /** Neutral predator lion pairs (each pair mirrors across map center -> 2 * pairs total). */
  lionPairs: 4,
  /** Minimum distance from either Town Center so lions never spawn-camp starting villagers. */
  lionMinDistFromTc: 15,
  /** Wander interval bounds in seconds for idle animals. */
  wanderPauseMinSec: 2.5,
  wanderPauseMaxSec: 6.5,
  /** Maximum search radius when a villager finishes harvesting a carcass and looks for another nearby poultry. */
  autoHuntSearchRadius: 10,
} as const;

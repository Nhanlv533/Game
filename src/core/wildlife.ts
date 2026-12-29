import type { ResourceSourceKind } from '../data/resources';
import { WILDLIFE_GEN_CONFIG, WILDLIFE_STATS, type WildlifeKind } from '../data/wildlife';
import type { GameMap } from './map';
import type { SeededRng } from './rng';
import type { GridPos } from './types';

export type WildlifeState = 'idle' | 'wandering' | 'chasing' | 'attacking' | 'returning';

export interface Wildlife {
  readonly id: number;
  readonly kind: WildlifeKind;
  x: number;
  y: number;
  readonly homeX: number;
  readonly homeY: number;
  hp: number;
  readonly maxHp: number;
  readonly attack: number;
  readonly attackIntervalSec: number;
  readonly range: number;
  readonly speed: number;
  readonly radius: number;
  readonly foodYield: number;
  readonly aggressive: boolean;
  readonly aggroRange: number;
  readonly leashRange: number;
  readonly wanderRadius: number;
  state: WildlifeState;
  targetUnitId: number | null;
  wanderTarget: GridPos | null;
  wanderWaitSec: number;
  attackCooldown: number;
  attackFlashTicks: number;
  attackFlashTarget: GridPos | null;
}

export function createWildlife(
  id: number,
  kind: WildlifeKind,
  x: number,
  y: number,
  initialWaitSec: number = 1.5
): Wildlife {
  const stats = WILDLIFE_STATS[kind];
  return {
    id,
    kind,
    x,
    y,
    homeX: x,
    homeY: y,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    attack: stats.attack,
    attackIntervalSec: stats.attackIntervalSec,
    range: stats.range,
    speed: stats.speed,
    radius: stats.radius,
    foodYield: stats.foodYield,
    aggressive: stats.aggressive,
    aggroRange: stats.aggroRange,
    leashRange: stats.leashRange,
    wanderRadius: stats.wanderRadius,
    state: 'idle',
    targetUnitId: null,
    wanderTarget: null,
    wanderWaitSec: initialWaitSec,
    attackCooldown: 0,
    attackFlashTicks: 0,
    attackFlashTarget: null,
  };
}

export function carcassKindForWildlife(kind: WildlifeKind): ResourceSourceKind {
  switch (kind) {
    case 'chicken':
      return 'carcass_chicken';
    case 'duck':
      return 'carcass_duck';
    case 'lion':
      return 'carcass_lion';
  }
}

/**
 * Places symmetric flocks of passive poultry (chickens near base, ducks slightly further)
 * and neutral predator lions in midfield / outer expansion lanes for 2 to 4 players.
 */
export function placeSymmetricWildlife(
  map: GameMap,
  tcCenters: readonly GridPos[],
  rng: SeededRng,
  onSpawn: (kind: WildlifeKind, x: number, y: number) => void,
  lionPairs: number = WILDLIFE_GEN_CONFIG.lionPairs
): void {
  if (tcCenters.length === 2) {
    const tc0Center = tcCenters[0]!;
    const tc1Center = tcCenters[1]!;

    const spawnFlockPair = (
      kind: WildlifeKind,
      count: number,
      minDist: number,
      maxDist: number,
      angleRad: number
    ): void => {
      let anchor: GridPos | null = null;
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const spread = attempt < 15 ? 0.45 : Math.PI;
        const angle = angleRad + rng.nextFloat(-spread, spread);
        const dist = rng.nextFloat(minDist, maxDist);
        const tx = Math.floor(tc0Center.x + Math.cos(angle) * dist);
        const ty = Math.floor(tc0Center.y + Math.sin(angle) * dist);
        const mx = map.width - 1 - tx;
        const my = map.height - 1 - ty;
        if (tx < 2 || tx >= map.width - 2 || ty < 2 || ty >= map.height - 2) continue;
        if (!map.isPassable(tx, ty) || !map.isPassable(mx, my)) continue;
        anchor = { x: tx + 0.5, y: ty + 0.5 };
        break;
      }
      if (!anchor) return;

      let spawned = 0;
      for (let i = 0; i < count * 8 && spawned < count; i += 1) {
        const offAngle = (i / Math.max(1, count)) * Math.PI * 2 + rng.nextFloat(-0.4, 0.4);
        const offDist = i === 0 ? 0 : rng.nextFloat(0.6, 1.8);
        const x = anchor.x + Math.cos(offAngle) * offDist;
        const y = anchor.y + Math.sin(offAngle) * offDist;
        const tx = Math.floor(x);
        const ty = Math.floor(y);
        const mx = map.width - 1 - tx;
        const my = map.height - 1 - ty;
        if (!map.isPassable(tx, ty) || !map.isPassable(mx, my)) continue;
        onSpawn(kind, x, y);
        onSpawn(kind, map.width - x, map.height - y);
        spawned += 1;
      }
    };

    spawnFlockPair(
      'chicken',
      WILDLIFE_GEN_CONFIG.chickenCountPerPlayer,
      WILDLIFE_GEN_CONFIG.chickenMinDist,
      WILDLIFE_GEN_CONFIG.chickenMaxDist,
      -Math.PI * 0.15
    );
    spawnFlockPair(
      'duck',
      WILDLIFE_GEN_CONFIG.duckCountPerPlayer,
      WILDLIFE_GEN_CONFIG.duckMinDist,
      WILDLIFE_GEN_CONFIG.duckMaxDist,
      Math.PI * 0.45
    );
    void tc1Center;
  } else {
    const spawnFlockForTc = (
      tcCenter: GridPos,
      kind: WildlifeKind,
      count: number,
      minDist: number,
      maxDist: number,
      angleRad: number
    ): void => {
      let anchor: GridPos | null = null;
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const spread = attempt < 15 ? 0.45 : Math.PI;
        const angle = angleRad + rng.nextFloat(-spread, spread);
        const dist = rng.nextFloat(minDist, maxDist);
        const tx = Math.floor(tcCenter.x + Math.cos(angle) * dist);
        const ty = Math.floor(tcCenter.y + Math.sin(angle) * dist);
        if (tx < 2 || tx >= map.width - 2 || ty < 2 || ty >= map.height - 2) continue;
        if (!map.isPassable(tx, ty)) continue;
        anchor = { x: tx + 0.5, y: ty + 0.5 };
        break;
      }
      if (!anchor) return;

      let spawned = 0;
      for (let i = 0; i < count * 8 && spawned < count; i += 1) {
        const offAngle = (i / Math.max(1, count)) * Math.PI * 2 + rng.nextFloat(-0.4, 0.4);
        const offDist = i === 0 ? 0 : rng.nextFloat(0.6, 1.8);
        const x = anchor.x + Math.cos(offAngle) * offDist;
        const y = anchor.y + Math.sin(offAngle) * offDist;
        const tx = Math.floor(x);
        const ty = Math.floor(y);
        if (!map.isPassable(tx, ty)) continue;
        onSpawn(kind, x, y);
        spawned += 1;
      }
    };

    for (let idx = 0; idx < tcCenters.length; idx += 1) {
      const tcCenter = tcCenters[idx]!;
      spawnFlockForTc(
        tcCenter,
        'chicken',
        WILDLIFE_GEN_CONFIG.chickenCountPerPlayer,
        WILDLIFE_GEN_CONFIG.chickenMinDist,
        WILDLIFE_GEN_CONFIG.chickenMaxDist,
        -Math.PI * 0.15 + idx * (Math.PI * 0.5)
      );
      spawnFlockForTc(
        tcCenter,
        'duck',
        WILDLIFE_GEN_CONFIG.duckCountPerPlayer,
        WILDLIFE_GEN_CONFIG.duckMinDist,
        WILDLIFE_GEN_CONFIG.duckMaxDist,
        Math.PI * 0.45 + idx * (Math.PI * 0.5)
      );
    }
  }

  // Neutral Lions in midfield / outer expansion lanes (safe distance from all TCs)
  const effectiveMinDist = Math.min(
    WILDLIFE_GEN_CONFIG.lionMinDistFromTc,
    Math.max(10, Math.floor(Math.min(map.width, map.height) * 0.24))
  );
  const minDistSq = effectiveMinDist * effectiveMinDist;
  const placedLions: GridPos[] = [];
  for (let p = 0; p < lionPairs; p += 1) {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const tx = rng.nextInt(4, map.width - 4);
      const ty = rng.nextInt(4, map.height - 4);
      const mx = map.width - 1 - tx;
      const my = map.height - 1 - ty;
      if (tx === mx && ty === my) continue;
      if (!map.isPassable(tx, ty) || !map.isPassable(mx, my)) continue;

      const x = tx + 0.5;
      const y = ty + 0.5;
      const mxPos = map.width - x;
      const myPos = map.height - y;

      let tooCloseToTc = false;
      for (const tc of tcCenters) {
        if (
          (x - tc.x) ** 2 + (y - tc.y) ** 2 < minDistSq ||
          (mxPos - tc.x) ** 2 + (myPos - tc.y) ** 2 < minDistSq
        ) {
          tooCloseToTc = true;
          break;
        }
      }
      if (tooCloseToTc) continue;

      const tooClose = placedLions.some((other) => Math.hypot(other.x - x, other.y - y) < 8);
      if (tooClose) continue;

      placedLions.push({ x, y }, { x: mxPos, y: myPos });
      onSpawn('lion', x, y);
      onSpawn('lion', mxPos, myPos);
      break;
    }
  }
}

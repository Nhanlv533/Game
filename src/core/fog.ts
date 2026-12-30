import type { BuildingType } from '../data/buildings';
import {
  BUILDING_SIGHT_RANGE,
  UNIT_SIGHT_RANGE,
  VISION_CONFIG,
  type FogMode,
} from '../data/vision';
import type { Building } from './building';
import type { PlayerId } from './types';
import type { Unit } from './unit';

export const FOG_UNEXPLORED = 0 as const;
export const FOG_EXPLORED = 1 as const;
export const FOG_VISIBLE = 2 as const;

export type FogState = typeof FOG_UNEXPLORED | typeof FOG_EXPLORED | typeof FOG_VISIBLE;

export interface FogBuildingGhost {
  readonly id: number;
  readonly playerId: PlayerId;
  readonly type: BuildingType;
  readonly tx: number;
  readonly ty: number;
  readonly width: number;
  readonly height: number;
  readonly isComplete: boolean;
  readonly buildProgress: number;
  readonly walkable: boolean;
}

export interface CombatAlertPing {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  remainingSec: number;
  readonly durationSec: number;
}

interface TempRevealZone {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  remainingSec: number;
}

/** Precomputed (dx, dy) integer tile offsets for circular sight masks, keyed by rounded radius*2. */
const circleMaskCache = new Map<number, Int16Array>();

function getCircleMask(radius: number): Int16Array {
  const key = Math.round(radius * 2);
  const cached = circleMaskCache.get(key);
  if (cached) return cached;

  const r = key / 2;
  const rSq = r * r;
  const rCeil = Math.ceil(r);
  const coords: number[] = [];
  for (let dy = -rCeil; dy <= rCeil; dy += 1) {
    for (let dx = -rCeil; dx <= rCeil; dx += 1) {
      if (dx * dx + dy * dy <= rSq) {
        coords.push(dx, dy);
      }
    }
  }
  const arr = new Int16Array(coords);
  circleMaskCache.set(key, arr);
  return arr;
}

const ALL_PLAYER_IDS: readonly PlayerId[] = [0, 1, 2, 3];

export class FogOfWarSystem {
  readonly width: number;
  readonly height: number;
  private mode: FogMode = 'standard';
  private readonly grids: Record<PlayerId, Uint8Array>;
  private readonly buildingGhosts: Record<PlayerId, Map<number, FogBuildingGhost>>;
  private readonly tempReveals: Record<PlayerId, TempRevealZone[]>;
  private readonly combatAlerts: Record<PlayerId, CombatAlertPing[]>;
  private nextAlertId = 1;
  private version = 0;

  constructor(width: number, height: number, mode: FogMode = 'standard') {
    this.width = width;
    this.height = height;
    const size = width * height;
    this.grids = {
      0: new Uint8Array(size),
      1: new Uint8Array(size),
      2: new Uint8Array(size),
      3: new Uint8Array(size),
    };
    this.buildingGhosts = {
      0: new Map(),
      1: new Map(),
      2: new Map(),
      3: new Map(),
    };
    this.tempReveals = { 0: [], 1: [], 2: [], 3: [] };
    this.combatAlerts = { 0: [], 1: [], 2: [], 3: [] };
    this.reset(mode);
  }

  getMode(): FogMode {
    return this.mode;
  }

  getVersion(): number {
    return this.version;
  }

  reset(mode: FogMode = 'standard'): void {
    this.mode = mode;
    const fillVal =
      mode === 'revealed'
        ? FOG_VISIBLE
        : mode === 'explored'
          ? FOG_EXPLORED
          : FOG_UNEXPLORED;

    for (const pid of ALL_PLAYER_IDS) {
      this.grids[pid].fill(fillVal);
      this.buildingGhosts[pid].clear();
      this.tempReveals[pid].length = 0;
      this.combatAlerts[pid].length = 0;
    }
    this.version += 1;
  }

  getGrid(playerId: PlayerId): Uint8Array {
    return this.grids[playerId];
  }

  getTileState(playerId: PlayerId, tx: number, ty: number): FogState {
    if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) {
      return FOG_UNEXPLORED;
    }
    return this.grids[playerId][ty * this.width + tx] as FogState;
  }

  isTileVisible(playerId: PlayerId, tx: number, ty: number): boolean {
    return this.getTileState(playerId, tx, ty) === FOG_VISIBLE;
  }

  isTileExplored(playerId: PlayerId, tx: number, ty: number): boolean {
    return this.getTileState(playerId, tx, ty) >= FOG_EXPLORED;
  }

  isPointVisible(playerId: PlayerId, x: number, y: number): boolean {
    const tx = Math.max(0, Math.min(this.width - 1, Math.floor(x)));
    const ty = Math.max(0, Math.min(this.height - 1, Math.floor(y)));
    return this.isTileVisible(playerId, tx, ty);
  }

  isBuildingVisible(
    playerId: PlayerId,
    building: Pick<Building, 'playerId' | 'tx' | 'ty' | 'width' | 'height'>,
    areAllies: (a: PlayerId, b: PlayerId) => boolean
  ): boolean {
    if (areAllies(playerId, building.playerId)) {
      return true;
    }
    for (let dy = 0; dy < building.height; dy += 1) {
      for (let dx = 0; dx < building.width; dx += 1) {
        if (this.isTileVisible(playerId, building.tx + dx, building.ty + dy)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Returns last-seen enemy building ghosts currently shrouded in Explored fog
   * (excludes ghosts whose footprint is currently live-visible).
   */
  getHiddenBuildingGhosts(playerId: PlayerId): FogBuildingGhost[] {
    if (this.mode === 'revealed') {
      return [];
    }
    const out: FogBuildingGhost[] = [];
    for (const ghost of this.buildingGhosts[playerId].values()) {
      let anyVisible = false;
      for (let dy = 0; dy < ghost.height && !anyVisible; dy += 1) {
        for (let dx = 0; dx < ghost.width; dx += 1) {
          if (this.isTileVisible(playerId, ghost.tx + dx, ghost.ty + dy)) {
            anyVisible = true;
            break;
          }
        }
      }
      if (!anyVisible) {
        out.push(ghost);
      }
    }
    return out;
  }

  /** Returns all remembered enemy buildings (both live-visible and explored ghosts). */
  getAllRememberedBuildings(playerId: PlayerId): readonly FogBuildingGhost[] {
    return Array.from(this.buildingGhosts[playerId].values());
  }

  getCombatAlerts(playerId: PlayerId): readonly CombatAlertPing[] {
    return this.combatAlerts[playerId];
  }

  registerTempReveal(
    viewerId: PlayerId,
    x: number,
    y: number,
    radius: number = VISION_CONFIG.attackerRevealRadius,
    durationSec: number = VISION_CONFIG.attackerRevealSec
  ): void {
    if (this.mode === 'revealed') return;
    const list = this.tempReveals[viewerId];
    for (const zone of list) {
      if (Math.hypot(zone.x - x, zone.y - y) <= 2) {
        zone.remainingSec = Math.max(zone.remainingSec, durationSec);
        return;
      }
    }
    list.push({ x, y, radius, remainingSec: durationSec });
  }

  registerCombatAlert(victimId: PlayerId, x: number, y: number): void {
    const list = this.combatAlerts[victimId];
    const mergeSq = VISION_CONFIG.combatAlertMergeRadius ** 2;
    for (const alert of list) {
      const elapsed = alert.durationSec - alert.remainingSec;
      if (
        elapsed < VISION_CONFIG.combatAlertCooldownSec &&
        (alert.x - x) ** 2 + (alert.y - y) ** 2 <= mergeSq
      ) {
        return;
      }
    }
    list.push({
      id: this.nextAlertId++,
      x,
      y,
      remainingSec: VISION_CONFIG.combatAlertDurationSec,
      durationSec: VISION_CONFIG.combatAlertDurationSec,
    });
  }

  tickTimers(dtSec: number): void {
    for (const pid of ALL_PLAYER_IDS) {
      const reveals = this.tempReveals[pid];
      for (let i = reveals.length - 1; i >= 0; i -= 1) {
        reveals[i]!.remainingSec -= dtSec;
        if (reveals[i]!.remainingSec <= 0) {
          reveals.splice(i, 1);
        }
      }
      const alerts = this.combatAlerts[pid];
      for (let i = alerts.length - 1; i >= 0; i -= 1) {
        alerts[i]!.remainingSec -= dtSec;
        if (alerts[i]!.remainingSec <= 0) {
          alerts.splice(i, 1);
        }
      }
    }
  }

  recompute(
    activePlayers: readonly PlayerId[],
    units: readonly Unit[],
    buildings: readonly Building[],
    areAllies: (a: PlayerId, b: PlayerId) => boolean,
    matchEnded: boolean
  ): void {
    const revealEverything = this.mode === 'revealed' || matchEnded;
    if (revealEverything) {
      for (const pid of activePlayers) {
        this.grids[pid].fill(FOG_VISIBLE);
        this.buildingGhosts[pid].clear();
      }
      this.version += 1;
      return;
    }

    const size = this.width * this.height;
    for (const pid of activePlayers) {
      const grid = this.grids[pid];
      // Step 1: Demote previously visible tiles to explored
      for (let i = 0; i < size; i += 1) {
        if (grid[i] === FOG_VISIBLE) {
          grid[i] = FOG_EXPLORED;
        }
      }

      // Step 2: Stamp sight circles of own + allied units
      for (const u of units) {
        if (u.hp <= 0 || !areAllies(pid, u.playerId)) continue;
        const sight = UNIT_SIGHT_RANGE[u.type];
        this.stampCircle(grid, Math.floor(u.x), Math.floor(u.y), sight);
      }

      // Step 3: Stamp sight circles of own + allied buildings
      for (const b of buildings) {
        if (b.hp <= 0 || !areAllies(pid, b.playerId)) continue;
        const sight = b.isComplete
          ? BUILDING_SIGHT_RANGE[b.type]
          : VISION_CONFIG.incompleteBuildingSight;
        const cx = Math.floor(b.tx + b.width * 0.5);
        const cy = Math.floor(b.ty + b.height * 0.5);
        this.stampCircle(grid, cx, cy, sight);
      }

      // Step 4: Stamp temporary attacker-reveal circles
      for (const zone of this.tempReveals[pid]) {
        this.stampCircle(grid, Math.floor(zone.x), Math.floor(zone.y), zone.radius);
      }

      // Step 5: Sync remembered enemy building ghosts
      const ghosts = this.buildingGhosts[pid];
      const liveById = new Map<number, Building>();
      for (const b of buildings) {
        if (b.hp <= 0) continue;
        liveById.set(b.id, b);
        if (areAllies(pid, b.playerId)) continue;
        if (this.isBuildingVisible(pid, b, areAllies)) {
          ghosts.set(b.id, {
            id: b.id,
            playerId: b.playerId,
            type: b.type,
            tx: b.tx,
            ty: b.ty,
            width: b.width,
            height: b.height,
            isComplete: b.isComplete,
            buildProgress: b.buildProgress,
            walkable: b.walkable,
          });
        }
      }

      // Prune destroyed ghosts ONLY once we regain live vision on their tiles
      for (const [ghostId, ghost] of Array.from(ghosts.entries())) {
        if (liveById.has(ghostId)) continue;
        let seenEmpty = false;
        for (let dy = 0; dy < ghost.height && !seenEmpty; dy += 1) {
          for (let dx = 0; dx < ghost.width; dx += 1) {
            if (this.isTileVisible(pid, ghost.tx + dx, ghost.ty + dy)) {
              seenEmpty = true;
              break;
            }
          }
        }
        if (seenEmpty) {
          ghosts.delete(ghostId);
        }
      }
    }
    this.version += 1;
  }

  private stampCircle(grid: Uint8Array, cx: number, cy: number, radius: number): void {
    const mask = getCircleMask(radius);
    const w = this.width;
    const h = this.height;
    for (let i = 0; i < mask.length; i += 2) {
      const tx = cx + mask[i]!;
      const ty = cy + mask[i + 1]!;
      if (tx >= 0 && tx < w && ty >= 0 && ty < h) {
        grid[ty * w + tx] = FOG_VISIBLE;
      }
    }
  }
}

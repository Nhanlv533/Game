import { AGE_2_CONFIG } from '../data/ages';
import { BUILDING_CONFIG, BUILDING_STATS, type BuildingType } from '../data/buildings';
import { COMBAT_CONFIG, computeUnitDamage, TOWER_COMBAT_STATS } from '../data/combat';
import { MOVEMENT_CONFIG, SIMULATION_CONFIG } from '../data/config';
import {
  MAP_SIZE_SPECS,
  resolveTeamGroup,
  type MatchConfig,
  type PlayerColorId,
} from '../data/match';
import {
  CHEAT_RESOURCE_CONFIG,
  createEmptyResourcePool,
  createResourcePool,
  defaultSourceKindForType,
  RESOURCE_GATHER_CONFIG,
  RESOURCE_GEN_CONFIG,
  RESOURCE_SOURCE_STATS,
  RESOURCE_STATS,
  RESOURCE_TYPES,
  STARTING_RESOURCES,
  type ResourcePool,
  type ResourceSourceKind,
  type ResourceType,
} from '../data/resources';
import { STAGE2_INITIAL_ARMY, UNIT_STATS, type ResourceCost, type UnitType } from '../data/units';
import { VISION_CONFIG, type FogMode } from '../data/vision';
import { WILDLIFE_GEN_CONFIG, type WildlifeKind } from '../data/wildlife';
import {
  createBuilding,
  distanceToBuildingAABB,
  getBuildingCenter,
  getBuildingPerimeterTiles,
  type Building,
} from './building';
import type { CheatResourceTarget } from './cheat';
import {
  FogOfWarSystem,
  type CombatAlertPing,
  type FogBuildingGhost,
  type FogState,
} from './fog';
import { computeFormationTargets } from './formation';
import type { GameMap } from './map';
import { findNearestPassableTile, findPath, hasClearLineOfSight } from './pathfinding';
import {
  createProjectile,
  distancePointToSegment,
  segmentIntersectsBuilding,
  type Projectile,
} from './projectile';
import {
  createResourceNode,
  distanceToResourceAABB,
  getResourceAdjacentPassableTiles,
  placeFishingPondAroundCenter,
  placeResourceClusterAroundCenter,
  placeSymmetricFishingPond,
  placeSymmetricResourceCluster,
  type ResourceNode,
} from './resource';
import { SeededRng } from './rng';
import type {
  Command,
  CoreSoundEvent,
  CoreSoundEventKind,
  GameNotification,
  GridPos,
  MatchOutcome,
  NotificationCode,
  PlayerId,
  TilePos,
} from './types';
import { createUnit, type Unit, type UnitState, type VillagerRole } from './unit';
import {
  carcassKindForWildlife,
  createWildlife,
  placeSymmetricWildlife,
  type Wildlife,
} from './wildlife';

type WalkingUnitState =
  | 'moving'
  | 'moving_to_resource'
  | 'returning_resource'
  | 'moving_to_build'
  | 'moving_to_repair'
  | 'moving_to_farm'
  | 'attacking'
  | 'attack_moving';

function roleForResourceSource(sourceKind: ResourceSourceKind): VillagerRole {
  switch (sourceKind) {
    case 'tree':
      return 'lumberjack';
    case 'gold':
    case 'stone':
      return 'miner';
    case 'berry':
      return 'forager';
    case 'fish':
      return 'fisher';
    case 'carcass_chicken':
    case 'carcass_duck':
    case 'carcass_lion':
      return 'hunter';
  }
}

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isUnitWalking(unit: Unit): boolean {
  const s = unit.state;
  if (s === 'attacking') {
    return unit.path.length > 0;
  }
  return (
    s === 'moving' ||
    s === 'moving_to_resource' ||
    s === 'returning_resource' ||
    s === 'moving_to_build' ||
    s === 'moving_to_repair' ||
    s === 'moving_to_farm' ||
    s === 'attack_moving'
  );
}

export interface InitialMatchOptions {
  readonly player0Villagers?: number;
  readonly player1Villagers?: number;
  readonly matchConfig?: MatchConfig;
}

export interface PopulationInfo {
  readonly used: number;
  readonly cap: number;
  readonly maxCap: number;
}

export interface PlacementCheckResult {
  readonly valid: boolean;
  readonly reason?: NotificationCode;
}

export interface ResourceAccounting {
  readonly inStockpiles: ResourcePool;
  readonly carriedByUnits: ResourcePool;
  readonly remainingInNodes: ResourcePool;
  readonly discarded: ResourcePool;
  readonly spent: ResourcePool;
  readonly farmGenerated: ResourcePool;
  readonly wildlifeGenerated: ResourcePool;
  readonly cheatGranted: ResourcePool;
  readonly grandTotal: ResourcePool;
}

export class GameWorld {
  readonly map: GameMap;
  readonly rng: SeededRng;
  readonly fog: FogOfWarSystem;

  private readonly units: Unit[] = [];
  private readonly unitById = new Map<number, Unit>();
  private readonly buildings: Building[] = [];
  private readonly buildingById = new Map<number, Building>();
  private readonly buildingByTile = new Map<number, Building>();
  private readonly resources: ResourceNode[] = [];
  private readonly resourceById = new Map<number, ResourceNode>();
  private readonly resourceByTile = new Map<number, ResourceNode>();
  private readonly wildlife: Wildlife[] = [];
  private readonly wildlifeById = new Map<number, Wildlife>();
  private readonly projectiles: Projectile[] = [];
  private readonly commandQueue: Command[] = [];
  private readonly notifications: GameNotification[] = [];
  private readonly soundEvents: CoreSoundEvent[] = [];

  private activePlayers: PlayerId[] = [0, 1];
  private readonly playerTeamGroup: Record<PlayerId, number> = {
    0: 1,
    1: 2,
    2: 3,
    3: 4,
  };
  private readonly playerColorId: Record<PlayerId, PlayerColorId> = {
    0: 'blue',
    1: 'red',
    2: 'gold',
    3: 'purple',
  };
  private readonly eliminatedPlayers = new Set<PlayerId>();

  private readonly playerResources: Record<PlayerId, ResourcePool> = {
    0: createResourcePool(STARTING_RESOURCES),
    1: createResourcePool(STARTING_RESOURCES),
    2: createResourcePool(STARTING_RESOURCES),
    3: createResourcePool(STARTING_RESOURCES),
  };
  private readonly playerAge: Record<PlayerId, 1 | 2> = {
    0: 1,
    1: 1,
    2: 1,
    3: 1,
  };
  private readonly discardedResources: ResourcePool = createEmptyResourcePool();
  private readonly spentResources: ResourcePool = createEmptyResourcePool();
  private readonly farmGeneratedResources: ResourcePool = createEmptyResourcePool();
  private readonly wildlifeGeneratedResources: ResourcePool = createEmptyResourcePool();
  private readonly cheatGrantedResources: ResourcePool = createEmptyResourcePool();

  private matchOutcome: MatchOutcome = {
    status: 'playing',
    winner: null,
    winningTeam: null,
    winnerPlayerIds: [],
    reason: null,
  };

  private nextUnitId = 1;
  private nextBuildingId = 1;
  private nextResourceId = 1;
  private nextWildlifeId = 1;
  private nextProjectileId = 1;
  private tick = 0;

  constructor(map: GameMap, seed: number = map.seed) {
    this.map = map;
    this.rng = new SeededRng(seed);
    this.fog = new FogOfWarSystem(map.width, map.height, 'standard');
  }

  getFogMode(): FogMode {
    return this.fog.getMode();
  }

  setFogMode(mode: FogMode): void {
    this.fog.reset(mode);
    this.recomputeFog();
  }

  getFogState(playerId: PlayerId, tx: number, ty: number): FogState {
    return this.fog.getTileState(playerId, tx, ty);
  }

  isTileVisibleTo(playerId: PlayerId, tx: number, ty: number): boolean {
    return this.fog.isTileVisible(playerId, tx, ty);
  }

  isTileExploredBy(playerId: PlayerId, tx: number, ty: number): boolean {
    return this.fog.isTileExplored(playerId, tx, ty);
  }

  isPointVisibleTo(playerId: PlayerId, x: number, y: number): boolean {
    return this.fog.isPointVisible(playerId, x, y);
  }

  isUnitVisibleTo(playerId: PlayerId, unit: Unit): boolean {
    return this.areAllies(playerId, unit.playerId) || this.fog.isPointVisible(playerId, unit.x, unit.y);
  }

  isBuildingVisibleTo(playerId: PlayerId, building: Building): boolean {
    return this.fog.isBuildingVisible(playerId, building, (a, b) => this.areAllies(a, b));
  }

  isWildlifeVisibleTo(playerId: PlayerId, animal: Wildlife): boolean {
    return this.fog.isPointVisible(playerId, animal.x, animal.y);
  }

  isProjectileVisibleTo(playerId: PlayerId, projectile: Projectile): boolean {
    return (
      this.areAllies(playerId, projectile.playerId) ||
      this.fog.isPointVisible(playerId, projectile.x, projectile.y)
    );
  }

  getHiddenBuildingGhosts(playerId: PlayerId): FogBuildingGhost[] {
    return this.fog.getHiddenBuildingGhosts(playerId);
  }

  getCombatAlerts(playerId: PlayerId): readonly CombatAlertPing[] {
    return this.fog.getCombatAlerts(playerId);
  }

  recomputeFog(): void {
    this.fog.recompute(
      this.activePlayers,
      this.units,
      this.buildings,
      (a, b) => this.areAllies(a, b),
      this.matchOutcome.status === 'ended'
    );
  }

  getIdleVillagers(playerId: PlayerId): Unit[] {
    const out: Unit[] = [];
    for (const u of this.units) {
      if (u.playerId === playerId && u.type === 'villager' && u.state === 'idle' && u.hp > 0) {
        out.push(u);
      }
    }
    out.sort((a, b) => a.id - b.id);
    return out;
  }

  getActivePlayers(): readonly PlayerId[] {
    return this.activePlayers;
  }

  getPlayerTeamGroup(playerId: PlayerId): number {
    return this.playerTeamGroup[playerId];
  }

  getPlayerColorId(playerId: PlayerId): PlayerColorId {
    return this.playerColorId[playerId];
  }

  setPlayerTeamGroup(playerId: PlayerId, teamGroup: number): void {
    this.playerTeamGroup[playerId] = teamGroup;
  }

  setPlayerColorId(playerId: PlayerId, colorId: PlayerColorId): void {
    this.playerColorId[playerId] = colorId;
  }

  areAllies(a: PlayerId, b: PlayerId): boolean {
    return a === b || this.playerTeamGroup[a] === this.playerTeamGroup[b];
  }

  areEnemies(a: PlayerId, b: PlayerId): boolean {
    return !this.areAllies(a, b);
  }

  isPlayerEliminated(playerId: PlayerId): boolean {
    return this.eliminatedPlayers.has(playerId);
  }

  isPlayerSpectating(playerId: PlayerId): boolean {
    return this.matchOutcome.status === 'playing' && this.eliminatedPlayers.has(playerId);
  }

  hasSurvivingAllies(playerId: PlayerId): boolean {
    return this.activePlayers.some(
      (other) =>
        other !== playerId &&
        this.areAllies(playerId, other) &&
        !this.eliminatedPlayers.has(other)
    );
  }

  getTick(): number {
    return this.tick;
  }

  getMatchOutcome(): MatchOutcome {
    return this.matchOutcome;
  }

  getProjectiles(): readonly Projectile[] {
    return this.projectiles;
  }

  getWildlife(): readonly Wildlife[] {
    return this.wildlife;
  }

  getWildlifeById(id: number): Wildlife | undefined {
    return this.wildlifeById.get(id);
  }

  getUnits(): readonly Unit[] {
    return this.units;
  }

  getUnit(id: number): Unit | undefined {
    return this.unitById.get(id);
  }

  getBuildings(): readonly Building[] {
    return this.buildings;
  }

  getBuilding(id: number): Building | undefined {
    return this.buildingById.get(id);
  }

  getBuildingAtTile(tx: number, ty: number): Building | undefined {
    if (!this.map.inBounds(tx, ty)) {
      return undefined;
    }
    return this.buildingByTile.get(ty * this.map.width + tx);
  }

  getResources(): readonly ResourceNode[] {
    return this.resources;
  }

  getResource(id: number): ResourceNode | undefined {
    return this.resourceById.get(id);
  }

  getResourceAtTile(tx: number, ty: number): ResourceNode | undefined {
    if (!this.map.inBounds(tx, ty)) {
      return undefined;
    }
    return this.resourceByTile.get(ty * this.map.width + tx);
  }

  getPlayerResources(playerId: PlayerId): Readonly<ResourcePool> {
    return this.playerResources[playerId];
  }

  setPlayerResources(playerId: PlayerId, pool: ResourceCost): void {
    this.playerResources[playerId] = createResourcePool(pool);
  }

  getPlayerAge(playerId: PlayerId): 1 | 2 {
    return this.playerAge[playerId];
  }

  isPlayerAdvancingAge(playerId: PlayerId): boolean {
    return this.buildings.some((b) => b.playerId === playerId && b.ageResearchActive);
  }

  setPlayerAge(playerId: PlayerId, age: 1 | 2): void {
    this.playerAge[playerId] = age;
  }

  getPopulation(playerId: PlayerId): PopulationInfo {
    let used = 0;
    for (const u of this.units) {
      if (u.playerId === playerId) {
        used += 1;
      }
    }

    let rawCap = 0;
    for (const b of this.buildings) {
      if (b.playerId === playerId && b.isComplete) {
        rawCap += BUILDING_STATS[b.type].populationBonus;
      }
    }

    return {
      used,
      cap: Math.min(BUILDING_CONFIG.maxPopulation, rawCap),
      maxCap: BUILDING_CONFIG.maxPopulation,
    };
  }

  drainNotifications(playerId?: PlayerId): GameNotification[] {
    if (playerId === undefined) {
      return this.notifications.splice(0, this.notifications.length);
    }
    const matched: GameNotification[] = [];
    const remaining: GameNotification[] = [];
    for (const n of this.notifications) {
      if (n.playerId === playerId) {
        matched.push(n);
      } else {
        remaining.push(n);
      }
    }
    this.notifications.length = 0;
    this.notifications.push(...remaining);
    return matched;
  }

  private emitNotification(playerId: PlayerId, code: NotificationCode): void {
    this.notifications.push({ playerId, code });
  }

  drainSoundEvents(viewerId: PlayerId): CoreSoundEvent[] {
    if (this.soundEvents.length === 0) {
      return [];
    }
    const drained = this.soundEvents.splice(0, this.soundEvents.length);
    const out: CoreSoundEvent[] = [];
    for (const ev of drained) {
      if (
        ev.kind === 'build_place' ||
        ev.kind === 'build_complete' ||
        ev.kind === 'train_complete' ||
        ev.kind === 'under_attack'
      ) {
        if (ev.playerId === viewerId) {
          out.push(ev);
        }
        continue;
      }
      if (ev.kind === 'age_up') {
        if (this.areAllies(viewerId, ev.playerId)) {
          out.push(ev);
        }
        continue;
      }
      // Spatial combat sounds (melee_hit, arrow_shot): play only if own/ally or visible in Fog
      if (
        this.areAllies(viewerId, ev.playerId) ||
        (ev.pos !== undefined && this.fog.isPointVisible(viewerId, ev.pos.x, ev.pos.y))
      ) {
        out.push(ev);
      }
    }
    return out;
  }

  private emitSoundEvent(kind: CoreSoundEventKind, playerId: PlayerId, pos?: GridPos): void {
    // Cap buffered sound events so long headless simulations never accumulate unbounded memory
    if (this.soundEvents.length >= 64) {
      return;
    }
    this.soundEvents.push({ kind, playerId, pos });
  }

  hasResources(playerId: PlayerId, cost: ResourceCost): boolean {
    const pool = this.playerResources[playerId];
    return (
      pool.wood >= cost.wood &&
      pool.food >= cost.food &&
      pool.gold >= cost.gold &&
      pool.stone >= cost.stone
    );
  }

  private deductResources(playerId: PlayerId, cost: ResourceCost): void {
    const pool = this.playerResources[playerId];
    for (const type of RESOURCE_TYPES) {
      const amt = cost[type];
      if (amt > 0) {
        pool[type] -= amt;
        this.spentResources[type] += amt;
      }
    }
  }

  private refundResources(playerId: PlayerId, refund: ResourceCost): void {
    const pool = this.playerResources[playerId];
    for (const type of RESOURCE_TYPES) {
      const amt = refund[type];
      if (amt > 0) {
        pool[type] += amt;
        this.spentResources[type] -= amt;
      }
    }
  }

  /**
   * Pure geometric & occupancy check for whether a building footprint can be placed at (tx, ty).
   * Rejects out-of-bounds, non-grass terrain, any existing building (including walkable farms),
   * any resource node, or any unit standing inside the footprint (for non-walkable buildings).
   */
  canPlaceBuildingAt(buildingType: BuildingType, tx: number, ty: number): boolean {
    const stats = BUILDING_STATS[buildingType];
    if (!Number.isInteger(tx) || !Number.isInteger(ty)) {
      return false;
    }

    for (let dy = 0; dy < stats.height; dy += 1) {
      for (let dx = 0; dx < stats.width; dx += 1) {
        const x = tx + dx;
        const y = ty + dy;
        if (!this.map.inBounds(x, y)) {
          return false;
        }
        if (this.map.getTile(x, y) !== 'grass') {
          return false;
        }
        const key = y * this.map.width + x;
        if (this.buildingByTile.has(key) || this.resourceByTile.has(key)) {
          return false;
        }
        if (!this.map.isPassable(x, y)) {
          return false;
        }
      }
    }

    if (!stats.walkable) {
      for (const u of this.units) {
        const ux = Math.floor(u.x);
        const uy = Math.floor(u.y);
        if (ux >= tx && ux < tx + stats.width && uy >= ty && uy < ty + stats.height) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Full placement validation including Age requirement, tile/entity blocking, and resource cost.
   */
  canPlaceBuilding(
    playerId: PlayerId,
    buildingType: BuildingType,
    tx: number,
    ty: number
  ): PlacementCheckResult {
    const stats = BUILDING_STATS[buildingType];
    if (this.playerAge[playerId] < stats.requiredAge) {
      return { valid: false, reason: 'requires_age_2' };
    }
    if (!this.canPlaceBuildingAt(buildingType, tx, ty)) {
      return { valid: false, reason: 'placement_blocked' };
    }
    if (!this.hasResources(playerId, stats.cost)) {
      return { valid: false, reason: 'insufficient_resources' };
    }
    return { valid: true };
  }

  getDiscardedResources(): Readonly<ResourcePool> {
    return this.discardedResources;
  }

  /**
   * Grants resources to a player via the explicit in-match command bar (human player only)
   * while recording the grant transparently in resource accounting.
   */
  grantCheatResources(
    playerId: PlayerId,
    target: CheatResourceTarget,
    amount: number
  ): boolean {
    if (
      !Number.isSafeInteger(amount) ||
      amount < CHEAT_RESOURCE_CONFIG.minAmount ||
      amount > CHEAT_RESOURCE_CONFIG.maxAmount
    ) {
      return false;
    }
    const pool = this.playerResources[playerId];
    if (target === 'all') {
      for (const type of RESOURCE_TYPES) {
        pool[type] += amount;
        this.cheatGrantedResources[type] += amount;
      }
      return true;
    }
    pool[target] += amount;
    this.cheatGrantedResources[target] += amount;
    return true;
  }

  /**
   * Computes exact integer conservation totals across stockpiles, villager cargo,
   * live resource nodes, discarded cargo, net spent resources, and farm/wildlife/cheat sources.
   */
  getResourceAccounting(): ResourceAccounting {
    const inStockpiles = createEmptyResourcePool();
    const carriedByUnits = createEmptyResourcePool();
    const remainingInNodes = createEmptyResourcePool();
    const discarded = createResourcePool(this.discardedResources);
    const spent = createResourcePool(this.spentResources);
    const farmGenerated = createResourcePool(this.farmGeneratedResources);
    const wildlifeGenerated = createResourcePool(this.wildlifeGeneratedResources);
    const cheatGranted = createResourcePool(this.cheatGrantedResources);
    const grandTotal = createEmptyResourcePool();

    for (const type of RESOURCE_TYPES) {
      let sum = 0;
      for (const pid of this.activePlayers) {
        sum += this.playerResources[pid][type];
      }
      inStockpiles[type] = sum;
    }

    for (const u of this.units) {
      if (u.carryType !== null && u.carryAmount > 0) {
        carriedByUnits[u.carryType] += u.carryAmount;
      }
    }

    for (const node of this.resources) {
      remainingInNodes[node.type] += node.remaining;
    }

    for (const type of RESOURCE_TYPES) {
      grandTotal[type] =
        inStockpiles[type] +
        carriedByUnits[type] +
        remainingInNodes[type] +
        discarded[type] +
        spent[type] -
        farmGenerated[type] -
        wildlifeGenerated[type] -
        cheatGranted[type];
    }

    return {
      inStockpiles,
      carriedByUnits,
      remainingInNodes,
      discarded,
      spent,
      farmGenerated,
      wildlifeGenerated,
      cheatGranted,
      grandTotal,
    };
  }

  spawnUnit(playerId: PlayerId, type: UnitType, x: number, y: number): Unit {
    const pad = MOVEMENT_CONFIG.mapEdgePadding;
    const clampedX = clampFloat(x, pad, this.map.width - pad);
    const clampedY = clampFloat(y, pad, this.map.height - pad);
    const unit = createUnit(this.nextUnitId++, playerId, type, clampedX, clampedY);
    if (this.playerAge[playerId] >= 2) {
      unit.maxHp = Math.round(unit.maxHp * AGE_2_CONFIG.unitHpMultiplier);
      unit.hp = unit.maxHp;
      unit.attack = Math.round(unit.attack * AGE_2_CONFIG.unitAttackMultiplier);
    }
    this.resolveTerrainCollisions(unit);
    this.units.push(unit);
    this.unitById.set(unit.id, unit);
    return unit;
  }

  spawnWildlife(kind: WildlifeKind, x: number, y: number): Wildlife {
    const pad = MOVEMENT_CONFIG.mapEdgePadding;
    const clampedX = clampFloat(x, pad, this.map.width - pad);
    const clampedY = clampFloat(y, pad, this.map.height - pad);
    const initialWait = this.rng.nextFloat(
      WILDLIFE_GEN_CONFIG.wanderPauseMinSec,
      WILDLIFE_GEN_CONFIG.wanderPauseMaxSec
    );
    const animal = createWildlife(this.nextWildlifeId++, kind, clampedX, clampedY, initialWait);
    this.wildlife.push(animal);
    this.wildlifeById.set(animal.id, animal);
    return animal;
  }

  addBuilding(
    playerId: PlayerId,
    type: BuildingType,
    tx: number,
    ty: number,
    isComplete: boolean = true
  ): Building {
    const building = createBuilding(this.nextBuildingId++, playerId, type, tx, ty, isComplete);
    this.buildings.push(building);
    this.buildingById.set(building.id, building);

    for (let dy = 0; dy < building.height; dy += 1) {
      for (let dx = 0; dx < building.width; dx += 1) {
        const bx = tx + dx;
        const by = ty + dy;
        if (this.map.inBounds(bx, by)) {
          this.buildingByTile.set(by * this.map.width + bx, building);
        }
        if (!building.walkable) {
          this.map.setTileBlocked(bx, by, true);
        }
      }
    }

    // Nudge any edge-clipping units cleanly outside a newly blocked footprint
    if (!building.walkable) {
      for (const u of this.units) {
        if (distanceToBuildingAABB(u.x, u.y, building) < u.radius + 0.05) {
          this.resolveTerrainCollisions(u);
        }
      }
    }

    return building;
  }

  private removeBuilding(building: Building): void {
    const idx = this.buildings.indexOf(building);
    if (idx !== -1) {
      this.buildings.splice(idx, 1);
    }
    this.buildingById.delete(building.id);

    for (let dy = 0; dy < building.height; dy += 1) {
      for (let dx = 0; dx < building.width; dx += 1) {
        const bx = building.tx + dx;
        const by = building.ty + dy;
        if (this.map.inBounds(bx, by)) {
          this.buildingByTile.delete(by * this.map.width + bx);
        }
        if (!building.walkable) {
          this.map.setTileBlocked(bx, by, false);
        }
      }
    }

    for (const u of this.units) {
      if (u.queuedBuildIds.length > 0) {
        u.queuedBuildIds = u.queuedBuildIds.filter((id) => id !== building.id);
      }
      if (u.targetDropoffId === building.id) {
        u.targetDropoffId = null;
      }
      if (u.targetBuildingId === building.id) {
        u.targetBuildingId = null;
      }
    }
  }

  addResourceNode(
    type: ResourceType,
    tx: number,
    ty: number,
    amount?: number,
    sourceKind: ResourceSourceKind = defaultSourceKindForType(type)
  ): ResourceNode | null {
    if (!this.map.inBounds(tx, ty)) {
      return null;
    }
    const key = ty * this.map.width + tx;
    if (this.resourceByTile.has(key) || this.buildingByTile.has(key)) {
      return null;
    }

    if (sourceKind === 'fish') {
      if (this.map.getTile(tx, ty) !== 'water') {
        return null;
      }
    } else {
      if (this.map.getTile(tx, ty) === 'forest') {
        this.map.setTerrain(tx, ty, 'grass');
      }
      if (!this.map.isPassable(tx, ty)) {
        return null;
      }
    }

    const resolvedAmount = amount ?? RESOURCE_SOURCE_STATS[sourceKind].initialAmount;
    const node = createResourceNode(this.nextResourceId++, type, tx, ty, resolvedAmount, sourceKind);
    this.resources.push(node);
    this.resourceById.set(node.id, node);
    this.resourceByTile.set(key, node);
    if (node.blocksMovement && sourceKind !== 'fish') {
      this.map.setTileBlocked(tx, ty, true);
    }
    return node;
  }

  /**
   * Initializes a symmetric match:
   * - 1 Town Center (3x3, +8 pop) for each side at symmetric spawn points
   * - Converts map forest tiles into harvestable wood nodes + places symmetric wood/food/gold/stone clusters
   * - Carves 1 symmetric shallow fishing pond per player with shore fish spots
   * - Spawns symmetric chicken/duck flocks near bases and neutral predator lions in midfield
   * - Spawns starting villagers adjacent to each Town Center
   * - Resets both stockpiles to STARTING_RESOURCES (200W, 200F, 100G, 100S)
   */
  setupInitialMatch(options: InitialMatchOptions = {}): void {
    const config = options.matchConfig;
    const playerCount = config
      ? Math.max(2, Math.min(4, config.players.length))
      : Math.max(2, Math.min(4, this.map.spawns.length));

    this.activePlayers = [];
    this.eliminatedPlayers.clear();

    if (config) {
      for (let i = 0; i < playerCount; i += 1) {
        const slot = config.players[i]!;
        this.activePlayers.push(slot.playerId);
        this.playerTeamGroup[slot.playerId] = resolveTeamGroup(slot);
        this.playerColorId[slot.playerId] = slot.colorId;
      }
    } else {
      const defaultColors: readonly PlayerColorId[] = ['blue', 'red', 'gold', 'purple'];
      for (let i = 0; i < playerCount; i += 1) {
        const pid = i as PlayerId;
        this.activePlayers.push(pid);
        this.playerTeamGroup[pid] = i + 1;
        this.playerColorId[pid] = defaultColors[i] ?? 'blue';
      }
    }

    for (const pid of this.activePlayers) {
      this.playerResources[pid] = createResourcePool(STARTING_RESOURCES);
      this.playerAge[pid] = 1;
    }

    for (const type of RESOURCE_TYPES) {
      this.discardedResources[type] = 0;
      this.spentResources[type] = 0;
      this.farmGeneratedResources[type] = 0;
      this.wildlifeGeneratedResources[type] = 0;
      this.cheatGrantedResources[type] = 0;
    }
    this.notifications.length = 0;
    this.projectiles.length = 0;
    this.wildlife.length = 0;
    this.wildlifeById.clear();
    this.matchOutcome = {
      status: 'playing',
      winner: null,
      winningTeam: null,
      winnerPlayerIds: [],
      reason: null,
    };

    // 1. Place symmetric 3x3 Town Centers centered on each player's spawn
    const tcs: Building[] = [];
    const tcCenters: GridPos[] = [];
    for (let i = 0; i < this.activePlayers.length; i += 1) {
      const pid = this.activePlayers[i]!;
      const spawn = this.map.spawns[i] ?? this.map.spawns[0]!;
      const tc = this.addBuilding(pid, 'town_center', spawn.tx - 1, spawn.ty - 1, true);
      tcs.push(tc);
      tcCenters.push(getBuildingCenter(tc));
    }

    // 2. Convert every existing forest terrain tile into a harvestable wood ResourceNode
    for (let ty = 0; ty < this.map.height; ty += 1) {
      for (let tx = 0; tx < this.map.width; tx += 1) {
        if (this.map.getTile(tx, ty) === 'forest') {
          this.map.setTerrain(tx, ty, 'grass');
          this.addResourceNode('wood', tx, ty);
        }
      }
    }

    // 3. Place balanced resource clusters around all Town Centers
    const baseAngle = this.rng.nextFloat(0, Math.PI * 2);
    const clusterSpecs = [
      {
        type: 'food' as const,
        count: RESOURCE_GEN_CONFIG.berryCount,
        minDist: RESOURCE_GEN_CONFIG.berryMinDist,
        maxDist: RESOURCE_GEN_CONFIG.berryMaxDist,
        angleRad: baseAngle,
      },
      {
        type: 'food' as const,
        count: RESOURCE_GEN_CONFIG.secondaryBerryCount,
        minDist: RESOURCE_GEN_CONFIG.secondaryBerryMinDist,
        maxDist: RESOURCE_GEN_CONFIG.secondaryBerryMaxDist,
        angleRad: baseAngle + Math.PI * 0.75,
      },
      {
        type: 'wood' as const,
        count: RESOURCE_GEN_CONFIG.nearWoodCount,
        minDist: RESOURCE_GEN_CONFIG.nearWoodMinDist,
        maxDist: RESOURCE_GEN_CONFIG.nearWoodMaxDist,
        angleRad: baseAngle + Math.PI * 0.5,
      },
      {
        type: 'gold' as const,
        count: RESOURCE_GEN_CONFIG.primaryGoldCount,
        minDist: RESOURCE_GEN_CONFIG.primaryGoldMinDist,
        maxDist: RESOURCE_GEN_CONFIG.primaryGoldMaxDist,
        angleRad: baseAngle + Math.PI,
      },
      {
        type: 'stone' as const,
        count: RESOURCE_GEN_CONFIG.primaryStoneCount,
        minDist: RESOURCE_GEN_CONFIG.primaryStoneMinDist,
        maxDist: RESOURCE_GEN_CONFIG.primaryStoneMaxDist,
        angleRad: baseAngle + Math.PI * 1.5,
      },
      {
        type: 'gold' as const,
        count: RESOURCE_GEN_CONFIG.secondaryGoldCount,
        minDist: RESOURCE_GEN_CONFIG.secondaryGoldMinDist,
        maxDist: RESOURCE_GEN_CONFIG.secondaryGoldMaxDist,
        angleRad: baseAngle + Math.PI * 0.25,
      },
      {
        type: 'stone' as const,
        count: RESOURCE_GEN_CONFIG.secondaryStoneCount,
        minDist: RESOURCE_GEN_CONFIG.secondaryStoneMinDist,
        maxDist: RESOURCE_GEN_CONFIG.secondaryStoneMaxDist,
        angleRad: baseAngle + Math.PI * 1.25,
      },
    ];

    if (tcCenters.length === 2) {
      const tc0Center = tcCenters[0]!;
      const tc1Center = tcCenters[1]!;
      for (const spec of clusterSpecs) {
        placeSymmetricResourceCluster(
          this.map,
          tc0Center,
          tc1Center,
          spec,
          this.rng,
          (type, tx, ty) => {
            this.addResourceNode(type, tx, ty);
          }
        );
      }

      // 4. Carve 1 symmetric shallow fishing pond per player and populate shore fish spots
      placeSymmetricFishingPond(
        this.map,
        tc0Center,
        tc1Center,
        baseAngle + Math.PI * 1.75,
        this.rng,
        (tx, ty) => {
          this.addResourceNode('food', tx, ty, undefined, 'fish');
        }
      );
    } else {
      for (let i = 0; i < tcCenters.length; i += 1) {
        const center = tcCenters[i]!;
        const angleOffset = i * (Math.PI * 0.5);
        for (const spec of clusterSpecs) {
          placeResourceClusterAroundCenter(
            this.map,
            center,
            tcCenters,
            { ...spec, angleRad: spec.angleRad + angleOffset },
            this.rng,
            (type, tx, ty) => {
              this.addResourceNode(type, tx, ty);
            }
          );
        }

        placeFishingPondAroundCenter(
          this.map,
          center,
          tcCenters,
          baseAngle + Math.PI * 1.75 + angleOffset,
          this.rng,
          (tx, ty) => {
            this.addResourceNode('food', tx, ty, undefined, 'fish');
          }
        );
      }
    }

    // Extra midfield gold & stone deposits on large/huge maps
    const extraMidCount = config ? MAP_SIZE_SPECS[config.mapSize].extraMidResources : 0;
    const mapCenter: GridPos = { x: this.map.width / 2, y: this.map.height / 2 };
    for (let m = 0; m < extraMidCount; m += 1) {
      const angle = baseAngle + (m / Math.max(1, extraMidCount)) * Math.PI * 2;
      placeResourceClusterAroundCenter(
        this.map,
        mapCenter,
        tcCenters,
        {
          type: m % 2 === 0 ? 'gold' : 'stone',
          count: 4,
          minDist: 4,
          maxDist: Math.max(8, Math.floor(this.map.width * 0.22)),
          angleRad: angle,
        },
        this.rng,
        (type, tx, ty) => {
          this.addResourceNode(type, tx, ty);
        }
      );
    }

    // 5. Spawn symmetric wildlife (chickens, ducks, and neutral midfield lions)
    const lionPairs = config
      ? MAP_SIZE_SPECS[config.mapSize].lionPairs
      : WILDLIFE_GEN_CONFIG.lionPairs;
    placeSymmetricWildlife(
      this.map,
      tcCenters,
      this.rng,
      (kind, x, y) => {
        this.spawnWildlife(kind, x, y);
      },
      lionPairs
    );

    // 6. Spawn starting villagers on passable tiles around each Town Center
    for (let i = 0; i < tcs.length; i += 1) {
      const tc = tcs[i]!;
      const count =
        i === 0
          ? (options.player0Villagers ?? RESOURCE_GATHER_CONFIG.standardStartingVillagers)
          : i === 1
            ? (options.player1Villagers ?? RESOURCE_GATHER_CONFIG.standardStartingVillagers)
            : RESOURCE_GATHER_CONFIG.standardStartingVillagers;
      this.spawnVillagersAroundBuilding(tc, count);
    }

    // 7. Reset and compute initial Fog of War for all active players
    this.fog.reset(config?.fogMode ?? 'standard');
    this.recomputeFog();
  }

  /**
   * Spawns the Stage 2 20-unit sandbox army (retained for Stage 2 unit/stress tests).
   */
  spawnStage2SandboxArmy(): readonly Unit[] {
    const totalCount = STAGE2_INITIAL_ARMY.reduce((sum, entry) => sum + entry.count, 0);
    const spawn = this.map.spawns[0]!;
    const slots = computeFormationTargets(
      this.map,
      { x: spawn.tx + 0.5, y: spawn.ty + 0.5 },
      totalCount
    );

    const spawned: Unit[] = [];
    let slotIndex = 0;
    for (const entry of STAGE2_INITIAL_ARMY) {
      for (let i = 0; i < entry.count; i += 1) {
        const slot = slots[slotIndex++] ?? { x: spawn.tx + 0.5, y: spawn.ty + 0.5 };
        spawned.push(this.spawnUnit(0, entry.type, slot.x, slot.y));
      }
    }
    return spawned;
  }

  /**
   * Stage 8 stress-test setup: spawns 200 active units (100 Player 0 vs 100 Player 1,
   * mixed Infantry/Archers/Cavalry/Villagers) facing off across mid-map with Revealed fog
   * so all 200 units are actively simulated, rendered, and fighting simultaneously.
   */
  setup200UnitBenchmark(): readonly Unit[] {
    this.setupInitialMatch({
      player0Villagers: 0,
      player1Villagers: 0,
      matchConfig: {
        mapSize: 'medium',
        seed: this.map.seed,
        globalDifficulty: 'normal',
        fogMode: 'revealed',
        players: [
          { playerId: 0, isHuman: true, team: 1, colorId: 'blue', difficulty: 'normal' },
          { playerId: 1, isHuman: false, team: 2, colorId: 'red', difficulty: 'normal' },
        ],
      },
    });

    const composition: readonly { readonly type: UnitType; readonly count: number }[] = [
      { type: 'infantry', count: 35 },
      { type: 'archer', count: 35 },
      { type: 'cavalry', count: 20 },
      { type: 'villager', count: 10 },
    ];

    const midX = Math.floor(this.map.width * 0.5);
    const midY = Math.floor(this.map.height * 0.5);
    const p0Anchor: GridPos = { x: Math.max(8, midX - 9) + 0.5, y: Math.min(this.map.height - 9, midY + 9) + 0.5 };
    const p1Anchor: GridPos = { x: Math.min(this.map.width - 9, midX + 9) + 0.5, y: Math.max(8, midY - 9) + 0.5 };

    const p0Slots = computeFormationTargets(this.map, p0Anchor, 100);
    const p1Slots = computeFormationTargets(this.map, p1Anchor, 100);

    const allSpawned: Unit[] = [];
    const p0MilitaryIds: number[] = [];
    const p1MilitaryIds: number[] = [];

    let idx0 = 0;
    for (const entry of composition) {
      for (let i = 0; i < entry.count; i += 1) {
        const slot = p0Slots[idx0++] ?? p0Anchor;
        const u = this.spawnUnit(0, entry.type, slot.x, slot.y);
        allSpawned.push(u);
        if (entry.type !== 'villager') {
          p0MilitaryIds.push(u.id);
        }
      }
    }

    let idx1 = 0;
    for (const entry of composition) {
      for (let i = 0; i < entry.count; i += 1) {
        const slot = p1Slots[idx1++] ?? p1Anchor;
        const u = this.spawnUnit(1, entry.type, slot.x, slot.y);
        allSpawned.push(u);
        if (entry.type !== 'villager') {
          p1MilitaryIds.push(u.id);
        }
      }
    }

    // Issue opposing Attack-Move orders toward mid-map so both 100-unit armies immediately clash
    const clashPoint: GridPos = { x: midX + 0.5, y: midY + 0.5 };
    this.enqueueCommand({
      type: 'attackMove',
      playerId: 0,
      unitIds: p0MilitaryIds,
      target: clashPoint,
    });
    this.enqueueCommand({
      type: 'attackMove',
      playerId: 1,
      unitIds: p1MilitaryIds,
      target: clashPoint,
    });

    this.recomputeFog();
    return allSpawned;
  }

  enqueueCommand(command: Command): void {
    this.commandQueue.push(command);
  }

  /** Executes one fixed simulation tick (default dtSec = 1 / 20 = 0.05s). */
  step(dtSec: number = 1 / SIMULATION_CONFIG.tickRate): void {
    if (this.matchOutcome.status === 'ended') {
      return;
    }

    this.tick += 1;
    this.fog.tickTimers(dtSec);

    this.processCommands();
    if (this.matchOutcome.status !== 'playing') {
      this.recomputeFog();
      return;
    }

    this.updateConstructionAndRepair(dtSec);
    this.updateEconomyStates(dtSec);
    this.updateTrainingQueues(dtSec);
    this.updateWildlife(dtSec);
    this.updateCombat(dtSec);
    if (this.matchOutcome.status !== 'playing') {
      this.recomputeFog();
      return;
    }
    this.updateTowerCombat(dtSec);
    this.updateProjectiles(dtSec);
    if (this.matchOutcome.status !== 'playing') {
      this.recomputeFog();
      return;
    }
    this.updateUnits(dtSec);

    if (this.tick % VISION_CONFIG.updateIntervalTicks === 0) {
      this.recomputeFog();
    }
  }

  private spawnVillagersAroundBuilding(building: Building, count: number): void {
    const perimeter = getBuildingPerimeterTiles(this.map, building);
    const center = getBuildingCenter(building);
    // Prefer tiles on the south/east side of the TC first for clean visibility
    perimeter.sort((a, b) => {
      const da = Math.hypot(a.tx + 0.5 - (center.x + 2), a.ty + 0.5 - (center.y + 2));
      const db = Math.hypot(b.tx + 0.5 - (center.x + 2), b.ty + 0.5 - (center.y + 2));
      return da - db;
    });

    for (let i = 0; i < count && i < perimeter.length; i += 1) {
      const tile = perimeter[i]!;
      this.spawnUnit(building.playerId, 'villager', tile.tx + 0.5, tile.ty + 0.5);
    }
  }

  private processCommands(): void {
    if (this.commandQueue.length === 0) {
      return;
    }

    const batch = this.commandQueue.splice(0, this.commandQueue.length);
    for (const cmd of batch) {
      if (this.matchOutcome.status === 'ended') {
        break;
      }
      if (cmd.type !== 'surrender' && this.eliminatedPlayers.has(cmd.playerId)) {
        continue;
      }
      switch (cmd.type) {
        case 'move':
          this.handleMoveCommand(cmd.playerId, cmd.unitIds, cmd.target);
          break;
        case 'attackMove':
          this.handleAttackMoveCommand(cmd.playerId, cmd.unitIds, cmd.target);
          break;
        case 'attack':
          this.handleAttackCommand(
            cmd.playerId,
            cmd.unitIds,
            cmd.targetUnitId,
            cmd.targetBuildingId,
            cmd.targetWildlifeId
          );
          break;
        case 'hunt':
          this.handleHuntCommand(cmd.playerId, cmd.unitIds, cmd.wildlifeId);
          break;
        case 'stop':
          this.handleStopCommand(cmd.playerId, cmd.unitIds);
          break;
        case 'gather':
          this.handleGatherCommand(cmd.playerId, cmd.unitIds, cmd.resourceId);
          break;
        case 'dropoff':
          this.handleDropoffCommand(cmd.playerId, cmd.unitIds, cmd.buildingId);
          break;
        case 'build':
          this.handleBuildCommand(
            cmd.playerId,
            cmd.unitIds,
            cmd.buildingType,
            cmd.tile,
            cmd.queue === true
          );
          break;
        case 'assistBuild':
          this.handleAssistBuildCommand(cmd.playerId, cmd.unitIds, cmd.buildingId);
          break;
        case 'repair':
          this.handleRepairCommand(cmd.playerId, cmd.unitIds, cmd.buildingId);
          break;
        case 'workFarm':
          this.handleWorkFarmCommand(cmd.playerId, cmd.unitIds, cmd.buildingId);
          break;
        case 'cancelConstruction':
          this.handleCancelConstructionCommand(cmd.playerId, cmd.buildingId);
          break;
        case 'train':
          this.handleTrainCommand(cmd.playerId, cmd.buildingId, cmd.unitType);
          break;
        case 'cancelTrain':
          this.handleCancelTrainCommand(cmd.playerId, cmd.buildingId, cmd.queueIndex);
          break;
        case 'setRallyPoint':
          this.handleSetRallyPointCommand(
            cmd.playerId,
            cmd.buildingId,
            cmd.target,
            cmd.resourceId ?? null
          );
          break;
        case 'advanceAge':
          this.handleAdvanceAgeCommand(cmd.playerId, cmd.buildingId);
          break;
        case 'cancelAdvanceAge':
          this.handleCancelAdvanceAgeCommand(cmd.playerId, cmd.buildingId);
          break;
        case 'surrender':
          this.handleSurrenderCommand(cmd.playerId);
          break;
        default:
          break;
      }
    }
  }

  private collectOwnedUnits(playerId: PlayerId, unitIds: readonly number[]): Unit[] {
    const seen = new Set<number>();
    const owned: Unit[] = [];
    for (const id of unitIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const unit = this.unitById.get(id);
      if (unit && unit.playerId === playerId) {
        owned.push(unit);
      }
    }
    return owned;
  }

  private collectOccupiedStationaryTiles(excludeIds: ReadonlySet<number>): Set<number> {
    const occupied = new Set<number>();
    const width = this.map.width;
    for (const u of this.units) {
      if (excludeIds.has(u.id) || isUnitWalking(u)) {
        continue;
      }
      const tx = Math.floor(u.x);
      const ty = Math.floor(u.y);
      if (this.map.inBounds(tx, ty)) {
        occupied.add(ty * width + tx);
      }
    }
    return occupied;
  }

  private releaseFarmAssignment(unit: Unit): void {
    if (unit.targetBuildingId === null) {
      return;
    }
    const b = this.buildingById.get(unit.targetBuildingId);
    if (b && b.type === 'farm' && b.assignedFarmerId === unit.id) {
      b.assignedFarmerId = null;
    }
  }

  private clearGatherIntent(unit: Unit): void {
    unit.targetResourceId = null;
    unit.targetDropoffId = null;
    unit.resumeGatherAfterDropoff = false;
    unit.gatherProgress = 0;
    unit.waitPollTicks = 0;
    // IMPORTANT: Keep carryType and carryAmount intact when interrupted!
  }

  private clearCombatIntent(unit: Unit): void {
    unit.targetUnitId = null;
    unit.targetWildlifeId = null;
    unit.huntingWildlife = false;
    unit.attackMoveTarget = null;
    unit.isExplicitTarget = false;
    unit.chaseOrigin = null;
    unit.chaseRepathTicks = 0;
  }

  private clearWorkIntent(unit: Unit): void {
    this.clearGatherIntent(unit);
    this.releaseFarmAssignment(unit);
    unit.targetBuildingId = null;
    unit.queuedBuildIds = [];
    this.clearCombatIntent(unit);
  }

  private handleSurrenderCommand(playerId: PlayerId): void {
    if (this.matchOutcome.status !== 'playing') {
      return;
    }
    const enemyPlayers = this.activePlayers.filter(
      (pid) => this.areEnemies(playerId, pid) && !this.eliminatedPlayers.has(pid)
    );
    const fallbackEnemies =
      enemyPlayers.length > 0
        ? enemyPlayers
        : this.activePlayers.filter((pid) => this.areEnemies(playerId, pid));
    const winner = fallbackEnemies[0] ?? (playerId === 0 ? 1 : 0);
    const winningTeam = this.playerTeamGroup[winner];
    const winnerPlayerIds = this.activePlayers.filter(
      (pid) => this.playerTeamGroup[pid] === winningTeam
    );
    this.matchOutcome = {
      status: 'ended',
      winner,
      winningTeam,
      winnerPlayerIds,
      reason: 'surrender',
    };
  }

  private handleAttackMoveCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    target: GridPos
  ): void {
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) {
      return;
    }
    const owned = this.collectOwnedUnits(playerId, unitIds);
    if (owned.length === 0) {
      return;
    }

    const commandedIds = new Set(owned.map((u) => u.id));
    const occupiedIdleTiles = this.collectOccupiedStationaryTiles(commandedIds);
    let sumX = 0;
    let sumY = 0;
    for (const u of owned) {
      sumX += u.x;
      sumY += u.y;
    }
    const centroid: GridPos = { x: sumX / owned.length, y: sumY / owned.length };
    const slots = computeFormationTargets(
      this.map,
      target,
      owned.length,
      centroid,
      occupiedIdleTiles
    );
    if (slots.length === 0) {
      return;
    }

    const sortedUnits = [...owned].sort((a, b) => {
      const da = (a.x - target.x) ** 2 + (a.y - target.y) ** 2;
      const db = (b.x - target.x) ** 2 + (b.y - target.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    for (let i = 0; i < sortedUnits.length; i += 1) {
      const unit = sortedUnits[i]!;
      const slot = slots[Math.min(i, slots.length - 1)]!;
      this.clearWorkIntent(unit);
      unit.attackMoveTarget = slot;
      this.assignUnitPath(unit, slot, 'attack_moving', true);
    }
  }

  private handleHuntCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    wildlifeId: number
  ): void {
    const owned = this.collectOwnedUnits(playerId, unitIds);
    if (owned.length === 0) {
      return;
    }
    const animal = this.wildlifeById.get(wildlifeId);
    if (!animal || animal.hp <= 0) {
      return;
    }
    for (const unit of owned) {
      this.clearWorkIntent(unit);
      unit.state = 'attacking';
      unit.targetWildlifeId = animal.id;
      unit.huntingWildlife = unit.type === 'villager';
      if (unit.type === 'villager') {
        unit.villagerRole = 'hunter';
      }
      unit.isExplicitTarget = true;
      unit.chaseRepathTicks = 0;
      if (!this.isWildlifeInWeaponRange(unit, animal)) {
        this.assignCombatPointApproach(unit, animal.x, animal.y);
      } else {
        unit.path = [];
        unit.goal = null;
      }
    }
  }

  private handleAttackCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    targetUnitId?: number,
    targetBuildingId?: number,
    targetWildlifeId?: number
  ): void {
    if (targetWildlifeId !== undefined) {
      this.handleHuntCommand(playerId, unitIds, targetWildlifeId);
      return;
    }

    const owned = this.collectOwnedUnits(playerId, unitIds);
    if (owned.length === 0) {
      return;
    }

    if (targetUnitId !== undefined) {
      const enemy = this.unitById.get(targetUnitId);
      if (!enemy || !this.areEnemies(playerId, enemy.playerId) || enemy.hp <= 0) {
        return;
      }
      for (const unit of owned) {
        this.clearWorkIntent(unit);
        unit.state = 'attacking';
        unit.targetUnitId = enemy.id;
        unit.isExplicitTarget = true;
        unit.chaseRepathTicks = 0;
        if (!this.isUnitInWeaponRange(unit, enemy)) {
          this.assignCombatUnitApproach(unit, enemy);
        } else {
          unit.path = [];
          unit.goal = null;
        }
      }
      return;
    }

    if (targetBuildingId !== undefined) {
      const enemyBuilding = this.buildingById.get(targetBuildingId);
      if (
        !enemyBuilding ||
        !this.areEnemies(playerId, enemyBuilding.playerId) ||
        enemyBuilding.hp <= 0
      ) {
        return;
      }
      const claimed = new Set<number>();
      const center = getBuildingCenter(enemyBuilding);
      owned.sort((a, b) => {
        const da = (a.x - center.x) ** 2 + (a.y - center.y) ** 2;
        const db = (b.x - center.x) ** 2 + (b.y - center.y) ** 2;
        return da - db;
      });

      for (const unit of owned) {
        this.clearWorkIntent(unit);
        unit.state = 'attacking';
        unit.targetBuildingId = enemyBuilding.id;
        unit.isExplicitTarget = true;
        unit.chaseRepathTicks = 0;
        if (!this.isBuildingInWeaponRange(unit, enemyBuilding)) {
          const tile = this.assignCombatBuildingApproach(unit, enemyBuilding, claimed);
          if (tile) {
            claimed.add(tile.ty * this.map.width + tile.tx);
          }
        } else {
          unit.path = [];
          unit.goal = null;
        }
      }
    }
  }

  private isUnitInWeaponRange(attacker: Unit, target: Unit): boolean {
    const stats = UNIT_STATS[attacker.type];
    const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
    if (stats.isRanged) {
      return dist <= attacker.range + target.radius;
    }
    return dist <= attacker.radius + target.radius + COMBAT_CONFIG.meleeReachPadding;
  }

  private isWildlifeInWeaponRange(attacker: Unit, target: Wildlife): boolean {
    const stats = UNIT_STATS[attacker.type];
    const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
    if (stats.isRanged) {
      return dist <= attacker.range + target.radius;
    }
    return dist <= attacker.radius + target.radius + COMBAT_CONFIG.meleeReachPadding;
  }

  private isBuildingInWeaponRange(attacker: Unit, target: Building): boolean {
    const stats = UNIT_STATS[attacker.type];
    const dist = distanceToBuildingAABB(attacker.x, attacker.y, target);
    if (stats.isRanged) {
      return dist <= attacker.range;
    }
    return dist <= attacker.radius + COMBAT_CONFIG.buildingMeleeReachPadding;
  }

  private assignCombatPointApproach(unit: Unit, targetX: number, targetY: number): void {
    const tx = Math.floor(targetX);
    const ty = Math.floor(targetY);
    let dest: GridPos = { x: targetX, y: targetY };
    if (!this.map.isPassable(tx, ty)) {
      const nearest = findNearestPassableTile(this.map, tx, ty);
      if (!nearest) return;
      dest = { x: nearest.tx + 0.5, y: nearest.ty + 0.5 };
    }
    this.assignUnitPath(unit, dest, 'attacking', false);
  }

  private findNearestEnemyTarget(
    unit: Unit,
    scanRadius: number
  ): { readonly unit?: Unit; readonly wildlife?: Wildlife; readonly building?: Building } | null {
    let bestUnit: Unit | undefined;
    let bestUnitDistSq = scanRadius * scanRadius;

    for (const other of this.units) {
      if (!this.areEnemies(unit.playerId, other.playerId) || other.hp <= 0) continue;
      const distSq = (other.x - unit.x) ** 2 + (other.y - unit.y) ** 2;
      if (distSq <= bestUnitDistSq) {
        bestUnitDistSq = distSq;
        bestUnit = other;
      }
    }
    if (bestUnit) {
      return { unit: bestUnit };
    }

    // Combat units auto-aggro aggressive predators (lions) within scanRadius, NEVER passive chickens/ducks!
    let bestPredator: Wildlife | undefined;
    let bestPredatorDistSq = scanRadius * scanRadius;
    for (const w of this.wildlife) {
      if (!w.aggressive || w.hp <= 0) continue;
      const distSq = (w.x - unit.x) ** 2 + (w.y - unit.y) ** 2;
      if (distSq <= bestPredatorDistSq) {
        bestPredatorDistSq = distSq;
        bestPredator = w;
      }
    }
    if (bestPredator) {
      return { wildlife: bestPredator };
    }

    let bestBuilding: Building | undefined;
    let bestBuildingDist = scanRadius;
    for (const b of this.buildings) {
      if (!this.areEnemies(unit.playerId, b.playerId) || b.hp <= 0) continue;
      const dist = distanceToBuildingAABB(unit.x, unit.y, b);
      if (dist <= bestBuildingDist) {
        bestBuildingDist = dist;
        bestBuilding = b;
      }
    }
    if (bestBuilding) {
      return { building: bestBuilding };
    }

    return null;
  }

  private assignCombatUnitApproach(unit: Unit, target: Unit): void {
    const tx = Math.floor(target.x);
    const ty = Math.floor(target.y);
    let dest: GridPos = { x: target.x, y: target.y };
    if (!this.map.isPassable(tx, ty)) {
      const nearest = findNearestPassableTile(this.map, tx, ty);
      if (!nearest) return;
      dest = { x: nearest.tx + 0.5, y: nearest.ty + 0.5 };
    }
    this.assignUnitPath(unit, dest, 'attacking', false);
  }

  private assignCombatBuildingApproach(
    unit: Unit,
    building: Building,
    claimedTiles?: ReadonlySet<number>
  ): TilePos | null {
    const stats = UNIT_STATS[unit.type];
    if (stats.isRanged) {
      // Ranged units walk toward building center until within weapon range
      const perimeter = getBuildingPerimeterTiles(this.map, building);
      perimeter.sort((a, b) => {
        const da = (a.tx + 0.5 - unit.x) ** 2 + (a.ty + 0.5 - unit.y) ** 2;
        const db = (b.tx + 0.5 - unit.x) ** 2 + (b.ty + 0.5 - unit.y) ** 2;
        return da - db;
      });
      for (const tile of perimeter) {
        if (this.assignUnitPath(unit, { x: tile.tx + 0.5, y: tile.ty + 0.5 }, 'attacking', false)) {
          return tile;
        }
      }
      return null;
    }

    const perimeter = getBuildingPerimeterTiles(this.map, building);
    if (perimeter.length === 0) {
      return null;
    }

    const occupied = claimedTiles ?? this.collectOccupiedStationaryTiles(new Set([unit.id]));
    perimeter.sort((a, b) => {
      const aOcc = occupied.has(a.ty * this.map.width + a.tx) ? 1 : 0;
      const bOcc = occupied.has(b.ty * this.map.width + b.tx) ? 1 : 0;
      if (aOcc !== bOcc) return aOcc - bOcc;
      const da = (a.tx + 0.5 - unit.x) ** 2 + (a.ty + 0.5 - unit.y) ** 2;
      const db = (b.tx + 0.5 - unit.x) ** 2 + (b.ty + 0.5 - unit.y) ** 2;
      return da - db;
    });

    for (const tile of perimeter) {
      const clampedX = Math.max(building.tx, Math.min(building.tx + building.width - 1, tile.tx));
      const clampedY = Math.max(building.ty, Math.min(building.ty + building.height - 1, tile.ty));
      const ox = Math.sign(clampedX - tile.tx) * 0.15;
      const oy = Math.sign(clampedY - tile.ty) * 0.15;
      const goal: GridPos = { x: tile.tx + 0.5 + ox, y: tile.ty + 0.5 + oy };
      if (this.assignUnitPath(unit, goal, 'attacking', false)) {
        return tile;
      }
    }
    return null;
  }

  private resumeOrStopAfterCombat(unit: Unit): void {
    unit.targetUnitId = null;
    unit.targetBuildingId = null;
    unit.isExplicitTarget = false;
    unit.chaseRepathTicks = 0;

    // Combat units immediately check for another enemy in aggroRange before resuming
    if (unit.type !== 'villager') {
      const next = this.findNearestEnemyTarget(unit, COMBAT_CONFIG.aggroRange);
      if (next) {
        unit.state = 'attacking';
        unit.targetUnitId = next.unit?.id ?? null;
        unit.targetBuildingId = next.building?.id ?? null;
        unit.isExplicitTarget = false;
        return;
      }
    }

    if (unit.attackMoveTarget) {
      const dest = unit.attackMoveTarget;
      if (!this.assignUnitPath(unit, dest, 'attack_moving', true)) {
        unit.attackMoveTarget = null;
        this.stopUnit(unit);
      }
      return;
    }

    unit.chaseOrigin = null;
    this.stopUnit(unit);
  }

  private updateWildlife(dtSec: number): void {
    const snapshot = [...this.wildlife];
    for (const w of snapshot) {
      if (w.hp <= 0 || !this.wildlifeById.has(w.id)) {
        continue;
      }

      if (w.attackCooldown > 0) {
        w.attackCooldown = Math.max(0, w.attackCooldown - dtSec);
      }
      if (w.attackFlashTicks > 0) {
        w.attackFlashTicks -= 1;
        if (w.attackFlashTicks === 0) {
          w.attackFlashTarget = null;
        }
      }

      if (w.aggressive) {
        const distFromHome = Math.hypot(w.x - w.homeX, w.y - w.homeY);
        if (w.state === 'returning') {
          if (distFromHome <= 0.6) {
            w.state = 'idle';
            w.wanderWaitSec = 1.5;
          } else {
            this.moveWildlifeToward(w, w.homeX, w.homeY, w.speed, dtSec);
          }
          continue;
        }

        if (distFromHome > w.leashRange) {
          w.targetUnitId = null;
          w.state = 'returning';
          continue;
        }

        // Validate current target or acquire nearest unit (both player 0 and AI player 1)
        let target: Unit | undefined;
        if (w.targetUnitId !== null) {
          const cand = this.unitById.get(w.targetUnitId);
          if (cand && cand.hp > 0 && Math.hypot(cand.x - w.homeX, cand.y - w.homeY) <= w.leashRange + 1) {
            target = cand;
          } else {
            w.targetUnitId = null;
          }
        }

        if (!target) {
          let bestDistSq = w.aggroRange * w.aggroRange;
          for (const u of this.units) {
            if (u.hp <= 0) continue;
            const dSq = (u.x - w.x) ** 2 + (u.y - w.y) ** 2;
            if (dSq <= bestDistSq && Math.hypot(u.x - w.homeX, u.y - w.homeY) <= w.leashRange) {
              bestDistSq = dSq;
              target = u;
            }
          }
          if (target) {
            w.targetUnitId = target.id;
            w.wanderTarget = null;
          }
        }

        if (target) {
          const dist = Math.hypot(target.x - w.x, target.y - w.y);
          const reach = w.radius + target.radius + COMBAT_CONFIG.meleeReachPadding;
          if (dist <= reach) {
            w.state = 'attacking';
            if (w.attackCooldown <= 0) {
              w.attackCooldown = w.attackIntervalSec;
              w.attackFlashTicks = COMBAT_CONFIG.attackFlashTicks;
              w.attackFlashTarget = { x: target.x, y: target.y };
              const lionDmg = Math.max(1, w.attack - target.armor);
              this.applyDamageToUnit(target, lionDmg, { x: w.x, y: w.y });

              // Villager self-defense against attacking Lion (fights back unless player ordered move away)
              if (
                target.hp > 0 &&
                target.type === 'villager' &&
                target.state !== 'moving' &&
                target.targetUnitId === null &&
                target.targetWildlifeId !== w.id
              ) {
                this.clearWorkIntent(target);
                target.state = 'attacking';
                target.targetWildlifeId = w.id;
                target.huntingWildlife = false;
                target.isExplicitTarget = false;
                target.chaseOrigin = { x: target.x, y: target.y };
              }
            }
          } else {
            w.state = 'chasing';
            this.moveWildlifeToward(w, target.x, target.y, w.speed, dtSec);
          }
          continue;
        }
      }

      // Passive / idle gentle wandering around home anchor
      if (w.state === 'wandering' && w.wanderTarget) {
        const dist = Math.hypot(w.wanderTarget.x - w.x, w.wanderTarget.y - w.y);
        if (dist <= 0.2) {
          w.state = 'idle';
          w.wanderTarget = null;
          w.wanderWaitSec = this.rng.nextFloat(
            WILDLIFE_GEN_CONFIG.wanderPauseMinSec,
            WILDLIFE_GEN_CONFIG.wanderPauseMaxSec
          );
        } else {
          const moved = this.moveWildlifeToward(
            w,
            w.wanderTarget.x,
            w.wanderTarget.y,
            w.speed * (w.aggressive ? 0.45 : 1.0),
            dtSec
          );
          if (!moved) {
            w.state = 'idle';
            w.wanderTarget = null;
            w.wanderWaitSec = 1.5;
          }
        }
      } else {
        w.state = 'idle';
        w.wanderWaitSec -= dtSec;
        if (w.wanderWaitSec <= 0) {
          const angle = this.rng.nextFloat(0, Math.PI * 2);
          const dist = this.rng.nextFloat(0.6, w.wanderRadius);
          const tx = Math.floor(w.homeX + Math.cos(angle) * dist);
          const ty = Math.floor(w.homeY + Math.sin(angle) * dist);
          if (this.map.isPassable(tx, ty)) {
            w.wanderTarget = {
              x: clampFloat(w.homeX + Math.cos(angle) * dist, 0.5, this.map.width - 0.5),
              y: clampFloat(w.homeY + Math.sin(angle) * dist, 0.5, this.map.height - 0.5),
            };
            w.state = 'wandering';
          } else {
            w.wanderWaitSec = 1.2;
          }
        }
      }
    }
  }

  private moveWildlifeToward(
    w: Wildlife,
    destX: number,
    destY: number,
    speed: number,
    dtSec: number
  ): boolean {
    const dx = destX - w.x;
    const dy = destY - w.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-4) return false;
    const step = Math.min(dist, speed * dtSec);
    const nx = w.x + (dx / dist) * step;
    const ny = w.y + (dy / dist) * step;
    if (this.map.isPassable(Math.floor(nx), Math.floor(ny))) {
      w.x = nx;
      w.y = ny;
      return true;
    }
    if (this.map.isPassable(Math.floor(nx), Math.floor(w.y))) {
      w.x = nx;
      return true;
    }
    if (this.map.isPassable(Math.floor(w.x), Math.floor(ny))) {
      w.y = ny;
      return true;
    }
    return false;
  }

  private applyDamageToWildlife(animal: Wildlife, damage: number): void {
    if (damage <= 0 || animal.hp <= 0) {
      return;
    }
    animal.hp -= damage;
    if (animal.hp > 0) {
      return;
    }

    animal.hp = 0;
    const idx = this.wildlife.indexOf(animal);
    if (idx !== -1) {
      this.wildlife.splice(idx, 1);
    }
    this.wildlifeById.delete(animal.id);

    // Collect villagers who were actively hunting this animal before clearing targets
    const hunters: Unit[] = [];
    for (const u of this.units) {
      if (u.targetWildlifeId === animal.id) {
        if (u.type === 'villager' && u.huntingWildlife && u.hp > 0) {
          hunters.push(u);
        }
        u.targetWildlifeId = null;
        u.huntingWildlife = false;
      }
    }

    // Spawn a non-blocking food carcass ResourceNode at animal's tile (or nearest free grass tile)
    let spawnTx = Math.floor(animal.x);
    let spawnTy = Math.floor(animal.y);
    const isFreeCarcassTile = (tx: number, ty: number): boolean => {
      if (!this.map.isPassable(tx, ty)) return false;
      const key = ty * this.map.width + tx;
      return !this.resourceByTile.has(key) && !this.buildingByTile.has(key);
    };

    if (!isFreeCarcassTile(spawnTx, spawnTy)) {
      const nearby = findNearestPassableTile(this.map, spawnTx, spawnTy);
      if (nearby && isFreeCarcassTile(nearby.tx, nearby.ty)) {
        spawnTx = nearby.tx;
        spawnTy = nearby.ty;
      } else {
        // Search 3x3 ring for an empty passable tile
        let found = false;
        for (let r = 1; r <= 3 && !found; r += 1) {
          for (let dy = -r; dy <= r && !found; dy += 1) {
            for (let dx = -r; dx <= r && !found; dx += 1) {
              if (isFreeCarcassTile(spawnTx + dx, spawnTy + dy)) {
                spawnTx += dx;
                spawnTy += dy;
                found = true;
              }
            }
          }
        }
      }
    }

    const carcassKind = carcassKindForWildlife(animal.kind);
    const carcass = this.addResourceNode('food', spawnTx, spawnTy, animal.foodYield, carcassKind);
    if (carcass) {
      this.wildlifeGeneratedResources.food += carcass.initialAmount;
      for (const hunter of hunters) {
        this.handleGatherCommand(hunter.playerId, [hunter.id], carcass.id);
      }
    }
  }

  private updateCombat(dtSec: number): void {
    // Iterate over a snapshot because units may die and be removed mid-loop
    const snapshot = [...this.units];

    for (const unit of snapshot) {
      if (unit.hp <= 0 || !this.unitById.has(unit.id)) {
        continue;
      }

      if (unit.attackCooldown > 0) {
        unit.attackCooldown = Math.max(0, unit.attackCooldown - dtSec);
      }
      if (unit.attackFlashTicks > 0) {
        unit.attackFlashTicks -= 1;
        if (unit.attackFlashTicks === 0) {
          unit.attackFlashTarget = null;
        }
      }

      // 1. Idle combat units auto-acquire enemies/lions in aggroRange (Villagers NEVER auto-aggro!)
      if (unit.state === 'idle') {
        if (unit.type !== 'villager') {
          const found = this.findNearestEnemyTarget(unit, COMBAT_CONFIG.aggroRange);
          if (found) {
            unit.state = 'attacking';
            unit.targetUnitId = found.unit?.id ?? null;
            unit.targetWildlifeId = found.wildlife?.id ?? null;
            unit.targetBuildingId = found.building?.id ?? null;
            unit.isExplicitTarget = false;
            unit.chaseOrigin = { x: unit.x, y: unit.y };
            unit.chaseRepathTicks = 0;
          }
        }
        continue;
      }

      // 2. Attack-moving combat units scan for enemies/lions along the route
      if (unit.state === 'attack_moving') {
        if (unit.type !== 'villager') {
          const found = this.findNearestEnemyTarget(unit, COMBAT_CONFIG.aggroRange);
          if (found) {
            unit.state = 'attacking';
            unit.targetUnitId = found.unit?.id ?? null;
            unit.targetWildlifeId = found.wildlife?.id ?? null;
            unit.targetBuildingId = found.building?.id ?? null;
            unit.isExplicitTarget = false;
            unit.chaseOrigin = { x: unit.x, y: unit.y };
            unit.chaseRepathTicks = 0;
          }
        }
        continue;
      }

      if (unit.state !== 'attacking') {
        continue;
      }

      // 3. Auto-aggro leash check so idle defenders don't chase indefinitely across the map
      if (!unit.isExplicitTarget && unit.chaseOrigin) {
        const leashDist = Math.hypot(unit.x - unit.chaseOrigin.x, unit.y - unit.chaseOrigin.y);
        if (leashDist > COMBAT_CONFIG.autoChaseLeashRange) {
          unit.targetUnitId = null;
          unit.targetWildlifeId = null;
          unit.targetBuildingId = null;
          if (unit.attackMoveTarget) {
            const dest = unit.attackMoveTarget;
            unit.chaseOrigin = null;
            this.assignUnitPath(unit, dest, 'attack_moving', true);
          } else {
            const origin = unit.chaseOrigin;
            unit.chaseOrigin = null;
            this.assignUnitPath(unit, origin, 'moving', true);
          }
          continue;
        }
      }

      // 4. Resolve current target (enemy unit, wildlife, or enemy building)
      let targetUnit: Unit | undefined;
      if (unit.targetUnitId !== null) {
        const candidate = this.unitById.get(unit.targetUnitId);
        if (candidate && this.areEnemies(unit.playerId, candidate.playerId) && candidate.hp > 0) {
          targetUnit = candidate;
        }
      }

      let targetWildlife: Wildlife | undefined;
      if (!targetUnit && unit.targetWildlifeId !== null) {
        const candidate = this.wildlifeById.get(unit.targetWildlifeId);
        if (candidate && candidate.hp > 0) {
          targetWildlife = candidate;
        }
      }

      let targetBuilding: Building | undefined;
      if (!targetUnit && !targetWildlife && unit.targetBuildingId !== null) {
        const candidate = this.buildingById.get(unit.targetBuildingId);
        if (candidate && this.areEnemies(unit.playerId, candidate.playerId) && candidate.hp > 0) {
          targetBuilding = candidate;
        }
      }

      if (!targetUnit && !targetWildlife && !targetBuilding) {
        this.resumeOrStopAfterCombat(unit);
        continue;
      }

      const stats = UNIT_STATS[unit.type];

      if (targetUnit) {
        if (this.isUnitInWeaponRange(unit, targetUnit)) {
          unit.path = [];
          unit.pathIndex = 0;
          unit.goal = null;
          unit.vx = 0;
          unit.vy = 0;

          if (unit.attackCooldown <= 0) {
            unit.attackCooldown = stats.attackIntervalSec;
            if (stats.isRanged) {
              this.spawnProjectile(
                unit.playerId,
                unit.type,
                unit.attack,
                unit.x,
                unit.y,
                targetUnit.x,
                targetUnit.y,
                COMBAT_CONFIG.archerProjectileSpeed,
                unit.range + COMBAT_CONFIG.projectileRangeOvershoot
              );
            } else {
              unit.attackFlashTicks = COMBAT_CONFIG.attackFlashTicks;
              unit.attackFlashTarget = { x: targetUnit.x, y: targetUnit.y };
              const dmg = computeUnitDamage(
                unit.attack,
                unit.type,
                targetUnit.type,
                targetUnit.armor
              );
              this.applyDamageToUnit(targetUnit, dmg, { x: unit.x, y: unit.y });
              this.emitSoundEvent('melee_hit', unit.playerId, { x: targetUnit.x, y: targetUnit.y });
            }
          }
        } else {
          if (unit.path.length === 0 || unit.chaseRepathTicks <= 0) {
            unit.chaseRepathTicks = COMBAT_CONFIG.chaseRepathTicks;
            this.assignCombatUnitApproach(unit, targetUnit);
          } else {
            unit.chaseRepathTicks -= 1;
          }
        }
        continue;
      }

      if (targetWildlife) {
        if (this.isWildlifeInWeaponRange(unit, targetWildlife)) {
          unit.path = [];
          unit.pathIndex = 0;
          unit.goal = null;
          unit.vx = 0;
          unit.vy = 0;

          if (unit.attackCooldown <= 0) {
            unit.attackCooldown = stats.attackIntervalSec;
            if (stats.isRanged) {
              this.spawnProjectile(
                unit.playerId,
                unit.type,
                unit.attack,
                unit.x,
                unit.y,
                targetWildlife.x,
                targetWildlife.y,
                COMBAT_CONFIG.archerProjectileSpeed,
                unit.range + COMBAT_CONFIG.projectileRangeOvershoot
              );
            } else {
              unit.attackFlashTicks = COMBAT_CONFIG.attackFlashTicks;
              unit.attackFlashTarget = { x: targetWildlife.x, y: targetWildlife.y };
              this.applyDamageToWildlife(targetWildlife, unit.attack);
            }
          }
        } else {
          if (unit.path.length === 0 || unit.chaseRepathTicks <= 0) {
            unit.chaseRepathTicks = COMBAT_CONFIG.chaseRepathTicks;
            this.assignCombatPointApproach(unit, targetWildlife.x, targetWildlife.y);
          } else {
            unit.chaseRepathTicks -= 1;
          }
        }
        continue;
      }

      if (targetBuilding) {
        if (this.isBuildingInWeaponRange(unit, targetBuilding)) {
          unit.path = [];
          unit.pathIndex = 0;
          unit.goal = null;
          unit.vx = 0;
          unit.vy = 0;

          if (unit.attackCooldown <= 0) {
            unit.attackCooldown = stats.attackIntervalSec;
            const bCenter = getBuildingCenter(targetBuilding);
            if (stats.isRanged) {
              this.spawnProjectile(
                unit.playerId,
                unit.type,
                unit.attack,
                unit.x,
                unit.y,
                bCenter.x,
                bCenter.y,
                COMBAT_CONFIG.archerProjectileSpeed,
                unit.range + COMBAT_CONFIG.projectileRangeOvershoot
              );
            } else {
              unit.attackFlashTicks = COMBAT_CONFIG.attackFlashTicks;
              unit.attackFlashTarget = bCenter;
              this.applyDamageToBuilding(targetBuilding, unit.attack, { x: unit.x, y: unit.y });
            }
          }
        } else {
          if (unit.path.length === 0 || unit.chaseRepathTicks <= 0) {
            unit.chaseRepathTicks = COMBAT_CONFIG.chaseRepathTicks;
            this.assignCombatBuildingApproach(unit, targetBuilding);
          } else {
            unit.chaseRepathTicks -= 1;
          }
        }
      }
    }
  }

  private updateTowerCombat(dtSec: number): void {
    for (const building of this.buildings) {
      if (building.type !== 'tower' || !building.isComplete || building.hp <= 0) {
        continue;
      }

      if (building.attackCooldown > 0) {
        building.attackCooldown = Math.max(0, building.attackCooldown - dtSec);
      }
      if (building.attackCooldown > 0) {
        continue;
      }

      const center = getBuildingCenter(building);
      const maxRangeSq = TOWER_COMBAT_STATS.range * TOWER_COMBAT_STATS.range;
      let nearestEnemy: { readonly x: number; readonly y: number } | null = null;
      let bestDistSq = maxRangeSq;

      for (const u of this.units) {
        if (!this.areEnemies(building.playerId, u.playerId) || u.hp <= 0) continue;
        const distSq = (u.x - center.x) ** 2 + (u.y - center.y) ** 2;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          nearestEnemy = u;
        }
      }

      if (!nearestEnemy) {
        for (const w of this.wildlife) {
          if (!w.aggressive || w.hp <= 0) continue;
          const distSq = (w.x - center.x) ** 2 + (w.y - center.y) ** 2;
          if (distSq <= bestDistSq) {
            bestDistSq = distSq;
            nearestEnemy = w;
          }
        }
      }

      if (nearestEnemy) {
        building.attackCooldown = TOWER_COMBAT_STATS.attackIntervalSec;
        this.spawnProjectile(
          building.playerId,
          null,
          TOWER_COMBAT_STATS.attack,
          center.x,
          center.y,
          nearestEnemy.x,
          nearestEnemy.y,
          TOWER_COMBAT_STATS.projectileSpeed,
          TOWER_COMBAT_STATS.range + COMBAT_CONFIG.projectileRangeOvershoot
        );
      }
    }
  }

  private spawnProjectile(
    playerId: PlayerId,
    attackerUnitType: UnitType | null,
    baseDamage: number,
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    speed: number,
    maxDistance: number
  ): Projectile {
    const projectile = createProjectile(
      this.nextProjectileId++,
      playerId,
      attackerUnitType,
      baseDamage,
      startX,
      startY,
      targetX,
      targetY,
      speed,
      maxDistance,
      COMBAT_CONFIG.projectileHitRadius
    );
    this.projectiles.push(projectile);
    this.emitSoundEvent('arrow_shot', playerId, { x: startX, y: startY });
    return projectile;
  }

  private updateProjectiles(dtSec: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i]!;
      const prevX = p.x;
      const prevY = p.y;
      const nextX = p.x + p.vx * dtSec;
      const nextY = p.y + p.vy * dtSec;
      const stepDist = p.speed * dtSec;

      // 1. Check swept collision against enemy units (never hits allies!)
      let hitUnit: Unit | null = null;
      let bestDistFromStart = Infinity;
      for (const u of this.units) {
        if (!this.areEnemies(p.playerId, u.playerId) || u.hp <= 0) continue;
        const dSeg = distancePointToSegment(u.x, u.y, prevX, prevY, nextX, nextY);
        if (dSeg <= p.hitRadius + u.radius) {
          const dStart = (u.x - prevX) ** 2 + (u.y - prevY) ** 2;
          if (dStart < bestDistFromStart) {
            bestDistFromStart = dStart;
            hitUnit = u;
          }
        }
      }

      if (hitUnit) {
        const dmg =
          p.attackerUnitType !== null
            ? computeUnitDamage(p.baseDamage, p.attackerUnitType, hitUnit.type, hitUnit.armor)
            : Math.max(1, p.baseDamage - hitUnit.armor);
        this.applyDamageToUnit(hitUnit, dmg, { x: p.originX, y: p.originY });
        this.projectiles.splice(i, 1);
        continue;
      }

      // 2. Check swept collision against wildlife
      let hitWildlife: Wildlife | null = null;
      let bestWildDist = Infinity;
      for (const w of this.wildlife) {
        if (w.hp <= 0) continue;
        const dSeg = distancePointToSegment(w.x, w.y, prevX, prevY, nextX, nextY);
        if (dSeg <= p.hitRadius + w.radius) {
          const dStart = (w.x - prevX) ** 2 + (w.y - prevY) ** 2;
          if (dStart < bestWildDist) {
            bestWildDist = dStart;
            hitWildlife = w;
          }
        }
      }

      if (hitWildlife) {
        this.applyDamageToWildlife(hitWildlife, p.baseDamage);
        this.projectiles.splice(i, 1);
        continue;
      }

      // 3. Check swept collision against enemy buildings
      let hitBuilding: Building | null = null;
      for (const b of this.buildings) {
        if (!this.areEnemies(p.playerId, b.playerId) || b.hp <= 0) continue;
        if (segmentIntersectsBuilding(prevX, prevY, nextX, nextY, b, p.hitRadius)) {
          hitBuilding = b;
          break;
        }
      }

      if (hitBuilding) {
        this.applyDamageToBuilding(hitBuilding, p.baseDamage, { x: p.originX, y: p.originY });
        this.projectiles.splice(i, 1);
        continue;
      }

      p.x = nextX;
      p.y = nextY;
      p.traveled += stepDist;

      if (
        p.traveled >= p.maxDistance ||
        p.x < 0 ||
        p.y < 0 ||
        p.x > this.map.width ||
        p.y > this.map.height
      ) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private notifyTeamUnderAttack(
    victimId: PlayerId,
    victimPos: GridPos,
    attackerPos?: GridPos
  ): void {
    for (const pid of this.activePlayers) {
      if (!this.areAllies(victimId, pid)) continue;
      this.fog.registerCombatAlert(pid, victimPos.x, victimPos.y);
      this.emitSoundEvent('under_attack', pid, victimPos);
      if (attackerPos && !this.fog.isPointVisible(pid, attackerPos.x, attackerPos.y)) {
        this.fog.registerTempReveal(pid, attackerPos.x, attackerPos.y);
      }
    }
  }

  private applyDamageToUnit(unit: Unit, damage: number, attackerPos?: GridPos): void {
    if (damage <= 0 || unit.hp <= 0) {
      return;
    }
    this.notifyTeamUnderAttack(unit.playerId, { x: unit.x, y: unit.y }, attackerPos);
    unit.hp -= damage;
    if (unit.hp <= 0) {
      unit.hp = 0;
      this.removeUnit(unit);
    }
  }

  private removeUnit(unit: Unit): void {
    if (unit.carryType !== null && unit.carryAmount > 0) {
      this.discardedResources[unit.carryType] += unit.carryAmount;
      unit.carryAmount = 0;
      unit.carryType = null;
    }
    this.releaseFarmAssignment(unit);
    const idx = this.units.indexOf(unit);
    if (idx !== -1) {
      this.units.splice(idx, 1);
    }
    this.unitById.delete(unit.id);

    for (const u of this.units) {
      if (u.targetUnitId === unit.id) {
        u.targetUnitId = null;
      }
    }
    for (const w of this.wildlife) {
      if (w.targetUnitId === unit.id) {
        w.targetUnitId = null;
      }
    }
  }

  private applyDamageToBuilding(building: Building, damage: number, attackerPos?: GridPos): void {
    if (damage <= 0 || building.hp <= 0) {
      return;
    }
    this.notifyTeamUnderAttack(building.playerId, getBuildingCenter(building), attackerPos);
    building.hp -= damage;
    if (building.hp <= 0) {
      building.hp = 0;
      const wasCompletedTc = building.type === 'town_center' && building.isComplete;
      const loserId = building.playerId;
      this.removeBuilding(building);

      if (wasCompletedTc && this.matchOutcome.status === 'playing') {
        const remainingCompletedTcs = this.buildings.some(
          (b) => b.playerId === loserId && b.type === 'town_center' && b.isComplete && b.hp > 0
        );
        if (!remainingCompletedTcs) {
          this.eliminatePlayer(loserId);
        }
      }
    }
  }

  private eliminatePlayer(loserId: PlayerId): void {
    if (this.eliminatedPlayers.has(loserId)) {
      return;
    }
    this.eliminatedPlayers.add(loserId);

    // Collapse remaining units and buildings of the eliminated faction cleanly
    const loserUnits = this.units.filter((u) => u.playerId === loserId);
    for (const u of loserUnits) {
      this.removeUnit(u);
    }
    const loserBuildings = this.buildings.filter((b) => b.playerId === loserId);
    for (const b of loserBuildings) {
      this.removeBuilding(b);
    }

    // Check how many distinct teams still have surviving players
    const survivingPlayers = this.activePlayers.filter((pid) => !this.eliminatedPlayers.has(pid));
    const survivingTeams = new Set<number>(
      survivingPlayers.map((pid) => this.playerTeamGroup[pid])
    );

    if (survivingTeams.size <= 1) {
      const winningTeam = Array.from(survivingTeams)[0] ?? null;
      const winnerPlayerIds =
        winningTeam !== null
          ? this.activePlayers.filter((pid) => this.playerTeamGroup[pid] === winningTeam)
          : [];
      const winner = winnerPlayerIds.includes(0) ? 0 : (winnerPlayerIds[0] ?? null);
      this.matchOutcome = {
        status: 'ended',
        winner,
        winningTeam,
        winnerPlayerIds,
        reason: 'town_center_destroyed',
      };
      return;
    }

    // Match continues! Notify Player 0 if they entered spectator mode or another faction fell.
    if (loserId === 0) {
      this.emitNotification(0, 'you_eliminated_spectating');
    } else {
      this.emitNotification(0, 'player_eliminated');
    }
  }

  private handleMoveCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    target: GridPos
  ): void {
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) {
      return;
    }

    const owned = this.collectOwnedUnits(playerId, unitIds);
    if (owned.length === 0) {
      return;
    }

    const commandedIds = new Set(owned.map((u) => u.id));
    const occupiedIdleTiles = this.collectOccupiedStationaryTiles(commandedIds);

    let sumX = 0;
    let sumY = 0;
    for (const u of owned) {
      sumX += u.x;
      sumY += u.y;
    }
    const centroid: GridPos = { x: sumX / owned.length, y: sumY / owned.length };

    const slots = computeFormationTargets(
      this.map,
      target,
      owned.length,
      centroid,
      occupiedIdleTiles
    );
    if (slots.length === 0) {
      return;
    }

    const sortedUnits = [...owned].sort((a, b) => {
      const da = (a.x - target.x) ** 2 + (a.y - target.y) ** 2;
      const db = (b.x - target.x) ** 2 + (b.y - target.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    for (let i = 0; i < sortedUnits.length; i += 1) {
      const unit = sortedUnits[i]!;
      const slot = slots[Math.min(i, slots.length - 1)]!;
      this.clearWorkIntent(unit);
      this.assignUnitPath(unit, slot, 'moving', true);
    }
  }

  private handleStopCommand(playerId: PlayerId, unitIds: readonly number[]): void {
    const owned = this.collectOwnedUnits(playerId, unitIds);
    for (const unit of owned) {
      this.clearWorkIntent(unit);
      this.stopUnit(unit);
    }
  }

  private handleGatherCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    resourceId: number
  ): void {
    const node = this.resourceById.get(resourceId);
    if (!node || node.remaining <= 0) {
      return;
    }

    const owned = this.collectOwnedUnits(playerId, unitIds);
    const villagers = owned.filter((u) => u.type === 'villager');
    if (villagers.length === 0) {
      return;
    }

    // Sort closest villagers first so nearest ones claim immediate adjacent slots
    const nodeCenter: GridPos = { x: node.tx + 0.5, y: node.ty + 0.5 };
    villagers.sort((a, b) => {
      const da = (a.x - nodeCenter.x) ** 2 + (a.y - nodeCenter.y) ** 2;
      const db = (b.x - nodeCenter.x) ** 2 + (b.y - nodeCenter.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    const claimedTiles = this.collectResourceOccupiedTiles(node.id, new Set(villagers.map((v) => v.id)));

    for (const unit of villagers) {
      this.clearWorkIntent(unit);
      unit.villagerRole = roleForResourceSource(node.sourceKind);
      unit.targetResourceId = node.id;
      unit.lastResourceType = node.type;
      unit.lastResourcePos = nodeCenter;
      unit.targetDropoffId = null;
      unit.resumeGatherAfterDropoff = true;
      unit.waitPollTicks = 0;

      // AoE2 style: Do NOT discard old cargo on command; only discard upon first harvest tick of a new type.
      // If already carrying full load of the SAME resource type, drop it off immediately!
      const cap = RESOURCE_STATS[node.type].carryCapacity;
      if (unit.carryType === node.type && unit.carryAmount >= cap) {
        this.startReturningResource(unit, true);
        continue;
      }

      const assignedTile = this.assignGatherApproach(unit, node, claimedTiles);
      if (assignedTile) {
        claimedTiles.add(assignedTile.ty * this.map.width + assignedTile.tx);
      }
    }
  }

  private handleDropoffCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    buildingId: number
  ): void {
    const building = this.buildingById.get(buildingId);
    if (!building || building.playerId !== playerId || !building.isDropoff || !building.isComplete) {
      return;
    }

    const owned = this.collectOwnedUnits(playerId, unitIds);
    const carriers = owned.filter((u) => u.type === 'villager' && u.carryAmount > 0);
    for (const unit of carriers) {
      this.clearWorkIntent(unit);
      // Manual right-click on dropoff building drops off and becomes idle (does not auto-resume)
      this.startReturningToSpecificBuilding(unit, building, false);
    }
  }

  private handleBuildCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    buildingType: BuildingType,
    tile: TilePos,
    queue: boolean
  ): void {
    const owned = this.collectOwnedUnits(playerId, unitIds);
    const villagers = owned.filter((u) => u.type === 'villager');
    if (villagers.length === 0) {
      return;
    }

    const check = this.canPlaceBuilding(playerId, buildingType, tile.tx, tile.ty);
    if (!check.valid) {
      if (check.reason) {
        this.emitNotification(playerId, check.reason);
      }
      return;
    }

    const stats = BUILDING_STATS[buildingType];
    this.deductResources(playerId, stats.cost);
    const foundation = this.addBuilding(playerId, buildingType, tile.tx, tile.ty, false);
    this.emitSoundEvent('build_place', playerId, getBuildingCenter(foundation));

    const center = getBuildingCenter(foundation);
    villagers.sort((a, b) => {
      const da = (a.x - center.x) ** 2 + (a.y - center.y) ** 2;
      const db = (b.x - center.x) ** 2 + (b.y - center.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    const claimedTiles = new Set<number>();
    for (const unit of villagers) {
      const alreadyBuilding =
        (unit.state === 'moving_to_build' || unit.state === 'building') &&
        unit.targetBuildingId !== null &&
        this.buildingById.has(unit.targetBuildingId);

      if (queue && alreadyBuilding) {
        unit.queuedBuildIds.push(foundation.id);
        continue;
      }

      this.clearWorkIntent(unit);
      unit.targetBuildingId = foundation.id;
      const assigned = this.assignBuildApproach(unit, foundation, 'moving_to_build', claimedTiles);
      if (assigned) {
        claimedTiles.add(assigned.ty * this.map.width + assigned.tx);
      }
    }
  }

  private handleAssistBuildCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    buildingId: number
  ): void {
    const building = this.buildingById.get(buildingId);
    if (!building || building.playerId !== playerId || building.isComplete) {
      return;
    }

    const owned = this.collectOwnedUnits(playerId, unitIds);
    const villagers = owned.filter((u) => u.type === 'villager');
    if (villagers.length === 0) {
      return;
    }

    const center = getBuildingCenter(building);
    villagers.sort((a, b) => {
      const da = (a.x - center.x) ** 2 + (a.y - center.y) ** 2;
      const db = (b.x - center.x) ** 2 + (b.y - center.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    const claimedTiles = this.collectBuildingWorkerTiles(
      building.id,
      new Set(villagers.map((v) => v.id))
    );
    for (const unit of villagers) {
      this.clearWorkIntent(unit);
      unit.targetBuildingId = building.id;
      const assigned = this.assignBuildApproach(unit, building, 'moving_to_build', claimedTiles);
      if (assigned) {
        claimedTiles.add(assigned.ty * this.map.width + assigned.tx);
      }
    }
  }

  private handleRepairCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    buildingId: number
  ): void {
    const building = this.buildingById.get(buildingId);
    if (
      !building ||
      building.playerId !== playerId ||
      !building.isComplete ||
      building.hp >= building.maxHp
    ) {
      return;
    }

    const owned = this.collectOwnedUnits(playerId, unitIds);
    const villagers = owned.filter((u) => u.type === 'villager');
    if (villagers.length === 0) {
      return;
    }

    const center = getBuildingCenter(building);
    villagers.sort((a, b) => {
      const da = (a.x - center.x) ** 2 + (a.y - center.y) ** 2;
      const db = (b.x - center.x) ** 2 + (b.y - center.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    const claimedTiles = this.collectBuildingWorkerTiles(
      building.id,
      new Set(villagers.map((v) => v.id))
    );
    for (const unit of villagers) {
      this.clearWorkIntent(unit);
      unit.targetBuildingId = building.id;
      const assigned = this.assignBuildApproach(unit, building, 'moving_to_repair', claimedTiles);
      if (assigned) {
        claimedTiles.add(assigned.ty * this.map.width + assigned.tx);
      }
    }
  }

  private handleWorkFarmCommand(
    playerId: PlayerId,
    unitIds: readonly number[],
    buildingId: number
  ): void {
    const farm = this.buildingById.get(buildingId);
    if (
      !farm ||
      farm.playerId !== playerId ||
      farm.type !== 'farm' ||
      !farm.isComplete ||
      farm.farmFoodRemaining <= 0
    ) {
      return;
    }

    const owned = this.collectOwnedUnits(playerId, unitIds);
    const villagers = owned.filter((u) => u.type === 'villager');
    if (villagers.length === 0) {
      return;
    }

    // Revalidate any previously assigned farmer on this farm
    if (farm.assignedFarmerId !== null) {
      const current = this.unitById.get(farm.assignedFarmerId);
      const stillAssigned =
        current !== undefined &&
        current.targetBuildingId === farm.id &&
        (current.state === 'moving_to_farm' ||
          current.state === 'farming' ||
          current.state === 'returning_resource');
      if (!stillAssigned) {
        farm.assignedFarmerId = null;
      }
    }

    if (farm.assignedFarmerId !== null) {
      const alreadyAssignedInSelection = villagers.find((v) => v.id === farm.assignedFarmerId);
      if (!alreadyAssignedInSelection) {
        this.emitNotification(playerId, 'farm_occupied');
        return;
      }
      this.assignFarmWork(alreadyAssignedInSelection, farm);
      return;
    }

    const center = getBuildingCenter(farm);
    villagers.sort((a, b) => {
      const da = (a.x - center.x) ** 2 + (a.y - center.y) ** 2;
      const db = (b.x - center.x) ** 2 + (b.y - center.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    const farmer = villagers[0]!;
    this.assignFarmWork(farmer, farm);
  }

  private assignFarmWork(unit: Unit, farm: Building): void {
    this.clearWorkIntent(unit);
    unit.villagerRole = 'farmer';
    unit.targetBuildingId = farm.id;
    farm.assignedFarmerId = unit.id;
    unit.resumeGatherAfterDropoff = true;
    unit.lastResourceType = 'food';
    unit.lastResourcePos = getBuildingCenter(farm);

    const cap = RESOURCE_STATS.food.carryCapacity;
    if (unit.carryType === 'food' && unit.carryAmount >= cap) {
      this.startReturningResource(unit, true);
      return;
    }

    if (distanceToBuildingAABB(unit.x, unit.y, farm) <= 0.1) {
      unit.state = 'farming';
      unit.vx = 0;
      unit.vy = 0;
      unit.path = [];
      unit.pathIndex = 0;
      unit.goal = null;
      unit.noProgressTicks = 0;
      unit.repathAttempts = 0;
      return;
    }

    const center = getBuildingCenter(farm);
    if (!this.assignUnitPath(unit, center, 'moving_to_farm', true)) {
      farm.assignedFarmerId = null;
      unit.targetBuildingId = null;
      this.stopUnit(unit);
    }
  }

  private handleCancelConstructionCommand(playerId: PlayerId, buildingId: number): void {
    const building = this.buildingById.get(buildingId);
    if (!building || building.playerId !== playerId || building.isComplete) {
      return;
    }

    const stats = BUILDING_STATS[building.type];
    const remainingRatio = Math.max(0, 1 - building.buildProgress);
    const refund: ResourcePool = {
      wood: Math.floor(stats.cost.wood * remainingRatio),
      food: Math.floor(stats.cost.food * remainingRatio),
      gold: Math.floor(stats.cost.gold * remainingRatio),
      stone: Math.floor(stats.cost.stone * remainingRatio),
    };
    this.refundResources(playerId, refund);

    const affectedBuilders: Unit[] = [];
    for (const u of this.units) {
      if (
        u.targetBuildingId === building.id &&
        (u.state === 'moving_to_build' || u.state === 'building')
      ) {
        affectedBuilders.push(u);
      }
    }

    this.removeBuilding(building);

    for (const builder of affectedBuilders) {
      this.advanceToNextQueuedBuild(builder);
    }
  }

  private handleTrainCommand(
    playerId: PlayerId,
    buildingId: number,
    unitType: UnitType
  ): void {
    const building = this.buildingById.get(buildingId);
    if (!building || building.playerId !== playerId || !building.isComplete) {
      return;
    }

    if (building.ageResearchActive) {
      return;
    }

    const bStats = BUILDING_STATS[building.type];
    if (!bStats.trainableUnits.includes(unitType)) {
      return;
    }

    if (building.trainQueue.length >= BUILDING_CONFIG.maxQueueSize) {
      this.emitNotification(playerId, 'queue_full');
      return;
    }

    const uStats = UNIT_STATS[unitType];
    if (!this.hasResources(playerId, uStats.cost)) {
      this.emitNotification(playerId, 'insufficient_resources');
      return;
    }

    this.deductResources(playerId, uStats.cost);
    building.trainQueue.push(unitType);
  }

  private handleAdvanceAgeCommand(playerId: PlayerId, buildingId: number): void {
    if (this.playerAge[playerId] >= 2) {
      return;
    }
    if (this.isPlayerAdvancingAge(playerId)) {
      return;
    }
    const building = this.buildingById.get(buildingId);
    if (
      !building ||
      building.playerId !== playerId ||
      building.type !== 'town_center' ||
      !building.isComplete
    ) {
      return;
    }

    // Settled rule: lock Age 2 button while TC has villagers in training queue
    if (building.trainQueue.length > 0) {
      this.emitNotification(playerId, 'age_queue_blocked');
      return;
    }

    if (!this.hasResources(playerId, AGE_2_CONFIG.cost)) {
      this.emitNotification(playerId, 'insufficient_resources');
      return;
    }

    this.deductResources(playerId, AGE_2_CONFIG.cost);
    building.ageResearchActive = true;
    building.ageResearchProgress = 0;
  }

  private handleCancelAdvanceAgeCommand(playerId: PlayerId, buildingId: number): void {
    const building = this.buildingById.get(buildingId);
    if (!building || building.playerId !== playerId || !building.ageResearchActive) {
      return;
    }

    building.ageResearchActive = false;
    building.ageResearchProgress = 0;
    const rate = AGE_2_CONFIG.cancelRefundRate;
    this.refundResources(playerId, {
      wood: Math.floor(AGE_2_CONFIG.cost.wood * rate),
      food: Math.floor(AGE_2_CONFIG.cost.food * rate),
      gold: Math.floor(AGE_2_CONFIG.cost.gold * rate),
      stone: Math.floor(AGE_2_CONFIG.cost.stone * rate),
    });
  }

  private completeAge2ForPlayer(playerId: PlayerId): void {
    if (this.playerAge[playerId] >= 2) {
      return;
    }
    this.playerAge[playerId] = 2;

    // Apply +10% maxHp (and add delta to current hp) and +10% attack to all existing units
    for (const u of this.units) {
      if (u.playerId !== playerId || u.hp <= 0) continue;
      const oldMax = u.maxHp;
      const newMax = Math.round(oldMax * AGE_2_CONFIG.unitHpMultiplier);
      u.maxHp = newMax;
      u.hp = Math.min(newMax, u.hp + (newMax - oldMax));
      u.attack = Math.round(u.attack * AGE_2_CONFIG.unitAttackMultiplier);
    }

    // Notify ONLY the advancing player (keeps opponent's Age 2 secret for fog of war)
    this.emitNotification(playerId, 'age_2_reached');
    this.emitSoundEvent('age_up', playerId);
  }

  private handleCancelTrainCommand(
    playerId: PlayerId,
    buildingId: number,
    queueIndex: number
  ): void {
    const building = this.buildingById.get(buildingId);
    if (!building || building.playerId !== playerId) {
      return;
    }
    if (queueIndex < 0 || queueIndex >= building.trainQueue.length) {
      return;
    }

    const removed = building.trainQueue.splice(queueIndex, 1)[0]!;
    const cost = UNIT_STATS[removed].cost;
    const rate = BUILDING_CONFIG.queueCancelRefundRate;
    this.refundResources(playerId, {
      wood: Math.floor(cost.wood * rate),
      food: Math.floor(cost.food * rate),
      gold: Math.floor(cost.gold * rate),
      stone: Math.floor(cost.stone * rate),
    });

    if (queueIndex === 0) {
      building.trainProgress = 0;
      building.pausedByPopCap = false;
    }
  }

  private handleSetRallyPointCommand(
    playerId: PlayerId,
    buildingId: number,
    target: GridPos,
    resourceId: number | null
  ): void {
    const building = this.buildingById.get(buildingId);
    if (!building || building.playerId !== playerId) {
      return;
    }
    if (BUILDING_STATS[building.type].trainableUnits.length === 0) {
      return;
    }
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) {
      return;
    }

    const pad = MOVEMENT_CONFIG.mapEdgePadding;
    const clampedTarget: GridPos = {
      x: clampFloat(target.x, pad, this.map.width - pad),
      y: clampFloat(target.y, pad, this.map.height - pad),
    };

    let validResourceId: number | null = null;
    if (resourceId !== null && building.type === 'town_center') {
      const node = this.resourceById.get(resourceId);
      if (node && node.remaining > 0) {
        validResourceId = node.id;
      }
    }

    building.rallyPoint = {
      target: clampedTarget,
      resourceId: validResourceId,
    };
  }

  private collectBuildingWorkerTiles(
    buildingId: number,
    excludeIds: ReadonlySet<number>
  ): Set<number> {
    const occupied = new Set<number>();
    const width = this.map.width;
    for (const u of this.units) {
      if (excludeIds.has(u.id)) continue;
      if (u.targetBuildingId !== buildingId) continue;
      if (u.state === 'building' || u.state === 'repairing') {
        occupied.add(Math.floor(u.y) * width + Math.floor(u.x));
      } else if ((u.state === 'moving_to_build' || u.state === 'moving_to_repair') && u.goal) {
        occupied.add(Math.floor(u.goal.y) * width + Math.floor(u.goal.x));
      }
    }
    return occupied;
  }

  private assignBuildApproach(
    unit: Unit,
    building: Building,
    targetState: 'moving_to_build' | 'moving_to_repair',
    claimedTiles?: ReadonlySet<number>
  ): TilePos | null {
    if (unit.type === 'villager') {
      unit.villagerRole = 'builder';
    }
    const workState: UnitState = targetState === 'moving_to_build' ? 'building' : 'repairing';

    if (
      distanceToBuildingAABB(unit.x, unit.y, building) <=
      unit.radius + BUILDING_CONFIG.buildReachPadding
    ) {
      unit.state = workState;
      unit.vx = 0;
      unit.vy = 0;
      unit.path = [];
      unit.pathIndex = 0;
      unit.goal = null;
      unit.noProgressTicks = 0;
      unit.repathAttempts = 0;
      return { tx: Math.floor(unit.x), ty: Math.floor(unit.y) };
    }

    const perimeter = getBuildingPerimeterTiles(this.map, building);
    if (perimeter.length === 0) {
      if (targetState === 'moving_to_build') {
        this.advanceToNextQueuedBuild(unit);
      } else {
        unit.targetBuildingId = null;
        this.stopUnit(unit);
      }
      return null;
    }

    const occupied =
      claimedTiles ?? this.collectBuildingWorkerTiles(building.id, new Set([unit.id]));

    perimeter.sort((a, b) => {
      const aOcc = occupied.has(a.ty * this.map.width + a.tx) ? 1 : 0;
      const bOcc = occupied.has(b.ty * this.map.width + b.tx) ? 1 : 0;
      if (aOcc !== bOcc) return aOcc - bOcc;
      const da = (a.tx + 0.5 - unit.x) ** 2 + (a.ty + 0.5 - unit.y) ** 2;
      const db = (b.tx + 0.5 - unit.x) ** 2 + (b.ty + 0.5 - unit.y) ** 2;
      return da - db;
    });

    for (const tile of perimeter) {
      const clampedX = Math.max(building.tx, Math.min(building.tx + building.width - 1, tile.tx));
      const clampedY = Math.max(building.ty, Math.min(building.ty + building.height - 1, tile.ty));
      const ox = Math.sign(clampedX - tile.tx) * 0.15;
      const oy = Math.sign(clampedY - tile.ty) * 0.15;
      const goal: GridPos = { x: tile.tx + 0.5 + ox, y: tile.ty + 0.5 + oy };
      if (this.assignUnitPath(unit, goal, targetState, true)) {
        return tile;
      }
    }

    if (targetState === 'moving_to_build') {
      this.advanceToNextQueuedBuild(unit);
    } else {
      unit.targetBuildingId = null;
      this.stopUnit(unit);
    }
    return null;
  }

  private advanceToNextQueuedBuild(unit: Unit): void {
    unit.targetBuildingId = null;
    while (unit.queuedBuildIds.length > 0) {
      const nextId = unit.queuedBuildIds.shift()!;
      const nextBuilding = this.buildingById.get(nextId);
      if (nextBuilding && !nextBuilding.isComplete && nextBuilding.playerId === unit.playerId) {
        unit.targetBuildingId = nextBuilding.id;
        this.assignBuildApproach(unit, nextBuilding, 'moving_to_build');
        return;
      }
    }
    this.stopUnit(unit);
  }

  private updateConstructionAndRepair(dtSec: number): void {
    const buildersByBuilding = new Map<number, Unit[]>();
    const repairersByBuilding = new Map<number, Unit[]>();

    for (const unit of this.units) {
      if (unit.type !== 'villager') {
        continue;
      }

      if (unit.state === 'moving_to_build' || unit.state === 'building') {
        const b =
          unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
        if (!b || b.isComplete) {
          this.advanceToNextQueuedBuild(unit);
          continue;
        }
        if (
          unit.state === 'moving_to_build' &&
          distanceToBuildingAABB(unit.x, unit.y, b) <= unit.radius + BUILDING_CONFIG.buildReachPadding
        ) {
          unit.state = 'building';
          unit.vx = 0;
          unit.vy = 0;
          unit.path = [];
          unit.pathIndex = 0;
          unit.goal = null;
          unit.noProgressTicks = 0;
          unit.repathAttempts = 0;
        }
        if (unit.state === 'building') {
          let list = buildersByBuilding.get(b.id);
          if (!list) {
            list = [];
            buildersByBuilding.set(b.id, list);
          }
          list.push(unit);
        }
        continue;
      }

      if (unit.state === 'moving_to_repair' || unit.state === 'repairing') {
        const b =
          unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
        if (!b || !b.isComplete || b.hp >= b.maxHp) {
          unit.targetBuildingId = null;
          this.stopUnit(unit);
          continue;
        }
        if (
          unit.state === 'moving_to_repair' &&
          distanceToBuildingAABB(unit.x, unit.y, b) <= unit.radius + BUILDING_CONFIG.buildReachPadding
        ) {
          unit.state = 'repairing';
          unit.vx = 0;
          unit.vy = 0;
          unit.path = [];
          unit.pathIndex = 0;
          unit.goal = null;
          unit.noProgressTicks = 0;
          unit.repathAttempts = 0;
        }
        if (unit.state === 'repairing') {
          let list = repairersByBuilding.get(b.id);
          if (!list) {
            list = [];
            repairersByBuilding.set(b.id, list);
          }
          list.push(unit);
        }
      }
    }

    // 1. Advance construction on foundations with active builders
    for (const [buildingId, activeBuilders] of buildersByBuilding) {
      const building = this.buildingById.get(buildingId);
      if (!building || building.isComplete) continue;

      const stats = BUILDING_STATS[building.type];
      const speedMultiplier =
        1 + (activeBuilders.length - 1) * BUILDING_CONFIG.extraBuilderRateFactor;
      const deltaProgress = (dtSec / stats.buildTimeSec) * speedMultiplier;
      building.buildProgress = Math.min(1, building.buildProgress + deltaProgress);
      building.hp = Math.max(
        1,
        Math.min(building.maxHp, Math.round(1 + (building.maxHp - 1) * building.buildProgress))
      );

      if (building.buildProgress >= 1) {
        building.buildProgress = 1;
        building.isComplete = true;
        building.hp = building.maxHp;
        this.emitSoundEvent('build_complete', building.playerId, getBuildingCenter(building));

        if (building.type === 'farm') {
          building.farmFoodRemaining = BUILDING_CONFIG.farmFoodAmount;
        }

        // Auto-deposit any carried cargo when completing a Storage or Town Center
        if (building.isDropoff) {
          for (const builder of activeBuilders) {
            if (builder.carryType !== null && builder.carryAmount > 0) {
              this.playerResources[builder.playerId][builder.carryType] += builder.carryAmount;
              builder.carryAmount = 0;
              builder.carryType = null;
            }
          }
        }

        let farmAssigned = false;
        for (const builder of activeBuilders) {
          if (building.type === 'farm' && !farmAssigned && builder.queuedBuildIds.length === 0) {
            farmAssigned = true;
            this.assignFarmWork(builder, building);
          } else {
            this.advanceToNextQueuedBuild(builder);
          }
        }
      }
    }

    // 2. Advance repair on damaged completed buildings with active repairers
    for (const [buildingId, activeRepairers] of repairersByBuilding) {
      const building = this.buildingById.get(buildingId);
      if (!building || !building.isComplete || building.hp >= building.maxHp) continue;

      const stats = BUILDING_STATS[building.type];
      const speedMultiplier =
        1 + (activeRepairers.length - 1) * BUILDING_CONFIG.extraBuilderRateFactor;
      const desiredHpGain = (stats.maxHp / stats.buildTimeSec) * speedMultiplier * dtSec;
      const actualHpGain = Math.min(desiredHpGain, building.maxHp - building.hp);
      const repairFraction = actualHpGain / stats.maxHp;

      const wholeCharge = createEmptyResourcePool();
      const nextRemainder = createEmptyResourcePool();
      let canAfford = true;

      for (const type of RESOURCE_TYPES) {
        const neededFloat =
          building.repairCostRemainder[type] +
          stats.cost[type] * BUILDING_CONFIG.repairCostMultiplier * repairFraction;
        const charge = Math.floor(neededFloat + 1e-9);
        wholeCharge[type] = charge;
        nextRemainder[type] = Math.max(0, neededFloat - charge);
        if (this.playerResources[building.playerId][type] < charge) {
          canAfford = false;
        }
      }

      if (!canAfford) {
        this.emitNotification(building.playerId, 'insufficient_resources');
        for (const repairer of activeRepairers) {
          repairer.targetBuildingId = null;
          this.stopUnit(repairer);
        }
        continue;
      }

      this.deductResources(building.playerId, wholeCharge);
      for (const type of RESOURCE_TYPES) {
        building.repairCostRemainder[type] = nextRemainder[type];
      }

      building.hp = Math.min(building.maxHp, building.hp + actualHpGain);
      if (building.maxHp - building.hp <= 1e-6) {
        building.hp = building.maxHp;
        for (const type of RESOURCE_TYPES) {
          building.repairCostRemainder[type] = 0;
        }
        for (const repairer of activeRepairers) {
          repairer.targetBuildingId = null;
          this.stopUnit(repairer);
        }
      }
    }
  }

  private updateTrainingQueues(dtSec: number): void {
    for (const building of this.buildings) {
      if (!building.isComplete) {
        building.trainProgress = 0;
        building.pausedByPopCap = false;
        continue;
      }

      if (building.ageResearchActive) {
        building.trainProgress = 0;
        building.pausedByPopCap = false;
        building.ageResearchProgress = Math.min(
          1,
          building.ageResearchProgress + dtSec / AGE_2_CONFIG.researchTimeSec
        );
        if (building.ageResearchProgress >= 1) {
          building.ageResearchActive = false;
          building.ageResearchProgress = 0;
          this.completeAge2ForPlayer(building.playerId);
        }
        continue;
      }

      if (building.trainQueue.length === 0) {
        building.trainProgress = 0;
        building.pausedByPopCap = false;
        continue;
      }

      const unitType = building.trainQueue[0]!;
      const trainTimeSec = UNIT_STATS[unitType].trainTimeSec;

      if (building.trainProgress < 1) {
        building.trainProgress = Math.min(1, building.trainProgress + dtSec / trainTimeSec);
      }

      if (building.trainProgress >= 1) {
        const pop = this.getPopulation(building.playerId);
        if (pop.used >= pop.cap) {
          if (!building.pausedByPopCap) {
            building.pausedByPopCap = true;
            this.emitNotification(building.playerId, 'population_capped');
          }
          continue;
        }

        building.trainQueue.shift();
        building.trainProgress = 0;
        building.pausedByPopCap = false;
        this.spawnTrainedUnit(building, unitType);
      }
    }
  }

  private spawnTrainedUnit(building: Building, unitType: UnitType): void {
    const center = getBuildingCenter(building);
    const desiredPoint: GridPos = building.rallyPoint?.target ?? {
      x: center.x + 2,
      y: center.y + 2,
    };

    const perimeter = getBuildingPerimeterTiles(this.map, building);
    const occupied = this.collectOccupiedStationaryTiles(new Set());
    perimeter.sort((a, b) => {
      const aOcc = occupied.has(a.ty * this.map.width + a.tx) ? 1 : 0;
      const bOcc = occupied.has(b.ty * this.map.width + b.tx) ? 1 : 0;
      if (aOcc !== bOcc) return aOcc - bOcc;
      const da = (a.tx + 0.5 - desiredPoint.x) ** 2 + (a.ty + 0.5 - desiredPoint.y) ** 2;
      const db = (b.tx + 0.5 - desiredPoint.x) ** 2 + (b.ty + 0.5 - desiredPoint.y) ** 2;
      return da - db;
    });

    const spawnTile = perimeter[0];
    const spawnX = spawnTile ? spawnTile.tx + 0.5 : center.x;
    const spawnY = spawnTile ? spawnTile.ty + 0.5 : center.y;
    const unit = this.spawnUnit(building.playerId, unitType, spawnX, spawnY);
    this.emitSoundEvent('train_complete', building.playerId, { x: spawnX, y: spawnY });

    if (building.rallyPoint) {
      if (unit.type === 'villager' && building.rallyPoint.resourceId !== null) {
        const node = this.resourceById.get(building.rallyPoint.resourceId);
        if (node && node.remaining > 0) {
          this.handleGatherCommand(building.playerId, [unit.id], node.id);
          return;
        }
      }
      this.handleMoveCommand(building.playerId, [unit.id], building.rallyPoint.target);
    }
  }

  private collectResourceOccupiedTiles(
    resourceId: number,
    excludeIds: ReadonlySet<number>
  ): Set<number> {
    const occupied = new Set<number>();
    const width = this.map.width;
    for (const u of this.units) {
      if (excludeIds.has(u.id)) continue;
      if (u.state === 'gathering' && u.targetResourceId === resourceId) {
        occupied.add(Math.floor(u.y) * width + Math.floor(u.x));
      } else if (u.state === 'moving_to_resource' && u.targetResourceId === resourceId && u.goal) {
        occupied.add(Math.floor(u.goal.y) * width + Math.floor(u.goal.x));
      }
    }
    return occupied;
  }

  /**
   * Routes a villager to an adjacent passable tile around `node`.
   * If all adjacent tiles are currently occupied by other gatherers, routes to a nearby
   * waiting tile outside the gatherers so the villager queues calmly until a slot opens.
   */
  private assignGatherApproach(
    unit: Unit,
    node: ResourceNode,
    claimedTiles?: ReadonlySet<number>
  ): TilePos | null {
    if (unit.type === 'villager') {
      unit.villagerRole = roleForResourceSource(node.sourceKind);
    }
    // Already within harvesting reach of the node
    if (
      distanceToResourceAABB(unit.x, unit.y, node) <=
      unit.radius + RESOURCE_GATHER_CONFIG.gatherReachPadding
    ) {
      unit.state = 'gathering';
      unit.vx = 0;
      unit.vy = 0;
      unit.path = [];
      unit.pathIndex = 0;
      unit.goal = null;
      unit.noProgressTicks = 0;
      unit.repathAttempts = 0;
      return { tx: Math.floor(unit.x), ty: Math.floor(unit.y) };
    }

    const adjTiles = getResourceAdjacentPassableTiles(this.map, node);
    if (adjTiles.length === 0) {
      // Node is completely sealed off by impassable terrain/trees; fall back to nearest reachable same-type
      this.tryRedirectToNearestSameType(unit, node.type, { x: node.tx + 0.5, y: node.ty + 0.5 }, node.id);
      return null;
    }

    const occupied =
      claimedTiles ?? this.collectResourceOccupiedTiles(node.id, new Set([unit.id]));

    const freeAdj: TilePos[] = [];
    const busyAdj: TilePos[] = [];
    for (const tile of adjTiles) {
      if (occupied.has(tile.ty * this.map.width + tile.tx)) {
        busyAdj.push(tile);
      } else {
        freeAdj.push(tile);
      }
    }

    const sortByUnitDist = (tiles: TilePos[]): void => {
      tiles.sort((a, b) => {
        const da = (a.tx + 0.5 - unit.x) ** 2 + (a.ty + 0.5 - unit.y) ** 2;
        const db = (b.tx + 0.5 - unit.x) ** 2 + (b.ty + 0.5 - unit.y) ** 2;
        return da - db;
      });
    };

    sortByUnitDist(freeAdj);
    sortByUnitDist(busyAdj);

    // 1. Try claiming an unoccupied adjacent tile first (offset 0.15 tiles snug toward node edge)
    for (const tile of freeAdj) {
      const ox = Math.sign(node.tx - tile.tx) * 0.15;
      const oy = Math.sign(node.ty - tile.ty) * 0.15;
      const goal: GridPos = { x: tile.tx + 0.5 + ox, y: tile.ty + 0.5 + oy };
      if (this.assignUnitPath(unit, goal, 'moving_to_resource', true)) {
        return tile;
      }
    }

    // 2. All adjacent slots are busy: walk to the nearest unoccupied tile around the node to wait in queue
    const stationaryOccupied = this.collectOccupiedStationaryTiles(new Set([unit.id]));
    const waitSlots = computeFormationTargets(
      this.map,
      { x: node.tx + 0.5, y: node.ty + 0.5 },
      1,
      { x: unit.x, y: unit.y },
      stationaryOccupied
    );
    const waitGoal = waitSlots[0];
    if (waitGoal) {
      const distWait = Math.hypot(waitGoal.x - unit.x, waitGoal.y - unit.y);
      if (distWait <= MOVEMENT_CONFIG.finalArrivalDist + 0.25) {
        this.enterWaitingForResource(unit);
        return null;
      }
      if (this.assignUnitPath(unit, waitGoal, 'moving_to_resource', true)) {
        return null;
      }
    }

    // Fallback: if node has reachable busy adjacent tile, wait right here cleanly
    if (busyAdj.length > 0) {
      this.enterWaitingForResource(unit);
      return null;
    }

    this.stopUnit(unit);
    return null;
  }

  private enterWaitingForResource(unit: Unit): void {
    unit.state = 'waiting_for_resource';
    unit.vx = 0;
    unit.vy = 0;
    unit.path = [];
    unit.pathIndex = 0;
    unit.goal = null;
    unit.noProgressTicks = 0;
    unit.repathAttempts = 0;
    unit.waitPollTicks = 0;
  }

  private findNearestDropoffBuilding(playerId: PlayerId, x: number, y: number): Building | null {
    let best: Building | null = null;
    let bestDistSq = Infinity;
    for (const b of this.buildings) {
      if (b.playerId !== playerId || !b.isDropoff || !b.isComplete) continue;
      const center = getBuildingCenter(b);
      const distSq = (center.x - x) ** 2 + (center.y - y) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        best = b;
      }
    }
    return best;
  }

  private startReturningResource(unit: Unit, resumeGatherAfterDropoff: boolean): void {
    const dropoff = this.findNearestDropoffBuilding(unit.playerId, unit.x, unit.y);
    if (!dropoff) {
      this.clearWorkIntent(unit);
      this.stopUnit(unit);
      return;
    }
    this.startReturningToSpecificBuilding(unit, dropoff, resumeGatherAfterDropoff);
  }

  private startReturningToSpecificBuilding(
    unit: Unit,
    building: Building,
    resumeGatherAfterDropoff: boolean
  ): void {
    unit.targetDropoffId = building.id;
    unit.resumeGatherAfterDropoff = resumeGatherAfterDropoff;
    unit.gatherProgress = 0;

    if (
      distanceToBuildingAABB(unit.x, unit.y, building) <=
      unit.radius + RESOURCE_GATHER_CONFIG.dropoffReachPadding
    ) {
      this.completeDropoff(unit);
      return;
    }

    const perimeter = getBuildingPerimeterTiles(this.map, building);
    if (perimeter.length === 0) {
      this.clearWorkIntent(unit);
      this.stopUnit(unit);
      return;
    }

    const occupied = this.collectOccupiedStationaryTiles(new Set([unit.id]));
    perimeter.sort((a, b) => {
      const aOcc = occupied.has(a.ty * this.map.width + a.tx) ? 1 : 0;
      const bOcc = occupied.has(b.ty * this.map.width + b.tx) ? 1 : 0;
      if (aOcc !== bOcc) return aOcc - bOcc;
      const da = (a.tx + 0.5 - unit.x) ** 2 + (a.ty + 0.5 - unit.y) ** 2;
      const db = (b.tx + 0.5 - unit.x) ** 2 + (b.ty + 0.5 - unit.y) ** 2;
      return da - db;
    });

    for (const tile of perimeter) {
      const goal: GridPos = { x: tile.tx + 0.5, y: tile.ty + 0.5 };
      if (this.assignUnitPath(unit, goal, 'returning_resource', true)) {
        return;
      }
    }

    this.clearWorkIntent(unit);
    this.stopUnit(unit);
  }

  private completeDropoff(unit: Unit): void {
    if (unit.carryType !== null && unit.carryAmount > 0) {
      this.playerResources[unit.playerId][unit.carryType] += unit.carryAmount;
      unit.carryAmount = 0;
      unit.carryType = null;
    }
    unit.gatherProgress = 0;
    unit.targetDropoffId = null;

    if (!unit.resumeGatherAfterDropoff) {
      this.clearWorkIntent(unit);
      this.stopUnit(unit);
      return;
    }

    // Resume farming assigned farm if still alive
    if (unit.targetBuildingId !== null) {
      const farm = this.buildingById.get(unit.targetBuildingId);
      if (farm && farm.type === 'farm' && farm.isComplete && farm.farmFoodRemaining > 0) {
        this.assignFarmWork(unit, farm);
        return;
      }
      unit.targetBuildingId = null;
    }

    // Resume gathering previous node if still alive, else search nearest same-type node
    if (unit.targetResourceId !== null) {
      const node = this.resourceById.get(unit.targetResourceId);
      if (node && node.remaining > 0) {
        this.assignGatherApproach(unit, node);
        return;
      }
    }

    if (unit.lastResourceType !== null && unit.lastResourcePos !== null) {
      this.tryRedirectToNearestSameType(unit, unit.lastResourceType, unit.lastResourcePos);
      return;
    }

    this.clearWorkIntent(unit);
    this.stopUnit(unit);
  }

  private depleteResourceNode(node: ResourceNode): void {
    const idx = this.resources.indexOf(node);
    if (idx !== -1) {
      this.resources.splice(idx, 1);
    }
    this.resourceById.delete(node.id);
    this.resourceByTile.delete(node.ty * this.map.width + node.tx);
    if (node.blocksMovement && node.sourceKind !== 'fish') {
      this.map.setTileBlocked(node.tx, node.ty, false);
    }
  }

  private handleNodeDepletedForUnit(unit: Unit): void {
    unit.targetResourceId = null;
    unit.gatherProgress = 0;

    // Per agreed design: if carrying partial cargo (> 0), return it to Town Center first,
    // then automatically search for the nearest same-type node after drop-off!
    if (unit.carryAmount > 0) {
      this.startReturningResource(unit, true);
      return;
    }

    if (unit.lastResourceType !== null && unit.lastResourcePos !== null) {
      this.tryRedirectToNearestSameType(unit, unit.lastResourceType, unit.lastResourcePos);
      return;
    }

    this.clearGatherIntent(unit);
    this.stopUnit(unit);
  }

  private tryRedirectToNearestSameType(
    unit: Unit,
    type: ResourceType,
    fromPos: GridPos,
    excludeResourceId?: number
  ): boolean {
    const maxRadius = RESOURCE_GATHER_CONFIG.autoSearchRadius;
    const maxRadiusSq = maxRadius * maxRadius;

    const candidates: { readonly node: ResourceNode; readonly distSq: number }[] = [];
    for (const node of this.resources) {
      if (node.type !== type || node.remaining <= 0) continue;
      if (excludeResourceId !== undefined && node.id === excludeResourceId) continue;
      const distSq = (node.tx + 0.5 - fromPos.x) ** 2 + (node.ty + 0.5 - fromPos.y) ** 2;
      if (distSq > maxRadiusSq) continue;
      if (getResourceAdjacentPassableTiles(this.map, node).length === 0) continue;
      candidates.push({ node, distSq });
    }

    candidates.sort((a, b) => a.distSq - b.distSq);

    // If gathering food, check if a passive chicken/duck is closer than the nearest static food node
    if (type === 'food') {
      const huntRadSq = WILDLIFE_GEN_CONFIG.autoHuntSearchRadius ** 2;
      let nearestPoultry: Wildlife | null = null;
      let nearestPoultryDistSq = huntRadSq;
      for (const w of this.wildlife) {
        if (w.aggressive || w.hp <= 0) continue;
        const dSq = (w.x - fromPos.x) ** 2 + (w.y - fromPos.y) ** 2;
        if (dSq < nearestPoultryDistSq) {
          nearestPoultryDistSq = dSq;
          nearestPoultry = w;
        }
      }
      const nearestNodeDistSq = candidates[0]?.distSq ?? Infinity;
      if (nearestPoultry && nearestPoultryDistSq < nearestNodeDistSq) {
        this.handleHuntCommand(unit.playerId, [unit.id], nearestPoultry.id);
        return true;
      }
    }

    for (const { node } of candidates) {
      const adj = getResourceAdjacentPassableTiles(this.map, node);
      const sampleAdj = adj[0]!;
      const testPath = findPath(
        this.map,
        { x: unit.x, y: unit.y },
        { x: sampleAdj.tx + 0.5, y: sampleAdj.ty + 0.5 }
      );
      if (testPath.length > 0) {
        unit.targetResourceId = node.id;
        unit.lastResourceType = node.type;
        unit.lastResourcePos = { x: node.tx + 0.5, y: node.ty + 0.5 };
        unit.resumeGatherAfterDropoff = true;
        this.assignGatherApproach(unit, node);
        return true;
      }
    }

    // No reachable same-type resource left in search radius
    if (unit.carryAmount > 0) {
      this.startReturningResource(unit, false);
      return false;
    }

    this.clearGatherIntent(unit);
    this.stopUnit(unit);
    return false;
  }

  private updateEconomyStates(dtSec: number): void {
    for (const unit of this.units) {
      if (unit.type !== 'villager') {
        continue;
      }

      if (unit.state === 'moving_to_resource') {
        const node =
          unit.targetResourceId !== null ? this.resourceById.get(unit.targetResourceId) : undefined;
        if (!node || node.remaining <= 0) {
          this.handleNodeDepletedForUnit(unit);
          continue;
        }
        if (
          distanceToResourceAABB(unit.x, unit.y, node) <=
          unit.radius + RESOURCE_GATHER_CONFIG.gatherReachPadding
        ) {
          unit.state = 'gathering';
          unit.vx = 0;
          unit.vy = 0;
          unit.path = [];
          unit.pathIndex = 0;
          unit.goal = null;
          unit.noProgressTicks = 0;
          unit.repathAttempts = 0;
        }
        continue;
      }

      if (unit.state === 'waiting_for_resource') {
        const node =
          unit.targetResourceId !== null ? this.resourceById.get(unit.targetResourceId) : undefined;
        if (!node || node.remaining <= 0) {
          this.handleNodeDepletedForUnit(unit);
          continue;
        }
        unit.waitPollTicks += 1;
        if (unit.waitPollTicks >= RESOURCE_GATHER_CONFIG.waitSlotPollTicks) {
          unit.waitPollTicks = 0;
          const adjTiles = getResourceAdjacentPassableTiles(this.map, node);
          if (adjTiles.length === 0) {
            this.tryRedirectToNearestSameType(
              unit,
              node.type,
              { x: node.tx + 0.5, y: node.ty + 0.5 },
              node.id
            );
            continue;
          }
          const occupied = this.collectResourceOccupiedTiles(node.id, new Set([unit.id]));
          const freeTile = adjTiles.find(
            (tile) => !occupied.has(tile.ty * this.map.width + tile.tx)
          );
          if (freeTile) {
            this.assignGatherApproach(unit, node, occupied);
          }
        }
        continue;
      }

      if (unit.state === 'gathering') {
        const node =
          unit.targetResourceId !== null ? this.resourceById.get(unit.targetResourceId) : undefined;
        if (!node || node.remaining <= 0) {
          this.handleNodeDepletedForUnit(unit);
          continue;
        }

        // AoE2 rule: discard old cargo ONLY when starting the first harvest tick on a different resource type
        if (unit.carryType !== null && unit.carryType !== node.type) {
          if (unit.carryAmount > 0) {
            this.discardedResources[unit.carryType] += unit.carryAmount;
            unit.carryAmount = 0;
          }
          unit.carryType = node.type;
          unit.gatherProgress = 0;
        } else if (unit.carryType === null) {
          unit.carryType = node.type;
        }

        const stats = RESOURCE_STATS[node.type];
        unit.gatherProgress += node.gatherRate * dtSec;

        if (unit.gatherProgress >= 1) {
          const room = stats.carryCapacity - unit.carryAmount;
          const whole = Math.floor(unit.gatherProgress);
          const taken = Math.min(whole, room, node.remaining);
          if (taken > 0) {
            node.remaining -= taken;
            unit.carryAmount += taken;
            unit.gatherProgress -= taken;
          }

          if (node.remaining <= 0) {
            node.remaining = 0;
            this.depleteResourceNode(node);
            this.handleNodeDepletedForUnit(unit);
            continue;
          }

          if (unit.carryAmount >= stats.carryCapacity) {
            unit.gatherProgress = 0;
            this.startReturningResource(unit, true);
          }
        }
        continue;
      }

      if (unit.state === 'moving_to_farm') {
        const farm =
          unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
        if (!farm || farm.type !== 'farm' || !farm.isComplete || farm.farmFoodRemaining <= 0) {
          unit.targetBuildingId = null;
          if (unit.carryAmount > 0) {
            this.startReturningResource(unit, false);
          } else {
            this.clearWorkIntent(unit);
            this.stopUnit(unit);
          }
          continue;
        }
        if (distanceToBuildingAABB(unit.x, unit.y, farm) <= 0.1) {
          unit.state = 'farming';
          unit.vx = 0;
          unit.vy = 0;
          unit.path = [];
          unit.pathIndex = 0;
          unit.goal = null;
          unit.noProgressTicks = 0;
          unit.repathAttempts = 0;
        }
        continue;
      }

      if (unit.state === 'farming') {
        const farm =
          unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
        if (!farm || farm.type !== 'farm' || !farm.isComplete || farm.farmFoodRemaining <= 0) {
          unit.targetBuildingId = null;
          if (unit.carryAmount > 0) {
            this.startReturningResource(unit, false);
          } else {
            this.clearWorkIntent(unit);
            this.stopUnit(unit);
          }
          continue;
        }

        if (unit.carryType !== null && unit.carryType !== 'food') {
          if (unit.carryAmount > 0) {
            this.discardedResources[unit.carryType] += unit.carryAmount;
            unit.carryAmount = 0;
          }
          unit.carryType = 'food';
          unit.gatherProgress = 0;
        } else if (unit.carryType === null) {
          unit.carryType = 'food';
        }

        const stats = RESOURCE_STATS.food;
        unit.gatherProgress += stats.gatherRate * dtSec;

        if (unit.gatherProgress >= 1) {
          const room = stats.carryCapacity - unit.carryAmount;
          const whole = Math.floor(unit.gatherProgress);
          const taken = Math.min(whole, room, farm.farmFoodRemaining);
          if (taken > 0) {
            farm.farmFoodRemaining -= taken;
            unit.carryAmount += taken;
            unit.gatherProgress -= taken;
            this.farmGeneratedResources.food += taken;
          }

          if (farm.farmFoodRemaining <= 0) {
            farm.farmFoodRemaining = 0;
            this.removeBuilding(farm);
            unit.targetBuildingId = null;
            unit.gatherProgress = 0;
            if (unit.carryAmount > 0) {
              this.startReturningResource(unit, false);
            } else {
              this.clearWorkIntent(unit);
              this.stopUnit(unit);
            }
            continue;
          }

          if (unit.carryAmount >= stats.carryCapacity) {
            unit.gatherProgress = 0;
            this.startReturningResource(unit, true);
          }
        }
        continue;
      }

      if (unit.state === 'returning_resource') {
        let building =
          unit.targetDropoffId !== null ? this.buildingById.get(unit.targetDropoffId) : undefined;
        if (!building || !building.isComplete) {
          building = this.findNearestDropoffBuilding(unit.playerId, unit.x, unit.y) ?? undefined;
          if (!building) {
            this.clearWorkIntent(unit);
            this.stopUnit(unit);
            continue;
          }
          unit.targetDropoffId = building.id;
        }

        if (
          distanceToBuildingAABB(unit.x, unit.y, building) <=
          unit.radius + RESOURCE_GATHER_CONFIG.dropoffReachPadding
        ) {
          this.completeDropoff(unit);
        }
      }
    }
  }

  private assignUnitPath(
    unit: Unit,
    slot: GridPos,
    targetState: WalkingUnitState,
    resetRepathCounter: boolean
  ): boolean {
    const distToSlot = Math.hypot(slot.x - unit.x, slot.y - unit.y);
    if (distToSlot <= MOVEMENT_CONFIG.finalArrivalDist) {
      if (targetState === 'moving') {
        this.stopUnit(unit);
      } else {
        unit.state = targetState;
        unit.path = [slot];
        unit.pathIndex = 0;
        unit.goal = slot;
        unit.noProgressTicks = 0;
        unit.bestDistToWaypoint = distToSlot;
      }
      return true;
    }

    const path = findPath(this.map, { x: unit.x, y: unit.y }, slot);
    if (path.length === 0) {
      if (targetState === 'moving') {
        this.stopUnit(unit);
      }
      return false;
    }

    unit.path = path;
    unit.pathIndex = 0;
    unit.goal = path[path.length - 1]!;
    unit.state = targetState;
    unit.noProgressTicks = 0;
    if (resetRepathCounter) {
      unit.repathAttempts = 0;
    }
    const firstWp = path[0]!;
    unit.bestDistToWaypoint = Math.hypot(firstWp.x - unit.x, firstWp.y - unit.y);
    return true;
  }

  private stopUnit(unit: Unit): void {
    unit.state = 'idle';
    unit.vx = 0;
    unit.vy = 0;
    unit.path = [];
    unit.pathIndex = 0;
    unit.goal = null;
    unit.noProgressTicks = 0;
    unit.bestDistToWaypoint = Infinity;
    unit.repathAttempts = 0;
  }

  private handleWalkingArrival(unit: Unit): void {
    switch (unit.state) {
      case 'moving':
        this.stopUnit(unit);
        break;
      case 'attack_moving':
        unit.attackMoveTarget = null;
        this.stopUnit(unit);
        break;
      case 'attacking':
        // Reached chase destination; clear path so updateCombat evaluates weapon range or repaths
        unit.path = [];
        unit.pathIndex = 0;
        unit.goal = null;
        unit.vx = 0;
        unit.vy = 0;
        unit.noProgressTicks = 0;
        unit.chaseRepathTicks = 0;
        break;
      case 'moving_to_resource':
        this.handleGatherApproachArrival(unit);
        break;
      case 'returning_resource':
        this.handleDropoffApproachArrival(unit);
        break;
      case 'moving_to_build':
        this.handleBuildApproachArrival(unit);
        break;
      case 'moving_to_repair':
        this.handleRepairApproachArrival(unit);
        break;
      case 'moving_to_farm':
        this.handleFarmApproachArrival(unit);
        break;
      default:
        break;
    }
  }

  private updateUnits(dtSec: number): void {
    const count = this.units.length;
    if (count === 0) {
      return;
    }

    // 1. Compute desired path velocity for every walking unit
    const stepDx = new Float64Array(count);
    const stepDy = new Float64Array(count);

    for (let i = 0; i < count; i += 1) {
      const unit = this.units[i]!;
      if (!isUnitWalking(unit) || unit.path.length === 0) {
        unit.vx = 0;
        unit.vy = 0;
        continue;
      }

      while (unit.pathIndex < unit.path.length - 1) {
        const wp = unit.path[unit.pathIndex]!;
        const distWp = Math.hypot(wp.x - unit.x, wp.y - unit.y);
        if (distWp <= MOVEMENT_CONFIG.waypointArrivalDist) {
          unit.pathIndex += 1;
          unit.noProgressTicks = 0;
          unit.repathAttempts = 0;
          const next = unit.path[unit.pathIndex]!;
          unit.bestDistToWaypoint = Math.hypot(next.x - unit.x, next.y - unit.y);
          continue;
        }
        const nextWp = unit.path[unit.pathIndex + 1]!;
        const distNext = Math.hypot(nextWp.x - unit.x, nextWp.y - unit.y);
        const segLen = Math.hypot(nextWp.x - wp.x, nextWp.y - wp.y);
        if (
          distNext < segLen &&
          hasClearLineOfSight(this.map, { x: unit.x, y: unit.y }, nextWp, unit.radius + 0.12)
        ) {
          unit.pathIndex += 1;
          unit.noProgressTicks = 0;
          unit.repathAttempts = 0;
          unit.bestDistToWaypoint = distNext;
          continue;
        }
        break;
      }

      const wp = unit.path[unit.pathIndex]!;
      const dx = wp.x - unit.x;
      const dy = wp.y - unit.y;
      const dist = Math.hypot(dx, dy);

      const isFinal = unit.pathIndex === unit.path.length - 1;
      if (isFinal && dist <= MOVEMENT_CONFIG.finalArrivalDist) {
        this.handleWalkingArrival(unit);
        continue;
      }

      if (dist > 1e-6) {
        const moveDist = Math.min(unit.speed * dtSec, dist);
        const ux = dx / dist;
        const uy = dy / dist;
        stepDx[i] = ux * moveDist;
        stepDy[i] = uy * moveDist;
        unit.vx = ux * unit.speed;
        unit.vy = uy * unit.speed;
      } else {
        unit.vx = 0;
        unit.vy = 0;
      }
    }

    // 2. Spatial-hash circle separation
    const sepX = new Float64Array(count);
    const sepY = new Float64Array(count);
    const blockedByIdleOrStalled = new Uint8Array(count);
    const behindAdvancingAlly = new Uint8Array(count);

    const cellSize = MOVEMENT_CONFIG.spatialCellSize;
    const grid = new Map<number, number[]>();
    const gridCols = Math.ceil(this.map.width / cellSize) + 1;

    for (let i = 0; i < count; i += 1) {
      const u = this.units[i]!;
      const cx = Math.floor(u.x / cellSize);
      const cy = Math.floor(u.y / cellSize);
      const key = cy * gridCols + cx;
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(i);
    }

    const maxPush = MOVEMENT_CONFIG.maxSeparationStep;
    const stiffness = MOVEMENT_CONFIG.separationStiffness;
    const movingPad = MOVEMENT_CONFIG.movingSeparationPadding;
    const stalledThreshold = Math.floor(MOVEMENT_CONFIG.idleBlockSettleTicks * 0.75);

    for (let i = 0; i < count; i += 1) {
      const a = this.units[i]!;
      const aWalk = isUnitWalking(a);
      const cx = Math.floor(a.x / cellSize);
      const cy = Math.floor(a.y / cellSize);

      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const bucket = grid.get((cy + oy) * gridCols + (cx + ox));
          if (!bucket) continue;

          for (const j of bucket) {
            if (j <= i) continue;
            const b = this.units[j]!;
            const bWalk = isUnitWalking(b);

            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);

            const touchDist = a.radius + b.radius;
            const bothStationary = !aWalk && !bWalk;
            const minDist = bothStationary ? touchDist : touchDist + movingPad;

            if (dist >= minDist) {
              continue;
            }

            if (bothStationary && dist >= touchDist - 1e-4) {
              continue;
            }

            let nx: number;
            let ny: number;
            if (dist > 1e-5) {
              nx = dx / dist;
              ny = dy / dist;
            } else {
              const angle = ((a.id * 2654435761 + b.id * 40503) % 360) * (Math.PI / 180);
              nx = Math.cos(angle);
              ny = Math.sin(angle);
            }

            const overlap = minDist - dist;
            const push = Math.min(overlap * stiffness, maxPush);

            let weightA = 0.5;
            let weightB = 0.5;

            if (aWalk && !bWalk) {
              const aFwd = stepDx[i]! * nx + stepDy[i]! * ny;
              if (aFwd > 0) {
                blockedByIdleOrStalled[i] = 1;
              }
              if (dist < touchDist - 1e-4) {
                weightA = 0.85;
                weightB = 0.15;
              } else {
                weightA = 1.0;
                weightB = 0.0;
              }
            } else if (!aWalk && bWalk) {
              const bFwd = stepDx[j]! * -nx + stepDy[j]! * -ny;
              if (bFwd > 0) {
                blockedByIdleOrStalled[j] = 1;
              }
              if (dist < touchDist - 1e-4) {
                weightA = 0.15;
                weightB = 0.85;
              } else {
                weightA = 0.0;
                weightB = 1.0;
              }
            } else if (aWalk && bWalk) {
              const aFwd = stepDx[i]! * nx + stepDy[i]! * ny;
              const bFwd = stepDx[j]! * -nx + stepDy[j]! * -ny;
              if (aFwd > 0) {
                if (b.noProgressTicks < stalledThreshold) {
                  behindAdvancingAlly[i] = 1;
                } else {
                  blockedByIdleOrStalled[i] = 1;
                }
              }
              if (bFwd > 0) {
                if (a.noProgressTicks < stalledThreshold) {
                  behindAdvancingAlly[j] = 1;
                } else {
                  blockedByIdleOrStalled[j] = 1;
                }
              }
            }

            sepX[i] = sepX[i]! - nx * push * weightA;
            sepY[i] = sepY[i]! - ny * push * weightA;
            sepX[j] = sepX[j]! + nx * push * weightB;
            sepY[j] = sepY[j]! + ny * push * weightB;

            if (aWalk && bWalk) {
              const tx = -ny;
              const ty = nx;
              const slide = push * 0.12;
              sepX[i] = sepX[i]! + tx * slide;
              sepY[i] = sepY[i]! + ty * slide;
              sepX[j] = sepX[j]! - tx * slide;
              sepY[j] = sepY[j]! - ty * slide;
            }
          }
        }
      }
    }

    // 3. Apply motion, resolve obstacle AABB collisions, and update monotonic stuck/settle state
    const pad = MOVEMENT_CONFIG.mapEdgePadding;
    const maxX = this.map.width - pad;
    const maxY = this.map.height - pad;

    for (let i = 0; i < count; i += 1) {
      const unit = this.units[i]!;
      const totalDx = stepDx[i]! + sepX[i]!;
      const totalDy = stepDy[i]! + sepY[i]!;

      if (totalDx !== 0 || totalDy !== 0) {
        let clampedDx = totalDx;
        let clampedDy = totalDy;
        if (isUnitWalking(unit)) {
          const maxStep = unit.speed * dtSec * 1.45 + maxPush;
          const mag = Math.hypot(clampedDx, clampedDy);
          if (mag > maxStep) {
            clampedDx = (clampedDx / mag) * maxStep;
            clampedDy = (clampedDy / mag) * maxStep;
          }
        }

        unit.x = clampFloat(unit.x + clampedDx, pad, maxX);
        unit.y = clampFloat(unit.y + clampedDy, pad, maxY);
        this.resolveTerrainCollisions(unit);
      }
    }

    // 3b. Hard overlap projection ensures dense crowds around resources never squeeze below r_a + r_b
    this.resolveUnitOverlaps();

    // 4. Update monotonic stuck/settle/arrival state after final resolved positions
    for (let i = 0; i < count; i += 1) {
      const unit = this.units[i]!;
      if (!isUnitWalking(unit) || !unit.goal || unit.path.length === 0) {
        continue;
      }

      const wp = unit.path[unit.pathIndex]!;
      const newDistWp = Math.hypot(wp.x - unit.x, wp.y - unit.y);
      const distGoal = Math.hypot(unit.goal.x - unit.x, unit.goal.y - unit.y);

      if (unit.pathIndex === unit.path.length - 1 && distGoal <= MOVEMENT_CONFIG.finalArrivalDist) {
        this.handleWalkingArrival(unit);
        continue;
      }

      if (unit.bestDistToWaypoint - newDistWp >= MOVEMENT_CONFIG.netProgressEpsilon) {
        unit.bestDistToWaypoint = newDistWp;
        unit.noProgressTicks = 0;
      } else {
        unit.noProgressTicks += 1;
      }

      // Blocked by stationary/stalled allies
      if (
        blockedByIdleOrStalled[i] === 1 &&
        behindAdvancingAlly[i] === 0 &&
        unit.noProgressTicks >= MOVEMENT_CONFIG.idleBlockSettleTicks
      ) {
        this.handleBlockedWalkingUnit(unit, distGoal);
        continue;
      }

      // General stuck handling
      if (unit.noProgressTicks >= MOVEMENT_CONFIG.stuckRepathTicks) {
        if (
          behindAdvancingAlly[i] === 1 &&
          unit.noProgressTicks < MOVEMENT_CONFIG.chokepointQueueGraceTicks
        ) {
          continue;
        }

        this.handleStuckWalkingUnit(unit);
      }
    }
  }

  private resolveUnitOverlaps(): void {
    const count = this.units.length;
    if (count < 2) {
      return;
    }

    const pad = MOVEMENT_CONFIG.mapEdgePadding;
    const maxX = this.map.width - pad;
    const maxY = this.map.height - pad;
    const cellSize = MOVEMENT_CONFIG.spatialCellSize;
    const gridCols = Math.ceil(this.map.width / cellSize) + 1;

    for (let pass = 0; pass < 2; pass += 1) {
      const grid = new Map<number, number[]>();
      for (let i = 0; i < count; i += 1) {
        const u = this.units[i]!;
        const key = Math.floor(u.y / cellSize) * gridCols + Math.floor(u.x / cellSize);
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(i);
      }

      let anyResolved = false;

      for (let i = 0; i < count; i += 1) {
        const a = this.units[i]!;
        const cx = Math.floor(a.x / cellSize);
        const cy = Math.floor(a.y / cellSize);

        for (let oy = -1; oy <= 1; oy += 1) {
          for (let ox = -1; ox <= 1; ox += 1) {
            const bucket = grid.get((cy + oy) * gridCols + (cx + ox));
            if (!bucket) continue;

            for (const j of bucket) {
              if (j <= i) continue;
              const b = this.units[j]!;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              const minDist = a.radius + b.radius;

              if (dist >= minDist - 1e-4) {
                continue;
              }

              anyResolved = true;
              let nx: number;
              let ny: number;
              if (dist > 1e-5) {
                nx = dx / dist;
                ny = dy / dist;
              } else {
                const angle = ((a.id * 2654435761 + b.id * 40503) % 360) * (Math.PI / 180);
                nx = Math.cos(angle);
                ny = Math.sin(angle);
              }

              const overlap = minDist - dist;
              const aWalk = isUnitWalking(a);
              const bWalk = isUnitWalking(b);
              let wA = 0.5;
              let wB = 0.5;
              if (aWalk && !bWalk) {
                wA = 0.85;
                wB = 0.15;
              } else if (!aWalk && bWalk) {
                wA = 0.15;
                wB = 0.85;
              }

              a.x = clampFloat(a.x - nx * overlap * wA, pad, maxX);
              a.y = clampFloat(a.y - ny * overlap * wA, pad, maxY);
              b.x = clampFloat(b.x + nx * overlap * wB, pad, maxX);
              b.y = clampFloat(b.y + ny * overlap * wB, pad, maxY);

              this.resolveTerrainCollisions(a);
              this.resolveTerrainCollisions(b);
            }
          }
        }
      }

      if (!anyResolved) {
        break;
      }
    }
  }

  private handleGatherApproachArrival(unit: Unit): void {
    const node =
      unit.targetResourceId !== null ? this.resourceById.get(unit.targetResourceId) : undefined;
    if (!node || node.remaining <= 0) {
      this.handleNodeDepletedForUnit(unit);
      return;
    }

    if (
      distanceToResourceAABB(unit.x, unit.y, node) <=
      unit.radius + RESOURCE_GATHER_CONFIG.gatherReachPadding
    ) {
      unit.state = 'gathering';
      unit.vx = 0;
      unit.vy = 0;
      unit.path = [];
      unit.pathIndex = 0;
      unit.goal = null;
      unit.noProgressTicks = 0;
      unit.repathAttempts = 0;
      return;
    }

    // Reached waiting position outside a crowded resource node -> wait calmly in queue
    this.enterWaitingForResource(unit);
  }

  private handleDropoffApproachArrival(unit: Unit): void {
    const building =
      unit.targetDropoffId !== null ? this.buildingById.get(unit.targetDropoffId) : undefined;
    if (!building || !building.isComplete) {
      this.startReturningResource(unit, unit.resumeGatherAfterDropoff);
      return;
    }

    if (
      distanceToBuildingAABB(unit.x, unit.y, building) <=
      unit.radius + RESOURCE_GATHER_CONFIG.dropoffReachPadding
    ) {
      this.completeDropoff(unit);
      return;
    }

    // Try picking an open perimeter tile of the dropoff building
    this.startReturningToSpecificBuilding(unit, building, unit.resumeGatherAfterDropoff);
  }

  private handleBuildApproachArrival(unit: Unit): void {
    const building =
      unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
    if (!building || building.isComplete) {
      this.advanceToNextQueuedBuild(unit);
      return;
    }
    if (
      distanceToBuildingAABB(unit.x, unit.y, building) <=
      unit.radius + BUILDING_CONFIG.buildReachPadding
    ) {
      unit.state = 'building';
      unit.vx = 0;
      unit.vy = 0;
      unit.path = [];
      unit.pathIndex = 0;
      unit.goal = null;
      unit.noProgressTicks = 0;
      unit.repathAttempts = 0;
      return;
    }
    this.assignBuildApproach(unit, building, 'moving_to_build');
  }

  private handleRepairApproachArrival(unit: Unit): void {
    const building =
      unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
    if (!building || !building.isComplete || building.hp >= building.maxHp) {
      unit.targetBuildingId = null;
      this.stopUnit(unit);
      return;
    }
    if (
      distanceToBuildingAABB(unit.x, unit.y, building) <=
      unit.radius + BUILDING_CONFIG.buildReachPadding
    ) {
      unit.state = 'repairing';
      unit.vx = 0;
      unit.vy = 0;
      unit.path = [];
      unit.pathIndex = 0;
      unit.goal = null;
      unit.noProgressTicks = 0;
      unit.repathAttempts = 0;
      return;
    }
    this.assignBuildApproach(unit, building, 'moving_to_repair');
  }

  private handleFarmApproachArrival(unit: Unit): void {
    const farm =
      unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
    if (!farm || farm.type !== 'farm' || !farm.isComplete || farm.farmFoodRemaining <= 0) {
      unit.targetBuildingId = null;
      this.stopUnit(unit);
      return;
    }
    unit.state = 'farming';
    unit.vx = 0;
    unit.vy = 0;
    unit.path = [];
    unit.pathIndex = 0;
    unit.goal = null;
    unit.noProgressTicks = 0;
    unit.repathAttempts = 0;
  }

  private handleBlockedWalkingUnit(unit: Unit, distGoal: number): void {
    if (unit.state === 'moving_to_resource') {
      const node =
        unit.targetResourceId !== null ? this.resourceById.get(unit.targetResourceId) : undefined;
      if (!node || node.remaining <= 0) {
        this.handleNodeDepletedForUnit(unit);
        return;
      }

      if (
        distanceToResourceAABB(unit.x, unit.y, node) <=
        unit.radius + RESOURCE_GATHER_CONFIG.gatherReachPadding
      ) {
        unit.state = 'gathering';
        unit.vx = 0;
        unit.vy = 0;
        unit.path = [];
        unit.goal = null;
        return;
      }

      // Check if an adjacent tile around the resource is still open
      const adjTiles = getResourceAdjacentPassableTiles(this.map, node);
      const occupied = this.collectResourceOccupiedTiles(node.id, new Set([unit.id]));
      const hasOpenSlot = adjTiles.some(
        (t) => !occupied.has(t.ty * this.map.width + t.tx)
      );

      if (hasOpenSlot && unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
        unit.repathAttempts += 1;
        this.assignGatherApproach(unit, node, occupied);
      } else {
        // All slots around this node are occupied: wait calmly in queue per agreed design
        this.enterWaitingForResource(unit);
      }
      return;
    }

    if (unit.state === 'returning_resource') {
      const building =
        unit.targetDropoffId !== null ? this.buildingById.get(unit.targetDropoffId) : undefined;
      if (building && building.isComplete) {
        if (
          distanceToBuildingAABB(unit.x, unit.y, building) <=
          unit.radius + RESOURCE_GATHER_CONFIG.dropoffReachPadding
        ) {
          this.completeDropoff(unit);
          return;
        }
        if (unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
          unit.repathAttempts += 1;
          this.startReturningToSpecificBuilding(unit, building, unit.resumeGatherAfterDropoff);
          return;
        }
      }
      this.clearWorkIntent(unit);
      this.stopUnit(unit);
      return;
    }

    if (unit.state === 'moving_to_build' || unit.state === 'moving_to_repair') {
      const building =
        unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
      const isBuild = unit.state === 'moving_to_build';
      if (!building || (isBuild && building.isComplete) || (!isBuild && (!building.isComplete || building.hp >= building.maxHp))) {
        if (isBuild) {
          this.advanceToNextQueuedBuild(unit);
        } else {
          unit.targetBuildingId = null;
          this.stopUnit(unit);
        }
        return;
      }
      if (
        distanceToBuildingAABB(unit.x, unit.y, building) <=
        unit.radius + BUILDING_CONFIG.buildReachPadding
      ) {
        unit.state = isBuild ? 'building' : 'repairing';
        unit.vx = 0;
        unit.vy = 0;
        unit.path = [];
        unit.goal = null;
        return;
      }
      if (unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
        unit.repathAttempts += 1;
        this.assignBuildApproach(unit, building, unit.state);
        return;
      }
      if (isBuild) {
        this.advanceToNextQueuedBuild(unit);
      } else {
        unit.targetBuildingId = null;
        this.stopUnit(unit);
      }
      return;
    }

    if (unit.state === 'moving_to_farm') {
      const farm =
        unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
      if (farm && farm.type === 'farm' && farm.isComplete && farm.farmFoodRemaining > 0) {
        if (distanceToBuildingAABB(unit.x, unit.y, farm) <= 0.35) {
          this.handleFarmApproachArrival(unit);
          return;
        }
        if (unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
          unit.repathAttempts += 1;
          this.assignUnitPath(unit, getBuildingCenter(farm), 'moving_to_farm', false);
          return;
        }
      }
      this.clearWorkIntent(unit);
      this.stopUnit(unit);
      return;
    }

    if (unit.state === 'attacking') {
      if (unit.targetBuildingId !== null) {
        const b = this.buildingById.get(unit.targetBuildingId);
        if (b && b.hp > 0) {
          if (this.isBuildingInWeaponRange(unit, b)) {
            unit.path = [];
            unit.goal = null;
            return;
          }
          if (unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
            unit.repathAttempts += 1;
            this.assignCombatBuildingApproach(unit, b);
            return;
          }
        }
      } else if (unit.targetUnitId !== null) {
        const target = this.unitById.get(unit.targetUnitId);
        if (target && target.hp > 0) {
          if (this.isUnitInWeaponRange(unit, target)) {
            unit.path = [];
            unit.goal = null;
            return;
          }
          if (unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
            unit.repathAttempts += 1;
            this.assignCombatUnitApproach(unit, target);
            return;
          }
        }
      }
      unit.path = [];
      unit.goal = null;
      unit.noProgressTicks = 0;
      return;
    }

    // Standard 'moving' or 'attack_moving' command blocked by stationary crowd
    const moveState: 'moving' | 'attack_moving' =
      unit.state === 'attack_moving' ? 'attack_moving' : 'moving';
    if (
      distGoal > MOVEMENT_CONFIG.crowdSettleRadius &&
      unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts &&
      unit.goal
    ) {
      const occupied = this.collectOccupiedStationaryTiles(new Set([unit.id]));
      const altSlots = computeFormationTargets(
        this.map,
        unit.goal,
        1,
        { x: unit.x, y: unit.y },
        occupied
      );
      const altGoal = altSlots[0];
      unit.repathAttempts += 1;
      if (altGoal && Math.hypot(altGoal.x - unit.goal.x, altGoal.y - unit.goal.y) > 0.4) {
        this.assignUnitPath(unit, altGoal, moveState, false);
      } else {
        unit.attackMoveTarget = null;
        this.stopUnit(unit);
      }
    } else {
      unit.attackMoveTarget = null;
      this.stopUnit(unit);
    }
  }

  private handleStuckWalkingUnit(unit: Unit): void {
    if (unit.state === 'moving_to_resource') {
      const node =
        unit.targetResourceId !== null ? this.resourceById.get(unit.targetResourceId) : undefined;
      if (!node || node.remaining <= 0) {
        this.handleNodeDepletedForUnit(unit);
        return;
      }
      if (unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
        unit.repathAttempts += 1;
        this.assignGatherApproach(unit, node);
      } else {
        this.enterWaitingForResource(unit);
      }
      return;
    }

    if (unit.state === 'returning_resource') {
      const building =
        unit.targetDropoffId !== null ? this.buildingById.get(unit.targetDropoffId) : undefined;
      if (building && building.isComplete && unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
        unit.repathAttempts += 1;
        this.startReturningToSpecificBuilding(unit, building, unit.resumeGatherAfterDropoff);
      } else {
        this.clearWorkIntent(unit);
        this.stopUnit(unit);
      }
      return;
    }

    if (unit.state === 'moving_to_build' || unit.state === 'moving_to_repair') {
      const building =
        unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
      const isBuild = unit.state === 'moving_to_build';
      if (building && unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
        unit.repathAttempts += 1;
        this.assignBuildApproach(unit, building, unit.state);
      } else if (isBuild) {
        this.advanceToNextQueuedBuild(unit);
      } else {
        unit.targetBuildingId = null;
        this.stopUnit(unit);
      }
      return;
    }

    if (unit.state === 'moving_to_farm') {
      const farm =
        unit.targetBuildingId !== null ? this.buildingById.get(unit.targetBuildingId) : undefined;
      if (farm && farm.isComplete && unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
        unit.repathAttempts += 1;
        this.assignUnitPath(unit, getBuildingCenter(farm), 'moving_to_farm', false);
      } else {
        this.clearWorkIntent(unit);
        this.stopUnit(unit);
      }
      return;
    }

    if (unit.state === 'attacking') {
      if (unit.targetBuildingId !== null) {
        const b = this.buildingById.get(unit.targetBuildingId);
        if (b && b.hp > 0 && unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
          unit.repathAttempts += 1;
          this.assignCombatBuildingApproach(unit, b);
          return;
        }
      } else if (unit.targetUnitId !== null) {
        const target = this.unitById.get(unit.targetUnitId);
        if (target && target.hp > 0 && unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
          unit.repathAttempts += 1;
          this.assignCombatUnitApproach(unit, target);
          return;
        }
      }
      unit.path = [];
      unit.goal = null;
      unit.noProgressTicks = 0;
      return;
    }

    const moveState: 'moving' | 'attack_moving' =
      unit.state === 'attack_moving' ? 'attack_moving' : 'moving';
    if (unit.goal && unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
      unit.repathAttempts += 1;
      this.assignUnitPath(unit, unit.goal, moveState, false);
    } else {
      unit.attackMoveTarget = null;
      this.stopUnit(unit);
    }
  }

  private resolveTerrainCollisions(unit: Unit): void {
    const r = unit.radius + 0.01;
    const pad = MOVEMENT_CONFIG.mapEdgePadding;
    const maxX = this.map.width - pad;
    const maxY = this.map.height - pad;

    for (let pass = 0; pass < 2; pass += 1) {
      const baseTx = Math.floor(unit.x);
      const baseTy = Math.floor(unit.y);

      for (let ty = baseTy - 1; ty <= baseTy + 1; ty += 1) {
        for (let tx = baseTx - 1; tx <= baseTx + 1; tx += 1) {
          if (this.map.isPassable(tx, ty)) {
            continue;
          }

          const closestX = clampFloat(unit.x, tx, tx + 1);
          const closestY = clampFloat(unit.y, ty, ty + 1);
          const dx = unit.x - closestX;
          const dy = unit.y - closestY;
          const distSq = dx * dx + dy * dy;

          if (distSq >= r * r) {
            continue;
          }

          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = r - dist;
            unit.x += (dx / dist) * push;
            unit.y += (dy / dist) * push;
          } else {
            const leftDist = unit.x - tx;
            const rightDist = tx + 1 - unit.x;
            const topDist = unit.y - ty;
            const bottomDist = ty + 1 - unit.y;
            const minEdge = Math.min(leftDist, rightDist, topDist, bottomDist);
            if (minEdge === leftDist) unit.x = tx - r;
            else if (minEdge === rightDist) unit.x = tx + 1 + r;
            else if (minEdge === topDist) unit.y = ty - r;
            else unit.y = ty + 1 + r;
          }

          unit.x = clampFloat(unit.x, pad, maxX);
          unit.y = clampFloat(unit.y, pad, maxY);
        }
      }
    }
  }
}

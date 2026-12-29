import {
  getBuildingCenter,
  SeededRng,
  type Building,
  type GameWorld,
  type GridPos,
  type PlayerId,
  type ResourceNode,
  type TilePos,
  type Unit,
  type Wildlife,
} from '../core';
import { AGE_2_CONFIG } from '../data/ages';
import {
  AI_CONFIG,
  AI_DIFFICULTY_PROFILES,
  type AiDifficulty,
  type AiDifficultyProfile,
} from '../data/ai';
import { BUILDING_STATS, type BuildingType } from '../data/buildings';
import { SIMULATION_CONFIG } from '../data/config';
import type { ResourceType } from '../data/resources';
import { UNIT_STATS, type UnitType } from '../data/units';

interface SpottedBuilding {
  readonly id: number;
  readonly type: BuildingType;
  readonly pos: GridPos;
}

export interface AiTelemetry {
  readonly discoveredEnemyBuildings: number;
  readonly wavesLaunched: number;
  readonly scoutWaypointIndex: number;
  readonly difficulty: AiDifficulty;
}

/**
 * Fair, zero-cheat RTS AI controller.
 * - Issues ONLY standard `Command` objects through `world.enqueueCommand`.
 * - NEVER reads opponent spawn coordinates directly; discovers resources, wildlife,
 *   and enemy bases strictly within its own units'/buildings' sight radius (fog-ready).
 * - Scales cleanly across Easy / Normal / Hard purely via decision cadence & macro pacing.
 */
export class AiController {
  readonly playerId: PlayerId;
  readonly difficulty: AiDifficulty;
  private readonly profile: AiDifficultyProfile;
  private readonly rng: SeededRng;

  private lastDecisionTick: number;
  private readonly discoveredResources = new Set<number>();
  private readonly discoveredPoultry = new Set<number>();
  private readonly spottedEnemyBuildings = new Map<number, SpottedBuilding>();
  private lastSpottedEnemyUnitPos: GridPos | null = null;

  private scoutUnitId: number | null = null;
  private scoutWaypoints: GridPos[] = [];
  private scoutWaypointIndex = 0;

  private readonly committedAttackers = new Set<number>();
  private wavesLaunched = 0;
  private lastWaveTimeSec = -Infinity;
  private baseAnchor: GridPos | null = null;

  constructor(
    playerId: PlayerId = 1,
    seed: number = 9001,
    difficulty: AiDifficulty = 'hard'
  ) {
    this.playerId = playerId;
    this.difficulty = difficulty;
    this.profile = AI_DIFFICULTY_PROFILES[difficulty];
    this.lastDecisionTick = -this.profile.decisionIntervalTicks;
    this.rng = new SeededRng(seed);
  }

  getTelemetry(): AiTelemetry {
    return {
      discoveredEnemyBuildings: this.spottedEnemyBuildings.size,
      wavesLaunched: this.wavesLaunched,
      scoutWaypointIndex: this.scoutWaypointIndex,
      difficulty: this.difficulty,
    };
  }

  /** Called once per fixed simulation tick (synced with GameWorld.step). */
  update(world: GameWorld): void {
    if (
      world.getMatchOutcome().status !== 'playing' ||
      world.isPlayerEliminated(this.playerId)
    ) {
      return;
    }

    const tick = world.getTick();
    if (tick - this.lastDecisionTick < this.profile.decisionIntervalTicks) {
      return;
    }
    this.lastDecisionTick = tick;

    const myBuildings = world.getBuildings().filter((b) => b.playerId === this.playerId);
    const myUnits = world.getUnits().filter((u) => u.playerId === this.playerId);
    if (myBuildings.length === 0 && myUnits.length === 0) {
      return;
    }

    const myTc =
      myBuildings.find((b) => b.type === 'town_center' && b.isComplete) ??
      myBuildings.find((b) => b.type === 'town_center') ??
      myBuildings[0] ??
      null;

    if (!this.baseAnchor && myTc) {
      this.baseAnchor = getBuildingCenter(myTc);
      this.initScoutWaypoints(world, this.baseAnchor);
    }
    if (!this.baseAnchor && myUnits[0]) {
      this.baseAnchor = { x: myUnits[0].x, y: myUnits[0].y };
      this.initScoutWaypoints(world, this.baseAnchor);
    }
    if (!this.baseAnchor) {
      return;
    }

    // 1. Update fog-respecting memory strictly within own units'/buildings' sight radius
    this.updateVisionMemory(world, myUnits, myBuildings);

    // Prune dead units from scout & committed attack wave sets
    const aliveIds = new Set(myUnits.map((u) => u.id));
    if (this.scoutUnitId !== null && !aliveIds.has(this.scoutUnitId)) {
      this.scoutUnitId = null;
    }
    for (const id of Array.from(this.committedAttackers)) {
      if (!aliveIds.has(id)) {
        this.committedAttackers.delete(id);
      }
    }

    const myVillagers = myUnits.filter((u) => u.type === 'villager');
    const myMilitary = myUnits.filter((u) => u.type !== 'villager');
    const gameTimeSec = tick / SIMULATION_CONFIG.tickRate;

    // 2. Base defense & TC repair reflex (never recalls committed outbound waves)
    this.manageDefenseAndRepair(world, myTc, myVillagers, myMilitary);

    // 3. Ensure unfinished buildings always have builders
    this.manageConstructionAssist(world, myBuildings, myVillagers);

    // 4. Town Center: villager training & Age 2 advancement
    if (myTc && myTc.type === 'town_center' && myTc.isComplete) {
      this.manageTownCenter(world, myTc, myVillagers, gameTimeSec);
    }

    // 5. Economy & military building construction
    this.manageBuildings(world, myTc, myBuildings, myVillagers, gameTimeSec);

    // 6. Assign idle villagers
    this.manageVillagerEconomy(world, myBuildings, myVillagers);

    // 7. Train military units from Barracks, Archery Range, Stable
    this.manageMilitaryProduction(world, myBuildings, myMilitary);

    // 8. Scout unknown map until enemy base is discovered
    this.manageScouting(world, myMilitary);

    // 9. Launch escalating mixed attack waves & direct idle attackers
    this.manageAttackWaves(world, myMilitary, gameTimeSec);
  }

  private initScoutWaypoints(world: GameWorld, ownBase: GridPos): void {
    const w = world.map.width;
    const h = world.map.height;
    const margin = Math.max(8, Math.min(14, Math.floor(Math.min(w, h) * 0.14)));
    // Systematic grid covering corners, mid-edges, and center — ZERO knowledge of enemy spawns!
    const raw: GridPos[] = [
      { x: margin, y: h - margin },
      { x: margin, y: margin },
      { x: w - margin, y: h - margin },
      { x: w - margin, y: margin },
      { x: w * 0.5, y: margin },
      { x: w * 0.5, y: h - margin },
      { x: margin, y: h * 0.5 },
      { x: w - margin, y: h * 0.5 },
      { x: w * 0.5, y: h * 0.5 },
    ];

    // Filter out points right on top of AI's own base, then prioritize farthest corners first
    const filtered = raw.filter(
      (pt) => Math.hypot(pt.x - ownBase.x, pt.y - ownBase.y) > 16
    );
    filtered.sort((a, b) => {
      const da = Math.hypot(a.x - ownBase.x, a.y - ownBase.y);
      const db = Math.hypot(b.x - ownBase.x, b.y - ownBase.y);
      return db - da + this.rng.nextFloat(-1.5, 1.5);
    });
    this.scoutWaypoints = filtered;
    this.scoutWaypointIndex = 0;
  }

  private updateVisionMemory(
    world: GameWorld,
    myUnits: readonly Unit[],
    myBuildings: readonly Building[]
  ): void {
    const visionSources: { readonly x: number; readonly y: number; readonly rSq: number }[] = [];
    for (const u of myUnits) {
      visionSources.push({ x: u.x, y: u.y, rSq: AI_CONFIG.unitSightRange ** 2 });
    }
    for (const b of myBuildings) {
      const c = getBuildingCenter(b);
      const r = b.type === 'town_center' ? AI_CONFIG.tcSightRange : AI_CONFIG.buildingSightRange;
      visionSources.push({ x: c.x, y: c.y, rSq: r * r });
    }

    const isVisible = (x: number, y: number): boolean => {
      for (const s of visionSources) {
        const dx = x - s.x;
        const dy = y - s.y;
        if (dx * dx + dy * dy <= s.rSq) {
          return true;
        }
      }
      return false;
    };

    // Discover resource nodes within sight & prune depleted ones
    for (const res of world.getResources()) {
      if (res.remaining <= 0) continue;
      if (!this.discoveredResources.has(res.id) && isVisible(res.tx + 0.5, res.ty + 0.5)) {
        this.discoveredResources.add(res.id);
      }
    }
    for (const id of Array.from(this.discoveredResources)) {
      const node = world.getResource(id);
      if (!node || node.remaining <= 0) {
        this.discoveredResources.delete(id);
      }
    }

    // Discover passive poultry within sight & prune dead ones
    for (const w of world.getWildlife()) {
      if (w.aggressive || w.hp <= 0) continue;
      if (!this.discoveredPoultry.has(w.id) && isVisible(w.x, w.y)) {
        this.discoveredPoultry.add(w.id);
      }
    }
    for (const id of Array.from(this.discoveredPoultry)) {
      const animal = world.getWildlifeById(id);
      if (!animal || animal.hp <= 0) {
        this.discoveredPoultry.delete(id);
      }
    }

    // Spot enemy buildings within sight (respects alliances!)
    for (const b of world.getBuildings()) {
      if (!world.areEnemies(this.playerId, b.playerId) || b.hp <= 0) continue;
      const c = getBuildingCenter(b);
      if (isVisible(c.x, c.y)) {
        this.spottedEnemyBuildings.set(b.id, { id: b.id, type: b.type, pos: c });
      }
    }
    // Prune spotted buildings that have been destroyed (or whose faction was eliminated)
    for (const [id, info] of Array.from(this.spottedEnemyBuildings.entries())) {
      const existing = world.getBuilding(id);
      if (!existing && (isVisible(info.pos.x, info.pos.y) || world.getBuildings().every((b) => b.id !== id))) {
        this.spottedEnemyBuildings.delete(id);
      }
    }

    // Spot enemy units within sight
    let closestEnemyUnit: { readonly x: number; readonly y: number } | null = null;
    let bestDistSq = Infinity;
    for (const u of world.getUnits()) {
      if (!world.areEnemies(this.playerId, u.playerId) || u.hp <= 0) continue;
      if (isVisible(u.x, u.y)) {
        const dSq =
          (u.x - this.baseAnchor!.x) ** 2 + (u.y - this.baseAnchor!.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          closestEnemyUnit = { x: u.x, y: u.y };
        }
      }
    }
    if (closestEnemyUnit) {
      this.lastSpottedEnemyUnitPos = closestEnemyUnit;
    } else if (
      this.lastSpottedEnemyUnitPos &&
      isVisible(this.lastSpottedEnemyUnitPos.x, this.lastSpottedEnemyUnitPos.y)
    ) {
      this.lastSpottedEnemyUnitPos = null;
    }
  }

  private manageDefenseAndRepair(
    world: GameWorld,
    myTc: Building | null,
    myVillagers: readonly Unit[],
    myMilitary: readonly Unit[]
  ): void {
    const anchor = this.baseAnchor!;
    const defRadSq = AI_CONFIG.defenseRadius ** 2;

    // Repair damaged Town Center if we have resources
    if (myTc && myTc.isComplete && myTc.hp < myTc.maxHp * 0.92) {
      const alreadyRepairing = myVillagers.some(
        (v) =>
          (v.state === 'repairing' || v.state === 'moving_to_repair') &&
          v.targetBuildingId === myTc.id
      );
      if (!alreadyRepairing) {
        const res = world.getPlayerResources(this.playerId);
        if (res.wood >= 15 && res.stone >= 5) {
          const candidate = this.pickAvailableVillager(myVillagers, anchor);
          if (candidate) {
            world.enqueueCommand({
              type: 'repair',
              playerId: this.playerId,
              unitIds: [candidate.id],
              buildingId: myTc.id,
            });
          }
        }
      }
    }

    // Find visible hostile enemy units near AI base
    let threat: Unit | null = null;
    let threatDistSq = defRadSq;
    for (const u of world.getUnits()) {
      if (!world.areEnemies(this.playerId, u.playerId) || u.hp <= 0) continue;
      const dSq = (u.x - anchor.x) ** 2 + (u.y - anchor.y) ** 2;
      if (dSq <= threatDistSq) {
        threatDistSq = dSq;
        threat = u;
      }
    }

    if (!threat) {
      return;
    }

    // Rally home defenders (never pull committed outbound attack wave!)
    const homeDefenders = myMilitary.filter(
      (u) =>
        !this.committedAttackers.has(u.id) &&
        u.id !== this.scoutUnitId &&
        u.state !== 'attacking'
    );
    if (homeDefenders.length > 0) {
      world.enqueueCommand({
        type: 'attackMove',
        playerId: this.playerId,
        unitIds: homeDefenders.map((u) => u.id),
        target: { x: threat.x, y: threat.y },
      });
      return;
    }

    // Emergency militia: ONLY if AI has 0 military units and TC is actively being damaged
    if (myMilitary.length === 0 && myTc && myTc.hp < myTc.maxHp * 0.9) {
      const defenders = myVillagers
        .filter((v) => v.state !== 'attacking')
        .slice(0, 3);
      if (defenders.length > 0) {
        world.enqueueCommand({
          type: 'attack',
          playerId: this.playerId,
          unitIds: defenders.map((v) => v.id),
          targetUnitId: threat.id,
        });
      }
    }
  }

  private manageConstructionAssist(
    world: GameWorld,
    myBuildings: readonly Building[],
    myVillagers: readonly Unit[]
  ): void {
    for (const b of myBuildings) {
      if (b.isComplete) continue;
      const builders = myVillagers.filter(
        (v) =>
          (v.state === 'building' || v.state === 'moving_to_build') &&
          v.targetBuildingId === b.id
      );
      if (builders.length === 0) {
        const helper = this.pickAvailableVillager(myVillagers, getBuildingCenter(b));
        if (helper) {
          world.enqueueCommand({
            type: 'assistBuild',
            playerId: this.playerId,
            unitIds: [helper.id],
            buildingId: b.id,
          });
        }
      }
    }
  }

  private manageTownCenter(
    world: GameWorld,
    tc: Building,
    myVillagers: readonly Unit[],
    gameTimeSec: number
  ): void {
    const age = world.getPlayerAge(this.playerId);
    const res = world.getPlayerResources(this.playerId);
    const pop = world.getPopulation(this.playerId);
    const isAdvancing = world.isPlayerAdvancingAge(this.playerId);

    // 1. Advance to Age 2 once pacing threshold & resources are met
    if (age === 1 && !isAdvancing && gameTimeSec >= this.profile.minAge2StartSec) {
      const readyToSaveForAge2 = myVillagers.length >= Math.min(9, this.profile.age1TargetVillagers);
      if (world.hasResources(this.playerId, AGE_2_CONFIG.cost)) {
        if (tc.trainQueue.length === 0) {
          world.enqueueCommand({
            type: 'advanceAge',
            playerId: this.playerId,
            buildingId: tc.id,
          });
        }
        return;
      }
      if (
        readyToSaveForAge2 &&
        res.food >= Math.max(0, AGE_2_CONFIG.cost.food - 80) &&
        res.gold >= Math.max(0, AGE_2_CONFIG.cost.gold - 40)
      ) {
        return;
      }
    }

    if (tc.ageResearchActive) {
      return;
    }

    // 2. Keep training villagers up to difficulty profile's target count
    const targetVillagers =
      age === 1 ? this.profile.age1TargetVillagers : this.profile.age2TargetVillagers;
    const totalPendingVillagers = myVillagers.length + tc.trainQueue.length;
    if (
      totalPendingVillagers < targetVillagers &&
      tc.trainQueue.length === 0 &&
      pop.used < pop.cap &&
      world.hasResources(this.playerId, UNIT_STATS.villager.cost)
    ) {
      world.enqueueCommand({
        type: 'train',
        playerId: this.playerId,
        buildingId: tc.id,
        unitType: 'villager',
      });
    }
  }

  private manageBuildings(
    world: GameWorld,
    myTc: Building | null,
    myBuildings: readonly Building[],
    myVillagers: readonly Unit[],
    gameTimeSec: number
  ): void {
    if (!myTc || myVillagers.length === 0) return;

    const age = world.getPlayerAge(this.playerId);
    const pop = world.getPopulation(this.playerId);
    const res = world.getPlayerResources(this.playerId);
    const tcCenter = getBuildingCenter(myTc);

    const countType = (type: BuildingType): number =>
      myBuildings.filter((b) => b.type === type).length;
    const incompleteOfType = (type: BuildingType): number =>
      myBuildings.filter((b) => b.type === type && !b.isComplete).length;

    // 1. Proactive Houses whenever close to pop cap
    if (
      pop.cap < pop.maxCap &&
      pop.cap - pop.used <= AI_CONFIG.housePopBuffer &&
      incompleteOfType('house') < AI_CONFIG.maxConcurrentHouses &&
      world.hasResources(this.playerId, BUILDING_STATS.house.cost)
    ) {
      if (this.tryBuildNear(world, 'house', tcCenter, myVillagers, 1)) {
        return;
      }
    }

    // 2. First Barracks in Age 1
    if (
      countType('barracks') === 0 &&
      myVillagers.length >= this.profile.barracksMinVillagers &&
      world.hasResources(this.playerId, BUILDING_STATS.barracks.cost)
    ) {
      if (this.tryBuildNear(world, 'barracks', tcCenter, myVillagers, 2)) {
        return;
      }
    }

    // 3. Age 2 Military Buildings scaled by difficulty profile
    if (age >= 2) {
      if (
        this.profile.maxMilitaryBuildings >= 2 &&
        countType('archery_range') === 0 &&
        world.hasResources(this.playerId, BUILDING_STATS.archery_range.cost)
      ) {
        if (this.tryBuildNear(world, 'archery_range', tcCenter, myVillagers, 2)) {
          return;
        }
      }

      if (
        this.profile.maxMilitaryBuildings >= 3 &&
        countType('stable') === 0 &&
        world.hasResources(this.playerId, BUILDING_STATS.stable.cost)
      ) {
        if (this.tryBuildNear(world, 'stable', tcCenter, myVillagers, 2)) {
          return;
        }
      }

      // Build Age 2 Farms when nearby natural food sources get low
      const nearbyNaturalFood = this.countNearbyFoodSources(world, tcCenter, 15);
      if (
        nearbyNaturalFood <= AI_CONFIG.farmTriggerNaturalFood &&
        countType('farm') < this.profile.maxFarms &&
        incompleteOfType('farm') === 0 &&
        res.wood >= BUILDING_STATS.farm.cost.wood + 30
      ) {
        if (this.tryBuildNear(world, 'farm', tcCenter, myVillagers, 1)) {
          return;
        }
      }

      // Optional defensive Watchtower (Hard only)
      if (
        this.profile.buildWatchtower &&
        countType('tower') === 0 &&
        gameTimeSec > 260 &&
        world.hasResources(this.playerId, BUILDING_STATS.tower.cost) &&
        res.wood >= 120
      ) {
        if (this.tryBuildNear(world, 'tower', tcCenter, myVillagers, 1)) {
          return;
        }
      }
    }
  }

  private tryBuildNear(
    world: GameWorld,
    type: BuildingType,
    center: GridPos,
    myVillagers: readonly Unit[],
    builderCount: number
  ): boolean {
    const spot = this.findBuildSpot(world, type, center);
    if (!spot) return false;

    const builders: Unit[] = [];
    const used = new Set<number>();
    for (let i = 0; i < builderCount; i += 1) {
      const v = this.pickAvailableVillager(myVillagers, { x: spot.tx + 1, y: spot.ty + 1 }, used);
      if (!v) break;
      builders.push(v);
      used.add(v.id);
    }
    if (builders.length === 0) return false;

    world.enqueueCommand({
      type: 'build',
      playerId: this.playerId,
      unitIds: builders.map((v) => v.id),
      buildingType: type,
      tile: spot,
    });
    return true;
  }

  private findBuildSpot(world: GameWorld, type: BuildingType, center: GridPos): TilePos | null {
    const stats = BUILDING_STATS[type];
    const cx = Math.floor(center.x);
    const cy = Math.floor(center.y);
    const minDist = type === 'farm' ? 2.2 : AI_CONFIG.buildMinDistFromTc;

    for (let r = 2; r <= AI_CONFIG.buildSearchMaxRadius; r += 1) {
      const candidates: TilePos[] = [];
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          const bCx = tx + stats.width * 0.5;
          const bCy = ty + stats.height * 0.5;
          if (Math.hypot(bCx - center.x, bCy - center.y) < minDist) continue;
          const check = world.canPlaceBuilding(this.playerId, type, tx, ty);
          if (check.valid) {
            candidates.push({ tx, ty });
          }
        }
      }
      if (candidates.length > 0) {
        return candidates[this.rng.nextInt(0, candidates.length)]!;
      }
    }
    return null;
  }

  private manageVillagerEconomy(
    world: GameWorld,
    myBuildings: readonly Building[],
    myVillagers: readonly Unit[]
  ): void {
    if (myVillagers.length === 0) return;

    const age = world.getPlayerAge(this.playerId);
    const isAdvancing = world.isPlayerAdvancingAge(this.playerId);
    const ratios =
      age >= 2
        ? AI_CONFIG.ratiosAge2
        : myVillagers.length >= 7 && !isAdvancing
          ? AI_CONFIG.ratiosAge1Advancing
          : AI_CONFIG.ratiosAge1Early;

    // Count active workers per resource type
    const counts: Record<ResourceType, number> = { food: 0, wood: 0, gold: 0, stone: 0 };
    const idleVillagers: Unit[] = [];

    for (const v of myVillagers) {
      if (v.state === 'idle') {
        idleVillagers.push(v);
        continue;
      }
      if (v.state === 'farming' || v.state === 'moving_to_farm' || v.huntingWildlife) {
        counts.food += 1;
        continue;
      }
      if (v.targetResourceId !== null) {
        const node = world.getResource(v.targetResourceId);
        if (node) {
          counts[node.type] += 1;
          continue;
        }
      }
      if (v.state === 'returning_resource' && v.carryType !== null) {
        counts[v.carryType] += 1;
      }
    }

    // Rebalance: if saving for Age 2 and 0..1 gold workers while gold < 200, pull 1 food/wood gatherer onto gold
    const res = world.getPlayerResources(this.playerId);
    if (
      age === 1 &&
      !isAdvancing &&
      myVillagers.length >= 7 &&
      res.gold < AGE_2_CONFIG.cost.gold &&
      counts.gold < 2 &&
      idleVillagers.length === 0
    ) {
      const goldNode = this.findNearestDiscoveredResource(world, 'gold', this.baseAnchor!);
      if (goldNode) {
        const donor = myVillagers.find(
          (v) =>
            (v.state === 'gathering' || v.state === 'moving_to_resource') &&
            v.targetResourceId !== null &&
            world.getResource(v.targetResourceId)?.type !== 'gold' &&
            v.carryAmount === 0
        );
        if (donor) {
          world.enqueueCommand({
            type: 'gather',
            playerId: this.playerId,
            unitIds: [donor.id],
            resourceId: goldNode.id,
          });
          counts.gold += 1;
        }
      }
    }

    if (idleVillagers.length === 0) return;

    const totalWorkers = myVillagers.length;
    const typesOrder: readonly ResourceType[] = ['food', 'wood', 'gold', 'stone'];

    for (const v of idleVillagers) {
      // Pick resource type with largest deficit relative to target ratio
      let bestType: ResourceType = 'food';
      let bestDeficit = -Infinity;

      for (const rType of typesOrder) {
        const desired = totalWorkers * ratios[rType];
        const deficit = desired - counts[rType];
        if (deficit > bestDeficit) {
          if (this.hasAnyAvailableSource(world, myBuildings, rType)) {
            bestDeficit = deficit;
            bestType = rType;
          }
        }
      }

      if (this.assignVillagerToResourceType(world, myBuildings, v, bestType)) {
        counts[bestType] += 1;
      } else {
        // Fallback to any available resource type
        for (const fallback of typesOrder) {
          if (fallback !== bestType && this.assignVillagerToResourceType(world, myBuildings, v, fallback)) {
            counts[fallback] += 1;
            break;
          }
        }
      }
    }
  }

  private hasAnyAvailableSource(
    world: GameWorld,
    myBuildings: readonly Building[],
    type: ResourceType
  ): boolean {
    if (type === 'food') {
      const freeFarm = myBuildings.some(
        (b) => b.type === 'farm' && b.isComplete && b.farmFoodRemaining > 0 && b.assignedFarmerId === null
      );
      if (freeFarm) return true;
      if (this.discoveredPoultry.size > 0) return true;
    }
    return this.findNearestDiscoveredResource(world, type, this.baseAnchor!) !== null;
  }

  private assignVillagerToResourceType(
    world: GameWorld,
    myBuildings: readonly Building[],
    villager: Unit,
    type: ResourceType
  ): boolean {
    const origin = { x: villager.x, y: villager.y };

    if (type === 'food') {
      // 1. Free completed Age 2 Farm
      const freeFarm = myBuildings.find(
        (b) =>
          b.type === 'farm' &&
          b.isComplete &&
          b.farmFoodRemaining > 0 &&
          b.assignedFarmerId === null
      );
      if (freeFarm) {
        world.enqueueCommand({
          type: 'workFarm',
          playerId: this.playerId,
          unitIds: [villager.id],
          buildingId: freeFarm.id,
        });
        return true;
      }

      // 2. Compare nearest discovered carcass/berry/fish vs nearest discovered passive poultry
      const nearestFoodNode = this.findNearestDiscoveredResource(world, 'food', origin);
      const nearestPoultry = this.findNearestDiscoveredPoultry(world, origin);

      const nodeDist = nearestFoodNode
        ? Math.hypot(nearestFoodNode.tx + 0.5 - origin.x, nearestFoodNode.ty + 0.5 - origin.y)
        : Infinity;
      const poultryDist = nearestPoultry
        ? Math.hypot(nearestPoultry.x - origin.x, nearestPoultry.y - origin.y)
        : Infinity;

      // Prefer poultry carcasses immediately if one is right nearby; else prefer closer fast poultry or berries/fish
      if (
        nearestFoodNode &&
        (nearestFoodNode.sourceKind === 'carcass_chicken' ||
          nearestFoodNode.sourceKind === 'carcass_duck' ||
          nearestFoodNode.sourceKind === 'carcass_lion') &&
        nodeDist <= 10
      ) {
        world.enqueueCommand({
          type: 'gather',
          playerId: this.playerId,
          unitIds: [villager.id],
          resourceId: nearestFoodNode.id,
        });
        return true;
      }

      if (nearestPoultry && poultryDist <= nodeDist + 1.5 && poultryDist <= 14) {
        world.enqueueCommand({
          type: 'hunt',
          playerId: this.playerId,
          unitIds: [villager.id],
          wildlifeId: nearestPoultry.id,
        });
        return true;
      }

      if (nearestFoodNode) {
        world.enqueueCommand({
          type: 'gather',
          playerId: this.playerId,
          unitIds: [villager.id],
          resourceId: nearestFoodNode.id,
        });
        return true;
      }
      return false;
    }

    const node = this.findNearestDiscoveredResource(world, type, origin);
    if (!node) return false;
    world.enqueueCommand({
      type: 'gather',
      playerId: this.playerId,
      unitIds: [villager.id],
      resourceId: node.id,
    });
    return true;
  }

  private findNearestDiscoveredResource(
    world: GameWorld,
    type: ResourceType,
    from: GridPos
  ): ResourceNode | null {
    const maxDistSq = AI_CONFIG.resourceScanRadius ** 2;
    let best: ResourceNode | null = null;
    let bestScore = Infinity;

    for (const id of this.discoveredResources) {
      const node = world.getResource(id);
      if (!node || node.type !== type || node.remaining <= 0) continue;
      const dSq = (node.tx + 0.5 - from.x) ** 2 + (node.ty + 0.5 - from.y) ** 2;
      if (dSq > maxDistSq) continue;
      // Weight slightly by distance from base so villagers don't wander into midfield lions unnecessarily
      const baseDistSq =
        (node.tx + 0.5 - this.baseAnchor!.x) ** 2 + (node.ty + 0.5 - this.baseAnchor!.y) ** 2;
      const score = dSq + baseDistSq * 0.25;
      if (score < bestScore) {
        bestScore = score;
        best = node;
      }
    }
    return best;
  }

  private findNearestDiscoveredPoultry(world: GameWorld, from: GridPos): Wildlife | null {
    let best: Wildlife | null = null;
    let bestDistSq = 18 * 18;
    for (const id of this.discoveredPoultry) {
      const w = world.getWildlifeById(id);
      if (!w || w.aggressive || w.hp <= 0) continue;
      const dSq = (w.x - from.x) ** 2 + (w.y - from.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = w;
      }
    }
    return best;
  }

  private countNearbyFoodSources(world: GameWorld, center: GridPos, radius: number): number {
    const rSq = radius * radius;
    let count = 0;
    for (const id of this.discoveredResources) {
      const node = world.getResource(id);
      if (!node || node.type !== 'food' || node.remaining <= 0) continue;
      const dSq = (node.tx + 0.5 - center.x) ** 2 + (node.ty + 0.5 - center.y) ** 2;
      if (dSq <= rSq) count += 1;
    }
    for (const id of this.discoveredPoultry) {
      const w = world.getWildlifeById(id);
      if (!w || w.aggressive || w.hp <= 0) continue;
      const dSq = (w.x - center.x) ** 2 + (w.y - center.y) ** 2;
      if (dSq <= rSq) count += 1;
    }
    return count;
  }

  private manageMilitaryProduction(
    world: GameWorld,
    myBuildings: readonly Building[],
    myMilitary: readonly Unit[]
  ): void {
    const age = world.getPlayerAge(this.playerId);
    const isAdvancing = world.isPlayerAdvancingAge(this.playerId);
    const pop = world.getPopulation(this.playerId);
    if (pop.used >= pop.cap) return;

    // Gentle standing-army cap on Easy and Normal so lower difficulties stay approachable
    const standingMilitaryCap =
      this.difficulty === 'easy' ? 8 : this.difficulty === 'normal' ? 14 : 50;
    if (myMilitary.length >= standingMilitaryCap) {
      return;
    }

    // In Age 1 before starting Age 2 research, train only 1 Infantry for scouting so we don't delay Age 2!
    if (age === 1 && !isAdvancing) {
      if (myMilitary.length >= 1) return;
      const barracks = myBuildings.find(
        (b) => b.type === 'barracks' && b.isComplete && b.trainQueue.length === 0
      );
      if (barracks && world.hasResources(this.playerId, UNIT_STATS.infantry.cost)) {
        world.enqueueCommand({
          type: 'train',
          playerId: this.playerId,
          buildingId: barracks.id,
          unitType: 'infantry',
        });
      }
      return;
    }

    // While advancing to Age 2 OR already in Age 2: train mixed counter army across military buildings
    const prodOrder: readonly { readonly buildingType: BuildingType; readonly unitType: UnitType }[] = [
      { buildingType: 'stable', unitType: 'cavalry' },
      { buildingType: 'archery_range', unitType: 'archer' },
      { buildingType: 'barracks', unitType: 'infantry' },
    ];
    const maxQueuePerBuilding = this.difficulty === 'hard' ? 2 : 1;

    for (const entry of prodOrder) {
      const building = myBuildings.find(
        (b) => b.type === entry.buildingType && b.isComplete && b.trainQueue.length < maxQueuePerBuilding
      );
      if (!building) continue;
      if (!world.hasResources(this.playerId, UNIT_STATS[entry.unitType].cost)) continue;
      world.enqueueCommand({
        type: 'train',
        playerId: this.playerId,
        buildingId: building.id,
        unitType: entry.unitType,
      });
    }
  }

  private manageScouting(world: GameWorld, myMilitary: readonly Unit[]): void {
    if (this.spottedEnemyBuildings.size > 0 || this.lastSpottedEnemyUnitPos !== null) {
      // Enemy base already discovered — release scout to join main army
      this.scoutUnitId = null;
      return;
    }

    if (this.scoutWaypoints.length === 0) return;

    let scout = this.scoutUnitId !== null ? world.getUnit(this.scoutUnitId) : undefined;
    if (!scout || scout.hp <= 0) {
      // Pick fastest available military unit (prefer cavalry, then infantry/archer)
      const candidates = myMilitary.filter((u) => !this.committedAttackers.has(u.id));
      candidates.sort((a, b) => b.speed - a.speed);
      scout = candidates[0];
      this.scoutUnitId = scout ? scout.id : null;
    }

    if (!scout) return;

    const targetWp = this.scoutWaypoints[this.scoutWaypointIndex % this.scoutWaypoints.length]!;
    const dist = Math.hypot(scout.x - targetWp.x, scout.y - targetWp.y);
    if (dist <= AI_CONFIG.scoutArrivalRadius) {
      this.scoutWaypointIndex = (this.scoutWaypointIndex + 1) % this.scoutWaypoints.length;
      const nextWp = this.scoutWaypoints[this.scoutWaypointIndex]!;
      world.enqueueCommand({
        type: 'move',
        playerId: this.playerId,
        unitIds: [scout.id],
        target: nextWp,
      });
    } else if (scout.state === 'idle') {
      world.enqueueCommand({
        type: 'move',
        playerId: this.playerId,
        unitIds: [scout.id],
        target: targetWp,
      });
    }
  }

  private manageAttackWaves(
    world: GameWorld,
    myMilitary: readonly Unit[],
    gameTimeSec: number
  ): void {
    const attackTarget = this.pickBestEnemyTarget();

    // 1. Keep already-committed attackers pushing if they went idle after finishing a local fight
    const idleAttackers = myMilitary.filter(
      (u) => this.committedAttackers.has(u.id) && u.state === 'idle'
    );
    if (idleAttackers.length > 0) {
      if (attackTarget) {
        world.enqueueCommand({
          type: 'attackMove',
          playerId: this.playerId,
          unitIds: idleAttackers.map((u) => u.id),
          target: attackTarget,
        });
      } else if (this.scoutWaypoints.length > 0) {
        const patrolWp = this.scoutWaypoints[this.scoutWaypointIndex % this.scoutWaypoints.length]!;
        this.scoutWaypointIndex = (this.scoutWaypointIndex + 1) % this.scoutWaypoints.length;
        world.enqueueCommand({
          type: 'attackMove',
          playerId: this.playerId,
          unitIds: idleAttackers.map((u) => u.id),
          target: patrolWp,
        });
      }
    }

    // 2. Check if ready to launch next escalating attack wave
    if (!attackTarget) return;
    if (this.wavesLaunched === 0 && gameTimeSec < this.profile.firstWaveMinSec) {
      return;
    }
    if (
      this.wavesLaunched > 0 &&
      gameTimeSec - this.lastWaveTimeSec < this.profile.waveCooldownSec
    ) {
      return;
    }

    const waveSizeIdx = Math.min(this.wavesLaunched, this.profile.waveSizes.length - 1);
    const neededSize = this.profile.waveSizes[waveSizeIdx]!;
    const readySquad = myMilitary.filter((u) => !this.committedAttackers.has(u.id));

    if (readySquad.length >= neededSize) {
      const waveIds = readySquad.map((u) => u.id);
      for (const id of waveIds) {
        this.committedAttackers.add(id);
      }
      this.wavesLaunched += 1;
      this.lastWaveTimeSec = gameTimeSec;
      world.enqueueCommand({
        type: 'attackMove',
        playerId: this.playerId,
        unitIds: waveIds,
        target: attackTarget,
      });
    }
  }

  private pickBestEnemyTarget(): GridPos | null {
    // Prioritize spotted enemy Town Center first, then any other spotted enemy building, then last enemy unit
    let fallbackBuilding: SpottedBuilding | null = null;
    for (const info of this.spottedEnemyBuildings.values()) {
      if (info.type === 'town_center') {
        return info.pos;
      }
      if (!fallbackBuilding) {
        fallbackBuilding = info;
      }
    }
    if (fallbackBuilding) {
      return fallbackBuilding.pos;
    }
    return this.lastSpottedEnemyUnitPos;
  }

  private pickAvailableVillager(
    villagers: readonly Unit[],
    near: GridPos,
    excludeIds?: ReadonlySet<number>
  ): Unit | null {
    const eligible = villagers.filter(
      (v) =>
        (!excludeIds || !excludeIds.has(v.id)) &&
        v.state !== 'building' &&
        v.state !== 'moving_to_build' &&
        v.state !== 'repairing' &&
        v.state !== 'moving_to_repair'
    );
    if (eligible.length === 0) return null;

    // Prefer idle villagers first, then closest gathering villager
    eligible.sort((a, b) => {
      const aIdle = a.state === 'idle' ? 0 : 1;
      const bIdle = b.state === 'idle' ? 0 : 1;
      if (aIdle !== bIdle) return aIdle - bIdle;
      const da = (a.x - near.x) ** 2 + (a.y - near.y) ** 2;
      const db = (b.x - near.x) ** 2 + (b.y - near.y) ** 2;
      return da - db;
    });
    return eligible[0] ?? null;
  }
}

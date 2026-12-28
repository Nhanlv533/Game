import { MOVEMENT_CONFIG, SIMULATION_CONFIG } from '../data/config';
import { STAGE2_INITIAL_ARMY, type UnitType } from '../data/units';
import { computeFormationTargets } from './formation';
import type { GameMap } from './map';
import { findPath, hasClearLineOfSight } from './pathfinding';
import { SeededRng } from './rng';
import type { Command, GridPos, PlayerId } from './types';
import { createUnit, type Unit } from './unit';

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class GameWorld {
  readonly map: GameMap;
  readonly rng: SeededRng;

  private readonly units: Unit[] = [];
  private readonly unitById = new Map<number, Unit>();
  private readonly commandQueue: Command[] = [];
  private nextUnitId = 1;
  private tick = 0;

  constructor(map: GameMap, seed: number = map.seed) {
    this.map = map;
    this.rng = new SeededRng(seed);
  }

  getTick(): number {
    return this.tick;
  }

  getUnits(): readonly Unit[] {
    return this.units;
  }

  getUnit(id: number): Unit | undefined {
    return this.unitById.get(id);
  }

  spawnUnit(playerId: PlayerId, type: UnitType, x: number, y: number): Unit {
    const pad = MOVEMENT_CONFIG.mapEdgePadding;
    const clampedX = clampFloat(x, pad, this.map.width - pad);
    const clampedY = clampFloat(y, pad, this.map.height - pad);
    const unit = createUnit(this.nextUnitId++, playerId, type, clampedX, clampedY);
    this.resolveTerrainCollisions(unit);
    this.units.push(unit);
    this.unitById.set(unit.id, unit);
    return unit;
  }

  /**
   * Spawns the Stage 2 20-unit sandbox army cleanly in non-overlapping passable tiles
   * around Player 0's starting area.
   */
  spawnStage2SandboxArmy(): readonly Unit[] {
    const totalCount = STAGE2_INITIAL_ARMY.reduce((sum, entry) => sum + entry.count, 0);
    const spawn = this.map.spawns[0];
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

  enqueueCommand(command: Command): void {
    this.commandQueue.push(command);
  }

  /** Executes one fixed simulation tick (default dtSec = 1 / 20 = 0.05s). */
  step(dtSec: number = 1 / SIMULATION_CONFIG.tickRate): void {
    this.tick += 1;

    this.processCommands();
    this.updateUnits(dtSec);
  }

  private processCommands(): void {
    if (this.commandQueue.length === 0) {
      return;
    }

    const batch = this.commandQueue.splice(0, this.commandQueue.length);
    for (const cmd of batch) {
      switch (cmd.type) {
        case 'move':
          this.handleMoveCommand(cmd.playerId, cmd.unitIds, cmd.target);
          break;
        case 'stop':
          this.handleStopCommand(cmd.playerId, cmd.unitIds);
          break;
        default:
          // Other Command types (gather, build, attack, etc.) are implemented in Stages 3-7.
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

  private collectOccupiedIdleTiles(excludeIds: ReadonlySet<number>): Set<number> {
    const occupied = new Set<number>();
    const width = this.map.width;
    for (const u of this.units) {
      if (excludeIds.has(u.id) || u.state !== 'idle') {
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
    const occupiedIdleTiles = this.collectOccupiedIdleTiles(commandedIds);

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

    // Sort units closest-to-target first so leading units claim the deepest destination slots
    const sortedUnits = [...owned].sort((a, b) => {
      const da = (a.x - target.x) ** 2 + (a.y - target.y) ** 2;
      const db = (b.x - target.x) ** 2 + (b.y - target.y) ** 2;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    for (let i = 0; i < sortedUnits.length; i += 1) {
      const unit = sortedUnits[i]!;
      const slot = slots[Math.min(i, slots.length - 1)]!;
      this.assignUnitPath(unit, slot, true);
    }
  }

  private handleStopCommand(playerId: PlayerId, unitIds: readonly number[]): void {
    const owned = this.collectOwnedUnits(playerId, unitIds);
    for (const unit of owned) {
      this.stopUnit(unit);
    }
  }

  private assignUnitPath(unit: Unit, slot: GridPos, resetRepathCounter: boolean): void {
    const distToSlot = Math.hypot(slot.x - unit.x, slot.y - unit.y);
    if (distToSlot <= MOVEMENT_CONFIG.finalArrivalDist) {
      this.stopUnit(unit);
      return;
    }

    const path = findPath(this.map, { x: unit.x, y: unit.y }, slot);
    if (path.length === 0) {
      this.stopUnit(unit);
      return;
    }

    unit.path = path;
    unit.pathIndex = 0;
    unit.goal = path[path.length - 1]!;
    unit.state = 'moving';
    unit.noProgressTicks = 0;
    if (resetRepathCounter) {
      unit.repathAttempts = 0;
    }
    const firstWp = path[0]!;
    unit.bestDistToWaypoint = Math.hypot(firstWp.x - unit.x, firstWp.y - unit.y);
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

  private updateUnits(dtSec: number): void {
    const count = this.units.length;
    if (count === 0) {
      return;
    }

    // 1. Compute desired path velocity for every moving unit
    const stepDx = new Float64Array(count);
    const stepDy = new Float64Array(count);

    for (let i = 0; i < count; i += 1) {
      const unit = this.units[i]!;
      if (unit.state !== 'moving' || unit.path.length === 0) {
        unit.vx = 0;
        unit.vy = 0;
        continue;
      }

      // Advance waypoints cleanly if reached or bypassed with clear LOS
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
        this.stopUnit(unit);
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

    // 2. Spatial-hash circle separation (prevents overlap without causing idle jitter)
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

            const touchDist = a.radius + b.radius;
            const bothIdle = a.state === 'idle' && b.state === 'idle';
            const minDist = bothIdle ? touchDist : touchDist + movingPad;

            if (dist >= minDist) {
              continue;
            }

            // Two idle units already cleanly non-overlapping: zero force -> zero jitter!
            if (bothIdle && dist >= touchDist - 1e-4) {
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

            if (a.state === 'moving' && b.state === 'idle') {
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
            } else if (a.state === 'idle' && b.state === 'moving') {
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
            } else if (a.state === 'moving' && b.state === 'moving') {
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

            // Subtle deterministic perpendicular slide for moving pairs to break head-on symmetry
            if (a.state === 'moving' && b.state === 'moving') {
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
        if (unit.state === 'moving') {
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

      if (unit.state !== 'moving' || !unit.goal || unit.path.length === 0) {
        continue;
      }

      const wp = unit.path[unit.pathIndex]!;
      const newDistWp = Math.hypot(wp.x - unit.x, wp.y - unit.y);
      const distGoal = Math.hypot(unit.goal.x - unit.x, unit.goal.y - unit.y);

      if (unit.pathIndex === unit.path.length - 1 && distGoal <= MOVEMENT_CONFIG.finalArrivalDist) {
        this.stopUnit(unit);
        continue;
      }

      // Monotonic progress tracking prevents back-and-forth bouncing from resetting noProgressTicks
      if (unit.bestDistToWaypoint - newDistWp >= MOVEMENT_CONFIG.netProgressEpsilon) {
        unit.bestDistToWaypoint = newDistWp;
        unit.noProgressTicks = 0;
      } else {
        unit.noProgressTicks += 1;
      }

      // Blocked by an idle or stalled crowd (works even when 2+ tiles away from goal)
      if (
        blockedByIdleOrStalled[i] === 1 &&
        behindAdvancingAlly[i] === 0 &&
        unit.noProgressTicks >= MOVEMENT_CONFIG.idleBlockSettleTicks
      ) {
        if (
          distGoal > MOVEMENT_CONFIG.crowdSettleRadius &&
          unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts
        ) {
          // Try re-slotting once to a nearby unoccupied tile around goal
          const occupied = this.collectOccupiedIdleTiles(new Set([unit.id]));
          const altSlots = computeFormationTargets(
            this.map,
            unit.goal,
            1,
            { x: unit.x, y: unit.y },
            occupied
          );
          const altGoal = altSlots[0];
          unit.repathAttempts += 1;
          if (
            altGoal &&
            Math.hypot(altGoal.x - unit.goal.x, altGoal.y - unit.goal.y) > 0.4
          ) {
            this.assignUnitPath(unit, altGoal, false);
          } else {
            this.stopUnit(unit);
          }
        } else {
          this.stopUnit(unit);
        }
        continue;
      }

      // General stuck handling (with patient queuing behind advancing allies in 1-tile gaps)
      if (unit.noProgressTicks >= MOVEMENT_CONFIG.stuckRepathTicks) {
        if (
          behindAdvancingAlly[i] === 1 &&
          unit.noProgressTicks < MOVEMENT_CONFIG.chokepointQueueGraceTicks
        ) {
          continue;
        }

        if (unit.repathAttempts < MOVEMENT_CONFIG.maxRepathAttempts) {
          unit.repathAttempts += 1;
          this.assignUnitPath(unit, unit.goal, false);
        } else {
          this.stopUnit(unit);
        }
      }
    }
  }

  /**
   * Pushes a unit's collision circle smoothly out of any adjacent impassable tile AABB
   * so units slide around obstacle corners cleanly (essential for 1-tile chokepoints).
   */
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

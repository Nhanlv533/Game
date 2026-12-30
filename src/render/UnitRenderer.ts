import Phaser from 'phaser';
import type { Building, PlayerId, Projectile, ResourceNode, Unit, Wildlife } from '../core';
import { EFFECT_CONFIG, ISO_CONFIG, SELECTION_CONFIG } from '../data/config';
import type { PlayerColorId } from '../data/match';
import { RESOURCE_STATS } from '../data/resources';
import {
  getVisualPaletteForColor,
  PLAYER_COLORS,
  UNIT_STATS,
  type PlayerVisualPalette,
} from '../data/units';
import { gridToWorld, screenToWorld, tileCenterToWorld, type CameraView } from './iso';
import {
  ensureStage8SpriteTextures,
  getUnitSpriteKey,
  getUnitSpriteOrigin,
  getWildlifeSpriteKey,
  getWildlifeSpriteOrigin,
  type UnitAnimFrame,
} from './SpriteAtlasGenerator';

interface OrderMarker {
  readonly wx: number;
  readonly wy: number;
  readonly color: number;
  elapsedMs: number;
}

interface EffectParticle {
  wx: number;
  wy: number;
  vx: number;
  vy: number;
  gravity: number;
  size: number;
  color: number;
  ageMs: number;
  lifeMs: number;
  shape: 'chip' | 'spark' | 'dust';
}

interface RenderItem {
  readonly depth: number;
  readonly tie: number;
  readonly wx: number;
  readonly wy: number;
  readonly unit?: Unit;
  readonly animal?: Wildlife;
}

export interface UnitRenderContext {
  readonly buildings?: readonly Building[];
  readonly resources?: readonly ResourceNode[];
}

/**
 * High-performance GPU-pooled Unit & Wildlife Renderer (Stage 8+).
 * Renders 200+ units smoothly at >= 50 FPS using pre-baked 4-frame CanvasTexture sprites
 * (walk + work/combat wind-up & strike), target-aware facing, tight viewport culling,
 * and a capped lightweight particle pool (wood chips, mining sparks, build dust, melee slashes).
 */
export class UnitRenderer {
  private readonly scene: Phaser.Scene;
  private readonly groundGraphics: Phaser.GameObjects.Graphics;
  private readonly spriteContainer: Phaser.GameObjects.Container;
  private readonly fxGraphics: Phaser.GameObjects.Graphics;
  private readonly spritePool: Phaser.GameObjects.Image[] = [];
  private readonly facingLeftByUnitId = new Map<number, boolean>();
  private readonly facingLeftByWildId = new Map<number, boolean>();
  private readonly lastFrameByUnitId = new Map<number, UnitAnimFrame>();
  private readonly lastFlashByUnitId = new Map<number, number>();
  private readonly unitById = new Map<number, Unit>();
  private readonly wildById = new Map<number, Wildlife>();
  private readonly buildingById = new Map<number, Building>();
  private readonly resourceById = new Map<number, ResourceNode>();
  private readonly markers: OrderMarker[] = [];
  private readonly particles: EffectParticle[] = [];
  private readonly renderItems: RenderItem[] = [];
  private animTimeMs = 0;

  constructor(scene: Phaser.Scene, depth: number = 20, fxDepth: number = 26) {
    this.scene = scene;
    ensureStage8SpriteTextures(scene);

    this.groundGraphics = scene.add.graphics();
    this.groundGraphics.setDepth(depth - 1);

    this.spriteContainer = scene.add.container(0, 0);
    this.spriteContainer.setDepth(depth);

    this.fxGraphics = scene.add.graphics();
    this.fxGraphics.setDepth(fxDepth);
  }

  addMoveMarker(wx: number, wy: number, color: number = SELECTION_CONFIG.moveMarkerColor): void {
    this.markers.push({ wx, wy, color, elapsedMs: 0 });
  }

  render(
    units: readonly Unit[],
    selectedIds: ReadonlySet<number>,
    deltaMs: number,
    projectiles: readonly Projectile[] = [],
    inspectedEnemyUnitId: number | null = null,
    wildlife: readonly Wildlife[] = [],
    inspectedWildlifeId: number | null = null,
    getPlayerColor?: (playerId: PlayerId) => PlayerColorId,
    isAlly?: (playerId: PlayerId) => boolean,
    camera?: CameraView,
    context?: UnitRenderContext
  ): void {
    this.animTimeMs += deltaMs;
    this.groundGraphics.clear();
    this.fxGraphics.clear();

    this.drawMoveMarkers(deltaMs);
    this.updateAndDrawParticles(deltaMs);

    // Populate fast per-frame lookup maps for target-facing & impact particles
    this.unitById.clear();
    for (let i = 0; i < units.length; i += 1) {
      const u = units[i]!;
      this.unitById.set(u.id, u);
    }
    this.wildById.clear();
    for (let i = 0; i < wildlife.length; i += 1) {
      const w = wildlife[i]!;
      this.wildById.set(w.id, w);
    }
    this.buildingById.clear();
    if (context?.buildings) {
      for (let i = 0; i < context.buildings.length; i += 1) {
        const b = context.buildings[i]!;
        this.buildingById.set(b.id, b);
      }
    }
    this.resourceById.clear();
    if (context?.resources) {
      for (let i = 0; i < context.resources.length; i += 1) {
        const r = context.resources[i]!;
        this.resourceById.set(r.id, r);
      }
    }

    // Viewport culling bounds in world space
    let minWx = -Infinity;
    let maxWx = Infinity;
    let minWy = -Infinity;
    let maxWy = Infinity;
    if (camera) {
      const topLeft = screenToWorld(-96, -96, camera);
      const bottomRight = screenToWorld(
        camera.viewportWidth + 96,
        camera.viewportHeight + 96,
        camera
      );
      minWx = topLeft.wx;
      maxWx = bottomRight.wx;
      minWy = topLeft.wy;
      maxWy = bottomRight.wy;
    }

    const resolveColorId = (playerId: PlayerId): PlayerColorId =>
      getPlayerColor
        ? getPlayerColor(playerId)
        : playerId === 0
          ? 'blue'
          : playerId === 1
            ? 'red'
            : playerId === 2
              ? 'gold'
              : 'purple';
    const resolvePalette = (playerId: PlayerId): PlayerVisualPalette =>
      getPlayerColor ? getVisualPaletteForColor(getPlayerColor(playerId)) : PLAYER_COLORS[playerId];

    // Collect & cull units + wildlife
    this.renderItems.length = 0;
    for (let i = 0; i < units.length; i += 1) {
      const unit = units[i]!;
      const pos = gridToWorld(unit.x, unit.y, ISO_CONFIG);
      if (pos.wx < minWx || pos.wx > maxWx || pos.wy < minWy || pos.wy > maxWy) {
        continue;
      }
      this.renderItems.push({
        depth: unit.x + unit.y,
        tie: unit.id,
        wx: pos.wx,
        wy: pos.wy,
        unit,
      });
    }

    for (let i = 0; i < wildlife.length; i += 1) {
      const animal = wildlife[i]!;
      const pos = gridToWorld(animal.x, animal.y, ISO_CONFIG);
      if (pos.wx < minWx || pos.wx > maxWx || pos.wy < minWy || pos.wy > maxWy) {
        continue;
      }
      this.renderItems.push({
        depth: animal.x + animal.y,
        tie: animal.id + 1_000_000,
        wx: pos.wx,
        wy: pos.wy,
        animal,
      });
    }

    this.renderItems.sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : a.tie - b.tie));

    // Grow sprite pool if needed
    while (this.spritePool.length < this.renderItems.length) {
      const img = this.scene.add.image(0, 0, getWildlifeSpriteKey('chicken', 0));
      img.setVisible(false);
      this.spriteContainer.add(img);
      this.spritePool.push(img);
    }

    const walkClock = this.animTimeMs * 0.0075;
    const workClock = this.animTimeMs * 0.001 * EFFECT_CONFIG.workCycleHz;
    for (let i = 0; i < this.renderItems.length; i += 1) {
      const item = this.renderItems[i]!;
      const sprite = this.spritePool[i]!;

      if (item.unit) {
        const unit = item.unit;
        const colorId = resolveColorId(unit.playerId);
        const speedSq = Math.abs(unit.vx) + Math.abs(unit.vy);
        const isWorking =
          unit.state === 'gathering' ||
          unit.state === 'building' ||
          unit.state === 'repairing' ||
          unit.state === 'farming';
        const isEngagedCombat =
          unit.attackFlashTicks > 0 || (unit.state === 'attacking' && speedSq <= 0.14);

        // Determine facing: movement direction when walking, target direction when working/fighting
        const isoVx = unit.vx - unit.vy;
        if (Math.abs(isoVx) > 0.08) {
          this.facingLeftByUnitId.set(unit.id, isoVx < 0);
        } else if (isWorking || isEngagedCombat) {
          const targetWorld = this.resolveUnitTargetWorld(unit);
          if (targetWorld) {
            const dx = targetWorld.wx - item.wx;
            if (Math.abs(dx) > 1.2) {
              this.facingLeftByUnitId.set(unit.id, dx < 0);
            }
          }
        }
        const flipX = this.facingLeftByUnitId.get(unit.id) ?? false;

        // Compute animation frame (0/1 walk, 2 wind-up/draw, 3 strike/chop/release)
        let frame: UnitAnimFrame = 0;
        if (isEngagedCombat) {
          if (UNIT_STATS[unit.type].isRanged) {
            const interval = UNIT_STATS[unit.type].attackIntervalSec;
            frame = unit.attackCooldown > interval * 0.72 ? 3 : 2;
          } else {
            frame = unit.attackFlashTicks > 0 ? 3 : 2;
          }
        } else if (isWorking) {
          const phase = (workClock + ((unit.id * 0.37) % 1)) % 1;
          frame = phase < 0.52 ? 2 : 3;
        } else if (speedSq > 0.08) {
          frame = ((Math.floor(walkClock + unit.id * 0.43) & 1) as 0 | 1);
        }

        // Emit work impact particles on wind-up -> strike transition
        const prevFrame = this.lastFrameByUnitId.get(unit.id) ?? 0;
        if (isWorking && prevFrame === 2 && frame === 3) {
          this.emitWorkParticles(unit, item.wx, item.wy, flipX);
        }
        this.lastFrameByUnitId.set(unit.id, frame);

        // Emit combat impact sparks once when a fresh melee hit lands
        const prevFlash = this.lastFlashByUnitId.get(unit.id) ?? 0;
        if (unit.attackFlashTicks > prevFlash && unit.attackFlashTarget) {
          const tp = gridToWorld(unit.attackFlashTarget.x, unit.attackFlashTarget.y, ISO_CONFIG);
          this.emitCombatSparks((item.wx + tp.wx) * 0.5, (item.wy + tp.wy) * 0.5 - 12);
        }
        this.lastFlashByUnitId.set(unit.id, unit.attackFlashTicks);

        const key = getUnitSpriteKey(unit.type, colorId, frame, unit.villagerRole);
        const origin = getUnitSpriteOrigin(unit.type);
        if (sprite.texture.key !== key) {
          sprite.setTexture(key);
        }
        sprite.setOrigin(origin.originX, origin.originY);
        sprite.setPosition(item.wx, item.wy);
        sprite.setFlipX(flipX);
        sprite.setVisible(true);

        const isSelected = selectedIds.has(unit.id);
        const isInspected = unit.id === inspectedEnemyUnitId;
        const unitIsAlly = isAlly ? isAlly(unit.playerId) : unit.playerId === 0;
        this.drawUnitOverlays(unit, item.wx, item.wy, isSelected, isInspected, unitIsAlly);
      } else if (item.animal) {
        const animal = item.animal;
        const isMoving = animal.state !== 'idle';
        const frame: 0 | 1 = isMoving
          ? ((Math.floor(walkClock + animal.id * 0.51) & 1) as 0 | 1)
          : 0;
        if (animal.wanderTarget) {
          const isoDx = animal.wanderTarget.x - animal.x - (animal.wanderTarget.y - animal.y);
          if (Math.abs(isoDx) > 0.08) {
            this.facingLeftByWildId.set(animal.id, isoDx < 0);
          }
        }
        const flipX = this.facingLeftByWildId.get(animal.id) ?? false;

        const key = getWildlifeSpriteKey(animal.kind, frame);
        const origin = getWildlifeSpriteOrigin();
        if (sprite.texture.key !== key) {
          sprite.setTexture(key);
        }
        sprite.setOrigin(origin.originX, origin.originY);
        sprite.setPosition(item.wx, item.wy);
        sprite.setFlipX(flipX);
        sprite.setVisible(true);

        this.drawWildlifeOverlays(animal, item.wx, item.wy, animal.id === inspectedWildlifeId);
      }
    }

    // Hide any surplus pooled sprites
    for (let i = this.renderItems.length; i < this.spritePool.length; i += 1) {
      const sprite = this.spritePool[i]!;
      if (sprite.visible) {
        sprite.setVisible(false);
      }
    }

    // Draw visible projectiles
    for (let i = 0; i < projectiles.length; i += 1) {
      const projectile = projectiles[i]!;
      const pos = gridToWorld(projectile.x, projectile.y, ISO_CONFIG);
      if (pos.wx < minWx || pos.wx > maxWx || pos.wy < minWy || pos.wy > maxWy) {
        continue;
      }
      this.drawProjectile(projectile, pos.wx, pos.wy, resolvePalette(projectile.playerId));
    }
  }

  destroy(): void {
    this.groundGraphics.destroy();
    this.spriteContainer.destroy(true);
    this.fxGraphics.destroy();
    this.spritePool.length = 0;
    this.particles.length = 0;
  }

  private resolveUnitTargetWorld(unit: Unit): { readonly wx: number; readonly wy: number } | null {
    if (unit.attackFlashTarget) {
      return gridToWorld(unit.attackFlashTarget.x, unit.attackFlashTarget.y, ISO_CONFIG);
    }
    if (unit.targetUnitId !== null) {
      const target = this.unitById.get(unit.targetUnitId);
      if (target) return gridToWorld(target.x, target.y, ISO_CONFIG);
    }
    if (unit.targetWildlifeId !== null) {
      const animal = this.wildById.get(unit.targetWildlifeId);
      if (animal) return gridToWorld(animal.x, animal.y, ISO_CONFIG);
    }
    if (unit.targetResourceId !== null) {
      const res = this.resourceById.get(unit.targetResourceId);
      if (res) return tileCenterToWorld(res.tx, res.ty, ISO_CONFIG);
    }
    if (unit.targetBuildingId !== null) {
      const b = this.buildingById.get(unit.targetBuildingId);
      if (b) {
        return gridToWorld(b.tx + b.width * 0.5, b.ty + b.height * 0.5, ISO_CONFIG);
      }
    }
    return null;
  }

  private spawnParticle(p: EffectParticle): void {
    if (this.particles.length >= EFFECT_CONFIG.maxParticles) {
      // Recycle oldest particle so bursts stay responsive without growing unbounded
      this.particles.shift();
    }
    this.particles.push(p);
  }

  private emitWorkParticles(unit: Unit, wx: number, wy: number, flipX: boolean): void {
    const dir = flipX ? -1 : 1;
    const hitX = wx + dir * 13;
    const hitY = wy - 12;
    const seed = ((unit.id * 73 + Math.floor(this.animTimeMs * 0.03)) & 0xff) / 255;

    if (unit.state === 'building' || unit.state === 'repairing') {
      // Wood dust puffs rising from hammer blows
      for (let k = 0; k < 2; k += 1) {
        const spread = (k === 0 ? -1 : 1) * (10 + seed * 10);
        this.spawnParticle({
          wx: hitX + dir * 2,
          wy: hitY + 2,
          vx: spread,
          vy: -(22 + k * 10),
          gravity: 28,
          size: 2.6 + k * 0.6,
          color: k === 0 ? 0xdfd3be : 0xc4b093,
          ageMs: 0,
          lifeMs: EFFECT_CONFIG.particleLifetimeMs + 80,
          shape: 'dust',
        });
      }
      return;
    }

    if (unit.state === 'farming') {
      // Rich brown tilled soil flecks popping from hoe
      for (let k = 0; k < 2; k += 1) {
        this.spawnParticle({
          wx: hitX,
          wy: wy - 4,
          vx: dir * (12 + k * 10) + (seed - 0.5) * 14,
          vy: -(26 + k * 12),
          gravity: 130,
          size: 2.1,
          color: k === 0 ? 0x8d5e34 : 0x5c3a1e,
          ageMs: 0,
          lifeMs: EFFECT_CONFIG.particleLifetimeMs - 40,
          shape: 'chip',
        });
      }
      return;
    }

    if (unit.state === 'gathering') {
      const node = unit.targetResourceId !== null ? this.resourceById.get(unit.targetResourceId) : undefined;
      if (node?.type === 'wood' || unit.villagerRole === 'lumberjack') {
        // Flying wood chips from axe chops
        for (let k = 0; k < 3; k += 1) {
          const angle = -1.9 + k * 0.75 + (seed - 0.5) * 0.4;
          const speed = 26 + k * 9;
          this.spawnParticle({
            wx: hitX,
            wy: hitY,
            vx: Math.cos(angle) * speed * dir,
            vy: Math.sin(angle) * speed - 8,
            gravity: 140,
            size: 2.3,
            color: k === 1 ? 0xd9a76a : 0x8d5a2b,
            ageMs: 0,
            lifeMs: EFFECT_CONFIG.particleLifetimeMs,
            shape: 'chip',
          });
        }
        return;
      }

      if (node?.type === 'gold' || node?.type === 'stone' || unit.villagerRole === 'miner') {
        // Crisp metallic gold/silver sparks from pickaxe strikes
        const isGold = node?.type === 'gold';
        for (let k = 0; k < 3; k += 1) {
          const angle = -2.2 + k * 0.8 + (seed - 0.5) * 0.35;
          const speed = 34 + k * 10;
          this.spawnParticle({
            wx: hitX,
            wy: hitY + 2,
            vx: Math.cos(angle) * speed * dir,
            vy: Math.sin(angle) * speed - 6,
            gravity: 110,
            size: 2.0,
            color: isGold ? (k === 1 ? 0xfff3b0 : 0xf4c430) : k === 1 ? 0xffffff : 0xcfd8dc,
            ageMs: 0,
            lifeMs: EFFECT_CONFIG.particleLifetimeMs - 60,
            shape: 'spark',
          });
        }
        return;
      }

      if (node?.sourceKind === 'fish' || unit.villagerRole === 'fisher') {
        // Water droplets at fishing line bob
        for (let k = 0; k < 2; k += 1) {
          this.spawnParticle({
            wx: wx + dir * 20,
            wy: wy - 4,
            vx: (k === 0 ? -10 : 10) + (seed - 0.5) * 8,
            vy: -22,
            gravity: 105,
            size: 1.9,
            color: 0xb8ecff,
            ageMs: 0,
            lifeMs: 280,
            shape: 'dust',
          });
        }
      }
    }
  }

  private emitCombatSparks(wx: number, wy: number): void {
    for (let k = 0; k < 2; k += 1) {
      const sign = k === 0 ? -1 : 1;
      this.spawnParticle({
        wx,
        wy,
        vx: sign * (22 + k * 14),
        vy: -(24 + k * 10),
        gravity: 95,
        size: 2.2,
        color: k === 0 ? 0xfff7cc : 0xffb347,
        ageMs: 0,
        lifeMs: 220,
        shape: 'spark',
      });
    }
  }

  private updateAndDrawParticles(deltaMs: number): void {
    if (this.particles.length === 0) return;
    const dtSec = Math.min(0.05, deltaMs * 0.001);

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!;
      p.ageMs += deltaMs;
      if (p.ageMs >= p.lifeMs) {
        this.particles.splice(i, 1);
        continue;
      }

      p.vy += p.gravity * dtSec;
      p.wx += p.vx * dtSec;
      p.wy += p.vy * dtSec;

      const alpha = Math.max(0, 1 - p.ageMs / p.lifeMs);
      if (p.shape === 'chip') {
        this.fxGraphics.fillStyle(p.color, alpha);
        this.fxGraphics.fillRect(p.wx - p.size * 0.5, p.wy - p.size * 0.5, p.size * 1.35, p.size * 0.8);
      } else if (p.shape === 'spark') {
        this.fxGraphics.fillStyle(p.color, alpha);
        this.fxGraphics.fillCircle(p.wx, p.wy, p.size * (0.55 + alpha * 0.45));
      } else {
        this.fxGraphics.fillStyle(p.color, alpha * 0.72);
        this.fxGraphics.fillCircle(p.wx, p.wy, p.size * (1.2 - alpha * 0.35));
      }
    }
  }

  private drawMoveMarkers(deltaMs: number): void {
    const duration = SELECTION_CONFIG.moveMarkerDurationMs;

    for (let i = this.markers.length - 1; i >= 0; i -= 1) {
      const marker = this.markers[i]!;
      marker.elapsedMs += deltaMs;
      if (marker.elapsedMs >= duration) {
        this.markers.splice(i, 1);
        continue;
      }

      const progress = marker.elapsedMs / duration;
      const alpha = 1 - progress;
      const rx = 8 + progress * 16;
      const ry = rx * 0.5;

      this.groundGraphics.lineStyle(2, marker.color, alpha);
      this.groundGraphics.strokeEllipse(marker.wx, marker.wy, rx * 2, ry * 2);

      this.groundGraphics.fillStyle(marker.color, alpha * 0.8);
      this.groundGraphics.fillCircle(marker.wx, marker.wy, 2.5 * (1 - progress * 0.5));
    }
  }

  private drawUnitOverlays(
    unit: Unit,
    wx: number,
    wy: number,
    isSelected: boolean,
    isInspected: boolean,
    isAlly: boolean
  ): void {
    const stats = UNIT_STATS[unit.type];
    const rx = stats.visualRadius * 1.35;
    const ry = rx * 0.54;

    if (isSelected) {
      this.groundGraphics.fillStyle(SELECTION_CONFIG.selectionRingColor, 0.16);
      this.groundGraphics.fillEllipse(wx, wy, rx * 2.5, ry * 2.5);
      this.groundGraphics.lineStyle(2, SELECTION_CONFIG.selectionRingColor, 0.95);
      this.groundGraphics.strokeEllipse(wx, wy, rx * 2.5, ry * 2.5);
    } else if (isInspected) {
      const ringColor = isAlly ? 0x2dd4bf : 0xff6b6b;
      this.groundGraphics.fillStyle(ringColor, 0.16);
      this.groundGraphics.fillEllipse(wx, wy, rx * 2.5, ry * 2.5);
      this.groundGraphics.lineStyle(2, ringColor, 0.95);
      this.groundGraphics.strokeEllipse(wx, wy, rx * 2.5, ry * 2.5);
    }

    // Villager carried resource bundle dot
    if (unit.type === 'villager' && unit.carryType !== null && unit.carryAmount > 0) {
      const cargoColor = RESOURCE_STATS[unit.carryType].color;
      this.fxGraphics.fillStyle(cargoColor, 0.98);
      this.fxGraphics.fillCircle(wx + 7, wy - 13, 3.3);
      this.fxGraphics.lineStyle(1, 0x0b1118, 0.85);
      this.fxGraphics.strokeCircle(wx + 7, wy - 13, 3.3);
    }

    // HP bar (only when selected, inspected, or damaged)
    const damaged = unit.hp < unit.maxHp;
    if (isSelected || isInspected || damaged) {
      const barW = unit.type === 'cavalry' ? 30 : 22;
      const barH = 3.5;
      const topY = wy - (unit.type === 'cavalry' ? 40 : 34);
      const bx = wx - barW * 0.5;
      const ratio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
      const fillColor =
        unit.playerId === 0
          ? ratio > 0.5
            ? 0x2ecc71
            : ratio > 0.25
              ? 0xf1c40f
              : 0xe74c3c
          : isAlly
            ? 0x2dd4bf
            : 0xff6b6b;

      this.fxGraphics.fillStyle(0x091018, 0.85);
      this.fxGraphics.fillRect(bx - 1, topY - 1, barW + 2, barH + 2);
      this.fxGraphics.fillStyle(fillColor, 0.96);
      this.fxGraphics.fillRect(bx, topY, barW * ratio, barH);
    }

    // Crisp oriented melee slash arc flash
    if (unit.attackFlashTicks > 0 && unit.attackFlashTarget) {
      const targetPos = gridToWorld(
        unit.attackFlashTarget.x,
        unit.attackFlashTarget.y,
        ISO_CONFIG
      );
      const midX = (wx + targetPos.wx) * 0.5;
      const midY = (wy + targetPos.wy) * 0.5 - 13;
      const dir = targetPos.wx >= wx ? 1 : -1;
      const alpha = Math.min(1, unit.attackFlashTicks / 4);

      // Outer golden-white crescent slash
      this.fxGraphics.lineStyle(3.2, 0xffe082, alpha * 0.85);
      this.fxGraphics.beginPath();
      this.fxGraphics.moveTo(midX - dir * 5, midY - 8);
      this.fxGraphics.lineTo(midX + dir * 6, midY - 1);
      this.fxGraphics.lineTo(midX - dir * 2, midY + 7);
      this.fxGraphics.strokePath();

      // Bright steel core highlight
      this.fxGraphics.lineStyle(1.6, 0xffffff, alpha);
      this.fxGraphics.beginPath();
      this.fxGraphics.moveTo(midX - dir * 4, midY - 6);
      this.fxGraphics.lineTo(midX + dir * 5, midY - 1);
      this.fxGraphics.lineTo(midX - dir * 1, midY + 5);
      this.fxGraphics.strokePath();
    }
  }

  private drawWildlifeOverlays(
    animal: Wildlife,
    wx: number,
    wy: number,
    isInspected: boolean
  ): void {
    const ringColor = animal.aggressive ? 0xff9f43 : 0xf4d03f;
    if (isInspected) {
      const rx = animal.kind === 'lion' ? 14 : 9;
      this.groundGraphics.fillStyle(ringColor, 0.16);
      this.groundGraphics.fillEllipse(wx, wy, rx * 2, rx);
      this.groundGraphics.lineStyle(1.8, ringColor, 0.92);
      this.groundGraphics.strokeEllipse(wx, wy, rx * 2, rx);
    }

    if (isInspected || animal.hp < animal.maxHp) {
      const barW = animal.kind === 'lion' ? 24 : 18;
      const barH = 3;
      const bx = wx - barW * 0.5;
      const by = wy - (animal.kind === 'lion' ? 26 : 20);
      const ratio = Math.max(0, Math.min(1, animal.hp / animal.maxHp));
      this.fxGraphics.fillStyle(0x091018, 0.84);
      this.fxGraphics.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      this.fxGraphics.fillStyle(ringColor, 0.95);
      this.fxGraphics.fillRect(bx, by, barW * ratio, barH);
    }

    if (animal.attackFlashTicks > 0 && animal.attackFlashTarget) {
      const tp = gridToWorld(animal.attackFlashTarget.x, animal.attackFlashTarget.y, ISO_CONFIG);
      const mx = (wx + tp.wx) * 0.5;
      const my = (wy + tp.wy) * 0.5 - 10;
      this.fxGraphics.lineStyle(2.4, 0xff9f43, 0.92);
      this.fxGraphics.beginPath();
      this.fxGraphics.moveTo(mx - 6, my - 4);
      this.fxGraphics.lineTo(mx + 6, my + 4);
      this.fxGraphics.strokePath();
    }
  }

  private drawProjectile(
    projectile: Projectile,
    wx: number,
    wy: number,
    palette: PlayerVisualPalette
  ): void {
    const prevGrid = gridToWorld(
      projectile.x - projectile.vx * 0.035,
      projectile.y - projectile.vy * 0.035,
      ISO_CONFIG
    );
    const arrowY = wy - 15;
    const tailY = prevGrid.wy - 15;

    // Ground shadow
    this.fxGraphics.fillStyle(0x000000, 0.22);
    this.fxGraphics.fillEllipse(wx, wy, 5, 2.5);

    // Arrow shaft & glowing fletching
    this.fxGraphics.lineStyle(2, 0xf8f9fa, 0.95);
    this.fxGraphics.beginPath();
    this.fxGraphics.moveTo(prevGrid.wx, tailY);
    this.fxGraphics.lineTo(wx, arrowY);
    this.fxGraphics.strokePath();

    this.fxGraphics.fillStyle(palette.secondary, 1);
    this.fxGraphics.fillCircle(wx, arrowY, 2.1);
  }
}

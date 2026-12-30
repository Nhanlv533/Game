import Phaser from 'phaser';
import type { PlayerId, Projectile, Unit, Wildlife } from '../core';
import { ISO_CONFIG, SELECTION_CONFIG } from '../data/config';
import type { PlayerColorId } from '../data/match';
import { RESOURCE_STATS } from '../data/resources';
import {
  getVisualPaletteForColor,
  PLAYER_COLORS,
  UNIT_STATS,
  type PlayerVisualPalette,
} from '../data/units';
import { gridToWorld, screenToWorld, type CameraView } from './iso';
import {
  ensureStage8SpriteTextures,
  getUnitSpriteKey,
  getUnitSpriteOrigin,
  getWildlifeSpriteKey,
  getWildlifeSpriteOrigin,
} from './SpriteAtlasGenerator';

interface OrderMarker {
  readonly wx: number;
  readonly wy: number;
  readonly color: number;
  elapsedMs: number;
}

interface RenderItem {
  readonly depth: number;
  readonly tie: number;
  readonly wx: number;
  readonly wy: number;
  readonly unit?: Unit;
  readonly animal?: Wildlife;
}

/**
 * High-performance GPU-pooled Unit & Wildlife Renderer (Stage 8).
 * Renders 200+ units smoothly at >= 50 FPS using pre-baked CanvasTexture sprites,
 * tight viewport culling, and a single lightweight overlay layer for rings/HP/projectiles.
 */
export class UnitRenderer {
  private readonly scene: Phaser.Scene;
  private readonly groundGraphics: Phaser.GameObjects.Graphics;
  private readonly spriteContainer: Phaser.GameObjects.Container;
  private readonly fxGraphics: Phaser.GameObjects.Graphics;
  private readonly spritePool: Phaser.GameObjects.Image[] = [];
  private readonly facingLeftByUnitId = new Map<number, boolean>();
  private readonly facingLeftByWildId = new Map<number, boolean>();
  private readonly markers: OrderMarker[] = [];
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
    camera?: CameraView
  ): void {
    this.animTimeMs += deltaMs;
    this.groundGraphics.clear();
    this.fxGraphics.clear();

    this.drawMoveMarkers(deltaMs);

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
      getPlayerColor ? getPlayerColor(playerId) : playerId === 0 ? 'blue' : playerId === 1 ? 'red' : playerId === 2 ? 'gold' : 'purple';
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
    for (let i = 0; i < this.renderItems.length; i += 1) {
      const item = this.renderItems[i]!;
      const sprite = this.spritePool[i]!;

      if (item.unit) {
        const unit = item.unit;
        const colorId = resolveColorId(unit.playerId);
        const isMoving =
          Math.abs(unit.vx) + Math.abs(unit.vy) > 0.08 ||
          unit.state === 'gathering' ||
          unit.state === 'building' ||
          unit.state === 'repairing' ||
          unit.state === 'farming' ||
          unit.state === 'attacking';
        const frame: 0 | 1 = isMoving ? (((Math.floor(walkClock + unit.id * 0.43) & 1) as 0 | 1)) : 0;

        // Determine facing in isometric screen X (vx - vy)
        const isoVx = unit.vx - unit.vy;
        if (Math.abs(isoVx) > 0.08) {
          this.facingLeftByUnitId.set(unit.id, isoVx < 0);
        }
        const flipX = this.facingLeftByUnitId.get(unit.id) ?? false;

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

    // Melee strike slash flash
    if (unit.attackFlashTicks > 0 && unit.attackFlashTarget) {
      const targetPos = gridToWorld(
        unit.attackFlashTarget.x,
        unit.attackFlashTarget.y,
        ISO_CONFIG
      );
      const midX = (wx + targetPos.wx) * 0.5;
      const midY = (wy + targetPos.wy) * 0.5 - 12;
      this.fxGraphics.lineStyle(2.4, 0xfff3b0, 0.92);
      this.fxGraphics.beginPath();
      this.fxGraphics.moveTo(midX - 7, midY - 5);
      this.fxGraphics.lineTo(midX + 7, midY + 5);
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
      this.fxGraphics.lineStyle(2.2, 0xff9f43, 0.92);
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

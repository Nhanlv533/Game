import Phaser from 'phaser';
import type { Building, FogBuildingGhost, PlayerId, ResourceNode, TilePos } from '../core';
import { BUILDING_STATS, type BuildingType } from '../data/buildings';
import { ISO_CONFIG } from '../data/config';
import type { PlayerColorId } from '../data/match';
import { FOG_VISUAL_CONFIG } from '../data/vision';
import {
  getTileDiamondVertices,
  gridToWorld,
  screenToWorld,
  tileCenterToWorld,
  type CameraView,
} from './iso';
import {
  ensureStage8SpriteTextures,
  getBuildingSpriteKey,
  getBuildingSpriteOrigin,
  getFoundationSpriteKey,
  getResourceSpriteKey,
  getResourceSpriteOrigin,
} from './SpriteAtlasGenerator';

interface DrawableEntity {
  readonly depth: number;
  readonly kind: 'building' | 'ghost' | 'resource';
  readonly wx: number;
  readonly wy: number;
  readonly building?: Building;
  readonly ghost?: FogBuildingGhost;
  readonly resource?: ResourceNode;
}

export interface PlacementPreviewState {
  readonly buildingType: BuildingType;
  readonly originTile: TilePos;
  readonly valid: boolean;
}

/**
 * High-performance GPU-pooled World Entity Renderer (Stage 8).
 * Renders buildings, Explored-fog ghosts, foundations, and resource nodes via pooled
 * pre-baked CanvasTexture sprites with tight viewport culling, plus crisp overlay bars.
 */
export class WorldEntityRenderer {
  private readonly scene: Phaser.Scene;
  private readonly spriteContainer: Phaser.GameObjects.Container;
  private readonly overlayGraphics: Phaser.GameObjects.Graphics;
  private readonly spritePool: Phaser.GameObjects.Image[] = [];
  private readonly drawables: DrawableEntity[] = [];

  constructor(scene: Phaser.Scene, depth: number = 15, overlayDepth: number = 24) {
    this.scene = scene;
    ensureStage8SpriteTextures(scene);

    this.spriteContainer = scene.add.container(0, 0);
    this.spriteContainer.setDepth(depth);

    this.overlayGraphics = scene.add.graphics();
    this.overlayGraphics.setDepth(overlayDepth);
  }

  render(
    buildings: readonly Building[],
    resources: readonly ResourceNode[],
    camera: CameraView,
    selectedBuildingId: number | null = null,
    placementPreview: PlacementPreviewState | null = null,
    selectedResourceId: number | null = null,
    getPlayerColor?: (playerId: PlayerId) => PlayerColorId,
    isAlly?: (playerId: PlayerId) => boolean,
    ghosts: readonly FogBuildingGhost[] = []
  ): void {
    this.overlayGraphics.clear();

    const topLeft = screenToWorld(-160, -160, camera);
    const bottomRight = screenToWorld(
      camera.viewportWidth + 160,
      camera.viewportHeight + 160,
      camera
    );
    const minWx = topLeft.wx;
    const maxWx = bottomRight.wx;
    const minWy = topLeft.wy;
    const maxWy = bottomRight.wy;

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

    this.drawables.length = 0;

    for (let i = 0; i < buildings.length; i += 1) {
      const building = buildings[i]!;
      const center = gridToWorld(
        building.tx + building.width * 0.5,
        building.ty + building.height * 0.5,
        ISO_CONFIG
      );
      if (center.wx < minWx || center.wx > maxWx || center.wy < minWy || center.wy > maxWy) {
        continue;
      }
      const depth = building.walkable
        ? building.tx + building.ty - 10
        : building.tx + building.width - 0.5 + (building.ty + building.height - 0.5);
      this.drawables.push({
        depth,
        kind: 'building',
        wx: center.wx,
        wy: center.wy,
        building,
      });
    }

    for (let i = 0; i < ghosts.length; i += 1) {
      const ghost = ghosts[i]!;
      const center = gridToWorld(
        ghost.tx + ghost.width * 0.5,
        ghost.ty + ghost.height * 0.5,
        ISO_CONFIG
      );
      if (center.wx < minWx || center.wx > maxWx || center.wy < minWy || center.wy > maxWy) {
        continue;
      }
      const depth = ghost.walkable
        ? ghost.tx + ghost.ty - 10
        : ghost.tx + ghost.width - 0.5 + (ghost.ty + ghost.height - 0.5);
      this.drawables.push({
        depth,
        kind: 'ghost',
        wx: center.wx,
        wy: center.wy,
        ghost,
      });
    }

    for (let i = 0; i < resources.length; i += 1) {
      const node = resources[i]!;
      if (node.remaining <= 0) continue;
      const pos = tileCenterToWorld(node.tx, node.ty, ISO_CONFIG);
      if (pos.wx < minWx || pos.wx > maxWx || pos.wy < minWy || pos.wy > maxWy) {
        continue;
      }
      this.drawables.push({
        depth: node.tx + node.ty + 0.4,
        kind: 'resource',
        wx: pos.wx,
        wy: pos.wy,
        resource: node,
      });
    }

    this.drawables.sort((a, b) => a.depth - b.depth);

    while (this.spritePool.length < this.drawables.length) {
      const img = this.scene.add.image(0, 0, getResourceSpriteKey('tree'));
      img.setVisible(false);
      this.spriteContainer.add(img);
      this.spritePool.push(img);
    }

    for (let i = 0; i < this.drawables.length; i += 1) {
      const item = this.drawables[i]!;
      const sprite = this.spritePool[i]!;

      if (item.kind === 'building' && item.building) {
        const b = item.building;
        const colorId = resolveColorId(b.playerId);
        const key = b.isComplete
          ? getBuildingSpriteKey(b.type, colorId)
          : getFoundationSpriteKey(b.width, b.height, colorId);
        const origin = getBuildingSpriteOrigin(b.width);
        if (sprite.texture.key !== key) {
          sprite.setTexture(key);
        }
        sprite.setOrigin(origin.originX, origin.originY);
        sprite.setPosition(item.wx, item.wy);
        sprite.clearTint();
        sprite.setAlpha(b.isComplete ? 1 : 0.94);
        sprite.setVisible(true);

        const isSelected = b.id === selectedBuildingId;
        const buildingIsAlly = isAlly ? isAlly(b.playerId) : b.playerId === 0;
        this.drawBuildingOverlay(b, item.wx, item.wy, isSelected, buildingIsAlly);
      } else if (item.kind === 'ghost' && item.ghost) {
        const g = item.ghost;
        const colorId = resolveColorId(g.playerId);
        const key = g.isComplete
          ? getBuildingSpriteKey(g.type, colorId)
          : getFoundationSpriteKey(g.width, g.height, colorId);
        const origin = getBuildingSpriteOrigin(g.width);
        if (sprite.texture.key !== key) {
          sprite.setTexture(key);
        }
        sprite.setOrigin(origin.originX, origin.originY);
        sprite.setPosition(item.wx, item.wy);
        sprite.setTint(0x7c8a99);
        sprite.setAlpha(FOG_VISUAL_CONFIG.ghostBuildingAlpha);
        sprite.setVisible(true);
      } else if (item.kind === 'resource' && item.resource) {
        const node = item.resource;
        const key = getResourceSpriteKey(node.sourceKind);
        const origin = getResourceSpriteOrigin(node.sourceKind);
        if (sprite.texture.key !== key) {
          sprite.setTexture(key);
        }
        sprite.setOrigin(origin.originX, origin.originY);
        sprite.setPosition(item.wx, item.wy);
        sprite.clearTint();
        sprite.setAlpha(1);
        sprite.setVisible(true);

        if (node.id === selectedResourceId) {
          this.drawResourceSelectionHighlight(node);
        }
      }
    }

    for (let i = this.drawables.length; i < this.spritePool.length; i += 1) {
      const sprite = this.spritePool[i]!;
      if (sprite.visible) {
        sprite.setVisible(false);
      }
    }

    if (placementPreview) {
      this.drawPlacementPreview(placementPreview);
    }
  }

  destroy(): void {
    this.spriteContainer.destroy(true);
    this.overlayGraphics.destroy();
    this.spritePool.length = 0;
  }

  private drawBuildingOverlay(
    building: Building,
    cx: number,
    cy: number,
    isSelected: boolean,
    isAlly: boolean
  ): void {
    const g = this.overlayGraphics;
    const isEnemy = !isAlly;

    if (isSelected) {
      const top = gridToWorld(building.tx, building.ty, ISO_CONFIG);
      const right = gridToWorld(building.tx + building.width, building.ty, ISO_CONFIG);
      const bottom = gridToWorld(
        building.tx + building.width,
        building.ty + building.height,
        ISO_CONFIG
      );
      const left = gridToWorld(building.tx, building.ty + building.height, ISO_CONFIG);

      const selColor = building.playerId === 0 ? 0x55efc4 : isAlly ? 0x2dd4bf : 0xff6b6b;
      g.lineStyle(2.5, selColor, 0.95);
      g.beginPath();
      g.moveTo(top.wx, top.wy);
      g.lineTo(right.wx, right.wy);
      g.lineTo(bottom.wx, bottom.wy);
      g.lineTo(left.wx, left.wy);
      g.closePath();
      g.strokePath();

      // Rally point flag & line (own trainable buildings)
      if (building.playerId === 0 && building.rallyPoint) {
        const target = gridToWorld(
          building.rallyPoint.target.x,
          building.rallyPoint.target.y,
          ISO_CONFIG
        );
        g.lineStyle(1.6, 0xf7dc6f, 0.78);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(target.wx, target.wy);
        g.strokePath();

        // Flag pole + pennant
        g.lineStyle(2, 0xf4d03f, 0.95);
        g.beginPath();
        g.moveTo(target.wx, target.wy);
        g.lineTo(target.wx, target.wy - 18);
        g.strokePath();
        g.fillStyle(0x55efc4, 0.95);
        g.beginPath();
        g.moveTo(target.wx, target.wy - 18);
        g.lineTo(target.wx + 11, target.wy - 14);
        g.lineTo(target.wx, target.wy - 10);
        g.closePath();
        g.fillPath();
      }
    }

    const barTopY =
      cy -
      (building.type === 'town_center'
        ? 86
        : building.type === 'tower'
          ? 74
          : building.width === 3
            ? 64
            : building.type === 'farm'
              ? 24
              : 48);
    const barW = building.width === 3 ? 54 : building.width === 2 ? 40 : 28;
    const bx = cx - barW * 0.5;
    let nextBarY = barTopY;

    // HP bar if damaged or selected
    if (isSelected || building.hp < building.maxHp) {
      const ratio = Math.max(0, Math.min(1, building.hp / building.maxHp));
      const hpColor = isEnemy
        ? 0xff6b6b
        : ratio > 0.5
          ? 0x2ecc71
          : ratio > 0.25
            ? 0xf1c40f
            : 0xe74c3c;
      g.fillStyle(0x091018, 0.86);
      g.fillRect(bx - 1, nextBarY - 1, barW + 2, 6);
      g.fillStyle(hpColor, 0.96);
      g.fillRect(bx, nextBarY, barW * ratio, 4);
      nextBarY += 7;
    }

    // Build progress bar
    if (!building.isComplete) {
      const pct = Math.max(0, Math.min(1, building.buildProgress));
      g.fillStyle(0x091018, 0.86);
      g.fillRect(bx - 1, nextBarY - 1, barW + 2, 6);
      g.fillStyle(0xf1c40f, 0.96);
      g.fillRect(bx, nextBarY, barW * pct, 4);
      nextBarY += 7;
    }

    // Own building training / Age 2 progress bar
    if (building.playerId === 0 && building.isComplete) {
      if (building.ageResearchActive) {
        const pct = Math.max(0, Math.min(1, building.ageResearchProgress));
        g.fillStyle(0x091018, 0.86);
        g.fillRect(bx - 1, nextBarY - 1, barW + 2, 6);
        g.fillStyle(0xf7dc6f, 0.98);
        g.fillRect(bx, nextBarY, barW * pct, 4);
      } else if (building.trainQueue.length > 0) {
        const pct = Math.max(0, Math.min(1, building.trainProgress));
        g.fillStyle(0x091018, 0.86);
        g.fillRect(bx - 1, nextBarY - 1, barW + 2, 6);
        g.fillStyle(building.pausedByPopCap ? 0xff6b6b : 0x55efc4, 0.96);
        g.fillRect(bx, nextBarY, barW * pct, 4);
      }
    }
  }

  private drawResourceSelectionHighlight(node: ResourceNode): void {
    const [top, right, bottom, left] = getTileDiamondVertices(node.tx, node.ty, ISO_CONFIG);
    const g = this.overlayGraphics;
    g.fillStyle(0xf4d03f, 0.16);
    g.beginPath();
    g.moveTo(top.wx, top.wy);
    g.lineTo(right.wx, right.wy);
    g.lineTo(bottom.wx, bottom.wy);
    g.lineTo(left.wx, left.wy);
    g.closePath();
    g.fillPath();

    g.lineStyle(2.2, 0xf7dc6f, 0.95);
    g.strokePath();
  }

  private drawPlacementPreview(preview: PlacementPreviewState): void {
    const stats = BUILDING_STATS[preview.buildingType];
    const fillColor = preview.valid ? 0x2ecc71 : 0xe74c3c;
    const strokeColor = preview.valid ? 0x55efc4 : 0xff6b6b;
    const g = this.overlayGraphics;

    for (let dy = 0; dy < stats.height; dy += 1) {
      for (let dx = 0; dx < stats.width; dx += 1) {
        const [top, right, bottom, left] = getTileDiamondVertices(
          preview.originTile.tx + dx,
          preview.originTile.ty + dy,
          ISO_CONFIG
        );
        g.fillStyle(fillColor, 0.28);
        g.beginPath();
        g.moveTo(top.wx, top.wy);
        g.lineTo(right.wx, right.wy);
        g.lineTo(bottom.wx, bottom.wy);
        g.lineTo(left.wx, left.wy);
        g.closePath();
        g.fillPath();
        g.lineStyle(1.6, strokeColor, 0.9);
        g.strokePath();
      }
    }
  }
}

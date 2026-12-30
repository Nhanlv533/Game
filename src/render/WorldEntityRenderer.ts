import Phaser from 'phaser';
import type { Building, FogBuildingGhost, PlayerId, ResourceNode, TilePos } from '../core';
import { BUILDING_STATS, type BuildingType } from '../data/buildings';
import { ISO_CONFIG } from '../data/config';
import type { PlayerColorId } from '../data/match';
import {
  getVisualPaletteForColor,
  PLAYER_COLORS,
  type PlayerVisualPalette,
} from '../data/units';
import { FOG_VISUAL_CONFIG } from '../data/vision';
import {
  getTileDiamondVertices,
  gridToWorld,
  screenToWorld,
  tileCenterToWorld,
  type CameraView,
} from './iso';

interface DrawableEntity {
  readonly depth: number;
  readonly kind: 'building' | 'ghost' | 'resource';
  readonly building?: Building;
  readonly ghost?: FogBuildingGhost;
  readonly resource?: ResourceNode;
}

export interface PlacementPreviewState {
  readonly buildingType: BuildingType;
  readonly originTile: TilePos;
  readonly valid: boolean;
}

export class WorldEntityRenderer {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly overlayGraphics: Phaser.GameObjects.Graphics;
  private getPlayerColor?: (playerId: PlayerId) => PlayerColorId;
  private isAlly?: (playerId: PlayerId) => boolean;

  constructor(scene: Phaser.Scene, depth: number = 15, overlayDepth: number = 24) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(depth);
    this.overlayGraphics = scene.add.graphics();
    this.overlayGraphics.setDepth(overlayDepth);
  }

  private resolvePalette(playerId: PlayerId): PlayerVisualPalette {
    return this.getPlayerColor
      ? getVisualPaletteForColor(this.getPlayerColor(playerId))
      : PLAYER_COLORS[playerId];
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
    this.getPlayerColor = getPlayerColor;
    this.isAlly = isAlly;
    this.graphics.clear();
    this.overlayGraphics.clear();

    // Compute visible world bounds with generous margin for tall trees and 3x3 buildings
    const topLeft = screenToWorld(-140, -140, camera);
    const bottomRight = screenToWorld(
      camera.viewportWidth + 140,
      camera.viewportHeight + 140,
      camera
    );
    const minWx = topLeft.wx;
    const maxWx = bottomRight.wx;
    const minWy = topLeft.wy;
    const maxWy = bottomRight.wy;

    const visible: DrawableEntity[] = [];
    let selectedBuilding: Building | null = null;
    let selectedResource: ResourceNode | null = null;

    for (const node of resources) {
      if (node.remaining <= 0) continue;
      if (node.id === selectedResourceId) {
        selectedResource = node;
      }
      const center = tileCenterToWorld(node.tx, node.ty, ISO_CONFIG);
      if (center.wx < minWx || center.wx > maxWx || center.wy < minWy || center.wy > maxWy) {
        continue;
      }
      visible.push({
        depth: node.tx + node.ty + 1,
        kind: 'resource',
        resource: node,
      });
    }

    for (const building of buildings) {
      if (building.id === selectedBuildingId) {
        selectedBuilding = building;
      }
      const center = gridToWorld(
        building.tx + building.width * 0.5,
        building.ty + building.height * 0.5,
        ISO_CONFIG
      );
      if (
        center.wx < minWx - 140 ||
        center.wx > maxWx + 140 ||
        center.wy < minWy - 140 ||
        center.wy > maxWy + 140
      ) {
        continue;
      }
      // Walkable farms stay underneath units/trees visually by getting lower sort depth
      const baseDepth = building.walkable
        ? building.tx + building.ty - 100
        : building.tx + building.ty + building.width + building.height - 1;
      visible.push({
        depth: baseDepth,
        kind: 'building',
        building,
      });
    }

    for (const ghost of ghosts) {
      const center = gridToWorld(
        ghost.tx + ghost.width * 0.5,
        ghost.ty + ghost.height * 0.5,
        ISO_CONFIG
      );
      if (
        center.wx < minWx - 140 ||
        center.wx > maxWx + 140 ||
        center.wy < minWy - 140 ||
        center.wy > maxWy + 140
      ) {
        continue;
      }
      const baseDepth = ghost.walkable
        ? ghost.tx + ghost.ty - 100
        : ghost.tx + ghost.ty + ghost.width + ghost.height - 1;
      visible.push({
        depth: baseDepth,
        kind: 'ghost',
        ghost,
      });
    }

    visible.sort((a, b) => a.depth - b.depth);

    for (const item of visible) {
      if (item.kind === 'resource' && item.resource) {
        this.drawResourceNode(item.resource);
      } else if (item.kind === 'building' && item.building) {
        this.drawBuilding(item.building, item.building.id === selectedBuildingId);
      } else if (item.kind === 'ghost' && item.ghost) {
        this.drawGhostBuilding(item.ghost);
      }
    }

    if (selectedBuilding) {
      this.drawBuildingSelectionOutline(selectedBuilding);
      if (selectedBuilding.rallyPoint) {
        this.drawRallyPoint(selectedBuilding);
      }
    }

    if (selectedResource) {
      this.drawResourceSelectionOutline(selectedResource);
    }

    if (placementPreview) {
      this.drawPlacementPreview(placementPreview);
    }
  }

  destroy(): void {
    this.graphics.destroy();
    this.overlayGraphics.destroy();
  }

  private drawResourceNode(node: ResourceNode): void {
    const center = tileCenterToWorld(node.tx, node.ty, ISO_CONFIG);
    const ratio = Math.max(0.35, node.remaining / node.initialAmount);
    const scale = 0.72 + ratio * 0.28;
    const g = this.graphics;

    if (node.type === 'wood') {
      g.fillStyle(0x000000, 0.22);
      g.fillEllipse(center.wx, center.wy + 2, 22 * scale, 10 * scale);

      g.fillStyle(0x5c3f29, 1);
      g.fillRect(center.wx - 2.5 * scale, center.wy - 6 * scale, 5 * scale, 9 * scale);

      g.fillStyle(0x234525, 1);
      g.beginPath();
      g.moveTo(center.wx, center.wy - 26 * scale);
      g.lineTo(center.wx + 13 * scale, center.wy - 4 * scale);
      g.lineTo(center.wx - 13 * scale, center.wy - 4 * scale);
      g.closePath();
      g.fillPath();

      g.fillStyle(0x315e32, 1);
      g.beginPath();
      g.moveTo(center.wx, center.wy - 26 * scale);
      g.lineTo(center.wx + 9 * scale, center.wy - 9 * scale);
      g.lineTo(center.wx - 11 * scale, center.wy - 7 * scale);
      g.closePath();
      g.fillPath();
      return;
    }

    if (node.type === 'food') {
      if (node.sourceKind === 'fish') {
        // Rippling water rings + jumping silver-cyan fish silhouettes on shore water tile
        g.lineStyle(1.4, 0xa9e4f5, 0.72);
        g.strokeEllipse(center.wx, center.wy + 1, 28 * scale, 13 * scale);
        g.lineStyle(1.1, 0xd6f5ff, 0.55);
        g.strokeEllipse(center.wx - 4, center.wy - 1, 14 * scale, 6.5 * scale);

        // Two fish bodies + tails
        g.fillStyle(0x74b9ff, 0.96);
        g.fillEllipse(center.wx - 5 * scale, center.wy - 2 * scale, 11 * scale, 5 * scale);
        g.fillTriangle(
          center.wx - 10 * scale,
          center.wy - 2 * scale,
          center.wx - 14 * scale,
          center.wy - 5 * scale,
          center.wx - 14 * scale,
          center.wy + 1 * scale
        );

        g.fillStyle(0xdfe6e9, 0.96);
        g.fillEllipse(center.wx + 6 * scale, center.wy + 2 * scale, 10 * scale, 4.5 * scale);
        g.fillTriangle(
          center.wx + 11 * scale,
          center.wy + 2 * scale,
          center.wx + 15 * scale,
          center.wy - 1 * scale,
          center.wx + 15 * scale,
          center.wy + 5 * scale
        );
        return;
      }

      if (
        node.sourceKind === 'carcass_chicken' ||
        node.sourceKind === 'carcass_duck' ||
        node.sourceKind === 'carcass_lion'
      ) {
        const isLion = node.sourceKind === 'carcass_lion';
        const s = isLion ? scale * 1.15 : scale * 0.92;
        g.fillStyle(0x000000, 0.22);
        g.fillEllipse(center.wx, center.wy + 2, 20 * s, 9 * s);

        // Meat slab + bone tip
        g.fillStyle(0xc0392b, 1);
        g.fillEllipse(center.wx - 1 * s, center.wy - 1 * s, 14 * s, 8 * s);
        g.fillStyle(0xe67e73, 1);
        g.fillEllipse(center.wx - 2 * s, center.wy - 2 * s, 7 * s, 4 * s);
        g.fillStyle(0xf5f6fa, 1);
        g.fillRect(center.wx + 4 * s, center.wy - 2 * s, 6 * s, 2.5 * s);
        g.fillCircle(center.wx + 10 * s, center.wy - 2 * s, 2 * s);
        g.fillCircle(center.wx + 10 * s, center.wy + 0.5 * s, 2 * s);
        return;
      }

      // Berry bush
      g.fillStyle(0x000000, 0.2);
      g.fillEllipse(center.wx, center.wy + 3, 28 * scale, 14 * scale);

      g.fillStyle(0x2d6a36, 1);
      g.fillCircle(center.wx - 7 * scale, center.wy - 2 * scale, 8 * scale);
      g.fillCircle(center.wx + 7 * scale, center.wy - 2 * scale, 8 * scale);
      g.fillCircle(center.wx, center.wy - 7 * scale, 9 * scale);

      g.fillStyle(0x3d8b47, 1);
      g.fillCircle(center.wx - 2 * scale, center.wy - 9 * scale, 6 * scale);

      g.fillStyle(0xe74c3c, 1);
      g.fillCircle(center.wx - 7 * scale, center.wy - 4 * scale, 2.3);
      g.fillCircle(center.wx + 6 * scale, center.wy - 5 * scale, 2.3);
      g.fillCircle(center.wx + 1 * scale, center.wy - 10 * scale, 2.3);
      g.fillCircle(center.wx - 1 * scale, center.wy - 2 * scale, 2.1);
      g.fillCircle(center.wx + 9 * scale, center.wy, 2.0);
      return;
    }

    if (node.type === 'gold') {
      g.fillStyle(0x000000, 0.25);
      g.fillEllipse(center.wx, center.wy + 3, 34 * scale, 16 * scale);

      g.fillStyle(0xb7860b, 1);
      g.beginPath();
      g.moveTo(center.wx - 15 * scale, center.wy + 2);
      g.lineTo(center.wx - 6 * scale, center.wy - 12 * scale);
      g.lineTo(center.wx + 7 * scale, center.wy - 10 * scale);
      g.lineTo(center.wx + 15 * scale, center.wy + 2);
      g.lineTo(center.wx, center.wy + 8 * scale);
      g.closePath();
      g.fillPath();

      g.fillStyle(0xf1c40f, 1);
      g.beginPath();
      g.moveTo(center.wx - 10 * scale, center.wy);
      g.lineTo(center.wx - 4 * scale, center.wy - 13 * scale);
      g.lineTo(center.wx + 5 * scale, center.wy - 8 * scale);
      g.lineTo(center.wx + 2 * scale, center.wy + 4 * scale);
      g.closePath();
      g.fillPath();

      g.fillStyle(0xfff3b0, 0.9);
      g.fillCircle(center.wx - 3 * scale, center.wy - 9 * scale, 2.2);
      g.fillCircle(center.wx + 6 * scale, center.wy - 4 * scale, 1.8);
      return;
    }

    // Stone mine
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(center.wx, center.wy + 3, 34 * scale, 16 * scale);

    g.fillStyle(0x7f8c8d, 1);
    g.beginPath();
    g.moveTo(center.wx - 15 * scale, center.wy + 2);
    g.lineTo(center.wx - 9 * scale, center.wy - 10 * scale);
    g.lineTo(center.wx + 8 * scale, center.wy - 11 * scale);
    g.lineTo(center.wx + 15 * scale, center.wy + 2);
    g.lineTo(center.wx, center.wy + 8 * scale);
    g.closePath();
    g.fillPath();

    g.fillStyle(0xbdc3c7, 1);
    g.beginPath();
    g.moveTo(center.wx - 10 * scale, center.wy - 1);
    g.lineTo(center.wx - 4 * scale, center.wy - 12 * scale);
    g.lineTo(center.wx + 6 * scale, center.wy - 8 * scale);
    g.lineTo(center.wx + 1 * scale, center.wy + 3 * scale);
    g.closePath();
    g.fillPath();

    g.lineStyle(1, 0xecf0f1, 0.7);
    g.strokePath();
  }

  private drawBuilding(building: Building, isSelected: boolean): void {
    const g = this.graphics;
    const palette = this.resolvePalette(building.playerId);
    const alpha = building.isComplete ? 1 : 0.65;
    const heightScale = building.isComplete ? 1 : 0.22 + 0.78 * building.buildProgress;

    const top = gridToWorld(building.tx, building.ty, ISO_CONFIG);
    const right = gridToWorld(building.tx + building.width, building.ty, ISO_CONFIG);
    const bottom = gridToWorld(
      building.tx + building.width,
      building.ty + building.height,
      ISO_CONFIG
    );
    const left = gridToWorld(building.tx, building.ty + building.height, ISO_CONFIG);

    // Special flat walkable Farm rendering
    if (building.type === 'farm') {
      g.fillStyle(building.isComplete ? 0x7c5c32 : 0x6b5335, alpha);
      g.beginPath();
      g.moveTo(top.wx, top.wy);
      g.lineTo(right.wx, right.wy);
      g.lineTo(bottom.wx, bottom.wy);
      g.lineTo(left.wx, left.wy);
      g.closePath();
      g.fillPath();
      g.lineStyle(1.4, 0x4e371b, 0.9);
      g.strokePath();

      // Crop furrows
      const furrowColor = building.isComplete ? 0xd4ac0d : 0x9b7e4c;
      g.lineStyle(2, furrowColor, building.isComplete ? 0.85 : 0.5);
      for (let i = 1; i <= 4; i += 1) {
        const f = i / 5;
        const p1 = gridToWorld(building.tx + 0.15, building.ty + building.height * f, ISO_CONFIG);
        const p2 = gridToWorld(
          building.tx + building.width - 0.15,
          building.ty + building.height * f,
          ISO_CONFIG
        );
        g.lineBetween(p1.wx, p1.wy, p2.wx, p2.wy);
      }
      this.drawBuildingBars(building, isSelected, 12);
      return;
    }

    // Foundation pad (dirt while constructing, stone when complete)
    g.fillStyle(building.isComplete ? 0x6d695e : 0x7a6548, 1);
    g.beginPath();
    g.moveTo(top.wx, top.wy);
    g.lineTo(right.wx, right.wy);
    g.lineTo(bottom.wx, bottom.wy);
    g.lineTo(left.wx, left.wy);
    g.closePath();
    g.fillPath();
    g.lineStyle(1.6, building.isComplete ? 0x3b3831 : 0x4a3922, 0.9);
    g.strokePath();

    // Geometry config per building type
    let inset = 0.25;
    let baseWallH = 24;
    let roofPeakOffset = 14;
    let wallLeftColor = 0xb9aa90;
    let wallRightColor = 0x9a8b72;
    let roofPrimary = palette.primary;
    let roofSecondary = palette.secondary;

    switch (building.type) {
      case 'town_center':
        inset = 0.35;
        baseWallH = 34;
        roofPeakOffset = 22;
        break;
      case 'house':
        inset = 0.24;
        baseWallH = 19;
        roofPeakOffset = 15;
        wallLeftColor = 0xd2b48c;
        wallRightColor = 0xb0926a;
        break;
      case 'storage':
        inset = 0.2;
        baseWallH = 18;
        roofPeakOffset = 10;
        wallLeftColor = 0xa17a54;
        wallRightColor = 0x826040;
        roofPrimary = 0x8d6e63;
        roofSecondary = palette.primary;
        break;
      case 'barracks':
        inset = 0.28;
        baseWallH = 26;
        roofPeakOffset = 14;
        wallLeftColor = 0x95999c;
        wallRightColor = 0x74787b;
        break;
      case 'archery_range':
        inset = 0.3;
        baseWallH = 22;
        roofPeakOffset = 12;
        wallLeftColor = 0xb89668;
        wallRightColor = 0x96764c;
        break;
      case 'stable':
        inset = 0.28;
        baseWallH = 21;
        roofPeakOffset = 14;
        wallLeftColor = 0x9c6e44;
        wallRightColor = 0x7d5431;
        break;
      case 'tower':
        inset = 0.16;
        baseWallH = 44;
        roofPeakOffset = 8;
        wallLeftColor = 0x9ea5ab;
        wallRightColor = 0x7a8288;
        break;
    }

    const wallH = baseWallH * heightScale;
    const peakH = roofPeakOffset * heightScale;

    const kTop = gridToWorld(building.tx + inset, building.ty + inset, ISO_CONFIG);
    const kRight = gridToWorld(
      building.tx + building.width - inset,
      building.ty + inset,
      ISO_CONFIG
    );
    const kBottom = gridToWorld(
      building.tx + building.width - inset,
      building.ty + building.height - inset,
      ISO_CONFIG
    );
    const kLeft = gridToWorld(
      building.tx + inset,
      building.ty + building.height - inset,
      ISO_CONFIG
    );

    // Left shaded wall
    g.fillStyle(wallLeftColor, alpha);
    g.beginPath();
    g.moveTo(kLeft.wx, kLeft.wy);
    g.lineTo(kBottom.wx, kBottom.wy);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.closePath();
    g.fillPath();

    // Right darker wall
    g.fillStyle(wallRightColor, alpha);
    g.beginPath();
    g.moveTo(kRight.wx, kRight.wy);
    g.lineTo(kBottom.wx, kBottom.wy);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.closePath();
    g.fillPath();

    // Doorway
    const doorX = (kLeft.wx + kBottom.wx) * 0.5;
    const doorY = (kLeft.wy + kBottom.wy) * 0.5;
    if (building.isComplete && building.type !== 'tower') {
      const doorW = building.width >= 3 ? 13 : 9;
      const doorH = building.width >= 3 ? 14 : 10;
      g.fillStyle(0x3e2723, 1);
      g.fillRoundedRect(doorX - doorW * 0.5, doorY - doorH, doorW, doorH, 2.5);
    }

    // Roof
    const roofPeakX = (kTop.wx + kBottom.wx) * 0.5;
    const roofPeakY = (kTop.wy + kBottom.wy) * 0.5 - wallH - peakH;

    g.fillStyle(roofPrimary, alpha);
    g.beginPath();
    g.moveTo(kTop.wx, kTop.wy - wallH);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.closePath();
    g.fillPath();

    g.fillStyle(roofSecondary, alpha * 0.85);
    g.beginPath();
    g.moveTo(kTop.wx, kTop.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(roofPeakX, roofPeakY);
    g.closePath();
    g.fillPath();

    g.lineStyle(1.4, palette.outline, alpha);
    g.beginPath();
    g.moveTo(kTop.wx, kTop.wy - wallH);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.closePath();
    g.strokePath();

    // Distinctive details when complete
    if (building.isComplete) {
      if (building.type === 'town_center' || building.type === 'tower') {
        g.lineStyle(1.8, 0xf7dc6f, 1);
        g.lineBetween(roofPeakX, roofPeakY, roofPeakX, roofPeakY - 14);
        g.fillStyle(palette.primary, 1);
        g.fillTriangle(
          roofPeakX,
          roofPeakY - 14,
          roofPeakX + 12,
          roofPeakY - 10,
          roofPeakX,
          roofPeakY - 6
        );
      } else if (building.type === 'barracks') {
        // Shield emblem & banner on roof peak
        g.fillStyle(0xf7dc6f, 1);
        g.fillCircle(roofPeakX, roofPeakY + 4, 5);
        g.fillStyle(palette.primary, 1);
        g.fillCircle(roofPeakX, roofPeakY + 4, 3);
      } else if (building.type === 'storage') {
        // Stacked timber logs in front courtyard
        const crateX = (kRight.wx + kBottom.wx) * 0.5 + 4;
        const crateY = (kRight.wy + kBottom.wy) * 0.5 - 2;
        g.fillStyle(0x6d4c41, 1);
        g.fillRect(crateX - 6, crateY - 5, 10, 6);
        g.fillStyle(0xd4ac0d, 1);
        g.fillRect(crateX - 4, crateY - 8, 6, 4);
      } else if (building.type === 'archery_range') {
        // Bullseye target in courtyard
        const tx = (kRight.wx + kBottom.wx) * 0.5 + 3;
        const ty = (kRight.wy + kBottom.wy) * 0.5 - 6;
        g.fillStyle(0xffffff, 1);
        g.fillCircle(tx, ty, 5);
        g.fillStyle(0xe74c3c, 1);
        g.fillCircle(tx, ty, 2.5);
      }
    } else {
      // Wooden construction scaffolding posts at footprint corners
      const scaffoldH = 18;
      g.lineStyle(2, 0xc8a165, 0.95);
      g.lineBetween(kLeft.wx, kLeft.wy, kLeft.wx, kLeft.wy - scaffoldH);
      g.lineBetween(kRight.wx, kRight.wy, kRight.wx, kRight.wy - scaffoldH);
      g.lineBetween(kBottom.wx, kBottom.wy, kBottom.wx, kBottom.wy - scaffoldH);
      g.lineBetween(kLeft.wx, kLeft.wy - scaffoldH * 0.6, kBottom.wx, kBottom.wy - scaffoldH * 0.6);
      g.lineBetween(
        kRight.wx,
        kRight.wy - scaffoldH * 0.6,
        kBottom.wx,
        kBottom.wy - scaffoldH * 0.6
      );
    }

    this.drawBuildingBars(building, isSelected, wallH + peakH + 16);
  }

  /** Renders a last-seen enemy building silhouette in Explored fog without live HP or progress bars. */
  private drawGhostBuilding(ghost: FogBuildingGhost): void {
    const g = this.graphics;
    const palette = this.resolvePalette(ghost.playerId);
    const alpha = FOG_VISUAL_CONFIG.ghostBuildingAlpha;

    const top = gridToWorld(ghost.tx, ghost.ty, ISO_CONFIG);
    const right = gridToWorld(ghost.tx + ghost.width, ghost.ty, ISO_CONFIG);
    const bottom = gridToWorld(ghost.tx + ghost.width, ghost.ty + ghost.height, ISO_CONFIG);
    const left = gridToWorld(ghost.tx, ghost.ty + ghost.height, ISO_CONFIG);

    // Base footprint
    g.fillStyle(0x4b5563, alpha * 0.85);
    g.beginPath();
    g.moveTo(top.wx, top.wy);
    g.lineTo(right.wx, right.wy);
    g.lineTo(bottom.wx, bottom.wy);
    g.lineTo(left.wx, left.wy);
    g.closePath();
    g.fillPath();

    if (ghost.type === 'farm') {
      g.lineStyle(1, 0x9ca3af, alpha);
      g.strokePath();
      return;
    }

    const inset = ghost.width >= 3 ? 0.14 : 0.16;
    const kTop = gridToWorld(ghost.tx + inset, ghost.ty + inset, ISO_CONFIG);
    const kRight = gridToWorld(ghost.tx + ghost.width - inset, ghost.ty + inset, ISO_CONFIG);
    const kBottom = gridToWorld(
      ghost.tx + ghost.width - inset,
      ghost.ty + ghost.height - inset,
      ISO_CONFIG
    );
    const kLeft = gridToWorld(ghost.tx + inset, ghost.ty + ghost.height - inset, ISO_CONFIG);

    const baseWallH = ghost.type === 'tower' ? 38 : ghost.type === 'town_center' ? 28 : 20;
    const wallH = ghost.isComplete ? baseWallH : baseWallH * (0.25 + 0.75 * ghost.buildProgress);
    const peakH = ghost.type === 'town_center' ? 16 : ghost.type === 'tower' ? 10 : 12;

    // Left wall
    g.fillStyle(0x6b7280, alpha);
    g.beginPath();
    g.moveTo(kLeft.wx, kLeft.wy);
    g.lineTo(kBottom.wx, kBottom.wy);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.closePath();
    g.fillPath();

    // Right wall
    g.fillStyle(0x4b5563, alpha);
    g.beginPath();
    g.moveTo(kBottom.wx, kBottom.wy);
    g.lineTo(kRight.wx, kRight.wy);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.closePath();
    g.fillPath();

    // Roof in muted faction color
    const roofPeakX = (kTop.wx + kBottom.wx) * 0.5;
    const roofPeakY = (kTop.wy + kBottom.wy) * 0.5 - wallH - peakH;

    g.fillStyle(palette.primary, alpha);
    g.beginPath();
    g.moveTo(kLeft.wx, kLeft.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(roofPeakX, roofPeakY);
    g.closePath();
    g.fillPath();

    g.fillStyle(palette.outline, alpha);
    g.beginPath();
    g.moveTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.lineTo(roofPeakX, roofPeakY);
    g.closePath();
    g.fillPath();
  }

  private drawBuildingBars(building: Building, isSelected: boolean, topOffsetPx: number): void {
    const og = this.overlayGraphics;
    const center = gridToWorld(
      building.tx + building.width * 0.5,
      building.ty + building.height * 0.5,
      ISO_CONFIG
    );
    const barW = building.width >= 3 ? 46 : 34;
    const barH = 5;
    const x = center.wx - barW * 0.5;
    let y = center.wy - topOffsetPx;

    // 1. Construction progress bar
    if (!building.isComplete) {
      og.fillStyle(0x111827, 0.85);
      og.fillRect(x - 1, y - 1, barW + 2, barH + 2);
      og.fillStyle(0xf1c40f, 1);
      og.fillRect(x, y, barW * Math.max(0.03, building.buildProgress), barH);
      return;
    }

    // 2. HP bar (shown when damaged or selected)
    const hpRatio = Math.max(0, Math.min(1, building.hp / building.maxHp));
    if (isSelected || hpRatio < 0.999) {
      const hpColor = hpRatio > 0.5 ? 0x2ecc71 : hpRatio > 0.25 ? 0xf39c12 : 0xe74c3c;
      og.fillStyle(0x111827, 0.85);
      og.fillRect(x - 1, y - 1, barW + 2, barH + 2);
      og.fillStyle(hpColor, 1);
      og.fillRect(x, y, barW * hpRatio, barH);
      y += barH + 3;
    }

    // 3. Age 2 research progress bar (only shown for player 0 to keep AI's Age 2 secret)
    if (building.ageResearchActive && building.playerId === 0) {
      og.fillStyle(0x111827, 0.85);
      og.fillRect(x - 1, y - 1, barW + 2, barH + 2);
      og.fillStyle(0xf7dc6f, 1);
      og.fillRect(x, y, barW * Math.max(0.03, building.ageResearchProgress), barH);
      return;
    }

    // 4. Training progress bar (when actively training)
    if (building.trainQueue.length > 0 && building.playerId === 0) {
      const trainColor = building.pausedByPopCap ? 0xff7675 : 0x55efc4;
      og.fillStyle(0x111827, 0.85);
      og.fillRect(x - 1, y - 1, barW + 2, barH + 2);
      og.fillStyle(trainColor, 1);
      og.fillRect(x, y, barW * Math.max(0.03, building.trainProgress), barH);
    }
  }

  private drawBuildingSelectionOutline(building: Building): void {
    const og = this.overlayGraphics;
    const top = gridToWorld(building.tx, building.ty, ISO_CONFIG);
    const right = gridToWorld(building.tx + building.width, building.ty, ISO_CONFIG);
    const bottom = gridToWorld(
      building.tx + building.width,
      building.ty + building.height,
      ISO_CONFIG
    );
    const left = gridToWorld(building.tx, building.ty + building.height, ISO_CONFIG);

    const isAllied = this.isAlly ? this.isAlly(building.playerId) : building.playerId === 0;
    const outlineColor =
      building.playerId === 0 ? 0x55efc4 : isAllied ? 0x2dd4bf : 0xff6b6b;
    og.lineStyle(2.4, outlineColor, 0.95);
    og.beginPath();
    og.moveTo(top.wx, top.wy);
    og.lineTo(right.wx, right.wy);
    og.lineTo(bottom.wx, bottom.wy);
    og.lineTo(left.wx, left.wy);
    og.closePath();
    og.strokePath();
  }

  private drawResourceSelectionOutline(node: ResourceNode): void {
    const og = this.overlayGraphics;
    const [top, right, bottom, left] = getTileDiamondVertices(node.tx, node.ty, ISO_CONFIG);

    og.fillStyle(0xf4d03f, 0.16);
    og.beginPath();
    og.moveTo(top.wx, top.wy);
    og.lineTo(right.wx, right.wy);
    og.lineTo(bottom.wx, bottom.wy);
    og.lineTo(left.wx, left.wy);
    og.closePath();
    og.fillPath();

    og.lineStyle(2.4, 0xf7dc6f, 0.98);
    og.strokePath();
  }

  private drawRallyPoint(building: Building): void {
    if (!building.rallyPoint) return;
    const og = this.overlayGraphics;
    const start = gridToWorld(
      building.tx + building.width * 0.5,
      building.ty + building.height * 0.5,
      ISO_CONFIG
    );
    const end = gridToWorld(
      building.rallyPoint.target.x,
      building.rallyPoint.target.y,
      ISO_CONFIG
    );

    // Dashed line from building center to rally point
    const dx = end.wx - start.wx;
    const dy = end.wy - start.wy;
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      const dash = 8;
      const gap = 6;
      const steps = Math.floor(dist / (dash + gap));
      og.lineStyle(1.6, 0x55efc4, 0.85);
      for (let i = 0; i <= steps; i += 1) {
        const t0 = (i * (dash + gap)) / dist;
        const t1 = Math.min(1, (i * (dash + gap) + dash) / dist);
        if (t0 >= 1) break;
        og.lineBetween(
          start.wx + dx * t0,
          start.wy + dy * t0,
          start.wx + dx * t1,
          start.wy + dy * t1
        );
      }
    }

    // Rally flag marker
    og.fillStyle(0x55efc4, 0.35);
    og.fillEllipse(end.wx, end.wy, 16, 8);
    og.lineStyle(2, 0xf7dc6f, 1);
    og.lineBetween(end.wx, end.wy, end.wx, end.wy - 20);
    og.fillStyle(0x55efc4, 1);
    og.fillTriangle(end.wx, end.wy - 20, end.wx + 12, end.wy - 15, end.wx, end.wy - 10);
  }

  private drawPlacementPreview(preview: PlacementPreviewState): void {
    const og = this.overlayGraphics;
    const stats = BUILDING_STATS[preview.buildingType];
    const fillColor = preview.valid ? 0x2ecc71 : 0xe74c3c;
    const strokeColor = preview.valid ? 0x55efc4 : 0xff7675;

    for (let dy = 0; dy < stats.height; dy += 1) {
      for (let dx = 0; dx < stats.width; dx += 1) {
        const [t, r, b, l] = getTileDiamondVertices(
          preview.originTile.tx + dx,
          preview.originTile.ty + dy,
          ISO_CONFIG
        );
        og.fillStyle(fillColor, 0.32);
        og.beginPath();
        og.moveTo(t.wx, t.wy);
        og.lineTo(r.wx, r.wy);
        og.lineTo(b.wx, b.wy);
        og.lineTo(l.wx, l.wy);
        og.closePath();
        og.fillPath();

        og.lineStyle(1.4, strokeColor, 0.85);
        og.strokePath();
      }
    }

    // Crisp outer footprint border
    const top = gridToWorld(preview.originTile.tx, preview.originTile.ty, ISO_CONFIG);
    const right = gridToWorld(
      preview.originTile.tx + stats.width,
      preview.originTile.ty,
      ISO_CONFIG
    );
    const bottom = gridToWorld(
      preview.originTile.tx + stats.width,
      preview.originTile.ty + stats.height,
      ISO_CONFIG
    );
    const left = gridToWorld(
      preview.originTile.tx,
      preview.originTile.ty + stats.height,
      ISO_CONFIG
    );
    og.lineStyle(2.5, strokeColor, 1);
    og.beginPath();
    og.moveTo(top.wx, top.wy);
    og.lineTo(right.wx, right.wy);
    og.lineTo(bottom.wx, bottom.wy);
    og.lineTo(left.wx, left.wy);
    og.closePath();
    og.strokePath();
  }
}

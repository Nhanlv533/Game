import Phaser from 'phaser';
import type { Building, ResourceNode } from '../core';
import { ISO_CONFIG } from '../data/config';
import { PLAYER_COLORS } from '../data/units';
import { gridToWorld, screenToWorld, tileCenterToWorld, type CameraView } from './iso';

interface DrawableEntity {
  readonly depth: number;
  readonly kind: 'building' | 'resource';
  readonly building?: Building;
  readonly resource?: ResourceNode;
}

export class WorldEntityRenderer {
  private readonly graphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, depth: number = 15) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(depth);
  }

  render(
    buildings: readonly Building[],
    resources: readonly ResourceNode[],
    camera: CameraView
  ): void {
    this.graphics.clear();

    // Compute visible world bounds with generous margin for tall trees and 3x3 Town Centers
    const topLeft = screenToWorld(-120, -120, camera);
    const bottomRight = screenToWorld(camera.viewportWidth + 120, camera.viewportHeight + 120, camera);
    const minWx = topLeft.wx;
    const maxWx = bottomRight.wx;
    const minWy = topLeft.wy;
    const maxWy = bottomRight.wy;

    const visible: DrawableEntity[] = [];

    for (const node of resources) {
      if (node.remaining <= 0) continue;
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
      const center = gridToWorld(
        building.tx + building.width * 0.5,
        building.ty + building.height * 0.5,
        ISO_CONFIG
      );
      if (
        center.wx < minWx - 120 ||
        center.wx > maxWx + 120 ||
        center.wy < minWy - 120 ||
        center.wy > maxWy + 120
      ) {
        continue;
      }
      visible.push({
        depth: building.tx + building.ty + building.width + building.height - 1,
        kind: 'building',
        building,
      });
    }

    visible.sort((a, b) => a.depth - b.depth);

    for (const item of visible) {
      if (item.kind === 'resource' && item.resource) {
        this.drawResourceNode(item.resource);
      } else if (item.kind === 'building' && item.building) {
        this.drawBuilding(item.building);
      }
    }
  }

  destroy(): void {
    this.graphics.destroy();
  }

  private drawResourceNode(node: ResourceNode): void {
    const center = tileCenterToWorld(node.tx, node.ty, ISO_CONFIG);
    const ratio = Math.max(0.35, node.remaining / node.initialAmount);
    const scale = 0.72 + ratio * 0.28;
    const g = this.graphics;

    if (node.type === 'wood') {
      // Pine tree on grass tile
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
      // Berry bush with vivid red berries
      g.fillStyle(0x000000, 0.2);
      g.fillEllipse(center.wx, center.wy + 3, 28 * scale, 14 * scale);

      g.fillStyle(0x2d6a36, 1);
      g.fillCircle(center.wx - 7 * scale, center.wy - 2 * scale, 8 * scale);
      g.fillCircle(center.wx + 7 * scale, center.wy - 2 * scale, 8 * scale);
      g.fillCircle(center.wx, center.wy - 7 * scale, 9 * scale);

      g.fillStyle(0x3d8b47, 1);
      g.fillCircle(center.wx - 2 * scale, center.wy - 9 * scale, 6 * scale);

      // Red berry clusters
      g.fillStyle(0xe74c3c, 1);
      g.fillCircle(center.wx - 7 * scale, center.wy - 4 * scale, 2.3);
      g.fillCircle(center.wx + 6 * scale, center.wy - 5 * scale, 2.3);
      g.fillCircle(center.wx + 1 * scale, center.wy - 10 * scale, 2.3);
      g.fillCircle(center.wx - 1 * scale, center.wy - 2 * scale, 2.1);
      g.fillCircle(center.wx + 9 * scale, center.wy, 2.0);
      return;
    }

    if (node.type === 'gold') {
      // Faceted gleaming gold ore pile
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

    // Stone mine: rugged pale-grey limestone boulders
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

  private drawBuilding(building: Building): void {
    const g = this.graphics;
    const palette = PLAYER_COLORS[building.playerId];

    // Outer 3x3 isometric footprint vertices
    const top = gridToWorld(building.tx, building.ty, ISO_CONFIG);
    const right = gridToWorld(building.tx + building.width, building.ty, ISO_CONFIG);
    const bottom = gridToWorld(
      building.tx + building.width,
      building.ty + building.height,
      ISO_CONFIG
    );
    const left = gridToWorld(building.tx, building.ty + building.height, ISO_CONFIG);

    // Paved stone courtyard foundation
    g.fillStyle(0x6d695e, 1);
    g.beginPath();
    g.moveTo(top.wx, top.wy);
    g.lineTo(right.wx, right.wy);
    g.lineTo(bottom.wx, bottom.wy);
    g.lineTo(left.wx, left.wy);
    g.closePath();
    g.fillPath();
    g.lineStyle(1.8, 0x3b3831, 0.9);
    g.strokePath();

    // Main central keep inset slightly inside the 3x3 base
    const inset = 0.35;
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
    const wallH = 34;

    // Left shaded keep wall
    g.fillStyle(0xb9aa90, 1);
    g.beginPath();
    g.moveTo(kLeft.wx, kLeft.wy);
    g.lineTo(kBottom.wx, kBottom.wy);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.closePath();
    g.fillPath();

    // Right darker keep wall
    g.fillStyle(0x9a8b72, 1);
    g.beginPath();
    g.moveTo(kRight.wx, kRight.wy);
    g.lineTo(kBottom.wx, kBottom.wy);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.closePath();
    g.fillPath();

    // Dark timber doorway on left wall
    const doorX = (kLeft.wx + kBottom.wx) * 0.5;
    const doorY = (kLeft.wy + kBottom.wy) * 0.5;
    g.fillStyle(0x3e2723, 1);
    g.fillRoundedRect(doorX - 7, doorY - 16, 14, 15, 3);

    // Team-colored pitched roof
    const roofPeakX = (kTop.wx + kBottom.wx) * 0.5;
    const roofPeakY = (kTop.wy + kBottom.wy) * 0.5 - wallH - 22;

    g.fillStyle(palette.primary, 1);
    g.beginPath();
    g.moveTo(kTop.wx, kTop.wy - wallH);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.closePath();
    g.fillPath();

    g.fillStyle(palette.secondary, 0.85);
    g.beginPath();
    g.moveTo(kTop.wx, kTop.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(roofPeakX, roofPeakY);
    g.closePath();
    g.fillPath();

    g.lineStyle(1.5, palette.outline, 1);
    g.beginPath();
    g.moveTo(kTop.wx, kTop.wy - wallH);
    g.lineTo(kRight.wx, kRight.wy - wallH);
    g.lineTo(kBottom.wx, kBottom.wy - wallH);
    g.lineTo(kLeft.wx, kLeft.wy - wallH);
    g.closePath();
    g.strokePath();

    // Roof banner flag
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
  }
}

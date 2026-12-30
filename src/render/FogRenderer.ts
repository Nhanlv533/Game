import Phaser from 'phaser';
import { FOG_EXPLORED, FOG_UNEXPLORED } from '../core';
import { ISO_CONFIG } from '../data/config';
import { FOG_VISUAL_CONFIG } from '../data/vision';
import {
  getTileDiamondVertices,
  screenToWorld,
  worldToGrid,
  type CameraView,
} from './iso';

/**
 * High-performance isometric Fog of War renderer with tight viewport culling.
 * Draws only Unexplored (opaque shroud) and Explored (dimmed overlay) tiles currently in view.
 */
export class FogRenderer {
  private readonly graphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, depth: number = 22) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(depth);
  }

  render(
    fogGrid: Uint8Array,
    mapWidth: number,
    mapHeight: number,
    camera: CameraView,
    isFullyRevealed: boolean
  ): void {
    const g = this.graphics;
    g.clear();
    if (isFullyRevealed) {
      return;
    }

    // Compute visible grid bounding box from all 4 screen corners
    const padPx = 96;
    const corners = [
      screenToWorld(-padPx, -padPx, camera),
      screenToWorld(camera.viewportWidth + padPx, -padPx, camera),
      screenToWorld(camera.viewportWidth + padPx, camera.viewportHeight + padPx, camera),
      screenToWorld(-padPx, camera.viewportHeight + padPx, camera),
    ];

    let minTx = mapWidth;
    let maxTx = -1;
    let minTy = mapHeight;
    let maxTy = -1;
    for (const c of corners) {
      const grid = worldToGrid(c.wx, c.wy, ISO_CONFIG);
      if (grid.x < minTx) minTx = Math.floor(grid.x);
      if (grid.x > maxTx) maxTx = Math.ceil(grid.x);
      if (grid.y < minTy) minTy = Math.floor(grid.y);
      if (grid.y > maxTy) maxTy = Math.ceil(grid.y);
    }

    const startTx = Math.max(0, minTx - 2);
    const endTx = Math.min(mapWidth - 1, maxTx + 2);
    const startTy = Math.max(0, minTy - 2);
    const endTy = Math.min(mapHeight - 1, maxTy + 2);

    if (startTx > endTx || startTy > endTy) {
      return;
    }

    // Slight vertex expansion (0.75px) prevents sub-pixel seam lines between shaded diamonds
    const epsX = 0.75;
    const epsY = 0.4;

    for (let ty = startTy; ty <= endTy; ty += 1) {
      const rowOffset = ty * mapWidth;
      for (let tx = startTx; tx <= endTx; tx += 1) {
        const state = fogGrid[rowOffset + tx];
        if (state !== FOG_UNEXPLORED && state !== FOG_EXPLORED) {
          continue;
        }

        const [top, right, bottom, left] = getTileDiamondVertices(tx, ty, ISO_CONFIG);
        if (state === FOG_UNEXPLORED) {
          g.fillStyle(FOG_VISUAL_CONFIG.unexploredColor, FOG_VISUAL_CONFIG.unexploredAlpha);
        } else {
          g.fillStyle(FOG_VISUAL_CONFIG.exploredColor, FOG_VISUAL_CONFIG.exploredAlpha);
        }

        g.beginPath();
        g.moveTo(top.wx, top.wy - epsY);
        g.lineTo(right.wx + epsX, right.wy);
        g.lineTo(bottom.wx, bottom.wy + epsY);
        g.lineTo(left.wx - epsX, left.wy);
        g.closePath();
        g.fillPath();
      }
    }
  }

  destroy(): void {
    this.graphics.destroy();
  }
}

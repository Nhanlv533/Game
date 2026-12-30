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
 * High-performance isometric Fog of War renderer (Stage 8 optimized).
 * - Skips redundant redraws when neither the fog version nor the visible tile bounds changed.
 * - Batches all Unexplored tiles into one fill pass and all Explored tiles into a second pass.
 */
export class FogRenderer {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private lastFogVersion = -1;
  private lastStartTx = -1;
  private lastEndTx = -1;
  private lastStartTy = -1;
  private lastEndTy = -1;
  private lastFullyRevealed = false;
  private lastMapKey = '';

  constructor(scene: Phaser.Scene, depth: number = 22) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(depth);
  }

  render(
    fogGrid: Uint8Array,
    mapWidth: number,
    mapHeight: number,
    camera: CameraView,
    isFullyRevealed: boolean,
    fogVersion: number
  ): void {
    const g = this.graphics;
    if (isFullyRevealed) {
      if (!this.lastFullyRevealed) {
        g.clear();
        this.lastFullyRevealed = true;
        this.lastFogVersion = fogVersion;
      }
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
    const mapKey = `${mapWidth}x${mapHeight}`;

    // Fast path: skip redraw completely if nothing visible changed
    if (
      !this.lastFullyRevealed &&
      this.lastFogVersion === fogVersion &&
      this.lastStartTx === startTx &&
      this.lastEndTx === endTx &&
      this.lastStartTy === startTy &&
      this.lastEndTy === endTy &&
      this.lastMapKey === mapKey
    ) {
      return;
    }

    this.lastFullyRevealed = false;
    this.lastFogVersion = fogVersion;
    this.lastStartTx = startTx;
    this.lastEndTx = endTx;
    this.lastStartTy = startTy;
    this.lastEndTy = endTy;
    this.lastMapKey = mapKey;

    g.clear();
    if (startTx > endTx || startTy > endTy) {
      return;
    }

    const epsX = 0.75;
    const epsY = 0.4;

    // Pass 1: all Unexplored tiles in a single fillStyle batch
    g.fillStyle(FOG_VISUAL_CONFIG.unexploredColor, FOG_VISUAL_CONFIG.unexploredAlpha);
    for (let ty = startTy; ty <= endTy; ty += 1) {
      const rowOffset = ty * mapWidth;
      for (let tx = startTx; tx <= endTx; tx += 1) {
        if (fogGrid[rowOffset + tx] !== FOG_UNEXPLORED) continue;
        const [top, right, bottom, left] = getTileDiamondVertices(tx, ty, ISO_CONFIG);
        g.beginPath();
        g.moveTo(top.wx, top.wy - epsY);
        g.lineTo(right.wx + epsX, right.wy);
        g.lineTo(bottom.wx, bottom.wy + epsY);
        g.lineTo(left.wx - epsX, left.wy);
        g.closePath();
        g.fillPath();
      }
    }

    // Pass 2: all Explored tiles in a single fillStyle batch
    g.fillStyle(FOG_VISUAL_CONFIG.exploredColor, FOG_VISUAL_CONFIG.exploredAlpha);
    for (let ty = startTy; ty <= endTy; ty += 1) {
      const rowOffset = ty * mapWidth;
      for (let tx = startTx; tx <= endTx; tx += 1) {
        if (fogGrid[rowOffset + tx] !== FOG_EXPLORED) continue;
        const [top, right, bottom, left] = getTileDiamondVertices(tx, ty, ISO_CONFIG);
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

import {
  FOG_EXPLORED,
  FOG_UNEXPLORED,
  FOG_VISIBLE,
  type GameWorld,
  type GridPos,
} from '../core';
import { ISO_CONFIG } from '../data/config';
import { PLAYER_COLORS } from '../data/match';
import { MINIMAP_CONFIG } from '../data/vision';
import { screenToWorld, worldToGrid, type CameraView } from '../render/iso';

export interface MinimapCallbacks {
  readonly onFocusGridPos: (pos: GridPos) => void;
  readonly onRightClickGridPos: (pos: GridPos) => void;
}

/**
 * Classic Age of Empires isometric diamond Minimap (bottom-right corner).
 * - Displays 3-state Fog of War, explored resources, ghost & live buildings, visible units,
 *   flashing red combat alert pings, and the live white camera viewport rectangle.
 * - Left click / drag jumps camera; right click orders selected units to move / Attack-Move.
 */
export class Minimap {
  private readonly canvas: HTMLCanvasElement | null;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly callbacks: MinimapCallbacks;
  private mapWidth = 64;
  private mapHeight = 64;
  private dragging = false;
  private lastDrawTimeMs = 0;

  constructor(callbacks: MinimapCallbacks) {
    this.callbacks = callbacks;
    this.canvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
    if (this.canvas) {
      this.canvas.width = MINIMAP_CONFIG.canvasWidth;
      this.canvas.height = MINIMAP_CONFIG.canvasHeight;
      this.ctx = this.canvas.getContext('2d');
      this.bindEvents();
    } else {
      this.ctx = null;
    }
  }

  private bindEvents(): void {
    const canvas = this.canvas;
    if (!canvas) return;

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    canvas.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const grid = this.eventToGrid(e);
      if (!grid) return;

      if (e.button === 0) {
        this.dragging = true;
        canvas.setPointerCapture(e.pointerId);
        this.callbacks.onFocusGridPos(grid);
      } else if (e.button === 2) {
        this.callbacks.onRightClickGridPos(grid);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      e.stopPropagation();
      const grid = this.eventToGrid(e);
      if (grid) {
        this.callbacks.onFocusGridPos(grid);
      }
    });

    const endDrag = (e: PointerEvent): void => {
      if (!this.dragging) return;
      this.dragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  private gridToPixel(gx: number, gy: number): { readonly mx: number; readonly my: number } {
    const w = MINIMAP_CONFIG.canvasWidth;
    const h = MINIMAP_CONFIG.canvasHeight;
    const pad = MINIMAP_CONFIG.paddingPx;
    const usableW = w - pad * 2;
    const usableH = h - pad * 2;
    const u = gx / this.mapWidth;
    const v = gy / this.mapHeight;
    return {
      mx: w * 0.5 + (u - v) * (usableW * 0.5),
      my: pad + (u + v) * (usableH * 0.5),
    };
  }

  private pixelToGrid(mx: number, my: number): GridPos | null {
    const w = MINIMAP_CONFIG.canvasWidth;
    const h = MINIMAP_CONFIG.canvasHeight;
    const pad = MINIMAP_CONFIG.paddingPx;
    const usableW = w - pad * 2;
    const usableH = h - pad * 2;

    const du = (mx - w * 0.5) / (usableW * 0.5); // u - v
    const dv = (my - pad) / (usableH * 0.5); // u + v
    const u = (dv + du) * 0.5;
    const v = (dv - du) * 0.5;

    // Allow tiny click margin right outside diamond border, clamped cleanly inside map
    if (u < -0.15 || u > 1.15 || v < -0.15 || v > 1.15) {
      return null;
    }
    const clampedU = Math.max(0.01, Math.min(0.99, u));
    const clampedV = Math.max(0.01, Math.min(0.99, v));
    return {
      x: clampedU * this.mapWidth,
      y: clampedV * this.mapHeight,
    };
  }

  private eventToGrid(event: PointerEvent): GridPos | null {
    if (!this.canvas) return null;
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / Math.max(1, rect.width);
    const scaleY = this.canvas.height / Math.max(1, rect.height);
    const mx = (event.clientX - rect.left) * scaleX;
    const my = (event.clientY - rect.top) * scaleY;
    return this.pixelToGrid(mx, my);
  }

  render(world: GameWorld, camera: CameraView, nowMs: number, force: boolean = false): void {
    const ctx = this.ctx;
    if (!ctx) return;

    if (!force && nowMs - this.lastDrawTimeMs < MINIMAP_CONFIG.redrawIntervalMs) {
      return;
    }
    this.lastDrawTimeMs = nowMs;

    const map = world.map;
    this.mapWidth = map.width;
    this.mapHeight = map.height;

    const w = MINIMAP_CONFIG.canvasWidth;
    const h = MINIMAP_CONFIG.canvasHeight;
    const pad = MINIMAP_CONFIG.paddingPx;

    ctx.clearRect(0, 0, w, h);

    // Clip to isometric diamond silhouette
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.5, pad);
    ctx.lineTo(w - pad, h * 0.5);
    ctx.lineTo(w * 0.5, h - pad);
    ctx.lineTo(pad, h * 0.5);
    ctx.closePath();
    ctx.fillStyle = MINIMAP_CONFIG.unexploredColor;
    ctx.fill();
    ctx.clip();

    // 1. Terrain & 3-state Fog of War
    const fogGrid = world.fog.getGrid(0);
    const step = map.width >= 96 ? 2 : 1;
    const dotW = Math.max(2, Math.ceil(((w - pad * 2) / map.width) * step * 0.9));
    const dotH = Math.max(1.6, Math.ceil(((h - pad * 2) / map.height) * step * 0.9));

    for (let ty = 0; ty < map.height; ty += step) {
      const rowOffset = ty * map.width;
      for (let tx = 0; tx < map.width; tx += step) {
        const fogState = fogGrid[rowOffset + tx];
        if (fogState === FOG_UNEXPLORED) continue;

        const terrain = map.getTile(tx, ty);
        const visible = fogState === FOG_VISIBLE;
        if (terrain === 'water') {
          ctx.fillStyle = visible ? MINIMAP_CONFIG.waterVisible : MINIMAP_CONFIG.waterExplored;
        } else if (terrain === 'cliff') {
          ctx.fillStyle = visible ? MINIMAP_CONFIG.cliffVisible : MINIMAP_CONFIG.cliffExplored;
        } else {
          ctx.fillStyle = visible ? MINIMAP_CONFIG.grassVisible : MINIMAP_CONFIG.grassExplored;
        }

        const p = this.gridToPixel(tx + step * 0.5, ty + step * 0.5);
        ctx.fillRect(p.mx - dotW * 0.5, p.my - dotH * 0.5, dotW, dotH);
      }
    }

    // 2. Explored Resources (wood, berries/fish, gold, stone)
    for (const node of world.getResources()) {
      if (node.remaining <= 0) continue;
      const fogState = world.getFogState(0, node.tx, node.ty);
      if (fogState === FOG_UNEXPLORED) continue;
      const p = this.gridToPixel(node.tx + 0.5, node.ty + 0.5);
      if (node.type === 'wood') {
        ctx.fillStyle =
          fogState === FOG_VISIBLE ? MINIMAP_CONFIG.woodColor : MINIMAP_CONFIG.woodExplored;
        ctx.fillRect(p.mx - 1, p.my - 1, 2, 2);
      } else if (node.type === 'gold') {
        ctx.fillStyle = MINIMAP_CONFIG.goldColor;
        ctx.fillRect(p.mx - 1.4, p.my - 1.4, 2.8, 2.8);
      } else if (node.type === 'stone') {
        ctx.fillStyle = MINIMAP_CONFIG.stoneColor;
        ctx.fillRect(p.mx - 1.3, p.my - 1.3, 2.6, 2.6);
      } else {
        ctx.fillStyle = MINIMAP_CONFIG.foodColor;
        ctx.fillRect(p.mx - 1.2, p.my - 1.2, 2.4, 2.4);
      }
    }

    // 3. Last-seen enemy building ghosts in Explored fog
    for (const ghost of world.getHiddenBuildingGhosts(0)) {
      const p = this.gridToPixel(ghost.tx + ghost.width * 0.5, ghost.ty + ghost.height * 0.5);
      const color = PLAYER_COLORS[world.getPlayerColorId(ghost.playerId)].css;
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = color;
      const sz = ghost.width >= 3 ? 5 : 3.5;
      ctx.fillRect(p.mx - sz * 0.5, p.my - sz * 0.5, sz, sz);
    }
    ctx.globalAlpha = 1;

    // 4. Live Visible Buildings
    for (const b of world.getBuildings()) {
      if (b.hp <= 0 || !world.isBuildingVisibleTo(0, b)) continue;
      const p = this.gridToPixel(b.tx + b.width * 0.5, b.ty + b.height * 0.5);
      const color = PLAYER_COLORS[world.getPlayerColorId(b.playerId)].css;
      ctx.fillStyle = color;
      const sz = b.width >= 3 ? 5.5 : 3.8;
      ctx.fillRect(p.mx - sz * 0.5, p.my - sz * 0.5, sz, sz);
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(p.mx - sz * 0.5, p.my - sz * 0.5, sz, sz);
    }

    // 5. Live Visible Units
    for (const u of world.getUnits()) {
      if (u.hp <= 0 || !world.isUnitVisibleTo(0, u)) continue;
      const p = this.gridToPixel(u.x, u.y);
      ctx.fillStyle = PLAYER_COLORS[world.getPlayerColorId(u.playerId)].css;
      ctx.fillRect(p.mx - 1.4, p.my - 1.4, 2.8, 2.8);
    }

    // 6. Flashing Red Combat Alert Rings
    for (const alert of world.getCombatAlerts(0)) {
      const p = this.gridToPixel(alert.x, alert.y);
      const pulse = ((nowMs * 0.004) % 1);
      const radius = 4 + pulse * 10;
      const alpha = Math.max(0.15, (1 - pulse) * Math.min(1, alert.remainingSec));
      ctx.strokeStyle = MINIMAP_CONFIG.alertColor;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.mx, p.my, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 7. Current Camera Viewport Rectangle
    const screenCorners = [
      screenToWorld(0, 0, camera),
      screenToWorld(camera.viewportWidth, 0, camera),
      screenToWorld(camera.viewportWidth, camera.viewportHeight, camera),
      screenToWorld(0, camera.viewportHeight, camera),
    ];
    const mmCorners = screenCorners.map((c) => {
      const g = worldToGrid(c.wx, c.wy, ISO_CONFIG);
      return this.gridToPixel(g.x, g.y);
    });

    ctx.strokeStyle = MINIMAP_CONFIG.cameraStroke;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(mmCorners[0]!.mx, mmCorners[0]!.my);
    ctx.lineTo(mmCorners[1]!.mx, mmCorners[1]!.my);
    ctx.lineTo(mmCorners[2]!.mx, mmCorners[2]!.my);
    ctx.lineTo(mmCorners[3]!.mx, mmCorners[3]!.my);
    ctx.closePath();
    ctx.stroke();

    ctx.restore();

    // Diamond outer gold border
    ctx.strokeStyle = 'rgba(244, 208, 63, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, pad);
    ctx.lineTo(w - pad, h * 0.5);
    ctx.lineTo(w * 0.5, h - pad);
    ctx.lineTo(pad, h * 0.5);
    ctx.closePath();
    ctx.stroke();

    void FOG_EXPLORED;
  }
}

import Phaser from 'phaser';
import type { Unit } from '../core';
import { ISO_CONFIG, SELECTION_CONFIG } from '../data/config';
import { RESOURCE_STATS } from '../data/resources';
import { PLAYER_COLORS, UNIT_STATS } from '../data/units';
import { gridToWorld } from './iso';

interface MoveMarker {
  readonly wx: number;
  readonly wy: number;
  elapsedMs: number;
}

export class UnitRenderer {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly markers: MoveMarker[] = [];
  private animTimeMs = 0;

  constructor(scene: Phaser.Scene, depth: number = 20) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(depth);
  }

  addMoveMarker(wx: number, wy: number): void {
    this.markers.push({ wx, wy, elapsedMs: 0 });
  }

  render(
    units: readonly Unit[],
    selectedIds: ReadonlySet<number>,
    deltaMs: number
  ): void {
    this.animTimeMs += deltaMs;
    this.graphics.clear();

    this.drawMoveMarkers(deltaMs);

    // Depth sort back-to-front by isometric depth (x + y), breaking ties by unit id
    const sorted = [...units].sort((a, b) => {
      const da = a.x + a.y;
      const db = b.x + b.y;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    for (const unit of sorted) {
      this.drawUnit(unit, selectedIds.has(unit.id));
    }
  }

  destroy(): void {
    this.graphics.destroy();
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

      this.graphics.lineStyle(2, SELECTION_CONFIG.moveMarkerColor, alpha);
      this.graphics.strokeEllipse(marker.wx, marker.wy, rx * 2, ry * 2);

      // Small inner dot
      this.graphics.fillStyle(SELECTION_CONFIG.moveMarkerColor, alpha * 0.8);
      this.graphics.fillCircle(marker.wx, marker.wy, 2.5 * (1 - progress * 0.5));
    }
  }

  private drawUnit(unit: Unit, isSelected: boolean): void {
    const pos = gridToWorld(unit.x, unit.y, ISO_CONFIG);
    const stats = UNIT_STATS[unit.type];
    const palette = PLAYER_COLORS[unit.playerId];
    const g = this.graphics;

    const footX = pos.wx;
    const gatherBob =
      unit.state === 'gathering' ? Math.sin(this.animTimeMs * 0.015 + unit.id) * 1.4 : 0;
    const footY = pos.wy + gatherBob;
    const r = stats.visualRadius;
    const h = stats.visualHeight;

    // Ground shadow
    g.fillStyle(0x000000, 0.28);
    g.fillEllipse(footX, pos.wy + 1, r * 2.1, r * 1.05);

    // Isometric selection ring under feet
    if (isSelected) {
      g.lineStyle(2, SELECTION_CONFIG.selectionRingColor, SELECTION_CONFIG.selectionRingAlpha);
      g.strokeEllipse(footX, pos.wy, r * 2.8, r * 1.45);
    }

    switch (unit.type) {
      case 'villager':
        this.drawVillager(footX, footY, r, h, palette);
        break;
      case 'infantry':
        this.drawInfantry(footX, footY, r, h, palette);
        break;
      case 'archer':
        this.drawArcher(footX, footY, r, h, palette);
        break;
      case 'cavalry':
        this.drawCavalry(footX, footY, r, h, palette);
        break;
    }

    // Small color-coded carry indicator dot on villagers holding resources
    if (unit.carryType !== null && unit.carryAmount > 0) {
      const carryColor = RESOURCE_STATS[unit.carryType].color;
      g.fillStyle(carryColor, 1);
      g.fillCircle(footX + r * 0.85, footY - h * 0.52, 3.6);
      g.lineStyle(1, 0x111111, 0.9);
      g.strokeCircle(footX + r * 0.85, footY - h * 0.52, 3.6);
    }
  }

  private drawVillager(
    x: number,
    y: number,
    r: number,
    h: number,
    palette: { readonly primary: number; readonly secondary: number; readonly outline: number }
  ): void {
    const g = this.graphics;
    // Rounded tunic body
    g.fillStyle(palette.primary, 1);
    g.fillRoundedRect(x - r * 0.72, y - h + 4, r * 1.44, h - 4, 4);
    g.lineStyle(1.2, palette.outline, 1);
    g.strokeRoundedRect(x - r * 0.72, y - h + 4, r * 1.44, h - 4, 4);

    // Head
    g.fillStyle(0xf5cba7, 1);
    g.fillCircle(x, y - h + 2, 3.8);
    g.lineStyle(1, palette.outline, 0.9);
    g.strokeCircle(x, y - h + 2, 3.8);
  }

  private drawInfantry(
    x: number,
    y: number,
    r: number,
    h: number,
    palette: { readonly primary: number; readonly secondary: number; readonly outline: number }
  ): void {
    const g = this.graphics;
    // Sturdy rectangular torso
    g.fillStyle(palette.primary, 1);
    g.fillRect(x - r * 0.78, y - h + 5, r * 1.56, h - 5);
    g.lineStyle(1.4, palette.outline, 1);
    g.strokeRect(x - r * 0.78, y - h + 5, r * 1.56, h - 5);

    // Helmet
    g.fillStyle(0xd0d3d4, 1);
    g.fillCircle(x, y - h + 3, 4.2);
    g.lineStyle(1, palette.outline, 1);
    g.strokeCircle(x, y - h + 3, 4.2);

    // Shield + spear silhouette
    g.fillStyle(palette.secondary, 1);
    g.fillRoundedRect(x - r - 2, y - h * 0.65, 4.5, 9, 2);
    g.lineStyle(1.6, 0xecf0f1, 1);
    g.lineBetween(x + r * 0.85, y - 2, x + r * 0.85, y - h - 4);
  }

  private drawArcher(
    x: number,
    y: number,
    r: number,
    h: number,
    palette: { readonly primary: number; readonly secondary: number; readonly outline: number }
  ): void {
    const g = this.graphics;
    // Sleek triangular cloak
    g.fillStyle(palette.primary, 1);
    g.beginPath();
    g.moveTo(x, y - h + 3);
    g.lineTo(x + r * 0.9, y);
    g.lineTo(x - r * 0.9, y);
    g.closePath();
    g.fillPath();
    g.lineStyle(1.2, palette.outline, 1);
    g.strokePath();

    // Hood
    g.fillStyle(palette.secondary, 1);
    g.fillCircle(x, y - h + 3, 3.6);

    // Wooden bow arc
    g.lineStyle(1.8, 0xd4a373, 1);
    g.beginPath();
    g.arc(x + r * 0.65, y - h * 0.5, 6, -Math.PI * 0.42, Math.PI * 0.42, false);
    g.strokePath();
  }

  private drawCavalry(
    x: number,
    y: number,
    r: number,
    h: number,
    palette: { readonly primary: number; readonly secondary: number; readonly outline: number }
  ): void {
    const g = this.graphics;
    // Mount body (horizontal brown oval)
    g.fillStyle(0x7e5109, 1);
    g.fillRoundedRect(x - r, y - 11, r * 2, 10, 4);
    g.lineStyle(1.2, 0x3e2723, 1);
    g.strokeRoundedRect(x - r, y - 11, r * 2, 10, 4);

    // Mount head
    g.fillStyle(0x8e5b10, 1);
    g.fillCircle(x + r * 0.85, y - 12, 3.8);

    // Rider torso & helmet
    g.fillStyle(palette.primary, 1);
    g.fillRect(x - 4.5, y - h + 2, 9, 10);
    g.lineStyle(1.2, palette.outline, 1);
    g.strokeRect(x - 4.5, y - h + 2, 9, 10);

    g.fillStyle(palette.secondary, 1);
    g.fillCircle(x, y - h + 1, 3.8);
  }
}

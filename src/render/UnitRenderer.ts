import Phaser from 'phaser';
import type { Projectile, Unit } from '../core';
import { ISO_CONFIG, SELECTION_CONFIG } from '../data/config';
import { RESOURCE_STATS } from '../data/resources';
import { PLAYER_COLORS, UNIT_STATS } from '../data/units';
import { gridToWorld } from './iso';

interface OrderMarker {
  readonly wx: number;
  readonly wy: number;
  readonly color: number;
  elapsedMs: number;
}

export class UnitRenderer {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly fxGraphics: Phaser.GameObjects.Graphics;
  private readonly markers: OrderMarker[] = [];
  private animTimeMs = 0;

  constructor(scene: Phaser.Scene, depth: number = 20, fxDepth: number = 26) {
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(depth);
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
    inspectedEnemyUnitId: number | null = null
  ): void {
    this.animTimeMs += deltaMs;
    this.graphics.clear();
    this.fxGraphics.clear();

    this.drawMoveMarkers(deltaMs);

    // Depth sort back-to-front by isometric depth (x + y), breaking ties by unit id
    const sorted = [...units].sort((a, b) => {
      const da = a.x + a.y;
      const db = b.x + b.y;
      if (da !== db) return da - db;
      return a.id - b.id;
    });

    for (const unit of sorted) {
      this.drawUnit(unit, selectedIds.has(unit.id), unit.id === inspectedEnemyUnitId);
    }

    for (const projectile of projectiles) {
      this.drawProjectile(projectile);
    }
  }

  destroy(): void {
    this.graphics.destroy();
    this.fxGraphics.destroy();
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

      this.graphics.lineStyle(2, marker.color, alpha);
      this.graphics.strokeEllipse(marker.wx, marker.wy, rx * 2, ry * 2);

      this.graphics.fillStyle(marker.color, alpha * 0.8);
      this.graphics.fillCircle(marker.wx, marker.wy, 2.5 * (1 - progress * 0.5));
    }
  }

  private drawUnit(unit: Unit, isSelected: boolean, isInspectedEnemy: boolean): void {
    const pos = gridToWorld(unit.x, unit.y, ISO_CONFIG);
    const stats = UNIT_STATS[unit.type];
    const palette = PLAYER_COLORS[unit.playerId];
    const g = this.graphics;

    const footX = pos.wx;
    const gatherBob =
      unit.state === 'gathering' || unit.state === 'building' || unit.state === 'repairing'
        ? Math.sin(this.animTimeMs * 0.015 + unit.id) * 1.4
        : 0;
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
    } else if (isInspectedEnemy) {
      g.lineStyle(2, 0xff6b6b, 0.95);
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

    // Melee attack slash effect
    if (unit.attackFlashTicks > 0 && unit.attackFlashTarget) {
      const targetWorld = gridToWorld(
        unit.attackFlashTarget.x,
        unit.attackFlashTarget.y,
        ISO_CONFIG
      );
      const midX = (footX + targetWorld.wx) * 0.5;
      const midY = (footY - h * 0.5 + targetWorld.wy - 10) * 0.5;
      const fx = this.fxGraphics;
      fx.lineStyle(2.2, 0xfff3b0, 0.95);
      fx.lineBetween(footX, footY - h * 0.55, midX, midY);
      fx.fillStyle(0xf39c12, 0.85);
      fx.fillCircle(midX, midY, 3.2);
    }

    // Unit HP bar (shown when damaged, selected, or inspected)
    const hpRatio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
    if (isSelected || isInspectedEnemy || hpRatio < 0.999) {
      const fx = this.fxGraphics;
      const barW = Math.max(18, r * 2.4);
      const barH = 3.5;
      const bx = footX - barW * 0.5;
      const by = footY - h - 9;
      const hpColor = hpRatio > 0.5 ? 0x2ecc71 : hpRatio > 0.25 ? 0xf39c12 : 0xe74c3c;

      fx.fillStyle(0x111827, 0.85);
      fx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      fx.fillStyle(hpColor, 1);
      fx.fillRect(bx, by, barW * hpRatio, barH);
    }
  }

  private drawProjectile(projectile: Projectile): void {
    const fx = this.fxGraphics;
    const head = gridToWorld(projectile.x, projectile.y, ISO_CONFIG);
    const tailGridX = projectile.x - (projectile.vx / projectile.speed) * 0.35;
    const tailGridY = projectile.y - (projectile.vy / projectile.speed) * 0.35;
    const tail = gridToWorld(tailGridX, tailGridY, ISO_CONFIG);

    // Subtle visual flight height above ground
    const heightOffset = 12;
    const palette = PLAYER_COLORS[projectile.playerId];

    // Shadow on ground
    fx.lineStyle(1.2, 0x000000, 0.28);
    fx.lineBetween(tail.wx, tail.wy, head.wx, head.wy);

    // Arrow shaft
    fx.lineStyle(2, 0xf5deb3, 1);
    fx.lineBetween(tail.wx, tail.wy - heightOffset, head.wx, head.wy - heightOffset);

    // Arrowhead
    fx.fillStyle(palette.secondary, 1);
    fx.fillCircle(head.wx, head.wy - heightOffset, 2.2);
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

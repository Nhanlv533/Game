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
    inspectedEnemyUnitId: number | null = null,
    wildlife: readonly Wildlife[] = [],
    inspectedWildlifeId: number | null = null,
    getPlayerColor?: (playerId: PlayerId) => PlayerColorId,
    isAlly?: (playerId: PlayerId) => boolean
  ): void {
    this.animTimeMs += deltaMs;
    this.graphics.clear();
    this.fxGraphics.clear();

    this.drawMoveMarkers(deltaMs);

    const resolvePalette = (playerId: PlayerId): PlayerVisualPalette =>
      getPlayerColor ? getVisualPaletteForColor(getPlayerColor(playerId)) : PLAYER_COLORS[playerId];

    // Depth sort units and wildlife back-to-front by isometric depth (x + y)
    const renderItems: {
      readonly depth: number;
      readonly tie: number;
      readonly unit?: Unit;
      readonly animal?: Wildlife;
    }[] = [];

    for (const unit of units) {
      renderItems.push({ depth: unit.x + unit.y, tie: unit.id, unit });
    }
    for (const animal of wildlife) {
      renderItems.push({ depth: animal.x + animal.y, tie: animal.id + 1_000_000, animal });
    }

    renderItems.sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : a.tie - b.tie));

    for (const item of renderItems) {
      if (item.unit) {
        this.drawUnit(
          item.unit,
          selectedIds.has(item.unit.id),
          item.unit.id === inspectedEnemyUnitId,
          resolvePalette(item.unit.playerId),
          isAlly ? isAlly(item.unit.playerId) : item.unit.playerId === 0
        );
      } else if (item.animal) {
        this.drawWildlife(item.animal, item.animal.id === inspectedWildlifeId);
      }
    }

    for (const projectile of projectiles) {
      this.drawProjectile(projectile, resolvePalette(projectile.playerId));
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

  private drawUnit(
    unit: Unit,
    isSelected: boolean,
    isInspectedOther: boolean,
    palette: PlayerVisualPalette,
    isAlliedToHuman: boolean
  ): void {
    const pos = gridToWorld(unit.x, unit.y, ISO_CONFIG);
    const stats = UNIT_STATS[unit.type];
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
    } else if (isInspectedOther) {
      const ringColor = isAlliedToHuman ? 0x2dd4bf : 0xff6b6b;
      g.lineStyle(2, ringColor, 0.95);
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
    if (isSelected || isInspectedOther || hpRatio < 0.999) {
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

  private drawProjectile(projectile: Projectile, palette: PlayerVisualPalette): void {
    const fx = this.fxGraphics;
    const head = gridToWorld(projectile.x, projectile.y, ISO_CONFIG);
    const tailGridX = projectile.x - (projectile.vx / projectile.speed) * 0.35;
    const tailGridY = projectile.y - (projectile.vy / projectile.speed) * 0.35;
    const tail = gridToWorld(tailGridX, tailGridY, ISO_CONFIG);

    // Subtle visual flight height above ground
    const heightOffset = 12;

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

  private drawWildlife(animal: Wildlife, isInspected: boolean): void {
    const pos = gridToWorld(animal.x, animal.y, ISO_CONFIG);
    const g = this.graphics;
    const fx = this.fxGraphics;

    const bob =
      animal.state === 'wandering' || animal.state === 'chasing' || animal.state === 'returning'
        ? Math.sin(this.animTimeMs * 0.016 + animal.id) * 1.2
        : 0;
    const x = pos.wx;
    const y = pos.wy + bob;

    if (animal.kind === 'lion') {
      // Ground shadow
      g.fillStyle(0x000000, 0.28);
      g.fillEllipse(x, pos.wy + 1, 20, 10);

      if (isInspected) {
        g.lineStyle(2, 0xff9f43, 0.95);
        g.strokeEllipse(x, pos.wy, 24, 12);
      }

      // Lion body (golden tawny)
      g.fillStyle(0xd4943a, 1);
      g.fillRoundedRect(x - 8, y - 9, 15, 7, 3);
      g.lineStyle(1, 0x6e4214, 1);
      g.strokeRoundedRect(x - 8, y - 9, 15, 7, 3);

      // Tail
      g.lineStyle(1.6, 0xb87324, 1);
      g.lineBetween(x - 8, y - 7, x - 12, y - 11);

      // Dark amber mane + head
      g.fillStyle(0x783f12, 1);
      g.fillCircle(x + 6, y - 8, 5.2);
      g.fillStyle(0xe5a94c, 1);
      g.fillCircle(x + 7, y - 8, 3.3);

      // Claw slash flash
      if (animal.attackFlashTicks > 0 && animal.attackFlashTarget) {
        const tgt = gridToWorld(animal.attackFlashTarget.x, animal.attackFlashTarget.y, ISO_CONFIG);
        const mx = (x + tgt.wx) * 0.5;
        const my = (y - 5 + tgt.wy - 6) * 0.5;
        fx.lineStyle(2.2, 0xff7675, 0.92);
        fx.lineBetween(mx - 6, my - 4, mx + 6, my + 4);
        fx.lineBetween(mx - 5, my + 4, mx + 5, my - 4);
      }

      // HP bar when damaged or inspected
      if (isInspected || animal.hp < animal.maxHp) {
        const ratio = Math.max(0, Math.min(1, animal.hp / animal.maxHp));
        const barW = 20;
        const barH = 3;
        const bx = x - barW * 0.5;
        const by = y - 18;
        fx.fillStyle(0x111827, 0.88);
        fx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        fx.fillStyle(0xff9f43, 1);
        fx.fillRect(bx, by, barW * ratio, barH);
      }
      return;
    }

    // Chicken or Duck
    g.fillStyle(0x000000, 0.22);
    g.fillEllipse(x, pos.wy + 1, 12, 6);

    if (isInspected) {
      g.lineStyle(1.8, 0xf7dc6f, 0.95);
      g.strokeEllipse(x, pos.wy, 16, 8);
    }

    if (animal.kind === 'chicken') {
      // Fluffy white body
      g.fillStyle(0xf8f9fa, 1);
      g.fillEllipse(x, y - 4, 10, 7);
      g.lineStyle(1, 0x95a5a6, 0.85);
      g.strokeEllipse(x, y - 4, 10, 7);
      // Head, red comb & orange beak
      g.fillStyle(0xffffff, 1);
      g.fillCircle(x + 4, y - 7, 2.8);
      g.fillStyle(0xe74c3c, 1);
      g.fillCircle(x + 4, y - 10, 1.7);
      g.fillStyle(0xf39c12, 1);
      g.fillTriangle(x + 6.5, y - 7.5, x + 9.2, y - 6.8, x + 6.5, y - 6);
    } else {
      // Duck: warm brown body, emerald head, yellow bill
      g.fillStyle(0xa67c52, 1);
      g.fillEllipse(x, y - 4, 11, 6.5);
      g.lineStyle(1, 0x5d4037, 0.85);
      g.strokeEllipse(x, y - 4, 11, 6.5);
      g.fillStyle(0x1e8449, 1);
      g.fillCircle(x + 4.5, y - 7.5, 2.9);
      g.fillStyle(0xf1c40f, 1);
      g.fillRect(x + 7, y - 8, 3.2, 1.8);
    }
  }
}

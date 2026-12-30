import Phaser from 'phaser';
import type { BuildingType } from '../data/buildings';
import { ISO_CONFIG } from '../data/config';
import {
  PLAYER_COLOR_ORDER,
  PLAYER_COLORS,
  type PlayerColorId,
} from '../data/match';
import type { ResourceSourceKind } from '../data/resources';
import { VILLAGER_ROLES, type UnitType, type VillagerRole } from '../data/units';
import type { WildlifeKind } from '../data/wildlife';

const UNIT_TYPES: readonly UnitType[] = ['villager', 'infantry', 'archer', 'cavalry'];
const BUILDING_TYPES: readonly BuildingType[] = [
  'town_center',
  'house',
  'storage',
  'farm',
  'barracks',
  'archery_range',
  'stable',
  'tower',
];
const WILDLIFE_KINDS: readonly WildlifeKind[] = ['chicken', 'duck', 'lion'];
const RESOURCE_KINDS: readonly ResourceSourceKind[] = [
  'tree',
  'berry',
  'fish',
  'gold',
  'stone',
  'carcass_chicken',
  'carcass_duck',
  'carcass_lion',
];

const portraitDataUrlCache = new Map<string, string>();

export interface SpriteAnchorMeta {
  readonly originX: number;
  readonly originY: number;
}

export type UnitAnimFrame = 0 | 1 | 2 | 3;

export function getUnitSpriteKey(
  type: UnitType,
  colorId: PlayerColorId,
  frame: UnitAnimFrame,
  villagerRole: VillagerRole = 'none'
): string {
  if (type === 'villager') {
    return `spr-unit-villager-${villagerRole}-${colorId}-${frame}`;
  }
  return `spr-unit-${type}-${colorId}-${frame}`;
}

function drawPortraitBackdrop(ctx: CanvasRenderingContext2D): void {
  const grad = ctx.createRadialGradient(26, 22, 4, 26, 26, 30);
  grad.addColorStop(0, '#243447');
  grad.addColorStop(1, '#0c131c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 52, 52);
}

export function getUnitPortraitDataUrl(
  type: UnitType,
  colorId: PlayerColorId,
  villagerRole: VillagerRole = 'none'
): string {
  const key = `u|${type}|${colorId}|${type === 'villager' ? villagerRole : ''}`;
  const cached = portraitDataUrlCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 52;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  drawPortraitBackdrop(ctx);

  ctx.save();
  if (type === 'cavalry') {
    ctx.translate(26, 44);
    ctx.scale(0.86, 0.86);
    drawUnitSprite(ctx, type, PLAYER_COLORS[colorId], 0, 0, 0, villagerRole);
  } else {
    ctx.translate(26, 45);
    ctx.scale(1.12, 1.12);
    drawUnitSprite(ctx, type, PLAYER_COLORS[colorId], 0, 0, 0, villagerRole);
  }
  ctx.restore();

  const url = canvas.toDataURL();
  portraitDataUrlCache.set(key, url);
  return url;
}

export function getBuildingPortraitDataUrl(
  type: BuildingType,
  colorId: PlayerColorId,
  isComplete: boolean = true
): string {
  const key = `b|${type}|${colorId}|${isComplete ? 1 : 0}`;
  const cached = portraitDataUrlCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 52;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  drawPortraitBackdrop(ctx);

  const size = type === 'tower' ? 1 : type === 'house' || type === 'storage' || type === 'farm' ? 2 : 3;
  const palette = PLAYER_COLORS[colorId];

  ctx.save();
  if (!isComplete) {
    const scale = size === 1 ? 0.56 : size === 2 ? 0.36 : 0.24;
    const offsetY = size === 1 ? 37 : 33;
    ctx.translate(26, offsetY);
    ctx.scale(scale, scale);
    drawFoundationSprite(ctx, size, palette, 0, 0);
  } else if (type === 'tower') {
    ctx.translate(26, 44);
    ctx.scale(0.45, 0.45);
    drawBuildingSprite(ctx, type, palette, 0, 0);
  } else if (type === 'farm') {
    ctx.translate(26, 28);
    ctx.scale(0.38, 0.38);
    drawBuildingSprite(ctx, type, palette, 0, 0);
  } else if (size === 2) {
    ctx.translate(26, 38);
    ctx.scale(0.4, 0.4);
    drawBuildingSprite(ctx, type, palette, 0, 0);
  } else {
    ctx.translate(26, 36);
    ctx.scale(0.24, 0.24);
    drawBuildingSprite(ctx, type, palette, 0, 0);
  }
  ctx.restore();

  const url = canvas.toDataURL();
  portraitDataUrlCache.set(key, url);
  return url;
}

export function getResourcePortraitDataUrl(kind: ResourceSourceKind): string {
  const key = `r|${kind}`;
  const cached = portraitDataUrlCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 52;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  drawPortraitBackdrop(ctx);

  const dims = getResourceCanvasSize(kind);
  const scale = Math.min(46 / dims.w, 46 / dims.h);
  ctx.save();
  ctx.translate(26 - (dims.w * scale) * 0.5, 26 - (dims.h * scale) * 0.5);
  ctx.scale(scale, scale);
  drawResourceSprite(ctx, kind, dims.w, dims.h);
  ctx.restore();

  const url = canvas.toDataURL();
  portraitDataUrlCache.set(key, url);
  return url;
}

export function getWildlifePortraitDataUrl(kind: WildlifeKind): string {
  const key = `w|${kind}`;
  const cached = portraitDataUrlCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 52;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  drawPortraitBackdrop(ctx);

  ctx.save();
  if (kind === 'lion') {
    ctx.translate(25, 39);
    ctx.scale(1.25, 1.25);
    drawWildlifeSprite(ctx, kind, 0, 0, 0);
  } else {
    ctx.translate(23, 41);
    ctx.scale(1.6, 1.6);
    drawWildlifeSprite(ctx, kind, 0, 0, 0);
  }
  ctx.restore();

  const url = canvas.toDataURL();
  portraitDataUrlCache.set(key, url);
  return url;
}

export function getAge2IconDataUrl(): string {
  const key = 'ui|age2';
  const cached = portraitDataUrlCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 52;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Warm regal gold-indigo backdrop
  const grad = ctx.createRadialGradient(26, 22, 4, 26, 26, 30);
  grad.addColorStop(0, '#463718');
  grad.addColorStop(1, '#121822');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 52, 52);

  // Subtle sunburst rays
  ctx.save();
  ctx.translate(26, 26);
  ctx.strokeStyle = 'rgba(247, 220, 111, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 11, Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a) * 23, Math.sin(a) * 23);
    ctx.stroke();
  }
  ctx.restore();

  // Golden crown silhouette
  ctx.fillStyle = '#f4c430';
  ctx.strokeStyle = '#7d5608';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(10, 35);
  ctx.lineTo(8, 17);
  ctx.lineTo(18, 25);
  ctx.lineTo(26, 12);
  ctx.lineTo(34, 25);
  ctx.lineTo(44, 17);
  ctx.lineTo(42, 35);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crown rim band
  ctx.fillStyle = '#d49415';
  ctx.fillRect(10, 33, 32, 6);
  ctx.strokeRect(10, 33, 32, 6);

  // Ruby & emerald jewels + Roman numeral II
  const gems: [number, number, string][] = [
    [26, 11, '#fff3b0'],
    [16, 36, '#e74c3c'],
    [26, 36, '#55efc4'],
    [36, 36, '#e74c3c'],
  ];
  for (const [gx, gy, col] of gems) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#5a3a05';
  ctx.font = '800 11px ui-serif, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('II', 26, 27);

  const url = canvas.toDataURL();
  portraitDataUrlCache.set(key, url);
  return url;
}

export function getWildlifeSpriteKey(kind: WildlifeKind, frame: 0 | 1): string {
  return `spr-wild-${kind}-${frame}`;
}

export function getResourceSpriteKey(kind: ResourceSourceKind): string {
  return `spr-res-${kind}`;
}

export function getBuildingSpriteKey(type: BuildingType, colorId: PlayerColorId): string {
  return `spr-bld-${type}-${colorId}`;
}

export function getFoundationSpriteKey(
  width: number,
  height: number,
  colorId: PlayerColorId
): string {
  return `spr-fnd-${width}x${height}-${colorId}`;
}

export function getBuildingSpriteOrigin(width: number): SpriteAnchorMeta {
  if (width === 1) return { originX: 0.5, originY: 86 / 112 };
  if (width === 2) return { originX: 0.5, originY: 76 / 112 };
  return { originX: 0.5, originY: 108 / 156 };
}

export function getUnitSpriteOrigin(type: UnitType): SpriteAnchorMeta {
  return type === 'cavalry'
    ? { originX: 0.5, originY: 52 / 62 }
    : { originX: 0.5, originY: 49 / 58 };
}

export function getWildlifeSpriteOrigin(): SpriteAnchorMeta {
  return { originX: 0.5, originY: 33 / 40 };
}

export function getResourceSpriteOrigin(kind: ResourceSourceKind): SpriteAnchorMeta {
  switch (kind) {
    case 'tree':
      return { originX: 0.5, originY: 58 / 74 };
    case 'berry':
      return { originX: 0.5, originY: 30 / 44 };
    case 'fish':
      return { originX: 0.5, originY: 0.52 };
    case 'gold':
    case 'stone':
      return { originX: 0.5, originY: 33 / 48 };
    default:
      return { originX: 0.5, originY: 22 / 36 };
  }
}

function hexToCss(hex: number, alpha: number = 1): string {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function drawIsoPrism(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  height: number,
  leftColor: string,
  rightColor: string,
  topColor: string,
  strokeColor: string = 'rgba(12, 18, 26, 0.72)'
): void {
  // Left wall
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh - height);
  ctx.lineTo(cx - hw, cy - height);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Right wall
  ctx.beginPath();
  ctx.moveTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh - height);
  ctx.lineTo(cx + hw, cy - height);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();
  ctx.stroke();

  // Top face
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh - height);
  ctx.lineTo(cx + hw, cy - height);
  ctx.lineTo(cx, cy + hh - height);
  ctx.lineTo(cx - hw, cy - height);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.stroke();
}

function drawGableRoof(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  hw: number,
  hh: number,
  peakHeight: number,
  leftRoof: string,
  rightRoof: string,
  trimColor: string
): void {
  // Left slope
  ctx.beginPath();
  ctx.moveTo(cx, baseY - hh - peakHeight);
  ctx.lineTo(cx - hw, baseY);
  ctx.lineTo(cx, baseY + hh);
  ctx.closePath();
  ctx.fillStyle = leftRoof;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 18, 24, 0.65)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Right slope
  ctx.beginPath();
  ctx.moveTo(cx, baseY - hh - peakHeight);
  ctx.lineTo(cx + hw, baseY);
  ctx.lineTo(cx, baseY + hh);
  ctx.closePath();
  ctx.fillStyle = rightRoof;
  ctx.fill();
  ctx.stroke();

  // Ridge highlight
  ctx.beginPath();
  ctx.moveTo(cx, baseY - hh - peakHeight);
  ctx.lineTo(cx, baseY + hh);
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  poleHeight: number,
  flagColor: string,
  trimColor: string
): void {
  ctx.strokeStyle = '#3b2b1d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x, baseY - poleHeight);
  ctx.stroke();

  ctx.fillStyle = flagColor;
  ctx.beginPath();
  ctx.moveTo(x + 1, baseY - poleHeight);
  ctx.lineTo(x + 14, baseY - poleHeight + 3);
  ctx.lineTo(x + 11, baseY - poleHeight + 6);
  ctx.lineTo(x + 14, baseY - poleHeight + 9);
  ctx.lineTo(x + 1, baseY - poleHeight + 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/**
 * Generates original isometric CanvasTexture sprites once at scene startup so WebGL
 * can batch-render 200+ units, buildings, wildlife, and resources smoothly at >= 50 FPS.
 */
export function ensureStage8SpriteTextures(scene: Phaser.Scene): void {
  const sentinelKey = getResourceSpriteKey('tree');
  if (scene.textures.exists(sentinelKey)) {
    return;
  }

  // 1. Units (8 villager roles + 3 military types x 6 faction colors x 4 frames: 0/1 walk, 2 wind-up, 3 strike)
  for (const colorId of PLAYER_COLOR_ORDER) {
    const palette = PLAYER_COLORS[colorId];
    for (const unitType of UNIT_TYPES) {
      const roles: readonly VillagerRole[] = unitType === 'villager' ? VILLAGER_ROLES : ['none'];
      for (const role of roles) {
        for (const frame of [0, 1, 2, 3] as const) {
          const key = getUnitSpriteKey(unitType, colorId, frame, role);
          if (scene.textures.exists(key)) continue;
          const isCav = unitType === 'cavalry';
          const w = isCav ? 68 : 56;
          const h = isCav ? 62 : 58;
          const tex = scene.textures.createCanvas(key, w, h);
          if (!tex) continue;
          const ctx = tex.getContext();
          ctx.clearRect(0, 0, w, h);
          drawUnitSprite(ctx, unitType, palette, frame, w * 0.5, isCav ? 52 : 49, role);
          tex.refresh();
        }
      }
    }
  }

  // 2. Wildlife (3 species x 2 frames)
  for (const kind of WILDLIFE_KINDS) {
    for (const frame of [0, 1] as const) {
      const key = getWildlifeSpriteKey(kind, frame);
      if (scene.textures.exists(key)) continue;
      const tex = scene.textures.createCanvas(key, 44, 40);
      if (!tex) continue;
      const ctx = tex.getContext();
      ctx.clearRect(0, 0, 44, 40);
      drawWildlifeSprite(ctx, kind, frame, 22, 33);
      tex.refresh();
    }
  }

  // 3. Resources (8 kinds)
  for (const kind of RESOURCE_KINDS) {
    const key = getResourceSpriteKey(kind);
    if (scene.textures.exists(key)) continue;
    const dims = getResourceCanvasSize(kind);
    const tex = scene.textures.createCanvas(key, dims.w, dims.h);
    if (!tex) continue;
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, dims.w, dims.h);
    drawResourceSprite(ctx, kind, dims.w, dims.h);
    tex.refresh();
  }

  // 4. Buildings (8 types x 6 colors) + Foundations (1x1, 2x2, 3x3 x 6 colors)
  for (const colorId of PLAYER_COLOR_ORDER) {
    const palette = PLAYER_COLORS[colorId];
    for (const type of BUILDING_TYPES) {
      const key = getBuildingSpriteKey(type, colorId);
      if (scene.textures.exists(key)) continue;
      const size = type === 'tower' ? 1 : type === 'house' || type === 'storage' || type === 'farm' ? 2 : 3;
      const dims = getBuildingCanvasSize(size);
      const tex = scene.textures.createCanvas(key, dims.w, dims.h);
      if (!tex) continue;
      const ctx = tex.getContext();
      ctx.clearRect(0, 0, dims.w, dims.h);
      drawBuildingSprite(ctx, type, palette, dims.cx, dims.cy);
      tex.refresh();
    }

    for (const size of [1, 2, 3] as const) {
      const key = getFoundationSpriteKey(size, size, colorId);
      if (scene.textures.exists(key)) continue;
      const dims = getBuildingCanvasSize(size);
      const tex = scene.textures.createCanvas(key, dims.w, dims.h);
      if (!tex) continue;
      const ctx = tex.getContext();
      ctx.clearRect(0, 0, dims.w, dims.h);
      drawFoundationSprite(ctx, size, palette, dims.cx, dims.cy);
      tex.refresh();
    }
  }
}

function getResourceCanvasSize(kind: ResourceSourceKind): { w: number; h: number } {
  switch (kind) {
    case 'tree':
      return { w: 64, h: 74 };
    case 'berry':
      return { w: 56, h: 44 };
    case 'fish':
      return { w: 56, h: 36 };
    case 'gold':
    case 'stone':
      return { w: 60, h: 48 };
    default:
      return { w: 50, h: 36 };
  }
}

function getBuildingCanvasSize(footprintTiles: number): {
  w: number;
  h: number;
  cx: number;
  cy: number;
} {
  if (footprintTiles === 1) return { w: 76, h: 112, cx: 38, cy: 86 };
  if (footprintTiles === 2) return { w: 136, h: 112, cx: 68, cy: 76 };
  return { w: 204, h: 156, cx: 102, cy: 108 };
}

function drawUnitSprite(
  ctx: CanvasRenderingContext2D,
  type: UnitType,
  palette: (typeof PLAYER_COLORS)[PlayerColorId],
  frame: UnitAnimFrame,
  cx: number,
  footY: number,
  villagerRole: VillagerRole = 'none'
): void {
  const fill = hexToCss(palette.fill);
  const dark = hexToCss(palette.dark);
  const trim = hexToCss(palette.trim);
  const isWindup = frame === 2;
  const isStrike = frame === 3;
  const stride = frame === 0 ? -2.2 : frame === 1 ? 2.2 : isWindup ? -1.4 : 2.6;
  const bob = frame === 0 ? 0 : frame === 1 ? -1.4 : isWindup ? -1.8 : 0.9;

  // Soft ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, footY + 1, type === 'cavalry' ? 16 : 9.5, type === 'cavalry' ? 7 : 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (type === 'cavalry') {
    const hy = footY - 11 + bob;
    // Horse back legs
    ctx.strokeStyle = '#5c381c';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 8, hy + 4);
    ctx.lineTo(cx - 10 - stride, footY + 1);
    ctx.moveTo(cx + 7, hy + 4);
    ctx.lineTo(cx + 9 + stride, footY + 1);
    ctx.stroke();

    // Horse body
    ctx.fillStyle = '#8b572a';
    ctx.strokeStyle = '#3c210e';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(cx, hy, 13.5, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Saddle cloth in faction color
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(cx - 6, hy - 6, 12, 9, 3);
    ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Horse front legs
    ctx.strokeStyle = '#714320';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx - 5, hy + 5);
    ctx.lineTo(cx - 5 + stride, footY + 1);
    ctx.moveTo(cx + 9, hy + 4);
    ctx.lineTo(cx + 12 - stride, footY + 1);
    ctx.stroke();

    // Horse neck, head & mane
    ctx.fillStyle = '#8b572a';
    ctx.beginPath();
    ctx.moveTo(cx + 7, hy - 3);
    ctx.lineTo(cx + 14, hy - 14);
    ctx.lineTo(cx + 19, hy - 10);
    ctx.lineTo(cx + 15, hy - 6);
    ctx.lineTo(cx + 11, hy + 1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3c210e';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Tail
    ctx.strokeStyle = '#3c210e';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 12, hy - 2);
    ctx.quadraticCurveTo(cx - 18, hy + 1, cx - 16, hy + 7);
    ctx.stroke();

    // Rider torso
    const ry = hy - 11;
    ctx.fillStyle = fill;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - 5, ry - 4, 10, 12, 3);
    ctx.fill();
    ctx.stroke();

    // Steel breastplate accent
    ctx.fillStyle = '#cfd8dc';
    ctx.fillRect(cx - 3.5, ry - 2, 7, 5);

    // Rider helmet & face
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(cx, ry - 8, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#90a4ae';
    ctx.beginPath();
    ctx.arc(cx, ry - 9.5, 4.6, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#263238';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Long lance + faction pennant (animated wind-up & horizontal charge thrust)
    const lanceStartX = isWindup ? cx - 9 : isStrike ? cx - 2 : cx - 4;
    const lanceStartY = isWindup ? ry + 1 : isStrike ? ry + 2 : ry + 2;
    const lanceTipX = isWindup ? cx + 17 : isStrike ? cx + 28 : cx + 22;
    const lanceTipY = isWindup ? ry - 22 : isStrike ? ry - 3 : ry - 18;

    ctx.strokeStyle = '#6d4c41';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(lanceStartX, lanceStartY);
    ctx.lineTo(lanceTipX, lanceTipY);
    ctx.stroke();

    // Spearhead
    const angle = Math.atan2(lanceTipY - lanceStartY, lanceTipX - lanceStartX);
    ctx.save();
    ctx.translate(lanceTipX, lanceTipY);
    ctx.rotate(angle);
    ctx.fillStyle = '#f5f7f8';
    ctx.strokeStyle = '#455a64';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-1, -2.8);
    ctx.lineTo(-1, 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Pennant fluttering behind tip
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(-2, 0.5);
    ctx.lineTo(-10, 4.5);
    ctx.lineTo(-8, 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  // Humanoid legs
  ctx.strokeStyle = '#2b241d';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 2.5, footY - 9 + bob);
  ctx.lineTo(cx - 3.5 - stride, footY);
  ctx.moveTo(cx + 2.5, footY - 9 + bob);
  ctx.lineTo(cx + 3.5 + stride, footY);
  ctx.stroke();

  if (type === 'villager') {
    const ty = footY - 19 + bob;
    // Simple tunic
    ctx.fillStyle = fill;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - 5.5, ty, 11, 12, 3);
    ctx.fill();
    ctx.stroke();
    // Belt
    ctx.fillStyle = '#5d4037';
    ctx.fillRect(cx - 5.5, ty + 7, 11, 2.2);

    // Relaxed left arm
    ctx.strokeStyle = '#d9a982';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 5.5, ty + 3);
    ctx.lineTo(cx - 7.5, ty + 8.5);
    ctx.stroke();

    // Head
    ctx.fillStyle = '#f3caa2';
    ctx.beginPath();
    ctx.arc(cx, ty - 4.5, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6d4c41';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Headwear by role
    if (villagerRole === 'farmer' || villagerRole === 'forager' || villagerRole === 'fisher') {
      // Conical woven straw hat (nón lá)
      ctx.fillStyle = '#e5c16c';
      ctx.strokeStyle = '#8d6e35';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, ty - 12.5);
      ctx.lineTo(cx + 8.5, ty - 6);
      ctx.lineTo(cx - 8.5, ty - 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (villagerRole === 'lumberjack') {
      // Wrapped cloth headscarf tied around head (quấn khăn lên đầu)
      ctx.fillStyle = '#ece6d8';
      ctx.strokeStyle = '#8c7f6a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, ty - 5.8, 4.9, Math.PI * 0.92, Math.PI * 0.08);
      ctx.lineTo(cx + 5.2, ty - 5.4);
      ctx.lineTo(cx - 5.2, ty - 5.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Tied scarf knot & trailing cloth tails on back-left
      ctx.fillStyle = '#d8d0be';
      ctx.beginPath();
      ctx.arc(cx - 5.4, ty - 6.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ece6d8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - 5.8, ty - 5.8);
      ctx.lineTo(cx - 9, ty - 2.5);
      ctx.stroke();
    } else if (villagerRole === 'miner') {
      // Hair + dark slate miner headband (quấn băng trán tối màu)
      ctx.fillStyle = '#3e2723';
      ctx.beginPath();
      ctx.arc(cx, ty - 5.6, 4.5, Math.PI * 1.05, Math.PI * -0.05);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#263238';
      ctx.fillRect(cx - 4.8, ty - 7.4, 9.6, 2.5);
      ctx.strokeStyle = '#455a64';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx - 4.8, ty - 6.2);
      ctx.lineTo(cx - 7.8, ty - 4.4);
      ctx.stroke();
    } else if (villagerRole === 'hunter') {
      // Hair + warm leather hunter headband
      ctx.fillStyle = '#3e2723';
      ctx.beginPath();
      ctx.arc(cx, ty - 5.6, 4.5, Math.PI * 1.05, Math.PI * -0.05);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8d5524';
      ctx.fillRect(cx - 4.7, ty - 7.2, 9.4, 2.1);
    } else {
      // Bare head with neat dark brown hair (none & builder)
      ctx.fillStyle = '#3e2723';
      ctx.beginPath();
      ctx.arc(cx, ty - 5.6, 4.6, Math.PI * 1.02, Math.PI * -0.02);
      ctx.closePath();
      ctx.fill();
    }

    // Tool in right hand by role (animated for wind-up frame 2 & strike/work frame 3)
    if (villagerRole === 'none' || villagerRole === 'forager') {
      // Empty right arm (reaches forward when foraging/attacking)
      ctx.strokeStyle = '#d9a982';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(cx + 5.5, ty + 3);
      if (isWindup) {
        ctx.lineTo(cx + 12.5, ty - 1.5);
      } else if (isStrike) {
        ctx.lineTo(cx + 14.5, ty + 4.5);
      } else {
        ctx.lineTo(cx + 7.5, ty + 8.5);
      }
      ctx.stroke();
      return;
    }

    if (villagerRole === 'farmer') {
      // Hoe (cuốc): raised on wind-up, chopped into soil on strike
      ctx.save();
      const pivotX = cx + 5;
      const pivotY = ty + 6;
      ctx.translate(pivotX, pivotY);
      ctx.rotate(isWindup ? -0.78 : isStrike ? 1.05 : 0);
      ctx.strokeStyle = '#795548';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(8, -12);
      ctx.stroke();
      ctx.fillStyle = '#90a4ae';
      ctx.strokeStyle = '#37474f';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(7, -12.5);
      ctx.lineTo(12.5, -9.5);
      ctx.lineTo(10.8, -5.5);
      ctx.lineTo(6.2, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (villagerRole === 'lumberjack') {
      // Woodcutter axe (rìu): hoisted overhead on wind-up, chopped forward-down on strike
      ctx.save();
      ctx.translate(cx + 5, ty + 6);
      ctx.rotate(isWindup ? -1.05 : isStrike ? 0.95 : 0);
      ctx.strokeStyle = '#795548';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(7.5, -12);
      ctx.stroke();
      ctx.fillStyle = '#cfd8dc';
      ctx.strokeStyle = '#37474f';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(6, -11);
      ctx.quadraticCurveTo(13, -14, 12, -7);
      ctx.lineTo(6, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (villagerRole === 'miner') {
      // Pickaxe (cuốc chim): raised overhead on wind-up, slammed down on strike
      ctx.save();
      ctx.translate(cx + 5, ty + 6);
      ctx.rotate(isWindup ? -1.0 : isStrike ? 1.05 : 0);
      ctx.strokeStyle = '#6d4c41';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(7, -12);
      ctx.stroke();
      ctx.strokeStyle = '#b0bec5';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(2.2, -12.5);
      ctx.quadraticCurveTo(7.5, -15, 12.5, -8.5);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (villagerRole === 'builder') {
      // Wooden/iron mallet hammer (búa gỗ): lifted high then pounded down
      ctx.save();
      ctx.translate(cx + 5, ty + 5.5);
      ctx.rotate(isWindup ? -0.95 : isStrike ? 0.92 : 0);
      ctx.strokeStyle = '#795548';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(0, 1.5);
      ctx.lineTo(7, -9.5);
      ctx.stroke();
      ctx.fillStyle = '#8d6e63';
      ctx.strokeStyle = '#3e2723';
      ctx.lineWidth = 1;
      ctx.save();
      ctx.translate(7.5, -10);
      ctx.rotate(0.55);
      ctx.fillRect(-4.5, -2.6, 9, 5.2);
      ctx.strokeRect(-4.5, -2.6, 9, 5.2);
      ctx.restore();
      ctx.restore();
      return;
    }

    if (villagerRole === 'fisher') {
      // Curved bamboo fishing rod + bobbing line (cần câu)
      const tipY = isWindup ? ty - 14.5 : isStrike ? ty - 7.5 : ty - 11;
      const tipX = isStrike ? cx + 22.5 : cx + 21;
      ctx.strokeStyle = '#a1884f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + 5, ty + 7);
      ctx.quadraticCurveTo(cx + 13, tipY + 4, tipX, tipY);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(220, 240, 255, 0.85)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX, ty + (isStrike ? 8 : 5));
      ctx.stroke();
      return;
    }

    // Hunter: slender hunting spear (giáo săn) — pulled back on wind-up, thrust forward on strike
    ctx.save();
    if (isWindup) {
      ctx.translate(cx - 2, ty + 3);
      ctx.rotate(-0.42);
    } else if (isStrike) {
      ctx.translate(cx + 6, ty + 4);
      ctx.rotate(0.08);
    } else {
      ctx.translate(cx + 5, ty + 9);
      ctx.rotate(-1.05);
    }
    ctx.strokeStyle = '#6d4c41';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.fillStyle = '#d7dfe3';
    ctx.strokeStyle = '#455a64';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(13, -2.8);
    ctx.lineTo(13, 2.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (type === 'infantry') {
    const ty = footY - 21 + bob;
    // Armored tunic
    ctx.fillStyle = fill;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(cx - 6, ty, 12, 13, 3);
    ctx.fill();
    ctx.stroke();
    // Iron chest strap
    ctx.fillStyle = '#b0bec5';
    ctx.fillRect(cx - 4.5, ty + 2, 9, 4.5);

    // Head + Steel Helmet with crest
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(cx, ty - 4.5, 4.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#90a4ae';
    ctx.strokeStyle = '#263238';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, ty - 6, 5.2, Math.PI, 0);
    ctx.lineTo(cx + 5.5, ty - 4);
    ctx.lineTo(cx - 5.5, ty - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Crest
    ctx.fillStyle = trim;
    ctx.fillRect(cx - 1.2, ty - 13, 2.4, 4);

    // Round shield on left side (raised slightly during strike)
    const shieldY = ty + (isStrike ? 4.5 : 6);
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#cfd8dc';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(cx - 6.5, shieldY, 4.6, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.arc(cx - 6.5, shieldY, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Gleaming spear / halberd on right side (raised wind-up -> horizontal lunge thrust)
    if (isStrike) {
      ctx.strokeStyle = '#5d4037';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(cx - 1, ty + 4.5);
      ctx.lineTo(cx + 18, ty + 2);
      ctx.stroke();
      ctx.fillStyle = '#f5f7f8';
      ctx.strokeStyle = '#455a64';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx + 25, ty + 1.2);
      ctx.lineTo(cx + 16.5, ty - 1.5);
      ctx.lineTo(cx + 16.5, ty + 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (isWindup) {
      ctx.strokeStyle = '#5d4037';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + 2, footY - 4);
      ctx.lineTo(cx + 12, ty - 15);
      ctx.stroke();
      ctx.fillStyle = '#eceff1';
      ctx.strokeStyle = '#455a64';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx + 14.5, ty - 21);
      ctx.lineTo(cx + 14.5, ty - 12.5);
      ctx.lineTo(cx + 9.2, ty - 14.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#5d4037';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + 7, footY - 2);
      ctx.lineTo(cx + 9, ty - 14);
      ctx.stroke();
      ctx.fillStyle = '#eceff1';
      ctx.strokeStyle = '#455a64';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx + 9, ty - 20);
      ctx.lineTo(cx + 12, ty - 12);
      ctx.lineTo(cx + 6.5, ty - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    return;
  }

  // Archer
  const ty = footY - 20 + bob;
  // Quiver on back
  ctx.fillStyle = '#6d4c41';
  ctx.beginPath();
  ctx.roundRect(cx - 8, ty - 3, 4.5, 10, 1.5);
  ctx.fill();
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 7, ty - 3);
  ctx.lineTo(cx - 8, ty - 7);
  ctx.moveTo(cx - 5, ty - 3);
  ctx.lineTo(cx - 5, ty - 7);
  ctx.stroke();

  // Ranger cloak & tunic
  ctx.fillStyle = fill;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cx - 5.2, ty, 10.4, 12.5, 3);
  ctx.fill();
  ctx.stroke();

  // Head + pointed hood
  ctx.fillStyle = '#f3caa2';
  ctx.beginPath();
  ctx.arc(cx + 0.5, ty - 4.2, 4.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(cx - 5, ty - 4);
  ctx.quadraticCurveTo(cx - 3, ty - 12, cx + 4.5, ty - 7);
  ctx.lineTo(cx + 3, ty - 3);
  ctx.closePath();
  ctx.fill();

  // Curved wooden bow + animated full-draw (frame 2) & release (frame 3)
  const bowX = cx + (isStrike ? 8 : 6);
  ctx.strokeStyle = '#a66b38';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.arc(bowX, ty + 3, isWindup ? 8.4 : 9, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(240, 240, 230, 0.88)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  if (isWindup) {
    // String pulled back in a taut V
    ctx.moveTo(bowX + 1.2, ty - 5.3);
    ctx.lineTo(cx + 1.5, ty + 3);
    ctx.lineTo(bowX + 1.2, ty + 11.3);
  } else {
    ctx.moveTo(bowX + 1.4, ty - 5.8);
    ctx.lineTo(bowX + 1.4, ty + 11.8);
  }
  ctx.stroke();

  if (!isStrike) {
    // Nocked arrow (drawn further back on frame 2, gone on frame 3 release)
    ctx.strokeStyle = '#e8ecef';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(isWindup ? cx + 1.5 : cx + 4, ty + 3);
    ctx.lineTo(isWindup ? cx + 16 : cx + 17, ty + 3);
    ctx.stroke();
  } else {
    // Crisp bow-release glint
    ctx.strokeStyle = 'rgba(255, 243, 176, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bowX + 4, ty + 3);
    ctx.lineTo(bowX + 12, ty + 3);
    ctx.stroke();
  }
}

function drawWildlifeSprite(
  ctx: CanvasRenderingContext2D,
  kind: WildlifeKind,
  frame: 0 | 1,
  cx: number,
  footY: number
): void {
  const bob = frame === 0 ? 0 : -1.2;
  const step = frame === 0 ? -1.4 : 1.4;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx, footY + 1, kind === 'lion' ? 12 : 6.5, kind === 'lion' ? 5 : 3, 0, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'chicken') {
    // Feet
    ctx.strokeStyle = '#e67e22';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 2, footY - 4);
    ctx.lineTo(cx - 2 - step, footY + 1);
    ctx.moveTo(cx + 2, footY - 4);
    ctx.lineTo(cx + 2 + step, footY + 1);
    ctx.stroke();
    // Plump white body
    ctx.fillStyle = '#fdfaf0';
    ctx.strokeStyle = '#a89f8d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, footY - 7 + bob, 6.2, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Head
    ctx.beginPath();
    ctx.arc(cx + 5, footY - 11 + bob, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Red comb & orange beak
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.arc(cx + 5, footY - 14.5 + bob, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f39c12';
    ctx.beginPath();
    ctx.moveTo(cx + 8, footY - 11.5 + bob);
    ctx.lineTo(cx + 11.5, footY - 10 + bob);
    ctx.lineTo(cx + 8, footY - 9 + bob);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (kind === 'duck') {
    ctx.strokeStyle = '#e67e22';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 2, footY - 3);
    ctx.lineTo(cx - 2 - step, footY + 1);
    ctx.moveTo(cx + 2, footY - 3);
    ctx.lineTo(cx + 2 + step, footY + 1);
    ctx.stroke();
    // Mallard brown body
    ctx.fillStyle = '#a68b6b';
    ctx.strokeStyle = '#5c4935';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx - 1, footY - 6 + bob, 7.2, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Green head
    ctx.fillStyle = '#1f7a53';
    ctx.beginPath();
    ctx.arc(cx + 5.5, footY - 10.5 + bob, 3.3, 0, Math.PI * 2);
    ctx.fill();
    // Flat yellow bill
    ctx.fillStyle = '#f1c40f';
    ctx.beginPath();
    ctx.ellipse(cx + 10, footY - 10 + bob, 3, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Lion (tawny predator with lush mane)
  ctx.strokeStyle = '#b97729';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 6, footY - 6);
  ctx.lineTo(cx - 8 - step, footY + 1);
  ctx.moveTo(cx + 5, footY - 6);
  ctx.lineTo(cx + 7 + step, footY + 1);
  ctx.stroke();

  // Body
  ctx.fillStyle = '#d99b38';
  ctx.strokeStyle = '#6e4212';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(cx - 1, footY - 9 + bob, 10, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tail
  ctx.strokeStyle = '#b97729';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - 10, footY - 10 + bob);
  ctx.quadraticCurveTo(cx - 16, footY - 15 + bob, cx - 14, footY - 6 + bob);
  ctx.stroke();

  // Mane
  ctx.fillStyle = '#7c3f14';
  ctx.beginPath();
  ctx.arc(cx + 7, footY - 12 + bob, 6.2, 0, Math.PI * 2);
  ctx.fill();
  // Face
  ctx.fillStyle = '#e5a948';
  ctx.beginPath();
  ctx.arc(cx + 8.5, footY - 11.5 + bob, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2d1a0a';
  ctx.fillRect(cx + 10.5, footY - 11.5 + bob, 2, 1.5);
}

function drawResourceSprite(
  ctx: CanvasRenderingContext2D,
  kind: ResourceSourceKind,
  w: number,
  h: number
): void {
  const cx = w * 0.5;

  if (kind === 'tree') {
    const baseY = 58;
    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + 3, baseY + 2, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    // Trunk
    ctx.fillStyle = '#5d3e24';
    ctx.strokeStyle = '#332011';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - 4.5, baseY - 22, 9, 24, 2);
    ctx.fill();
    ctx.stroke();
    // 3-tier lush pine/oak canopy
    const puffs = [
      { dx: -10, dy: -24, r: 12, col: '#1f5e35' },
      { dx: 10, dy: -23, r: 12, col: '#1b532f' },
      { dx: 0, dy: -31, r: 15, col: '#287542' },
      { dx: -6, dy: -38, r: 11, col: '#318a4f' },
      { dx: 6, dy: -37, r: 10, col: '#297a45' },
      { dx: 0, dy: -46, r: 10, col: '#3da05d' },
    ];
    for (const p of puffs) {
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(cx + p.dx, baseY + p.dy, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sunlit highlight dots
    ctx.fillStyle = 'rgba(152, 232, 148, 0.35)';
    ctx.beginPath();
    ctx.arc(cx - 4, baseY - 46, 5, 0, Math.PI * 2);
    ctx.arc(cx + 4, baseY - 34, 4, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (kind === 'berry') {
    const baseY = 30;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    const bushes = [
      { dx: -8, dy: -4, r: 9, col: '#276b3b' },
      { dx: 8, dy: -4, r: 9, col: '#215d33' },
      { dx: 0, dy: -9, r: 11, col: '#328249' },
    ];
    for (const b of bushes) {
      ctx.fillStyle = b.col;
      ctx.beginPath();
      ctx.arc(cx + b.dx, baseY + b.dy, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    const berries = [
      [-9, -6],
      [-3, -12],
      [4, -14],
      [9, -7],
      [1, -5],
      [-6, -1],
      [6, -2],
    ];
    for (const [dx, dy] of berries) {
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.arc(cx + dx!, baseY + dy!, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffb8b8';
      ctx.beginPath();
      ctx.arc(cx + dx! - 0.8, baseY + dy! - 0.8, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (kind === 'fish') {
    const cy = h * 0.52;
    // Ripples
    ctx.strokeStyle = 'rgba(180, 238, 255, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 17, 7.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(215, 248, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 10, 4.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Two leaping silvery fish
    const drawFish = (fx: number, fy: number, dir: number): void => {
      ctx.fillStyle = '#7dd3fc';
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(fx, fy, 6.2, 2.8, dir * -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(fx - dir * 5.5, fy);
      ctx.lineTo(fx - dir * 9.5, fy - 3);
      ctx.lineTo(fx - dir * 9.5, fy + 3);
      ctx.closePath();
      ctx.fill();
    };
    drawFish(cx - 4, cy - 3, 1);
    drawFish(cx + 6, cy + 4, -1);
    return;
  }

  if (kind === 'gold' || kind === 'stone') {
    const baseY = 33;
    const isGold = kind === 'gold';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, 20, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Multi-faceted rock chunks
    const rocks = [
      { dx: -9, dy: 0, hw: 11, hh: 6, h: 11 },
      { dx: 10, dy: 1, hw: 10, hh: 5.5, h: 9 },
      { dx: 0, dy: -2, hw: 13, hh: 7, h: 16 },
    ];
    for (const r of rocks) {
      drawIsoPrism(
        ctx,
        cx + r.dx,
        baseY + r.dy,
        r.hw,
        r.hh,
        r.h,
        isGold ? '#b98810' : '#7b8794',
        isGold ? '#8d6409' : '#5e6a76',
        isGold ? '#f4d03f' : '#cbd2d9',
        isGold ? '#4d3504' : '#2f3942'
      );
    }
    if (isGold) {
      // Sparkling gold crystal flecks
      ctx.fillStyle = '#fff9c4';
      ctx.beginPath();
      ctx.arc(cx - 3, baseY - 14, 2.2, 0, Math.PI * 2);
      ctx.arc(cx + 6, baseY - 8, 1.8, 0, Math.PI * 2);
      ctx.arc(cx - 9, baseY - 9, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Hunted meat carcasses
  const baseY = 22;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 2, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kind === 'carcass_lion' ? '#b83227' : '#d65a47';
  ctx.strokeStyle = '#5c1a14';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(cx, baseY - 2, kind === 'carcass_lion' ? 11 : 8, 5.2, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Bone tip
  ctx.fillStyle = '#f8f5ec';
  ctx.beginPath();
  ctx.arc(cx + 8, baseY - 4, 2.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawBuildingSprite(
  ctx: CanvasRenderingContext2D,
  type: BuildingType,
  palette: (typeof PLAYER_COLORS)[PlayerColorId],
  cx: number,
  cy: number
): void {
  const fill = hexToCss(palette.fill);
  const roof = hexToCss(palette.roof);
  const dark = hexToCss(palette.dark);
  const trim = hexToCss(palette.trim);
  const tileHW = ISO_CONFIG.tileWidth * 0.5;
  const tileHH = ISO_CONFIG.tileHeight * 0.5;

  if (type === 'farm') {
    const hw = tileHW * 1.92;
    const hh = tileHH * 1.92;
    // Rich tilled soil base
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fillStyle = '#6e4f2c';
    ctx.fill();

    // Clip crop furrows strictly inside the 2x2 isometric soil diamond
    ctx.save();
    ctx.clip();
    const diamondPoint = (u: number, v: number): { x: number; y: number } => ({
      x: cx + (u - v) * hw,
      y: cy + (u + v - 1) * hh,
    });
    const rowCount = 7;
    for (let i = 0; i < rowCount; i += 1) {
      const v = 0.14 + (i / (rowCount - 1)) * 0.72;
      const start = diamondPoint(0.11, v);
      const end = diamondPoint(0.89, v);
      ctx.strokeStyle = i % 2 === 0 ? '#c9a236' : '#85a638';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }
    ctx.restore();

    // Crisp outer border
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.strokeStyle = '#47311a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Small wooden corner posts
    const posts = [
      [cx, cy - hh + 3],
      [cx + hw - 5, cy],
      [cx, cy + hh - 3],
      [cx - hw + 5, cy],
    ];
    ctx.fillStyle = '#8b5e34';
    for (const [px, py] of posts) {
      ctx.fillRect(px! - 2, py! - 7, 4, 7);
    }
    return;
  }

  if (type === 'tower') {
    const hw = tileHW * 0.78;
    const hh = tileHH * 0.78;
    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy + 3, hw * 1.15, hh * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tall stone shaft
    drawIsoPrism(ctx, cx, cy, hw * 0.78, hh * 0.78, 52, '#8d99a6', '#677482', '#b3bec9');
    // Arrow slits
    ctx.fillStyle = '#1b222c';
    ctx.fillRect(cx - 11, cy - 30, 3, 9);
    ctx.fillRect(cx + 8, cy - 30, 3, 9);
    // Wider crenellated parapet top
    drawIsoPrism(ctx, cx, cy - 50, hw * 0.96, hh * 0.96, 11, '#798594', '#586472', roof);
    // Faction banner & flagpole
    drawFlag(ctx, cx, cy - 62, 20, fill, trim);
    return;
  }

  if (type === 'house') {
    const hw = tileHW * 1.48;
    const hh = tileHH * 1.48;
    // Ground foundation pad
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy + 4, hw * 0.95, hh * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    // Plaster & timber cottage walls
    drawIsoPrism(ctx, cx, cy, hw * 0.78, hh * 0.78, 22, '#e2d4b7', '#c5b494', '#d8c8a8');
    // Timber cross-beams + warm window
    ctx.fillStyle = '#5c4028';
    ctx.fillRect(cx - 12, cy - 14, 7, 13);
    ctx.fillStyle = '#f9e79f';
    ctx.fillRect(cx + 8, cy - 14, 7, 6);
    ctx.strokeStyle = '#5c4028';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx + 8, cy - 14, 7, 6);

    // Pitched faction-trimmed roof
    drawGableRoof(ctx, cx, cy - 22, hw * 0.88, hh * 0.88, 22, roof, dark, trim);
    return;
  }

  if (type === 'storage') {
    const hw = tileHW * 1.56;
    const hh = tileHH * 1.56;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy + 4, hw * 0.96, hh * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    // Timber warehouse body
    drawIsoPrism(ctx, cx, cy, hw * 0.82, hh * 0.82, 24, '#9c6e44', '#7a5230', '#b58456');
    // Wide barn doors
    ctx.fillStyle = '#4e331c';
    ctx.fillRect(cx - 14, cy - 16, 11, 16);
    // Stacked resource crates outside
    drawIsoPrism(ctx, cx + 16, cy + 6, 8, 4.5, 8, '#c69358', '#9e6f3d', '#dfb278');
    // Sloped faction canopy roof
    drawGableRoof(ctx, cx, cy - 24, hw * 0.9, hh * 0.9, 17, roof, dark, trim);
    drawFlag(ctx, cx - 18, cy - 30, 14, fill, trim);
    return;
  }

  // 3x3 Buildings
  const hw = tileHW * 2.52;
  const hh = tileHH * 2.52;

  // Cobblestone courtyard footprint
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
  ctx.fillStyle = 'rgba(42, 46, 52, 0.45)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(210, 195, 160, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (type === 'town_center') {
    // Lower fortified stone keep
    drawIsoPrism(ctx, cx, cy - 2, hw * 0.78, hh * 0.78, 30, '#d8d2c5', '#b4ada0', '#e8e2d5');
    // Grand arched wooden gate
    ctx.fillStyle = '#4a2e19';
    ctx.beginPath();
    ctx.arc(cx - 14, cy - 8, 9, Math.PI, 0);
    ctx.lineTo(cx - 5, cy + 6);
    ctx.lineTo(cx - 23, cy + 6);
    ctx.closePath();
    ctx.fill();
    // Main roof tier
    drawGableRoof(ctx, cx, cy - 32, hw * 0.84, hh * 0.84, 24, roof, dark, trim);
    // Upper bell turret
    drawIsoPrism(ctx, cx, cy - 52, hw * 0.34, hh * 0.34, 22, '#e6e0d2', '#bfb8aa', '#f5efe2');
    drawGableRoof(ctx, cx, cy - 74, hw * 0.4, hh * 0.4, 16, fill, roof, '#f9e79f');
    // Tall central faction banner
    drawFlag(ctx, cx, cy - 90, 22, fill, '#f9e79f');
    return;
  }

  if (type === 'barracks') {
    // Heavy stone-and-timber garrison hall
    drawIsoPrism(ctx, cx, cy - 2, hw * 0.76, hh * 0.76, 28, '#9098a3', '#6e7682', '#adb5bf');
    // Side wing
    drawIsoPrism(ctx, cx - 22, cy + 8, hw * 0.32, hh * 0.32, 20, '#8d6440', '#6d4b2d', '#a67b54');
    // Roof
    drawGableRoof(ctx, cx, cy - 30, hw * 0.82, hh * 0.82, 22, roof, dark, trim);
    // Display shields on wall
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#eceff1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx + 16, cy - 10, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawFlag(ctx, cx + 22, cy - 38, 18, fill, trim);
    return;
  }

  if (type === 'archery_range') {
    // Timber lodge on back half
    drawIsoPrism(ctx, cx - 10, cy - 10, hw * 0.56, hh * 0.56, 24, '#a67b52', '#825c39', '#bd9268');
    drawGableRoof(ctx, cx - 10, cy - 34, hw * 0.62, hh * 0.62, 18, roof, dark, trim);
    // Two bullseye archery targets in front courtyard!
    const drawTarget = (tx: number, ty: number): void => {
      ctx.strokeStyle = '#5c4028';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx - 4, ty + 8);
      ctx.lineTo(tx, ty - 2);
      ctx.lineTo(tx + 4, ty + 8);
      ctx.stroke();
      ctx.fillStyle = '#f8f9fa';
      ctx.beginPath();
      ctx.arc(tx, ty - 4, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2980b9';
      ctx.beginPath();
      ctx.arc(tx, ty - 4, 4.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.arc(tx, ty - 4, 2.2, 0, Math.PI * 2);
      ctx.fill();
    };
    drawTarget(cx + 24, cy + 8);
    drawTarget(cx + 6, cy + 18);
    drawFlag(ctx, cx - 10, cy - 52, 18, fill, trim);
    return;
  }

  // Stable
  drawIsoPrism(ctx, cx - 8, cy - 6, hw * 0.66, hh * 0.66, 26, '#8b5e34', '#694423', '#a67446');
  drawGableRoof(ctx, cx - 8, cy - 32, hw * 0.72, hh * 0.72, 20, roof, dark, trim);
  // Horse paddock wooden fence on front-right
  ctx.strokeStyle = '#79522e';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx + 8, cy + 20);
  ctx.lineTo(cx + 38, cy + 5);
  ctx.lineTo(cx + 38, cy - 6);
  ctx.moveTo(cx + 8, cy + 14);
  ctx.lineTo(cx + 38, cy - 1);
  ctx.stroke();
  // Golden hay bale
  drawIsoPrism(ctx, cx + 22, cy + 12, 9, 5, 7, '#d4ac0d', '#b7950b', '#f7dc6f');
  drawFlag(ctx, cx - 8, cy - 52, 18, fill, trim);
}

function drawFoundationSprite(
  ctx: CanvasRenderingContext2D,
  footprintTiles: number,
  palette: (typeof PLAYER_COLORS)[PlayerColorId],
  cx: number,
  cy: number
): void {
  const hw = ISO_CONFIG.tileWidth * 0.5 * footprintTiles * 0.92;
  const hh = ISO_CONFIG.tileHeight * 0.5 * footprintTiles * 0.92;
  const trim = hexToCss(palette.trim);

  // Cleared dirt construction plot
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
  ctx.fillStyle = 'rgba(138, 108, 72, 0.78)';
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Scaffolding corner poles & beams
  const poleH = footprintTiles === 1 ? 22 : footprintTiles === 2 ? 26 : 32;
  const corners = [
    [cx, cy - hh * 0.72],
    [cx + hw * 0.72, cy],
    [cx, cy + hh * 0.72],
    [cx - hw * 0.72, cy],
  ];
  ctx.strokeStyle = '#7d532d';
  ctx.lineWidth = 2.4;
  for (const [px, py] of corners) {
    ctx.beginPath();
    ctx.moveTo(px!, py!);
    ctx.lineTo(px!, py! - poleH);
    ctx.stroke();
  }
  // Cross rails
  ctx.strokeStyle = '#b98b56';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(corners[0]![0]!, corners[0]![1]! - poleH * 0.65);
  ctx.lineTo(corners[1]![0]!, corners[1]![1]! - poleH * 0.65);
  ctx.lineTo(corners[2]![0]!, corners[2]![1]! - poleH * 0.65);
  ctx.lineTo(corners[3]![0]!, corners[3]![1]! - poleH * 0.65);
  ctx.closePath();
  ctx.stroke();
}

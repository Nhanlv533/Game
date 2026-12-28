import type { GridPos, TilePos } from '../core';
import { CAMERA_CONFIG, ISO_CONFIG, MAP_CONFIG } from '../data/config';

export interface WorldPos {
  readonly wx: number;
  readonly wy: number;
}

export interface ScreenPos {
  readonly sx: number;
  readonly sy: number;
}

export interface IsoMetrics {
  readonly tileWidth: number;
  readonly tileHeight: number;
}

export interface CameraView {
  readonly centerX: number;
  readonly centerY: number;
  readonly zoom: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface WorldBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Projects continuous logical grid coordinates (x, y) to isometric world pixels (wx, wy).
 * Tile (tx, ty) occupies x in [tx, tx + 1), y in [ty, ty + 1) with top vertex at (tx, ty).
 */
export function gridToWorld(
  x: number,
  y: number,
  metrics: IsoMetrics = ISO_CONFIG
): WorldPos {
  const halfW = metrics.tileWidth * 0.5;
  const halfH = metrics.tileHeight * 0.5;
  return {
    wx: (x - y) * halfW,
    wy: (x + y) * halfH,
  };
}

/**
 * Inverse projection from isometric world pixels (wx, wy) back to continuous grid coordinates (x, y).
 */
export function worldToGrid(
  wx: number,
  wy: number,
  metrics: IsoMetrics = ISO_CONFIG
): GridPos {
  const halfW = metrics.tileWidth * 0.5;
  const halfH = metrics.tileHeight * 0.5;
  const wxNorm = wx / halfW;
  const wyNorm = wy / halfH;
  return {
    x: 0.5 * (wyNorm + wxNorm),
    y: 0.5 * (wyNorm - wxNorm),
  };
}

/**
 * Converts world coordinates (wx, wy) to an integer tile inside [0, mapWidth) x [0, mapHeight),
 * or returns null if the point falls outside the map boundaries.
 */
export function worldToTile(
  wx: number,
  wy: number,
  mapWidth: number = MAP_CONFIG.width,
  mapHeight: number = MAP_CONFIG.height,
  metrics: IsoMetrics = ISO_CONFIG
): TilePos | null {
  const grid = worldToGrid(wx, wy, metrics);
  const tx = Math.floor(grid.x);
  const ty = Math.floor(grid.y);
  if (tx < 0 || tx >= mapWidth || ty < 0 || ty >= mapHeight) {
    return null;
  }
  return { tx, ty };
}

/** Returns the world pixel coordinates of the center of tile (tx, ty). */
export function tileCenterToWorld(
  tx: number,
  ty: number,
  metrics: IsoMetrics = ISO_CONFIG
): WorldPos {
  return gridToWorld(tx + 0.5, ty + 0.5, metrics);
}

/** Returns the 4 diamond corner vertices (top, right, bottom, left) of tile (tx, ty) in world space. */
export function getTileDiamondVertices(
  tx: number,
  ty: number,
  metrics: IsoMetrics = ISO_CONFIG
): readonly [WorldPos, WorldPos, WorldPos, WorldPos] {
  return [
    gridToWorld(tx, ty, metrics),
    gridToWorld(tx + 1, ty, metrics),
    gridToWorld(tx + 1, ty + 1, metrics),
    gridToWorld(tx, ty + 1, metrics),
  ];
}

/**
 * Converts viewport screen coordinates (sx, sy) to world coordinates (wx, wy),
 * matching Phaser 3 Camera's center-origin zoom and centerOn(centerX, centerY).
 */
export function screenToWorld(sx: number, sy: number, camera: CameraView): WorldPos {
  return {
    wx: camera.centerX + (sx - camera.viewportWidth * 0.5) / camera.zoom,
    wy: camera.centerY + (sy - camera.viewportHeight * 0.5) / camera.zoom,
  };
}

/** Converts world coordinates (wx, wy) to viewport screen coordinates (sx, sy). */
export function worldToScreen(wx: number, wy: number, camera: CameraView): ScreenPos {
  return {
    sx: (wx - camera.centerX) * camera.zoom + camera.viewportWidth * 0.5,
    sy: (wy - camera.centerY) * camera.zoom + camera.viewportHeight * 0.5,
  };
}

/** Direct screen pixel (sx, sy) -> in-bounds tile (tx, ty), or null if outside map. */
export function screenToTile(
  sx: number,
  sy: number,
  camera: CameraView,
  mapWidth: number = MAP_CONFIG.width,
  mapHeight: number = MAP_CONFIG.height,
  metrics: IsoMetrics = ISO_CONFIG
): TilePos | null {
  const world = screenToWorld(sx, sy, camera);
  return worldToTile(world.wx, world.wy, mapWidth, mapHeight, metrics);
}

/** Projects the center of tile (tx, ty) to screen pixels (sx, sy). */
export function tileCenterToScreen(
  tx: number,
  ty: number,
  camera: CameraView,
  metrics: IsoMetrics = ISO_CONFIG
): ScreenPos {
  const world = tileCenterToWorld(tx, ty, metrics);
  return worldToScreen(world.wx, world.wy, camera);
}

/** Computes world bounding box for the full isometric map diamond with optional camera margin. */
export function getMapWorldBounds(
  mapWidth: number = MAP_CONFIG.width,
  mapHeight: number = MAP_CONFIG.height,
  metrics: IsoMetrics = ISO_CONFIG,
  marginPx: number = CAMERA_CONFIG.worldMarginPx
): WorldBounds {
  const halfW = metrics.tileWidth * 0.5;
  const halfH = metrics.tileHeight * 0.5;
  return {
    minX: -mapHeight * halfW - marginPx,
    maxX: mapWidth * halfW + marginPx,
    minY: -marginPx,
    maxY: (mapWidth + mapHeight) * halfH + marginPx,
  };
}

export function clampCameraCenter(
  centerX: number,
  centerY: number,
  bounds: WorldBounds
): { readonly centerX: number; readonly centerY: number } {
  return {
    centerX: clamp(centerX, bounds.minX, bounds.maxX),
    centerY: clamp(centerY, bounds.minY, bounds.maxY),
  };
}

/**
 * Pans camera in response to dragging the pointer by (deltaSx, deltaSy) screen pixels.
 * Dividing by zoom keeps the world point locked 1:1 under the cursor at every zoom level.
 */
export function panCameraByScreenDelta(
  camera: CameraView,
  deltaSx: number,
  deltaSy: number,
  bounds: WorldBounds
): CameraView {
  const nextCenter = clampCameraCenter(
    camera.centerX - deltaSx / camera.zoom,
    camera.centerY - deltaSy / camera.zoom,
    bounds
  );
  return {
    ...camera,
    centerX: nextCenter.centerX,
    centerY: nextCenter.centerY,
  };
}

/**
 * Zooms camera toward targetZoom while keeping the world point under (anchorSx, anchorSy) stationary.
 */
export function zoomCameraAtScreenPoint(
  camera: CameraView,
  targetZoom: number,
  anchorSx: number,
  anchorSy: number,
  bounds: WorldBounds,
  minZoom: number = CAMERA_CONFIG.minZoom,
  maxZoom: number = CAMERA_CONFIG.maxZoom
): CameraView {
  const newZoom = clamp(targetZoom, minZoom, maxZoom);
  if (newZoom === camera.zoom) {
    return camera;
  }

  const worldUnderAnchor = screenToWorld(anchorSx, anchorSy, camera);
  const rawCenterX = worldUnderAnchor.wx - (anchorSx - camera.viewportWidth * 0.5) / newZoom;
  const rawCenterY = worldUnderAnchor.wy - (anchorSy - camera.viewportHeight * 0.5) / newZoom;
  const clamped = clampCameraCenter(rawCenterX, rawCenterY, bounds);

  return {
    ...camera,
    zoom: newZoom,
    centerX: clamped.centerX,
    centerY: clamped.centerY,
  };
}

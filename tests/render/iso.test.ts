import { describe, expect, it } from 'vitest';
import { CAMERA_CONFIG, ISO_CONFIG, MAP_CONFIG } from '../../src/data/config';
import {
  getMapWorldBounds,
  gridToWorld,
  panCameraByScreenDelta,
  screenToTile,
  screenToWorld,
  tileCenterToScreen,
  tileCenterToWorld,
  worldToGrid,
  worldToScreen,
  worldToTile,
  zoomCameraAtScreenPoint,
  type CameraView,
} from '../../src/render/iso';

const VIEWPORT_W = 1280;
const VIEWPORT_H = 720;
const MAP_W = MAP_CONFIG.width;
const MAP_H = MAP_CONFIG.height;
const BOUNDS = getMapWorldBounds(MAP_W, MAP_H, ISO_CONFIG);

function makeCamera(centerX: number, centerY: number, zoom: number): CameraView {
  return {
    centerX,
    centerY,
    zoom,
    viewportWidth: VIEWPORT_W,
    viewportHeight: VIEWPORT_H,
  };
}

describe('Isometric coordinate transforms (screen <-> world <-> grid)', () => {
  it('round-trips gridToWorld and worldToGrid accurately', () => {
    const samplePoints = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 31.75, y: 18.25 },
      { x: 63.99, y: 0.01 },
      { x: 0.01, y: 63.99 },
      { x: 63.99, y: 63.99 },
    ];

    for (const pt of samplePoints) {
      const world = gridToWorld(pt.x, pt.y, ISO_CONFIG);
      const back = worldToGrid(world.wx, world.wy, ISO_CONFIG);
      expect(back.x).toBeCloseTo(pt.x, 10);
      expect(back.y).toBeCloseTo(pt.y, 10);
    }
  });

  it('picks all 4 map corner and border tiles accurately and returns null just outside edges', () => {
    const edgeTiles = [
      { tx: 0, ty: 0 },
      { tx: MAP_W - 1, ty: 0 },
      { tx: 0, ty: MAP_H - 1 },
      { tx: MAP_W - 1, ty: MAP_H - 1 },
      { tx: 0, ty: 31 },
      { tx: MAP_W - 1, ty: 31 },
      { tx: 31, ty: 0 },
      { tx: 31, ty: MAP_H - 1 },
    ];

    // Check interior points close to all 4 edges of each border tile
    const subOffsets = [
      [0.5, 0.5],
      [0.05, 0.05],
      [0.95, 0.05],
      [0.05, 0.95],
      [0.95, 0.95],
    ] as const;

    for (const tile of edgeTiles) {
      for (const [ox, oy] of subOffsets) {
        const w = gridToWorld(tile.tx + ox, tile.ty + oy, ISO_CONFIG);
        expect(worldToTile(w.wx, w.wy, MAP_W, MAP_H, ISO_CONFIG)).toEqual(tile);
      }
    }

    // Points strictly outside each of the 4 boundaries must return null
    const outsidePoints = [
      gridToWorld(-0.01, 0.5, ISO_CONFIG),
      gridToWorld(0.5, -0.01, ISO_CONFIG),
      gridToWorld(-0.01, -0.01, ISO_CONFIG),
      gridToWorld(MAP_W + 0.01, 0.5, ISO_CONFIG),
      gridToWorld(0.5, MAP_H + 0.01, ISO_CONFIG),
      gridToWorld(MAP_W + 0.01, MAP_H + 0.01, ISO_CONFIG),
      gridToWorld(MAP_W, 31.5, ISO_CONFIG),
      gridToWorld(31.5, MAP_H, ISO_CONFIG),
    ];

    for (const out of outsidePoints) {
      expect(worldToTile(out.wx, out.wy, MAP_W, MAP_H, ISO_CONFIG)).toBeNull();
    }
  });

  it('round-trips screen <-> tile at minZoom, defaultZoom, and maxZoom including edge tiles', () => {
    const zoomLevels = [
      CAMERA_CONFIG.minZoom,
      CAMERA_CONFIG.defaultZoom,
      CAMERA_CONFIG.maxZoom,
    ];

    const targetTiles = [
      { tx: 0, ty: 0 },
      { tx: MAP_W - 1, ty: 0 },
      { tx: 0, ty: MAP_H - 1 },
      { tx: MAP_W - 1, ty: MAP_H - 1 },
      { tx: 10, ty: 53 },
      { tx: 32, ty: 32 },
      { tx: 53, ty: 10 },
    ];

    for (const zoom of zoomLevels) {
      for (const tile of targetTiles) {
        // Place camera slightly off-center from the tile to simulate real panning
        const tileWorld = tileCenterToWorld(tile.tx, tile.ty, ISO_CONFIG);
        const cam = makeCamera(tileWorld.wx + 135, tileWorld.wy - 82, zoom);

        const screen = tileCenterToScreen(tile.tx, tile.ty, cam, ISO_CONFIG);
        const picked = screenToTile(screen.sx, screen.sy, cam, MAP_W, MAP_H, ISO_CONFIG);
        expect(picked).toEqual(tile);

        // Verify world <-> screen precision at this zoom
        const backWorld = screenToWorld(screen.sx, screen.sy, cam);
        expect(backWorld.wx).toBeCloseTo(tileWorld.wx, 8);
        expect(backWorld.wy).toBeCloseTo(tileWorld.wy, 8);
        const backScreen = worldToScreen(backWorld.wx, backWorld.wy, cam);
        expect(backScreen.sx).toBeCloseTo(screen.sx, 8);
        expect(backScreen.sy).toBeCloseTo(screen.sy, 8);
      }
    }
  });

  it('returns null when clicking just outside corner tiles at minZoom and maxZoom', () => {
    const zoomLevels = [CAMERA_CONFIG.minZoom, CAMERA_CONFIG.maxZoom];
    const outsideGridCoords = [
      { x: -0.05, y: 0.5 },
      { x: 0.5, y: -0.05 },
      { x: MAP_W + 0.05, y: 0.5 },
      { x: 0.5, y: MAP_H + 0.05 },
      { x: MAP_W + 0.05, y: MAP_H + 0.05 },
    ];

    for (const zoom of zoomLevels) {
      for (const pt of outsideGridCoords) {
        const world = gridToWorld(pt.x, pt.y, ISO_CONFIG);
        const cam = makeCamera(world.wx, world.wy, zoom);
        const screen = worldToScreen(world.wx, world.wy, cam);
        expect(screenToTile(screen.sx, screen.sy, cam, MAP_W, MAP_H, ISO_CONFIG)).toBeNull();
      }
    }
  });

  it('clamps zoom to [minZoom, maxZoom] and preserves the tile under cursor when zooming', () => {
    const centerWorld = tileCenterToWorld(32, 32, ISO_CONFIG);
    const initialCam = makeCamera(centerWorld.wx, centerWorld.wy, CAMERA_CONFIG.defaultZoom);

    // Off-center cursor position
    const anchorSx = 920;
    const anchorSy = 210;
    const worldBefore = screenToWorld(anchorSx, anchorSy, initialCam);
    const tileBefore = screenToTile(anchorSx, anchorSy, initialCam, MAP_W, MAP_H, ISO_CONFIG);
    expect(tileBefore).not.toBeNull();

    // Zoom way beyond max -> must clamp to maxZoom and keep tile under cursor identical
    const zoomedMax = zoomCameraAtScreenPoint(
      initialCam,
      CAMERA_CONFIG.maxZoom * 4,
      anchorSx,
      anchorSy,
      BOUNDS
    );
    expect(zoomedMax.zoom).toBe(CAMERA_CONFIG.maxZoom);
    const worldAtMax = screenToWorld(anchorSx, anchorSy, zoomedMax);
    expect(worldAtMax.wx).toBeCloseTo(worldBefore.wx, 6);
    expect(worldAtMax.wy).toBeCloseTo(worldBefore.wy, 6);
    expect(screenToTile(anchorSx, anchorSy, zoomedMax, MAP_W, MAP_H, ISO_CONFIG)).toEqual(
      tileBefore
    );

    // Zoom way below min -> must clamp to minZoom and still keep tile under cursor identical
    const zoomedMin = zoomCameraAtScreenPoint(
      zoomedMax,
      CAMERA_CONFIG.minZoom * 0.2,
      anchorSx,
      anchorSy,
      BOUNDS
    );
    expect(zoomedMin.zoom).toBe(CAMERA_CONFIG.minZoom);
    const worldAtMin = screenToWorld(anchorSx, anchorSy, zoomedMin);
    expect(worldAtMin.wx).toBeCloseTo(worldBefore.wx, 6);
    expect(worldAtMin.wy).toBeCloseTo(worldBefore.wy, 6);
    expect(screenToTile(anchorSx, anchorSy, zoomedMin, MAP_W, MAP_H, ISO_CONFIG)).toEqual(
      tileBefore
    );
  });

  it('pans 1:1 with pointer screen delta across minZoom, defaultZoom, and maxZoom and clamps to bounds', () => {
    const centerWorld = tileCenterToWorld(32, 32, ISO_CONFIG);
    const dragDx = 180;
    const dragDy = -95;
    const grabSx = 400;
    const grabSy = 300;

    for (const zoom of [CAMERA_CONFIG.minZoom, CAMERA_CONFIG.defaultZoom, CAMERA_CONFIG.maxZoom]) {
      const cam = makeCamera(centerWorld.wx, centerWorld.wy, zoom);
      const grabbedWorld = screenToWorld(grabSx, grabSy, cam);
      const grabbedTile = screenToTile(grabSx, grabSy, cam, MAP_W, MAP_H, ISO_CONFIG);

      const panned = panCameraByScreenDelta(cam, dragDx, dragDy, BOUNDS);
      const worldAfterDrag = screenToWorld(grabSx + dragDx, grabSy + dragDy, panned);
      const tileAfterDrag = screenToTile(
        grabSx + dragDx,
        grabSy + dragDy,
        panned,
        MAP_W,
        MAP_H,
        ISO_CONFIG
      );

      expect(worldAfterDrag.wx).toBeCloseTo(grabbedWorld.wx, 6);
      expect(worldAfterDrag.wy).toBeCloseTo(grabbedWorld.wy, 6);
      expect(tileAfterDrag).toEqual(grabbedTile);
    }

    // Extreme pan must clamp cleanly inside world bounds
    const baseCam = makeCamera(centerWorld.wx, centerWorld.wy, 1.0);
    const clampedRight = panCameraByScreenDelta(baseCam, -99999, -99999, BOUNDS);
    expect(clampedRight.centerX).toBe(BOUNDS.maxX);
    expect(clampedRight.centerY).toBe(BOUNDS.maxY);

    const clampedLeft = panCameraByScreenDelta(baseCam, 99999, 99999, BOUNDS);
    expect(clampedLeft.centerX).toBe(BOUNDS.minX);
    expect(clampedLeft.centerY).toBe(BOUNDS.minY);
  });
});

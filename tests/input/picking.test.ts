import { describe, expect, it } from 'vitest';
import { createBuilding, createResourceNode, createUnit, createWildlife } from '../../src/core';
import { ISO_CONFIG, SELECTION_CONFIG } from '../../src/data/config';
import {
  getUnitScreenRect,
  hitTestBuilding,
  pickTopEntityAtScreen,
  pickUnitTight,
  screenRectsIntersect,
  type ScreenRect,
} from '../../src/input/picking';
import { gridToWorld, tileCenterToWorld, worldToScreen, type CameraView } from '../../src/render/iso';

function makeView(zoom = 1): CameraView {
  const center = gridToWorld(20, 20, ISO_CONFIG);
  return {
    centerX: center.wx,
    centerY: center.wy,
    zoom,
    viewportWidth: 1280,
    viewportHeight: 720,
  };
}

describe('Precise tight sprite hitbox picking & box selection', () => {
  it('selects a unit only when clicking directly inside its tight sprite hitbox (zero magnetic pull on empty grass)', () => {
    for (const zoom of [1, 1.8]) {
      const view = makeView(zoom);
      const villager = createUnit(1, 0, 'villager', 20, 20);
      const world = gridToWorld(villager.x, villager.y, ISO_CONFIG);
      const bodyPt = worldToScreen(world.wx, world.wy - 14, view);

      const hit = pickTopEntityAtScreen(bodyPt.sx, bodyPt.sy, view, 0, {
        units: [villager],
        wildlife: [],
        buildings: [],
        resources: [],
      });
      expect(hit).toEqual({ kind: 'own_unit', unit: villager });

      // 13 world px horizontally away (well inside the old 18px magnetic circle, outside villager's 9px half-width)
      const nearGrass = worldToScreen(world.wx + 13, world.wy - 8, view);
      const miss = pickTopEntityAtScreen(nearGrass.sx, nearGrass.sy, view, 0, {
        units: [villager],
        wildlife: [],
        buildings: [],
        resources: [],
      });
      expect(miss).toBeNull();
    }
  });

  it('prefers visually front-most entities (higher isometric depth, and units over buildings behind them)', () => {
    const view = makeView(1);
    const backUnit = createUnit(1, 0, 'infantry', 20.0, 20.0);
    const frontUnit = createUnit(2, 0, 'infantry', 20.2, 20.2);
    const tc = createBuilding(10, 0, 'town_center', 18, 18, true);

    const frontWorld = gridToWorld(frontUnit.x, frontUnit.y, ISO_CONFIG);
    const overlapPt = worldToScreen(frontWorld.wx, frontWorld.wy - 15, view);

    // Front-most unit wins over back unit and Town Center behind it
    const pickedFront = pickTopEntityAtScreen(overlapPt.sx, overlapPt.sy, view, 0, {
      units: [backUnit, frontUnit],
      wildlife: [],
      buildings: [tc],
      resources: [],
    });
    expect(pickedFront).toEqual({ kind: 'own_unit', unit: frontUnit });

    // Clicking high on the Town Center roof above the units picks the Town Center
    const tcCenter = gridToWorld(tc.tx + tc.width * 0.5, tc.ty + tc.height * 0.5, ISO_CONFIG);
    const roofPt = worldToScreen(tcCenter.wx, tcCenter.wy - 58, view);
    const pickedRoof = pickTopEntityAtScreen(roofPt.sx, roofPt.sy, view, 0, {
      units: [backUnit, frontUnit],
      wildlife: [],
      buildings: [tc],
      resources: [],
    });
    expect(pickedRoof).toEqual({ kind: 'building', building: tc });
  });

  it('uses an exact 2x2 isometric diamond for Farms so empty corner grass outside the tilled plot never selects', () => {
    const view = makeView(1);
    const farm = createBuilding(20, 0, 'farm', 20, 20, true);
    const center = gridToWorld(farm.tx + 1, farm.ty + 1, ISO_CONFIG);

    // Inside farm diamond -> hit
    const inside = worldToScreen(center.wx, center.wy, view);
    expect(hitTestBuilding(farm, inside.sx, inside.sy, view)).toBe(true);

    // Bounding-box corner outside the isometric diamond -> miss!
    const hw = ISO_CONFIG.tileWidth * 0.5 * 1.92;
    const hh = ISO_CONFIG.tileHeight * 0.5 * 1.92;
    const outsideCorner = worldToScreen(center.wx + hw * 0.72, center.wy - hh * 0.72, view);
    expect(hitTestBuilding(farm, outsideCorner.sx, outsideCorner.sy, view)).toBe(false);
  });

  it('tightly picks resource sprites without selecting empty outer corners of the tile', () => {
    const view = makeView(1);
    const berry = createResourceNode(30, 'food', 20, 20, 150, 'berry');
    const center = tileCenterToWorld(berry.tx, berry.ty, ISO_CONFIG);

    const onBush = worldToScreen(center.wx, center.wy - 8, view);
    expect(
      pickTopEntityAtScreen(onBush.sx, onBush.sy, view, 0, {
        units: [],
        wildlife: [],
        buildings: [],
        resources: [berry],
      })
    ).toEqual({ kind: 'resource', resource: berry });

    // Outer tip of the 64px tile diamond (26px right of berry center, empty grass) -> miss!
    const emptyTileEdge = worldToScreen(center.wx + 26, center.wy, view);
    expect(
      pickTopEntityAtScreen(emptyTileEdge.sx, emptyTileEdge.sy, view, 0, {
        units: [],
        wildlife: [],
        buildings: [],
        resources: [berry],
      })
    ).toBeNull();
  });

  it('applies 0px tolerance on left-click and +3px right-click tolerance on moving enemy/wildlife targets', () => {
    const view = makeView(1);
    const enemy = createUnit(40, 1, 'cavalry', 20, 20);
    const lion = createWildlife(41, 'lion', 23, 20);
    const rect = getUnitScreenRect(enemy, view);

    // 2px outside right edge of enemy hitbox
    const nearEdgeX = rect.right + 2;
    const nearEdgeY = (rect.top + rect.bottom) * 0.5;

    // Left-click (0px pad): strictly misses
    expect(
      pickTopEntityAtScreen(nearEdgeX, nearEdgeY, view, 0, {
        units: [enemy],
        wildlife: [lion],
        buildings: [],
        resources: [],
      })
    ).toBeNull();

    // Right-click (+3px pad): cleanly hits moving enemy
    expect(
      pickUnitTight(
        nearEdgeX,
        nearEdgeY,
        view,
        [enemy],
        0,
        'enemy',
        SELECTION_CONFIG.rightClickPickPaddingPx
      )
    ).toBe(enemy);
  });

  it('matches drag-box selection against unit sprite rectangles accurately', () => {
    const view = makeView(1);
    const u = createUnit(50, 0, 'archer', 20, 20);
    const rect = getUnitScreenRect(u, view);

    // Drag box clipping only the upper head/torso intersects -> selected
    const headBox: ScreenRect = {
      left: rect.left - 10,
      right: rect.left + 4,
      top: rect.top - 10,
      bottom: rect.top + 6,
    };
    expect(screenRectsIntersect(headBox, rect)).toBe(true);

    // Drag box strictly outside on empty grass -> not selected
    const missBox: ScreenRect = {
      left: rect.right + 4,
      right: rect.right + 40,
      top: rect.top,
      bottom: rect.bottom,
    };
    expect(screenRectsIntersect(missBox, rect)).toBe(false);
  });
});

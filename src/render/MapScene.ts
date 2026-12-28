import Phaser from 'phaser';
import {
  FixedClock,
  type GameWorld,
  type TerrainType,
  type TilePos,
  type Unit,
} from '../core';
import type { BuildingType } from '../data/buildings';
import {
  CAMERA_CONFIG,
  ISO_CONFIG,
  SIMULATION_CONFIG,
  TERRAIN_VISUAL_CONFIG,
} from '../data/config';
import type { ResourcePool, ResourceType } from '../data/resources';
import {
  CameraController,
  SelectionController,
  type CameraSnapshot,
  type SelectionBoxRect,
} from '../input';
import {
  getMapWorldBounds,
  getTileDiamondVertices,
  gridToWorld,
  tileCenterToWorld,
  type CameraView,
} from './iso';
import { UnitRenderer } from './UnitRenderer';
import { WorldEntityRenderer } from './WorldEntityRenderer';

export interface HoverTileInfo {
  readonly tile: TilePos | null;
  readonly terrain: TerrainType | null;
  readonly resourceType: ResourceType | null;
  readonly buildingType: BuildingType | null;
  readonly pointerInsideCanvas: boolean;
}

export interface MapSceneCallbacks {
  readonly onHoverTile?: (info: HoverTileInfo) => void;
  readonly onSelectionChange?: (selectedUnits: readonly Unit[]) => void;
  readonly onSelectionBoxChange?: (box: SelectionBoxRect | null) => void;
  readonly onCameraChange?: (snapshot: CameraSnapshot) => void;
  readonly onResourcesChange?: (resources: Readonly<ResourcePool>) => void;
}

const LEFT_MAP_TEXTURE_KEY = 'iso-map-left';
const RIGHT_MAP_TEXTURE_KEY = 'iso-map-right';

export class MapScene extends Phaser.Scene {
  private readonly world: GameWorld;
  private readonly callbacks: MapSceneCallbacks;
  private readonly clock = new FixedClock();

  private cameraController!: CameraController;
  private selectionController!: SelectionController;
  private overlayGraphics!: Phaser.GameObjects.Graphics;
  private entityRenderer!: WorldEntityRenderer;
  private unitRenderer!: UnitRenderer;
  private hoveredTile: TilePos | null = null;
  private hoveredPointerInside = false;
  private selectedTile: TilePos | null = null;
  private overlayDirty = true;
  private lastResourceSnapshot = '';
  private gameSpeed: number = SIMULATION_CONFIG.defaultSpeed;

  constructor(world: GameWorld, callbacks: MapSceneCallbacks = {}) {
    super({ key: 'MapScene' });
    this.world = world;
    this.callbacks = callbacks;
  }

  create(): void {
    const gameMap = this.world.map;
    this.cameras.main.setBackgroundColor(TERRAIN_VISUAL_CONFIG.backgroundColor);

    this.bakeStaticMapTextures();

    this.overlayGraphics = this.add.graphics();
    this.overlayGraphics.setDepth(10);

    this.entityRenderer = new WorldEntityRenderer(this, 15);
    this.unitRenderer = new UnitRenderer(this, 20);

    const bounds = getMapWorldBounds(gameMap.width, gameMap.height, ISO_CONFIG);
    const homeWorld = tileCenterToWorld(gameMap.spawns[0].tx, gameMap.spawns[0].ty, ISO_CONFIG);

    const initialView: CameraView = {
      centerX: homeWorld.wx,
      centerY: homeWorld.wy,
      zoom: CAMERA_CONFIG.defaultZoom,
      viewportWidth: this.scale.width,
      viewportHeight: this.scale.height,
    };

    this.cameraController = new CameraController(
      this.game.canvas,
      initialView,
      bounds,
      {
        width: gameMap.width,
        height: gameMap.height,
        homeCenterX: homeWorld.wx,
        homeCenterY: homeWorld.wy,
      },
      {
        onCameraChange: (snapshot) => {
          this.syncPhaserCamera(snapshot.view);
          this.callbacks.onCameraChange?.(snapshot);
        },
        onHoverTile: (tile, pointerInsideCanvas) => {
          if (
            !tilesEqual(this.hoveredTile, tile) ||
            this.hoveredPointerInside !== pointerInsideCanvas
          ) {
            this.hoveredTile = tile;
            this.hoveredPointerInside = pointerInsideCanvas;
            this.overlayDirty = true;
            const terrain = tile ? gameMap.getTile(tile.tx, tile.ty) : null;
            const resource = tile ? this.world.getResourceAtTile(tile.tx, tile.ty) : undefined;
            const building = tile ? this.world.getBuildingAtTile(tile.tx, tile.ty) : undefined;
            this.callbacks.onHoverTile?.({
              tile,
              terrain,
              resourceType: resource?.type ?? null,
              buildingType: building?.type ?? null,
              pointerInsideCanvas,
            });
          }
        },
      }
    );

    this.selectionController = new SelectionController(
      this.game.canvas,
      0,
      gameMap.width,
      gameMap.height,
      {
        getCameraView: () => this.cameraController.getView(),
        isCameraPanning: () => this.cameraController.isCameraPanning(),
        isSpaceHeld: () => this.cameraController.isSpaceHeld(),
        getUnits: () => this.world.getUnits(),
        onSelectionChange: (selectedIds) => {
          const selectedUnits = selectedIds
            .map((id) => this.world.getUnit(id))
            .filter((u): u is Unit => u !== undefined);
          this.callbacks.onSelectionChange?.(selectedUnits);
        },
        onSelectionBoxChange: (box) => {
          this.callbacks.onSelectionBoxChange?.(box);
        },
        onSelectTile: (tile) => {
          this.selectedTile = tile;
          this.overlayDirty = true;
        },
        onFocusWorldPos: (wx, wy) => {
          this.cameraController.centerOnWorld(wx, wy);
        },
        onRightClickOrder: (unitIds, target, tile, worldPos) => {
          this.handleRightClickOrder(unitIds, target, tile, worldPos);
        },
        onIssueStop: (unitIds) => {
          this.world.enqueueCommand({
            type: 'stop',
            playerId: 0,
            unitIds,
          });
        },
      }
    );

    this.syncPhaserCamera(this.cameraController.getView());
    this.callbacks.onCameraChange?.({
      view: this.cameraController.getView(),
      edgeScrollEnabled: this.cameraController.isEdgeScrollEnabled(),
    });
    this.callbacks.onSelectionChange?.([]);
    this.emitResourcesIfChanged();

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.cameraController.setViewport(gameSize.width, gameSize.height);
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.selectionController.destroy();
      this.cameraController.destroy();
      this.entityRenderer.destroy();
      this.unitRenderer.destroy();
    });
  }

  override update(_time: number, delta: number): void {
    const stepped = this.clock.advance(
      delta,
      (_tick, dtSec) => {
        this.world.step(dtSec);
      },
      this.gameSpeed
    );

    if (stepped > 0) {
      this.emitResourcesIfChanged();
    }

    // Camera movement remains at real-time speed regardless of simulation speed
    this.cameraController.update(delta / 1000);

    if (this.overlayDirty) {
      this.redrawOverlay();
      this.overlayDirty = false;
    }

    this.entityRenderer.render(
      this.world.getBuildings(),
      this.world.getResources(),
      this.cameraController.getView()
    );

    this.unitRenderer.render(
      this.world.getUnits(),
      this.selectionController.getSelectedIds(),
      delta
    );
  }

  getGameSpeed(): number {
    return this.gameSpeed;
  }

  setGameSpeed(speed: number): number {
    const clamped = Math.max(
      SIMULATION_CONFIG.minSpeed,
      Math.min(SIMULATION_CONFIG.maxSpeed, Math.round(speed))
    );
    this.gameSpeed = clamped;
    return this.gameSpeed;
  }

  stepGameSpeed(delta: 1 | -1): number {
    return this.setGameSpeed(this.gameSpeed + delta);
  }

  cycleQuickGameSpeed(): number {
    const presets = SIMULATION_CONFIG.quickSpeedSteps;
    const next = presets.find((p) => p > this.gameSpeed) ?? presets[0];
    return this.setGameSpeed(next);
  }

  setEdgeScrollEnabled(enabled: boolean): void {
    this.cameraController?.setEdgeScrollEnabled(enabled);
  }

  isEdgeScrollEnabled(): boolean {
    return this.cameraController?.isEdgeScrollEnabled() ?? CAMERA_CONFIG.edgeScrollEnabledByDefault;
  }

  resetCameraToHome(): void {
    this.cameraController?.resetToHome();
  }

  zoomByStep(direction: 1 | -1): void {
    this.cameraController?.zoomAtViewportCenter(direction);
  }

  getCameraView(): CameraView {
    return this.cameraController.getView();
  }

  private handleRightClickOrder(
    unitIds: readonly number[],
    target: { readonly x: number; readonly y: number },
    tile: TilePos | null,
    worldPos: { readonly wx: number; readonly wy: number }
  ): void {
    const selectedUnits = unitIds
      .map((id) => this.world.getUnit(id))
      .filter((u): u is Unit => u !== undefined && u.playerId === 0);
    if (selectedUnits.length === 0) {
      return;
    }

    const villagerIds = selectedUnits.filter((u) => u.type === 'villager').map((u) => u.id);
    const nonVillagerIds = selectedUnits.filter((u) => u.type !== 'villager').map((u) => u.id);

    if (tile) {
      // 1. Right-click on a live resource node -> gather for villagers
      const resource = this.world.getResourceAtTile(tile.tx, tile.ty);
      if (resource && resource.remaining > 0 && villagerIds.length > 0) {
        this.world.enqueueCommand({
          type: 'gather',
          playerId: 0,
          unitIds: villagerIds,
          resourceId: resource.id,
        });
        if (nonVillagerIds.length > 0) {
          this.world.enqueueCommand({
            type: 'move',
            playerId: 0,
            unitIds: nonVillagerIds,
            target,
          });
        }
        const nodeWorld = tileCenterToWorld(resource.tx, resource.ty, ISO_CONFIG);
        this.unitRenderer.addMoveMarker(nodeWorld.wx, nodeWorld.wy);
        return;
      }

      // 2. Right-click on an owned dropoff building (Town Center) -> drop off cargo for carrying villagers
      const building = this.world.getBuildingAtTile(tile.tx, tile.ty);
      if (building && building.playerId === 0 && building.isDropoff) {
        const carrierIds = selectedUnits
          .filter((u) => u.type === 'villager' && u.carryAmount > 0)
          .map((u) => u.id);
        const otherIds = selectedUnits
          .filter((u) => !(u.type === 'villager' && u.carryAmount > 0))
          .map((u) => u.id);

        if (carrierIds.length > 0) {
          this.world.enqueueCommand({
            type: 'dropoff',
            playerId: 0,
            unitIds: carrierIds,
            buildingId: building.id,
          });
          if (otherIds.length > 0) {
            this.world.enqueueCommand({
              type: 'move',
              playerId: 0,
              unitIds: otherIds,
              target,
            });
          }
          this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy);
          return;
        }
      }
    }

    // 3. Default right-click -> move order
    this.world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds,
      target,
    });
    this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy);
  }

  private emitResourcesIfChanged(): void {
    const res = this.world.getPlayerResources(0);
    const key = `${res.wood}|${res.food}|${res.gold}|${res.stone}`;
    if (key !== this.lastResourceSnapshot) {
      this.lastResourceSnapshot = key;
      this.callbacks.onResourcesChange?.(res);
    }
  }

  private syncPhaserCamera(view: CameraView): void {
    const cam = this.cameras.main;
    cam.setZoom(view.zoom);
    cam.centerOn(view.centerX, view.centerY);
  }

  private bakeStaticMapTextures(): void {
    const gameMap = this.world.map;
    const halfW = ISO_CONFIG.tileWidth * 0.5;
    const halfH = ISO_CONFIG.tileHeight * 0.5;
    const leftWidth = gameMap.height * halfW;
    const rightWidth = gameMap.width * halfW;
    const totalHeight =
      (gameMap.width + gameMap.height) * halfH +
      TERRAIN_VISUAL_CONFIG.canvasTopPadding +
      TERRAIN_VISUAL_CONFIG.canvasBottomPadding;

    this.renderHalfTexture(
      LEFT_MAP_TEXTURE_KEY,
      leftWidth,
      totalHeight,
      -leftWidth,
      -TERRAIN_VISUAL_CONFIG.canvasTopPadding
    );
    this.renderHalfTexture(
      RIGHT_MAP_TEXTURE_KEY,
      rightWidth,
      totalHeight,
      0,
      -TERRAIN_VISUAL_CONFIG.canvasTopPadding
    );
  }

  private renderHalfTexture(
    key: string,
    width: number,
    height: number,
    worldOriginX: number,
    worldOriginY: number
  ): void {
    const gameMap = this.world.map;
    if (this.textures.exists(key)) {
      this.textures.remove(key);
    }

    const canvasTexture = this.textures.createCanvas(key, width, height);
    if (!canvasTexture) {
      throw new Error(`Failed to allocate CanvasTexture "${key}".`);
    }

    const ctx = canvasTexture.getContext();
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(-worldOriginX, -worldOriginY);

    const tileW = ISO_CONFIG.tileWidth;
    const tileH = ISO_CONFIG.tileHeight;

    for (let ty = 0; ty < gameMap.height; ty += 1) {
      for (let tx = 0; tx < gameMap.width; tx += 1) {
        const terrain = gameMap.getTile(tx, ty);
        if (!terrain) {
          continue;
        }
        const [top, right, bottom, left] = getTileDiamondVertices(tx, ty, ISO_CONFIG);

        if (right.wx < worldOriginX - tileW || left.wx > worldOriginX + width + tileW) {
          continue;
        }

        drawBaseDiamond(
          ctx,
          top.wx,
          top.wy,
          right.wx,
          right.wy,
          bottom.wx,
          bottom.wy,
          left.wx,
          left.wy,
          tx,
          ty,
          terrain
        );
        drawTerrainFeature(ctx, tx, ty, terrain, tileW, tileH);
      }
    }

    const topCorner = gridToWorld(0, 0, ISO_CONFIG);
    const rightCorner = gridToWorld(gameMap.width, 0, ISO_CONFIG);
    const bottomCorner = gridToWorld(gameMap.width, gameMap.height, ISO_CONFIG);
    const leftCorner = gridToWorld(0, gameMap.height, ISO_CONFIG);

    ctx.beginPath();
    ctx.moveTo(topCorner.wx, topCorner.wy);
    ctx.lineTo(rightCorner.wx, rightCorner.wy);
    ctx.lineTo(bottomCorner.wx, bottomCorner.wy);
    ctx.lineTo(leftCorner.wx, leftCorner.wy);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(244, 208, 63, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
    canvasTexture.refresh();

    this.add.image(worldOriginX, worldOriginY, key).setOrigin(0, 0).setDepth(0);
  }

  private redrawOverlay(): void {
    this.overlayGraphics.clear();

    if (this.hoveredTile && !tilesEqual(this.hoveredTile, this.selectedTile)) {
      this.drawTileHighlight(
        this.hoveredTile,
        TERRAIN_VISUAL_CONFIG.hoverFillColor,
        TERRAIN_VISUAL_CONFIG.hoverFillAlpha,
        TERRAIN_VISUAL_CONFIG.hoverStrokeColor,
        TERRAIN_VISUAL_CONFIG.hoverStrokeAlpha,
        1.75
      );
    }

    if (this.selectedTile) {
      this.drawTileHighlight(
        this.selectedTile,
        TERRAIN_VISUAL_CONFIG.selectedFillColor,
        TERRAIN_VISUAL_CONFIG.selectedFillAlpha,
        TERRAIN_VISUAL_CONFIG.selectedStrokeColor,
        TERRAIN_VISUAL_CONFIG.selectedStrokeAlpha,
        2.5
      );
    }
  }

  private drawTileHighlight(
    tile: TilePos,
    fillColor: number,
    fillAlpha: number,
    strokeColor: number,
    strokeAlpha: number,
    lineWidth: number
  ): void {
    const [top, right, bottom, left] = getTileDiamondVertices(tile.tx, tile.ty, ISO_CONFIG);

    this.overlayGraphics.fillStyle(fillColor, fillAlpha);
    this.overlayGraphics.beginPath();
    this.overlayGraphics.moveTo(top.wx, top.wy);
    this.overlayGraphics.lineTo(right.wx, right.wy);
    this.overlayGraphics.lineTo(bottom.wx, bottom.wy);
    this.overlayGraphics.lineTo(left.wx, left.wy);
    this.overlayGraphics.closePath();
    this.overlayGraphics.fillPath();

    this.overlayGraphics.lineStyle(lineWidth, strokeColor, strokeAlpha);
    this.overlayGraphics.strokePath();
  }
}

function tilesEqual(a: TilePos | null, b: TilePos | null): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return a.tx === b.tx && a.ty === b.ty;
}

function drawBaseDiamond(
  ctx: CanvasRenderingContext2D,
  topX: number,
  topY: number,
  rightX: number,
  rightY: number,
  bottomX: number,
  bottomY: number,
  leftX: number,
  leftY: number,
  tx: number,
  ty: number,
  terrain: TerrainType
): void {
  const isEven = (tx + ty) % 2 === 0;
  let fill: string;
  switch (terrain) {
    case 'grass':
      fill = isEven ? TERRAIN_VISUAL_CONFIG.grassLight : TERRAIN_VISUAL_CONFIG.grassDark;
      break;
    case 'forest':
      fill = TERRAIN_VISUAL_CONFIG.forestGround;
      break;
    case 'water':
      fill = isEven ? TERRAIN_VISUAL_CONFIG.waterDeep : TERRAIN_VISUAL_CONFIG.waterShallow;
      break;
    case 'cliff':
      fill = TERRAIN_VISUAL_CONFIG.cliffSideRight;
      break;
  }

  ctx.beginPath();
  ctx.moveTo(topX, topY);
  ctx.lineTo(rightX, rightY);
  ctx.lineTo(bottomX, bottomY);
  ctx.lineTo(leftX, leftY);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = TERRAIN_VISUAL_CONFIG.gridLineColor;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawTerrainFeature(
  ctx: CanvasRenderingContext2D,
  tx: number,
  ty: number,
  terrain: TerrainType,
  tileW: number,
  tileH: number
): void {
  if (terrain === 'grass' || terrain === 'forest') {
    return;
  }

  const center = tileCenterToWorld(tx, ty, ISO_CONFIG);

  if (terrain === 'water') {
    ctx.strokeStyle = TERRAIN_VISUAL_CONFIG.waterRipple;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(center.wx - tileW * 0.16, center.wy - 1);
    ctx.lineTo(center.wx + tileW * 0.12, center.wy - 1);
    ctx.moveTo(center.wx - tileW * 0.06, center.wy + 4);
    ctx.lineTo(center.wx + tileW * 0.18, center.wy + 4);
    ctx.stroke();
    return;
  }

  if (terrain === 'cliff') {
    const lift = 14;
    const hw = tileW * 0.36;
    const hh = tileH * 0.36;

    ctx.fillStyle = TERRAIN_VISUAL_CONFIG.cliffSideLeft;
    ctx.beginPath();
    ctx.moveTo(center.wx - hw, center.wy);
    ctx.lineTo(center.wx, center.wy + hh);
    ctx.lineTo(center.wx, center.wy + hh - lift);
    ctx.lineTo(center.wx - hw, center.wy - lift);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = TERRAIN_VISUAL_CONFIG.cliffSideRight;
    ctx.beginPath();
    ctx.moveTo(center.wx + hw, center.wy);
    ctx.lineTo(center.wx, center.wy + hh);
    ctx.lineTo(center.wx, center.wy + hh - lift);
    ctx.lineTo(center.wx + hw, center.wy - lift);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = TERRAIN_VISUAL_CONFIG.cliffTop;
    ctx.beginPath();
    ctx.moveTo(center.wx, center.wy - hh - lift);
    ctx.lineTo(center.wx + hw, center.wy - lift);
    ctx.lineTo(center.wx, center.wy + hh - lift);
    ctx.lineTo(center.wx - hw, center.wy - lift);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = TERRAIN_VISUAL_CONFIG.cliffHighlight;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

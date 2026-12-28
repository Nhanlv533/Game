import Phaser from 'phaser';
import {
  FixedClock,
  type GameWorld,
  type TerrainType,
  type TilePos,
  type Unit,
} from '../core';
import { CAMERA_CONFIG, ISO_CONFIG, TERRAIN_VISUAL_CONFIG } from '../data/config';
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

export interface MapSceneCallbacks {
  readonly onHoverTile?: (
    tile: TilePos | null,
    terrain: TerrainType | null,
    pointerInsideCanvas: boolean
  ) => void;
  readonly onSelectTile?: (tile: TilePos | null, terrain: TerrainType | null) => void;
  readonly onSelectionChange?: (selectedUnits: readonly Unit[]) => void;
  readonly onSelectionBoxChange?: (box: SelectionBoxRect | null) => void;
  readonly onCameraChange?: (snapshot: CameraSnapshot) => void;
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
  private unitRenderer!: UnitRenderer;
  private hoveredTile: TilePos | null = null;
  private hoveredPointerInside = false;
  private selectedTile: TilePos | null = null;
  private overlayDirty = true;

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
            this.callbacks.onHoverTile?.(tile, terrain, pointerInsideCanvas);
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
          const terrain = tile ? gameMap.getTile(tile.tx, tile.ty) : null;
          this.callbacks.onSelectTile?.(tile, terrain);
        },
        onFocusWorldPos: (wx, wy) => {
          this.cameraController.centerOnWorld(wx, wy);
        },
        onIssueMove: (unitIds, target, worldPos) => {
          this.world.enqueueCommand({
            type: 'move',
            playerId: 0,
            unitIds,
            target,
          });
          this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy);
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

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.cameraController.setViewport(gameSize.width, gameSize.height);
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.selectionController.destroy();
      this.cameraController.destroy();
      this.unitRenderer.destroy();
    });
  }

  override update(_time: number, delta: number): void {
    this.clock.advance(delta, (_tick, dtSec) => {
      this.world.step(dtSec);
    });

    this.cameraController.update(delta / 1000);

    if (this.overlayDirty) {
      this.redrawOverlay();
      this.overlayDirty = false;
    }

    this.unitRenderer.render(
      this.world.getUnits(),
      this.selectionController.getSelectedIds(),
      delta
    );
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

  getSelectedTile(): TilePos | null {
    return this.selectedTile;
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
  if (terrain === 'grass') {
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

  if (terrain === 'forest') {
    ctx.fillStyle = TERRAIN_VISUAL_CONFIG.forestTrunk;
    ctx.fillRect(center.wx - 2.5, center.wy - 6, 5, 9);

    ctx.fillStyle = TERRAIN_VISUAL_CONFIG.forestCanopyDark;
    ctx.beginPath();
    ctx.moveTo(center.wx, center.wy - 26);
    ctx.lineTo(center.wx + 13, center.wy - 4);
    ctx.lineTo(center.wx - 13, center.wy - 4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = TERRAIN_VISUAL_CONFIG.forestCanopyLight;
    ctx.beginPath();
    ctx.moveTo(center.wx, center.wy - 26);
    ctx.lineTo(center.wx + 9, center.wy - 9);
    ctx.lineTo(center.wx - 11, center.wy - 7);
    ctx.closePath();
    ctx.fill();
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

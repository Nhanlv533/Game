import Phaser from 'phaser';
import { AiController } from '../ai';
import {
  FixedClock,
  type Building,
  type CheatResourceTarget,
  type GameWorld,
  type GridPos,
  type MatchOutcome,
  type NotificationCode,
  type PopulationInfo,
  type ResourceNode,
  type TerrainType,
  type TilePos,
  type Unit,
  type Wildlife,
} from '../core';
import { BUILDING_STATS, type BuildingType } from '../data/buildings';
import type { SoundEffectId } from '../data/audio';
import {
  CAMERA_CONFIG,
  ISO_CONFIG,
  SIMULATION_CONFIG,
  TERRAIN_VISUAL_CONFIG,
} from '../data/config';
import type { MatchConfig, PlayerColorId } from '../data/match';
import type { ResourcePool, ResourceSourceKind, ResourceType } from '../data/resources';
import type { UnitType } from '../data/units';
import {
  CameraController,
  SelectionController,
  type CameraSnapshot,
  type SelectionBoxRect,
} from '../input';
import { FogRenderer } from './FogRenderer';
import {
  getMapWorldBounds,
  getTileDiamondVertices,
  gridToWorld,
  tileCenterToWorld,
  type CameraView,
} from './iso';
import { UnitRenderer } from './UnitRenderer';
import { WorldEntityRenderer, type PlacementPreviewState } from './WorldEntityRenderer';

export interface HoverTileInfo {
  readonly tile: TilePos | null;
  readonly terrain: TerrainType | null;
  readonly resourceType: ResourceType | null;
  readonly resourceSourceKind: ResourceSourceKind | null;
  readonly buildingType: BuildingType | null;
  readonly unexplored?: boolean;
  readonly pointerInsideCanvas: boolean;
}

export interface CommandPanelSyncState {
  readonly selectedUnits: readonly Unit[];
  readonly playerColorId: PlayerColorId;
  readonly selectedBuilding: Building | null;
  readonly selectedBuildingIsAlly: boolean;
  readonly selectedBuildingColorId: PlayerColorId;
  readonly selectedResource: ResourceNode | null;
  readonly inspectedEnemyUnit: Unit | null;
  readonly inspectedUnitIsAlly: boolean;
  readonly inspectedUnitColorId: PlayerColorId;
  readonly inspectedWildlife: Wildlife | null;
  readonly placementBuildingType: BuildingType | null;
  readonly attackMoveMode: boolean;
  readonly resources: Readonly<ResourcePool>;
  readonly playerAge: 1 | 2;
  readonly isAdvancingAge: boolean;
  readonly population: PopulationInfo;
}

export interface MapSceneCallbacks {
  readonly onHoverTile?: (info: HoverTileInfo) => void;
  readonly onSelectionChange?: (selectedUnits: readonly Unit[]) => void;
  readonly onSelectedBuildingChange?: (building: Building | null, isAlly: boolean) => void;
  readonly onSelectedResourceChange?: (resource: ResourceNode | null) => void;
  readonly onInspectedEnemyUnitChange?: (unit: Unit | null, isAlly: boolean) => void;
  readonly onInspectedWildlifeChange?: (animal: Wildlife | null) => void;
  readonly onSelectionBoxChange?: (box: SelectionBoxRect | null) => void;
  readonly onCameraChange?: (snapshot: CameraSnapshot) => void;
  readonly onResourcesChange?: (resources: Readonly<ResourcePool>) => void;
  readonly onPopulationChange?: (population: PopulationInfo) => void;
  readonly onAgeChange?: (age: 1 | 2) => void;
  readonly onNotification?: (code: NotificationCode) => void;
  readonly onCommandPanelSync?: (state: CommandPanelSyncState) => void;
  readonly onMatchOutcomeChange?: (outcome: MatchOutcome, player0WasEliminated: boolean) => void;
  readonly onSpectatorChange?: (spectating: boolean) => void;
  readonly onGameTimeChange?: (seconds: number) => void;
  readonly onIdleVillagerCountChange?: (count: number) => void;
  readonly onUserPauseChange?: (paused: boolean) => void;
  readonly onMinimapUpdate?: (
    world: GameWorld,
    view: CameraView,
    nowMs: number,
    force: boolean
  ) => void;
  readonly onSoundEffect?: (id: SoundEffectId) => void;
  readonly onFpsSample?: (fps: number, unitCount: number) => void;
}

const MAP_CHUNK_MAX_PX = 2048;
const ATTACK_MARKER_COLOR = 0xff6b6b;
const HUNT_MARKER_COLOR = 0xff9f43;

function getPlacementOriginTile(buildingType: BuildingType, cursorTile: TilePos): TilePos {
  const stats = BUILDING_STATS[buildingType];
  return {
    tx: cursorTile.tx - Math.floor((stats.width - 1) / 2),
    ty: cursorTile.ty - Math.floor((stats.height - 1) / 2),
  };
}

export class MapScene extends Phaser.Scene {
  private world: GameWorld;
  private matchConfig: MatchConfig | null;
  private readonly callbacks: MapSceneCallbacks;
  private readonly clock = new FixedClock();
  private aiControllers: AiController[] = [];

  private mapChunkImages: Phaser.GameObjects.Image[] = [];
  private mapChunkTextureKeys: string[] = [];
  private cameraController!: CameraController;
  private selectionController!: SelectionController;
  private overlayGraphics!: Phaser.GameObjects.Graphics;
  private entityRenderer!: WorldEntityRenderer;
  private unitRenderer!: UnitRenderer;
  private fogRenderer!: FogRenderer;
  private hoveredTile: TilePos | null = null;
  private hoveredPointerInside = false;
  private selectedTile: TilePos | null = null;
  private overlayDirty = true;
  private lastResourceSnapshot = '';
  private lastPopulationSnapshot = '';
  private lastCommandPanelSnapshot = '';
  private lastPlayerAge: 1 | 2 = 1;
  private lastMatchStatus: MatchOutcome['status'] = 'playing';
  private lastSpectating = false;
  private lastGameSecond = -1;
  private lastIdleVillagerCount = -1;
  private lastIdleVillagerId: number | null = null;
  private gameSpeed: number = SIMULATION_CONFIG.defaultSpeed;
  private menuPaused = false;
  private userPaused = false;
  private aiDisabled = false;
  private fpsEma = 60;
  private lastFpsEmitMs = 0;
  private sceneCreated = false;

  constructor(
    world: GameWorld,
    callbacks: MapSceneCallbacks = {},
    matchConfig: MatchConfig | null = null
  ) {
    super({ key: 'MapScene' });
    this.world = world;
    this.callbacks = callbacks;
    this.matchConfig = matchConfig;
    this.rebuildAiControllers();
  }

  private rebuildAiControllers(): void {
    this.aiControllers = [];
    const seedBase = this.world.map.seed;
    if (this.matchConfig) {
      let idx = 0;
      for (const slot of this.matchConfig.players) {
        if (slot.isHuman) continue;
        idx += 1;
        this.aiControllers.push(
          new AiController(slot.playerId, (seedBase ^ (0x51a7 * idx)) >>> 0, slot.difficulty)
        );
      }
    } else {
      for (const pid of this.world.getActivePlayers()) {
        if (pid === 0) continue;
        this.aiControllers.push(new AiController(pid, (seedBase ^ (0x51a7 * pid)) >>> 0, 'normal'));
      }
    }
  }

  setMenuPaused(paused: boolean): void {
    this.menuPaused = paused;
  }

  setSimulationPaused(paused: boolean): void {
    this.setMenuPaused(paused);
  }

  isMenuPaused(): boolean {
    return this.menuPaused;
  }

  isUserPaused(): boolean {
    return this.userPaused;
  }

  isSimulationPaused(): boolean {
    return this.menuPaused || this.userPaused;
  }

  isInteractionLocked(): boolean {
    return this.menuPaused || this.userPaused || this.world.getMatchOutcome().status === 'ended';
  }

  toggleUserPause(): boolean {
    if (this.menuPaused || this.world.getMatchOutcome().status === 'ended') {
      return this.userPaused;
    }
    this.userPaused = !this.userPaused;
    if (this.userPaused) {
      this.selectionController?.cancelBuildPlacement();
      this.selectionController?.cancelAttackMoveMode();
    }
    this.callbacks.onUserPauseChange?.(this.userPaused);
    return this.userPaused;
  }

  startNewMatch(
    world: GameWorld,
    matchConfig: MatchConfig,
    options?: { readonly disableAi?: boolean; readonly centerOnMidMap?: boolean }
  ): void {
    this.world = world;
    this.matchConfig = matchConfig;
    this.aiDisabled = Boolean(options?.disableAi);
    this.clock.reset();
    this.rebuildAiControllers();
    this.hoveredTile = null;
    this.hoveredPointerInside = false;
    this.selectedTile = null;
    this.overlayDirty = true;
    this.lastResourceSnapshot = '';
    this.lastPopulationSnapshot = '';
    this.lastCommandPanelSnapshot = '';
    this.lastPlayerAge = this.world.getPlayerAge(0);
    this.lastMatchStatus = 'playing';
    this.lastSpectating = false;
    this.lastGameSecond = -1;
    this.lastIdleVillagerCount = -1;
    this.lastIdleVillagerId = null;
    this.userPaused = false;
    this.callbacks.onUserPauseChange?.(false);

    if (!this.sceneCreated) {
      return;
    }

    this.selectionController.destroy();
    this.cameraController.destroy();
    this.bakeStaticMapTextures();
    this.initControllersAndEmitState();
    if (options?.centerOnMidMap) {
      this.centerCameraOnGrid({
        x: this.world.map.width * 0.5,
        y: this.world.map.height * 0.5,
      });
    }
  }

  create(): void {
    this.sceneCreated = true;
    this.cameras.main.setBackgroundColor(TERRAIN_VISUAL_CONFIG.backgroundColor);

    this.bakeStaticMapTextures();

    this.overlayGraphics = this.add.graphics();
    this.overlayGraphics.setDepth(10);

    this.entityRenderer = new WorldEntityRenderer(this, 15, 24);
    this.unitRenderer = new UnitRenderer(this, 20);
    this.fogRenderer = new FogRenderer(this, 22);

    this.initControllersAndEmitState();

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.cameraController?.setViewport(gameSize.width, gameSize.height);
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.sceneCreated = false;
      this.game.canvas.style.cursor = '';
      this.selectionController?.destroy();
      this.cameraController?.destroy();
      this.entityRenderer?.destroy();
      this.unitRenderer?.destroy();
      this.fogRenderer?.destroy();
    });
  }

  private initControllersAndEmitState(): void {
    const gameMap = this.world.map;
    const bounds = getMapWorldBounds(gameMap.width, gameMap.height, ISO_CONFIG);
    const spawn0 = gameMap.spawns[0]!;
    const homeWorld = tileCenterToWorld(spawn0.tx, spawn0.ty, ISO_CONFIG);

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

            if (!tile) {
              this.callbacks.onHoverTile?.({
                tile: null,
                terrain: null,
                resourceType: null,
                resourceSourceKind: null,
                buildingType: null,
                unexplored: false,
                pointerInsideCanvas,
              });
              return;
            }

            if (!this.world.isTileExploredBy(0, tile.tx, tile.ty)) {
              this.callbacks.onHoverTile?.({
                tile,
                terrain: null,
                resourceType: null,
                resourceSourceKind: null,
                buildingType: null,
                unexplored: true,
                pointerInsideCanvas,
              });
              return;
            }

            const terrain = gameMap.getTile(tile.tx, tile.ty);
            const resource = this.world.getResourceAtTile(tile.tx, tile.ty);
            const rawBuilding = this.world.getBuildingAtTile(tile.tx, tile.ty);
            let buildingType: BuildingType | null = null;
            if (rawBuilding && this.world.isBuildingVisibleTo(0, rawBuilding)) {
              buildingType = rawBuilding.type;
            } else {
              const ghost = this.world
                .getHiddenBuildingGhosts(0)
                .find(
                  (g) =>
                    tile.tx >= g.tx &&
                    tile.tx < g.tx + g.width &&
                    tile.ty >= g.ty &&
                    tile.ty < g.ty + g.height
                );
              if (ghost) {
                buildingType = ghost.type;
              }
            }
            this.callbacks.onHoverTile?.({
              tile,
              terrain,
              resourceType: resource?.type ?? null,
              resourceSourceKind: resource?.sourceKind ?? null,
              buildingType,
              unexplored: false,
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
        isInteractionLocked: () => this.isInteractionLocked(),
        getUnits: () => this.world.getUnits().filter((u) => this.world.isUnitVisibleTo(0, u)),
        getWildlife: () =>
          this.world.getWildlife().filter((w) => this.world.isWildlifeVisibleTo(0, w)),
        getBuildings: () =>
          this.world.getBuildings().filter((b) => this.world.isBuildingVisibleTo(0, b)),
        getResources: () =>
          this.world
            .getResources()
            .filter((r) => r.remaining > 0 && this.world.isTileExploredBy(0, r.tx, r.ty)),
        onSelectionChange: (selectedIds) => {
          const selectedUnits = selectedIds
            .map((id) => this.world.getUnit(id))
            .filter((u): u is Unit => u !== undefined);
          if (!selectedUnits.some((u) => u.type === 'villager')) {
            this.selectionController.cancelBuildPlacement();
          }
          if (selectedUnits.length > 0) {
            this.callbacks.onSoundEffect?.('select');
          }
          this.callbacks.onSelectionChange?.(selectedUnits);
          this.emitCommandPanelIfChanged(true);
        },
        onSelectedBuildingChange: (buildingId) => {
          const building = buildingId !== null ? (this.world.getBuilding(buildingId) ?? null) : null;
          if (building) {
            this.callbacks.onSoundEffect?.('select');
          }
          const isAlly = building ? this.world.areAllies(0, building.playerId) : false;
          this.callbacks.onSelectedBuildingChange?.(building, isAlly);
          this.emitCommandPanelIfChanged(true);
        },
        onSelectedResourceChange: (resourceId) => {
          const resource = resourceId !== null ? (this.world.getResource(resourceId) ?? null) : null;
          this.callbacks.onSelectedResourceChange?.(resource);
          this.emitCommandPanelIfChanged(true);
        },
        onInspectedEnemyUnitChange: (unitId) => {
          const other = unitId !== null ? (this.world.getUnit(unitId) ?? null) : null;
          const isAlly = other ? this.world.areAllies(0, other.playerId) : false;
          this.callbacks.onInspectedEnemyUnitChange?.(other, isAlly);
          this.emitCommandPanelIfChanged(true);
        },
        onInspectedWildlifeChange: (wildlifeId) => {
          const animal = wildlifeId !== null ? (this.world.getWildlifeById(wildlifeId) ?? null) : null;
          this.callbacks.onInspectedWildlifeChange?.(animal);
          this.emitCommandPanelIfChanged(true);
        },
        onPlacementModeChange: () => {
          this.overlayDirty = true;
          this.emitCommandPanelIfChanged(true);
        },
        onAttackMoveModeChange: (active) => {
          this.game.canvas.style.cursor = active ? 'crosshair' : '';
          this.emitCommandPanelIfChanged(true);
        },
        onPlaceBuilding: (buildingType, cursorTile, queue, unitIds) => {
          const originTile = getPlacementOriginTile(buildingType, cursorTile);
          this.world.enqueueCommand({
            type: 'build',
            playerId: 0,
            unitIds,
            buildingType,
            tile: originTile,
            queue,
          });
        },
        onSelectionBoxChange: (box) => {
          this.callbacks.onSelectionBoxChange?.(box);
        },
        onSelectTile: () => {
          if (this.selectedTile !== null) {
            this.selectedTile = null;
            this.overlayDirty = true;
          }
        },
        onFocusWorldPos: (wx, wy) => {
          this.cameraController.centerOnWorld(wx, wy);
        },
        onRightClickOrder: (
          unitIds,
          target,
          tile,
          worldPos,
          enemyUnitId,
          wildlifeId,
          targetBuildingId,
          targetResourceId
        ) => {
          this.handleRightClickOrder(
            unitIds,
            target,
            tile,
            worldPos,
            enemyUnitId,
            wildlifeId,
            targetBuildingId,
            targetResourceId
          );
        },
        onAttackMoveOrder: (unitIds, target, worldPos) => {
          this.world.enqueueCommand({
            type: 'attackMove',
            playerId: 0,
            unitIds,
            target,
          });
          this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy, ATTACK_MARKER_COLOR);
          this.callbacks.onSoundEffect?.('order_attack');
        },
        onRightClickBuildingOrder: (buildingId, target, tile, worldPos) => {
          this.handleRightClickBuildingOrder(buildingId, target, tile, worldPos);
        },
        onIssueStop: (unitIds) => {
          this.world.enqueueCommand({
            type: 'stop',
            playerId: 0,
            unitIds,
          });
        },
        onCommandHotkey: (code) => {
          this.handleCommandHotkey(code);
        },
        onTogglePause: () => {
          this.toggleUserPause();
        },
        onSelectIdleVillager: (selectAll) => {
          this.cycleIdleVillager(selectAll);
        },
      }
    );

    const view = this.cameraController.getView();
    this.syncPhaserCamera(view);
    this.callbacks.onCameraChange?.({
      view,
      edgeScrollEnabled: this.cameraController.isEdgeScrollEnabled(),
    });
    this.callbacks.onSelectionChange?.([]);
    this.callbacks.onSelectedBuildingChange?.(null, false);
    this.callbacks.onSelectedResourceChange?.(null);
    this.callbacks.onInspectedEnemyUnitChange?.(null, false);
    this.callbacks.onInspectedWildlifeChange?.(null);
    this.lastPlayerAge = this.world.getPlayerAge(0);
    this.callbacks.onAgeChange?.(this.lastPlayerAge);
    this.callbacks.onSpectatorChange?.(false);
    this.callbacks.onUserPauseChange?.(this.userPaused);
    this.callbacks.onMatchOutcomeChange?.(this.world.getMatchOutcome(), false);
    this.lastGameSecond = Math.floor(this.world.getTick() / SIMULATION_CONFIG.tickRate);
    this.callbacks.onGameTimeChange?.(this.lastGameSecond);
    this.emitResourcesIfChanged();
    this.emitPopulationIfChanged();
    this.emitIdleVillagerCountIfChanged();
    this.emitCommandPanelIfChanged(true);
    this.callbacks.onMinimapUpdate?.(this.world, view, performance.now(), true);
  }

  override update(time: number, delta: number): void {
    if (delta > 0 && delta < 250) {
      const instantFps = 1000 / delta;
      this.fpsEma = this.fpsEma * 0.88 + instantFps * 0.12;
    }
    if (time - this.lastFpsEmitMs >= 300) {
      this.lastFpsEmitMs = time;
      this.callbacks.onFpsSample?.(Math.round(this.fpsEma), this.world.getUnits().length);
    }

    const simPaused = this.menuPaused || this.userPaused;
    const stepped = simPaused
      ? 0
      : this.clock.advance(
          delta,
          (_tick, dtSec) => {
            if (!this.aiDisabled) {
              for (const ai of this.aiControllers) {
                ai.update(this.world);
              }
            }
            this.world.step(dtSec);
          },
          this.gameSpeed
        );

    if (stepped > 0) {
      const currentGameSecond = Math.floor(this.world.getTick() / SIMULATION_CONFIG.tickRate);
      if (currentGameSecond !== this.lastGameSecond) {
        this.lastGameSecond = currentGameSecond;
        this.callbacks.onGameTimeChange?.(currentGameSecond);
      }
      // Remove any killed OR fog-hidden enemy units / wildlife from selection / inspection
      const visibleUnitIds = new Set(
        this.world
          .getUnits()
          .filter((u) => this.world.isUnitVisibleTo(0, u))
          .map((u) => u.id)
      );
      const visibleWildlifeIds = new Set(
        this.world
          .getWildlife()
          .filter((w) => this.world.isWildlifeVisibleTo(0, w))
          .map((w) => w.id)
      );
      this.selectionController.pruneDeadSelection(visibleUnitIds, visibleWildlifeIds);

      // Clear selected building if removed or hidden back into Fog
      const selBuildingId = this.selectionController.getSelectedBuildingId();
      if (selBuildingId !== null) {
        const b = this.world.getBuilding(selBuildingId);
        if (!b || !this.world.isBuildingVisibleTo(0, b)) {
          this.selectionController.selectBuilding(null);
        }
      }

      // Clear selected resource if it was depleted and removed
      const selResourceId = this.selectionController.getSelectedResourceId();
      if (selResourceId !== null) {
        const resNode = this.world.getResource(selResourceId);
        if (!resNode || resNode.remaining <= 0) {
          this.selectionController.selectResource(null);
        }
      }

      const notifications = this.world.drainNotifications(0);
      for (const n of notifications) {
        this.callbacks.onNotification?.(n.code);
        if (n.code !== 'age_2_reached' && n.code !== 'player_eliminated') {
          this.callbacks.onSoundEffect?.('error');
        }
      }

      const soundEvents = this.world.drainSoundEvents(0);
      for (const ev of soundEvents) {
        this.callbacks.onSoundEffect?.(ev.kind);
      }

      const age0 = this.world.getPlayerAge(0);
      if (age0 !== this.lastPlayerAge) {
        this.lastPlayerAge = age0;
        this.callbacks.onAgeChange?.(age0);
      }

      const spectating = this.world.isPlayerSpectating(0);
      if (spectating !== this.lastSpectating) {
        this.lastSpectating = spectating;
        if (spectating) {
          this.selectionController.cancelBuildPlacement();
          this.selectionController.cancelAttackMoveMode();
        }
        this.callbacks.onSpectatorChange?.(spectating);
      }

      const outcome = this.world.getMatchOutcome();
      if (outcome.status !== this.lastMatchStatus) {
        this.lastMatchStatus = outcome.status;
        if (this.userPaused) {
          this.userPaused = false;
          this.callbacks.onUserPauseChange?.(false);
        }
        this.selectionController.cancelBuildPlacement();
        this.selectionController.cancelAttackMoveMode();
        this.callbacks.onSpectatorChange?.(false);
        const isVictory = outcome.winner === 0 || outcome.winnerPlayerIds.includes(0);
        this.callbacks.onSoundEffect?.(isVictory ? 'victory' : 'defeat');
        this.callbacks.onMatchOutcomeChange?.(outcome, this.world.isPlayerEliminated(0));
      }

      this.emitResourcesIfChanged();
      this.emitPopulationIfChanged();
      this.emitIdleVillagerCountIfChanged();
      this.emitCommandPanelIfChanged(false);
    }

    // Camera pan/zoom remains responsive during user pause (P), paused only behind Main Menu
    if (!this.menuPaused) {
      this.cameraController.update(delta / 1000);
    }

    if (this.overlayDirty) {
      this.redrawOverlay();
      this.overlayDirty = false;
    }

    const view = this.cameraController.getView();
    const placementPreview = this.computePlacementPreview();
    const getPlayerColor = (pid: 0 | 1 | 2 | 3) => this.world.getPlayerColorId(pid);
    const isAlly = (pid: 0 | 1 | 2 | 3) => this.world.areAllies(0, pid);

    const isFullyRevealed =
      this.world.getFogMode() === 'revealed' || this.world.getMatchOutcome().status === 'ended';
    const visibleBuildings = isFullyRevealed
      ? this.world.getBuildings()
      : this.world.getBuildings().filter((b) => this.world.isBuildingVisibleTo(0, b));
    const exploredResources = isFullyRevealed
      ? this.world.getResources()
      : this.world.getResources().filter((r) => this.world.isTileExploredBy(0, r.tx, r.ty));
    const hiddenGhosts = isFullyRevealed ? [] : this.world.getHiddenBuildingGhosts(0);
    const visibleUnits = isFullyRevealed
      ? this.world.getUnits()
      : this.world.getUnits().filter((u) => this.world.isUnitVisibleTo(0, u));
    const visibleProjectiles = isFullyRevealed
      ? this.world.getProjectiles()
      : this.world.getProjectiles().filter((p) => this.world.isProjectileVisibleTo(0, p));
    const visibleWildlife = isFullyRevealed
      ? this.world.getWildlife()
      : this.world.getWildlife().filter((w) => this.world.isWildlifeVisibleTo(0, w));

    this.entityRenderer.render(
      visibleBuildings,
      exploredResources,
      view,
      this.selectionController.getSelectedBuildingId(),
      placementPreview,
      this.selectionController.getSelectedResourceId(),
      getPlayerColor,
      isAlly,
      hiddenGhosts
    );

    this.unitRenderer.render(
      visibleUnits,
      this.selectionController.getSelectedIds(),
      delta,
      visibleProjectiles,
      this.selectionController.getInspectedEnemyUnitId(),
      visibleWildlife,
      this.selectionController.getInspectedWildlifeId(),
      getPlayerColor,
      isAlly,
      view,
      {
        buildings: visibleBuildings,
        resources: exploredResources,
      }
    );

    this.fogRenderer.render(
      this.world.fog.getGrid(0),
      this.world.map.width,
      this.world.map.height,
      view,
      isFullyRevealed,
      this.world.fog.getVersion()
    );

    this.callbacks.onMinimapUpdate?.(this.world, view, time, false);
  }

  cycleIdleVillager(selectAll: boolean = false): void {
    if (this.isInteractionLocked() || !this.sceneCreated) return;
    const idle = this.world.getIdleVillagers(0);
    if (idle.length === 0) {
      return;
    }

    if (selectAll) {
      this.selectionController.selectUnitsByIds(idle.map((u) => u.id));
      let sumX = 0;
      let sumY = 0;
      for (const u of idle) {
        sumX += u.x;
        sumY += u.y;
      }
      const center = gridToWorld(sumX / idle.length, sumY / idle.length, ISO_CONFIG);
      this.cameraController.centerOnWorld(center.wx, center.wy);
      return;
    }

    const next =
      idle.find((u) => this.lastIdleVillagerId === null || u.id > this.lastIdleVillagerId) ??
      idle[0]!;
    this.lastIdleVillagerId = next.id;
    this.selectionController.selectUnitsByIds([next.id]);
    const worldPos = gridToWorld(next.x, next.y, ISO_CONFIG);
    this.cameraController.centerOnWorld(worldPos.wx, worldPos.wy);
  }

  centerCameraOnGrid(pos: GridPos): void {
    if (!this.sceneCreated || this.menuPaused) return;
    const worldPos = gridToWorld(pos.x, pos.y, ISO_CONFIG);
    this.cameraController.centerOnWorld(worldPos.wx, worldPos.wy);
    this.callbacks.onMinimapUpdate?.(
      this.world,
      this.cameraController.getView(),
      performance.now(),
      true
    );
  }

  issueMinimapRightClickOrder(pos: GridPos): void {
    if (!this.sceneCreated || this.isInteractionLocked()) return;
    const clamped: GridPos = {
      x: Math.max(0.5, Math.min(this.world.map.width - 0.5, pos.x)),
      y: Math.max(0.5, Math.min(this.world.map.height - 0.5, pos.y)),
    };
    const markerWorld = gridToWorld(clamped.x, clamped.y, ISO_CONFIG);

    const selectedUnits = this.getSelectedUnitsList();
    if (selectedUnits.length > 0) {
      const unitIds = selectedUnits.map((u) => u.id);
      if (this.selectionController.isAttackMoveMode()) {
        this.world.enqueueCommand({
          type: 'attackMove',
          playerId: 0,
          unitIds,
          target: clamped,
        });
        this.unitRenderer.addMoveMarker(markerWorld.wx, markerWorld.wy, ATTACK_MARKER_COLOR);
        this.selectionController.cancelAttackMoveMode();
      } else {
        this.world.enqueueCommand({
          type: 'move',
          playerId: 0,
          unitIds,
          target: clamped,
        });
        this.unitRenderer.addMoveMarker(markerWorld.wx, markerWorld.wy);
      }
      return;
    }

    const selBuildingId = this.selectionController.getSelectedBuildingId();
    if (selBuildingId !== null) {
      this.handleRightClickBuildingOrder(selBuildingId, clamped, null, markerWorld);
    }
  }

  startBuildPlacement(buildingType: BuildingType): void {
    if (this.isInteractionLocked()) return;
    const stats = BUILDING_STATS[buildingType];
    if (this.world.getPlayerAge(0) < stats.requiredAge) {
      this.callbacks.onNotification?.('requires_age_2');
      return;
    }
    if (!this.world.hasResources(0, stats.cost)) {
      this.callbacks.onNotification?.('insufficient_resources');
      return;
    }
    const hasVillager = this.getSelectedUnitsList().some((u) => u.type === 'villager');
    if (!hasVillager) {
      return;
    }
    this.selectionController.startBuildPlacement(buildingType);
  }

  cancelBuildPlacement(): void {
    this.selectionController?.cancelBuildPlacement();
  }

  cancelAttackMoveMode(): void {
    this.selectionController?.cancelAttackMoveMode();
  }

  issueSurrender(): void {
    this.world.enqueueCommand({
      type: 'surrender',
      playerId: 0,
    });
  }

  issueAdvanceAge(buildingId: number): void {
    if (this.isInteractionLocked()) return;
    this.world.enqueueCommand({
      type: 'advanceAge',
      playerId: 0,
      buildingId,
    });
  }

  issueCancelAdvanceAge(buildingId: number): void {
    if (this.isInteractionLocked()) return;
    this.world.enqueueCommand({
      type: 'cancelAdvanceAge',
      playerId: 0,
      buildingId,
    });
  }

  issueTrainUnit(buildingId: number, unitType: UnitType): void {
    if (this.isInteractionLocked()) return;
    this.world.enqueueCommand({
      type: 'train',
      playerId: 0,
      buildingId,
      unitType,
    });
  }

  issueCancelTrain(buildingId: number, queueIndex: number): void {
    if (this.isInteractionLocked()) return;
    this.world.enqueueCommand({
      type: 'cancelTrain',
      playerId: 0,
      buildingId,
      queueIndex,
    });
  }

  issueCancelConstruction(buildingId: number): void {
    if (this.isInteractionLocked()) return;
    this.world.enqueueCommand({
      type: 'cancelConstruction',
      playerId: 0,
      buildingId,
    });
  }

  grantCheatResources(target: CheatResourceTarget, amount: number): boolean {
    if (this.menuPaused || this.world.getMatchOutcome().status === 'ended') {
      return false;
    }
    const ok = this.world.grantCheatResources(0, target, amount);
    if (ok) {
      this.emitResourcesIfChanged();
      this.emitCommandPanelIfChanged(true);
    }
    return ok;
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

  private getSelectedUnitsList(): Unit[] {
    const out: Unit[] = [];
    for (const id of this.selectionController.getSelectedIds()) {
      const unit = this.world.getUnit(id);
      if (unit && unit.playerId === 0) {
        out.push(unit);
      }
    }
    return out;
  }

  private computePlacementPreview(): PlacementPreviewState | null {
    const buildingType = this.selectionController.getPlacementBuildingType();
    if (!buildingType || !this.hoveredTile || !this.hoveredPointerInside) {
      return null;
    }
    const originTile = getPlacementOriginTile(buildingType, this.hoveredTile);
    const check = this.world.canPlaceBuilding(0, buildingType, originTile.tx, originTile.ty);
    return {
      buildingType,
      originTile,
      valid: check.valid,
    };
  }

  private handleCommandHotkey(code: string): void {
    const selectedUnits = this.getSelectedUnitsList();
    if (selectedUnits.some((u) => u.type === 'villager')) {
      if (code === 'KeyQ') {
        this.startBuildPlacement('house');
      } else if (code === 'KeyW') {
        this.startBuildPlacement('storage');
      } else if (code === 'KeyE') {
        this.startBuildPlacement('barracks');
      } else if (code === 'KeyR') {
        this.startBuildPlacement('farm');
      }
      return;
    }

    const selBuildingId = this.selectionController.getSelectedBuildingId();
    if (selBuildingId === null) {
      return;
    }
    const building = this.world.getBuilding(selBuildingId);
    if (!building || building.playerId !== 0) {
      return;
    }

    if (code === 'Delete' && !building.isComplete) {
      this.issueCancelConstruction(building.id);
      return;
    }

    if (code === 'KeyQ' && building.isComplete) {
      const trainable = BUILDING_STATS[building.type].trainableUnits;
      const firstUnit = trainable[0];
      if (firstUnit) {
        this.issueTrainUnit(building.id, firstUnit);
      }
    }
  }

  private handleRightClickBuildingOrder(
    buildingId: number,
    target: { readonly x: number; readonly y: number },
    tile: TilePos | null,
    worldPos: { readonly wx: number; readonly wy: number }
  ): void {
    const building = this.world.getBuilding(buildingId);
    if (!building || building.playerId !== 0) {
      return;
    }
    if (BUILDING_STATS[building.type].trainableUnits.length === 0) {
      return;
    }

    let resourceId: number | null = null;
    let rallyTarget = target;
    let markerWorld = worldPos;

    if (tile && building.type === 'town_center' && this.world.isTileExploredBy(0, tile.tx, tile.ty)) {
      const node = this.world.getResourceAtTile(tile.tx, tile.ty);
      if (node && node.remaining > 0) {
        resourceId = node.id;
        rallyTarget = { x: node.tx + 0.5, y: node.ty + 0.5 };
        markerWorld = tileCenterToWorld(node.tx, node.ty, ISO_CONFIG);
      }
    }

    this.world.enqueueCommand({
      type: 'setRallyPoint',
      playerId: 0,
      buildingId: building.id,
      target: rallyTarget,
      resourceId,
    });
    this.unitRenderer.addMoveMarker(markerWorld.wx, markerWorld.wy);
  }

  private handleRightClickOrder(
    unitIds: readonly number[],
    target: { readonly x: number; readonly y: number },
    _tile: TilePos | null,
    worldPos: { readonly wx: number; readonly wy: number },
    enemyUnitId: number | null,
    wildlifeId: number | null,
    targetBuildingId: number | null,
    targetResourceId: number | null
  ): void {
    const selectedUnits = unitIds
      .map((id) => this.world.getUnit(id))
      .filter((u): u is Unit => u !== undefined && u.playerId === 0);
    if (selectedUnits.length === 0) {
      return;
    }

    const validSelectedIds = selectedUnits.map((u) => u.id);

    // 0. Right-click directly on a visible enemy unit -> attack unit (never attack allies!)
    if (enemyUnitId !== null) {
      const targetUnit = this.world.getUnit(enemyUnitId);
      if (
        targetUnit &&
        this.world.areEnemies(0, targetUnit.playerId) &&
        targetUnit.hp > 0 &&
        this.world.isUnitVisibleTo(0, targetUnit)
      ) {
        this.world.enqueueCommand({
          type: 'attack',
          playerId: 0,
          unitIds: validSelectedIds,
          targetUnitId: targetUnit.id,
        });
        const enemyWorld = gridToWorld(targetUnit.x, targetUnit.y, ISO_CONFIG);
        this.unitRenderer.addMoveMarker(enemyWorld.wx, enemyWorld.wy, ATTACK_MARKER_COLOR);
        return;
      }
    }

    // 0b. Right-click directly on a visible wild animal (chicken/duck/lion) -> hunt / fight
    if (wildlifeId !== null) {
      const animal = this.world.getWildlifeById(wildlifeId);
      if (animal && animal.hp > 0 && this.world.isWildlifeVisibleTo(0, animal)) {
        this.world.enqueueCommand({
          type: 'hunt',
          playerId: 0,
          unitIds: validSelectedIds,
          wildlifeId: animal.id,
        });
        const animalWorld = gridToWorld(animal.x, animal.y, ISO_CONFIG);
        this.unitRenderer.addMoveMarker(
          animalWorld.wx,
          animalWorld.wy,
          animal.aggressive ? ATTACK_MARKER_COLOR : HUNT_MARKER_COLOR
        );
        return;
      }
    }

    const villagerIds = selectedUnits.filter((u) => u.type === 'villager').map((u) => u.id);
    const nonVillagerIds = selectedUnits.filter((u) => u.type !== 'villager').map((u) => u.id);

    // 1. Right-click on a sprite-picked visible enemy building -> attack building
    const clickedBuilding =
      targetBuildingId !== null ? this.world.getBuilding(targetBuildingId) : undefined;
    if (
      clickedBuilding &&
      this.world.areEnemies(0, clickedBuilding.playerId) &&
      this.world.isBuildingVisibleTo(0, clickedBuilding)
    ) {
      this.world.enqueueCommand({
        type: 'attack',
        playerId: 0,
        unitIds: validSelectedIds,
        targetBuildingId: clickedBuilding.id,
      });
      this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy, ATTACK_MARKER_COLOR);
      return;
    }

    // 2. Right-click on a sprite-picked explored live resource node -> gather for villagers
    const resource =
      targetResourceId !== null ? this.world.getResource(targetResourceId) : undefined;
    if (
      resource &&
      resource.remaining > 0 &&
      this.world.isTileExploredBy(0, resource.tx, resource.ty) &&
      villagerIds.length > 0
    ) {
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

    // 3. Right-click on a sprite-picked owned building -> assist build, repair, farm, or drop off cargo
    if (clickedBuilding && clickedBuilding.playerId === 0 && villagerIds.length > 0) {
      const building = clickedBuilding;
      if (!building.isComplete) {
        this.world.enqueueCommand({
          type: 'assistBuild',
          playerId: 0,
          unitIds: villagerIds,
          buildingId: building.id,
        });
        if (nonVillagerIds.length > 0) {
          this.world.enqueueCommand({
            type: 'move',
            playerId: 0,
            unitIds: nonVillagerIds,
            target,
          });
        }
        this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy);
        return;
      }

      if (building.hp < building.maxHp) {
        this.world.enqueueCommand({
          type: 'repair',
          playerId: 0,
          unitIds: villagerIds,
          buildingId: building.id,
        });
        if (nonVillagerIds.length > 0) {
          this.world.enqueueCommand({
            type: 'move',
            playerId: 0,
            unitIds: nonVillagerIds,
            target,
          });
        }
        this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy);
        return;
      }

      if (building.type === 'farm' && building.farmFoodRemaining > 0) {
        this.world.enqueueCommand({
          type: 'workFarm',
          playerId: 0,
          unitIds: villagerIds,
          buildingId: building.id,
        });
        if (nonVillagerIds.length > 0) {
          this.world.enqueueCommand({
            type: 'move',
            playerId: 0,
            unitIds: nonVillagerIds,
            target,
          });
        }
        this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy);
        return;
      }

      if (building.isDropoff) {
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

    // 4. Default right-click -> move order
    this.world.enqueueCommand({
      type: 'move',
      playerId: 0,
      unitIds: validSelectedIds,
      target,
    });
    this.unitRenderer.addMoveMarker(worldPos.wx, worldPos.wy);
    this.callbacks.onSoundEffect?.('order_move');
  }

  private emitResourcesIfChanged(): void {
    const res = this.world.getPlayerResources(0);
    const key = `${res.wood}|${res.food}|${res.gold}|${res.stone}`;
    if (key !== this.lastResourceSnapshot) {
      this.lastResourceSnapshot = key;
      this.callbacks.onResourcesChange?.(res);
    }
  }

  private emitPopulationIfChanged(): void {
    const pop = this.world.getPopulation(0);
    const key = `${pop.used}|${pop.cap}`;
    if (key !== this.lastPopulationSnapshot) {
      this.lastPopulationSnapshot = key;
      this.callbacks.onPopulationChange?.(pop);
    }
  }

  private emitIdleVillagerCountIfChanged(): void {
    const count = this.world.getIdleVillagers(0).length;
    if (count !== this.lastIdleVillagerCount) {
      this.lastIdleVillagerCount = count;
      this.callbacks.onIdleVillagerCountChange?.(count);
    }
  }

  private emitCommandPanelIfChanged(force: boolean): void {
    if (!this.callbacks.onCommandPanelSync) return;

    const selectedUnits = this.getSelectedUnitsList();
    const selBuildingId = this.selectionController.getSelectedBuildingId();
    const selectedBuilding =
      selBuildingId !== null ? (this.world.getBuilding(selBuildingId) ?? null) : null;
    const selResourceId = this.selectionController.getSelectedResourceId();
    const selectedResource =
      selResourceId !== null ? (this.world.getResource(selResourceId) ?? null) : null;
    const inspectedEnemyId = this.selectionController.getInspectedEnemyUnitId();
    const inspectedEnemyUnit =
      inspectedEnemyId !== null ? (this.world.getUnit(inspectedEnemyId) ?? null) : null;
    const inspectedWildlifeId = this.selectionController.getInspectedWildlifeId();
    const inspectedWildlife =
      inspectedWildlifeId !== null
        ? (this.world.getWildlifeById(inspectedWildlifeId) ?? null)
        : null;
    const placementBuildingType = this.selectionController.getPlacementBuildingType();
    const attackMoveMode = this.selectionController.isAttackMoveMode();
    const resources = this.world.getPlayerResources(0);
    const playerAge = this.world.getPlayerAge(0);
    const isAdvancingAge = this.world.isPlayerAdvancingAge(0);
    const population = this.world.getPopulation(0);

    const bKey = selectedBuilding
      ? `${selectedBuilding.id}:${selectedBuilding.playerId}:${selectedBuilding.isComplete ? 1 : 0}:${Math.ceil(selectedBuilding.hp)}:${Math.round(selectedBuilding.buildProgress * 100)}:${selectedBuilding.trainQueue.join(',')}:${Math.round(selectedBuilding.trainProgress * 100)}:${selectedBuilding.pausedByPopCap ? 1 : 0}:${selectedBuilding.farmFoodRemaining}:${selectedBuilding.ageResearchActive ? 1 : 0}:${Math.round(selectedBuilding.ageResearchProgress * 100)}`
      : 'none';
    const resKey = selectedResource
      ? `${selectedResource.id}:${selectedResource.remaining}`
      : 'none';
    const enemyKey = inspectedEnemyUnit
      ? `${inspectedEnemyUnit.id}:${Math.ceil(inspectedEnemyUnit.hp)}:${inspectedEnemyUnit.villagerRole}:${inspectedEnemyUnit.carryType ?? ''}:${inspectedEnemyUnit.carryAmount}`
      : 'none';
    const wildKey = inspectedWildlife
      ? `${inspectedWildlife.id}:${Math.ceil(inspectedWildlife.hp)}`
      : 'none';
    const uHpSum = selectedUnits.reduce((sum, u) => sum + Math.ceil(u.hp), 0);
    const uCarrySum = selectedUnits.reduce((sum, u) => sum + u.carryAmount, 0);
    const firstU = selectedUnits[0];
    const uKey = `${selectedUnits.length}:${firstU?.id ?? 0}:${firstU?.type ?? ''}:${firstU?.villagerRole ?? ''}:${firstU?.carryType ?? ''}:${selectedUnits.some((u) => u.type === 'villager') ? 1 : 0}:${uHpSum}:${uCarrySum}`;
    const rKey = `${resources.wood}|${resources.food}|${resources.gold}|${resources.stone}|${playerAge}|${isAdvancingAge ? 1 : 0}|${population.used}/${population.cap}|${placementBuildingType ?? ''}|${attackMoveMode ? 1 : 0}`;
    const fullKey = `${uKey}|${bKey}|${resKey}|${enemyKey}|${wildKey}|${rKey}`;

    if (force || fullKey !== this.lastCommandPanelSnapshot) {
      this.lastCommandPanelSnapshot = fullKey;
      if (selectedResource) {
        this.callbacks.onSelectedResourceChange?.(selectedResource);
      }
      this.callbacks.onCommandPanelSync({
        selectedUnits,
        playerColorId: this.world.getPlayerColorId(0),
        selectedBuilding,
        selectedBuildingIsAlly: selectedBuilding
          ? this.world.areAllies(0, selectedBuilding.playerId)
          : false,
        selectedBuildingColorId: selectedBuilding
          ? this.world.getPlayerColorId(selectedBuilding.playerId)
          : this.world.getPlayerColorId(0),
        selectedResource,
        inspectedEnemyUnit,
        inspectedUnitIsAlly: inspectedEnemyUnit
          ? this.world.areAllies(0, inspectedEnemyUnit.playerId)
          : false,
        inspectedUnitColorId: inspectedEnemyUnit
          ? this.world.getPlayerColorId(inspectedEnemyUnit.playerId)
          : 'red',
        inspectedWildlife,
        placementBuildingType,
        attackMoveMode,
        resources,
        playerAge,
        isAdvancingAge,
        population,
      });
    }
  }

  private syncPhaserCamera(view: CameraView): void {
    const cam = this.cameras.main;
    cam.setZoom(view.zoom);
    cam.centerOn(view.centerX, view.centerY);
  }

  private clearStaticMapChunks(): void {
    for (const img of this.mapChunkImages) {
      img.destroy();
    }
    this.mapChunkImages = [];
    for (const key of this.mapChunkTextureKeys) {
      if (this.textures.exists(key)) {
        this.textures.remove(key);
      }
    }
    this.mapChunkTextureKeys = [];
  }

  private bakeStaticMapTextures(): void {
    this.clearStaticMapChunks();

    const gameMap = this.world.map;
    const halfW = ISO_CONFIG.tileWidth * 0.5;
    const halfH = ISO_CONFIG.tileHeight * 0.5;
    const minWorldX = -gameMap.height * halfW;
    const totalWidth = (gameMap.width + gameMap.height) * halfW;
    const minWorldY = -TERRAIN_VISUAL_CONFIG.canvasTopPadding;
    const totalHeight =
      (gameMap.width + gameMap.height) * halfH +
      TERRAIN_VISUAL_CONFIG.canvasTopPadding +
      TERRAIN_VISUAL_CONFIG.canvasBottomPadding;

    const cols = Math.max(1, Math.ceil(totalWidth / MAP_CHUNK_MAX_PX));
    const rows = Math.max(1, Math.ceil(totalHeight / MAP_CHUNK_MAX_PX));
    const chunkW = Math.ceil(totalWidth / cols);
    const chunkH = Math.ceil(totalHeight / rows);

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const originX = minWorldX + col * chunkW;
        const originY = minWorldY + row * chunkH;
        const w = Math.min(chunkW, minWorldX + totalWidth - originX);
        const h = Math.min(chunkH, minWorldY + totalHeight - originY);
        if (w <= 0 || h <= 0) continue;
        const key = `iso-map-chunk-${col}-${row}`;
        this.renderMapChunkTexture(key, Math.ceil(w), Math.ceil(h), originX, originY);
      }
    }
  }

  private renderMapChunkTexture(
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

        if (
          right.wx < worldOriginX - tileW ||
          left.wx > worldOriginX + width + tileW ||
          bottom.wy < worldOriginY - tileH * 2 ||
          top.wy > worldOriginY + height + tileH * 2
        ) {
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

    const img = this.add.image(worldOriginX, worldOriginY, key).setOrigin(0, 0).setDepth(0);
    this.mapChunkImages.push(img);
    this.mapChunkTextureKeys.push(key);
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

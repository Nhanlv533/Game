import type {
  Building,
  GridPos,
  PlayerId,
  ResourceNode,
  TilePos,
  Unit,
  Wildlife,
} from '../core';
import type { BuildingType } from '../data/buildings';
import { CAMERA_CONFIG, ISO_CONFIG, SELECTION_CONFIG } from '../data/config';
import { UNIT_STATS } from '../data/units';
import {
  gridToWorld,
  screenToTile,
  screenToWorld,
  worldToGrid,
  worldToScreen,
  type CameraView,
  type WorldPos,
} from '../render/iso';

export interface SelectionBoxRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SelectionControllerCallbacks {
  readonly getCameraView: () => CameraView;
  readonly isCameraPanning: () => boolean;
  readonly isSpaceHeld: () => boolean;
  readonly isInteractionLocked?: () => boolean;
  readonly getUnits: () => readonly Unit[];
  readonly getWildlife: () => readonly Wildlife[];
  readonly getBuildingAtTile: (tx: number, ty: number) => Building | undefined;
  readonly getResourceAtTile: (tx: number, ty: number) => ResourceNode | undefined;
  readonly onSelectionChange: (selectedIds: readonly number[]) => void;
  readonly onSelectedBuildingChange: (buildingId: number | null) => void;
  readonly onSelectedResourceChange: (resourceId: number | null) => void;
  readonly onInspectedEnemyUnitChange: (unitId: number | null) => void;
  readonly onInspectedWildlifeChange: (wildlifeId: number | null) => void;
  readonly onPlacementModeChange: (buildingType: BuildingType | null) => void;
  readonly onAttackMoveModeChange: (active: boolean) => void;
  readonly onPlaceBuilding: (
    buildingType: BuildingType,
    tile: TilePos,
    queue: boolean,
    unitIds: readonly number[]
  ) => void;
  readonly onSelectionBoxChange: (box: SelectionBoxRect | null) => void;
  readonly onSelectTile: (tile: TilePos | null) => void;
  readonly onFocusWorldPos: (wx: number, wy: number) => void;
  readonly onRightClickOrder: (
    unitIds: readonly number[],
    target: GridPos,
    tile: TilePos | null,
    worldPos: WorldPos,
    enemyUnitId: number | null,
    wildlifeId: number | null
  ) => void;
  readonly onAttackMoveOrder: (
    unitIds: readonly number[],
    target: GridPos,
    worldPos: WorldPos
  ) => void;
  readonly onRightClickBuildingOrder: (
    buildingId: number,
    target: GridPos,
    tile: TilePos | null,
    worldPos: WorldPos
  ) => void;
  readonly onIssueStop: (unitIds: readonly number[]) => void;
  readonly onCommandHotkey: (code: string) => void;
  readonly onTogglePause?: () => void;
  readonly onSelectIdleVillager?: (selectAll: boolean) => void;
}

function parseControlGroupDigit(code: string): number | null {
  if (code.length === 6 && code.startsWith('Digit')) {
    const num = Number(code.charAt(5));
    if (num >= 1 && num <= 9) {
      return num;
    }
  }
  return null;
}

export class SelectionController {
  private readonly canvas: HTMLCanvasElement;
  private readonly playerId: PlayerId;
  private readonly mapWidth: number;
  private readonly mapHeight: number;
  private readonly callbacks: SelectionControllerCallbacks;

  private readonly selectedIds = new Set<number>();
  private readonly controlGroups = new Map<number, number[]>();
  private selectedBuildingId: number | null = null;
  private selectedResourceId: number | null = null;
  private inspectedEnemyUnitId: number | null = null;
  private inspectedWildlifeId: number | null = null;
  private placementBuildingType: BuildingType | null = null;
  private attackMoveMode = false;

  private leftDown = false;
  private startSx = 0;
  private startSy = 0;
  private currentSx = 0;
  private currentSy = 0;
  private isDraggingBox = false;
  private shiftOnDown = false;

  private lastClickUnitId: number | null = null;
  private lastClickTimeMs = 0;

  constructor(
    canvas: HTMLCanvasElement,
    playerId: PlayerId,
    mapWidth: number,
    mapHeight: number,
    callbacks: SelectionControllerCallbacks
  ) {
    this.canvas = canvas;
    this.playerId = playerId;
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
    this.callbacks = callbacks;

    this.bindEvents();
  }

  getSelectedIds(): ReadonlySet<number> {
    return this.selectedIds;
  }

  getSelectedBuildingId(): number | null {
    return this.selectedBuildingId;
  }

  getSelectedResourceId(): number | null {
    return this.selectedResourceId;
  }

  getInspectedEnemyUnitId(): number | null {
    return this.inspectedEnemyUnitId;
  }

  getInspectedWildlifeId(): number | null {
    return this.inspectedWildlifeId;
  }

  getPlacementBuildingType(): BuildingType | null {
    return this.placementBuildingType;
  }

  isAttackMoveMode(): boolean {
    return this.attackMoveMode;
  }

  getControlGroup(slot: number): readonly number[] {
    return this.controlGroups.get(slot) ?? [];
  }

  pruneDeadSelection(
    aliveUnitIds: ReadonlySet<number>,
    aliveWildlifeIds?: ReadonlySet<number>
  ): void {
    let changed = false;
    for (const id of Array.from(this.selectedIds)) {
      if (!aliveUnitIds.has(id)) {
        this.selectedIds.delete(id);
        changed = true;
      }
    }
    if (changed) {
      if (this.selectedIds.size === 0) {
        this.cancelAttackMoveMode();
      }
      this.emitSelection();
    }
    if (this.inspectedEnemyUnitId !== null && !aliveUnitIds.has(this.inspectedEnemyUnitId)) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    if (
      aliveWildlifeIds &&
      this.inspectedWildlifeId !== null &&
      !aliveWildlifeIds.has(this.inspectedWildlifeId)
    ) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }
  }

  startBuildPlacement(buildingType: BuildingType): void {
    this.cancelAttackMoveMode();
    if (this.placementBuildingType !== buildingType) {
      this.placementBuildingType = buildingType;
      this.callbacks.onPlacementModeChange(buildingType);
    }
  }

  cancelBuildPlacement(): void {
    if (this.placementBuildingType !== null) {
      this.placementBuildingType = null;
      this.callbacks.onPlacementModeChange(null);
    }
  }

  startAttackMoveMode(): void {
    if (this.selectedIds.size === 0) return;
    this.cancelBuildPlacement();
    if (!this.attackMoveMode) {
      this.attackMoveMode = true;
      this.callbacks.onAttackMoveModeChange(true);
    }
  }

  cancelAttackMoveMode(): void {
    if (this.attackMoveMode) {
      this.attackMoveMode = false;
      this.callbacks.onAttackMoveModeChange(false);
    }
  }

  selectBuilding(buildingId: number | null): void {
    if (buildingId !== null && this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this.emitSelection();
    }
    if (buildingId !== null && this.selectedResourceId !== null) {
      this.selectedResourceId = null;
      this.callbacks.onSelectedResourceChange(null);
    }
    if (buildingId !== null && this.inspectedEnemyUnitId !== null) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    if (buildingId !== null && this.inspectedWildlifeId !== null) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }
    this.cancelBuildPlacement();
    this.cancelAttackMoveMode();
    if (this.selectedBuildingId !== buildingId) {
      this.selectedBuildingId = buildingId;
      this.callbacks.onSelectedBuildingChange(buildingId);
    }
  }

  selectResource(resourceId: number | null): void {
    if (resourceId !== null && this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this.emitSelection();
    }
    if (resourceId !== null && this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onSelectedBuildingChange(null);
    }
    if (resourceId !== null && this.inspectedEnemyUnitId !== null) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    if (resourceId !== null && this.inspectedWildlifeId !== null) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }
    this.cancelBuildPlacement();
    this.cancelAttackMoveMode();
    if (this.selectedResourceId !== resourceId) {
      this.selectedResourceId = resourceId;
      this.callbacks.onSelectedResourceChange(resourceId);
    }
  }

  selectInspectedEnemyUnit(unitId: number | null): void {
    if (unitId !== null && this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this.emitSelection();
    }
    if (unitId !== null && this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onSelectedBuildingChange(null);
    }
    if (unitId !== null && this.selectedResourceId !== null) {
      this.selectedResourceId = null;
      this.callbacks.onSelectedResourceChange(null);
    }
    if (unitId !== null && this.inspectedWildlifeId !== null) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }
    this.cancelBuildPlacement();
    this.cancelAttackMoveMode();
    if (this.inspectedEnemyUnitId !== unitId) {
      this.inspectedEnemyUnitId = unitId;
      this.callbacks.onInspectedEnemyUnitChange(unitId);
    }
  }

  selectInspectedWildlife(wildlifeId: number | null): void {
    if (wildlifeId !== null && this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this.emitSelection();
    }
    if (wildlifeId !== null && this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onSelectedBuildingChange(null);
    }
    if (wildlifeId !== null && this.selectedResourceId !== null) {
      this.selectedResourceId = null;
      this.callbacks.onSelectedResourceChange(null);
    }
    if (wildlifeId !== null && this.inspectedEnemyUnitId !== null) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    this.cancelBuildPlacement();
    this.cancelAttackMoveMode();
    if (this.inspectedWildlifeId !== wildlifeId) {
      this.inspectedWildlifeId = wildlifeId;
      this.callbacks.onInspectedWildlifeChange(wildlifeId);
    }
  }

  selectUnitsByIds(ids: readonly number[]): void {
    this.cancelBuildPlacement();
    this.cancelAttackMoveMode();
    if (this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onSelectedBuildingChange(null);
    }
    if (this.selectedResourceId !== null) {
      this.selectedResourceId = null;
      this.callbacks.onSelectedResourceChange(null);
    }
    if (this.inspectedEnemyUnitId !== null) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    if (this.inspectedWildlifeId !== null) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }
    this.selectedIds.clear();
    for (const id of ids) {
      this.selectedIds.add(id);
    }
    this.emitSelection();
  }

  clearSelection(): void {
    this.cancelBuildPlacement();
    this.cancelAttackMoveMode();
    if (this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this.emitSelection();
    }
    if (this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onSelectedBuildingChange(null);
    }
    if (this.selectedResourceId !== null) {
      this.selectedResourceId = null;
      this.callbacks.onSelectedResourceChange(null);
    }
    if (this.inspectedEnemyUnitId !== null) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    if (this.inspectedWildlifeId !== null) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private getCanvasPoint(clientX: number, clientY: number): { sx: number; sy: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      sx: clientX - rect.left,
      sy: clientY - rect.top,
    };
  }

  private pickUnitAtScreen(
    sx: number,
    sy: number,
    view: CameraView,
    ownerFilter: 'own' | 'enemy'
  ): Unit | null {
    const units = this.callbacks.getUnits();
    let bestUnit: Unit | null = null;
    let bestScore = Infinity;
    const pickRadius = SELECTION_CONFIG.pickRadiusPx * Math.max(0.75, Math.min(1.5, view.zoom));

    for (const unit of units) {
      const isOwn = unit.playerId === this.playerId;
      if (ownerFilter === 'own' && !isOwn) continue;
      if (ownerFilter === 'enemy' && isOwn) continue;
      const anchor = this.getUnitScreenAnchor(unit, view);
      const world = gridToWorld(unit.x, unit.y, ISO_CONFIG);
      const feet = worldToScreen(world.wx, world.wy, view);
      const dist = Math.min(
        Math.hypot(sx - anchor.sx, sy - anchor.sy),
        Math.hypot(sx - feet.sx, sy - feet.sy)
      );
      if (dist <= pickRadius && dist < bestScore) {
        bestScore = dist;
        bestUnit = unit;
      }
    }
    return bestUnit;
  }

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    if (this.callbacks.isInteractionLocked?.()) {
      return;
    }

    const pt = this.getCanvasPoint(event.clientX, event.clientY);

    // Right-click: cancel active modes OR issue contextual unit/building order
    if (event.button === 2) {
      if (this.placementBuildingType !== null) {
        this.cancelBuildPlacement();
        return;
      }
      if (this.attackMoveMode) {
        this.cancelAttackMoveMode();
        return;
      }

      const view = this.callbacks.getCameraView();
      const world = screenToWorld(pt.sx, pt.sy, view);
      const grid = worldToGrid(world.wx, world.wy, ISO_CONFIG);
      const clampedGrid: GridPos = {
        x: Math.max(0.5, Math.min(this.mapWidth - 0.5, grid.x)),
        y: Math.max(0.5, Math.min(this.mapHeight - 0.5, grid.y)),
      };
      const tile = screenToTile(pt.sx, pt.sy, view, this.mapWidth, this.mapHeight, ISO_CONFIG);
      const markerWorld = gridToWorld(clampedGrid.x, clampedGrid.y, ISO_CONFIG);

      if (this.selectedIds.size > 0) {
        const enemyUnit = this.pickUnitAtScreen(pt.sx, pt.sy, view, 'enemy');
        const wildlife = enemyUnit ? null : this.pickWildlifeAtScreen(pt.sx, pt.sy, view);
        this.callbacks.onRightClickOrder(
          Array.from(this.selectedIds),
          clampedGrid,
          tile,
          markerWorld,
          enemyUnit?.id ?? null,
          wildlife?.id ?? null
        );
        return;
      }

      if (this.selectedBuildingId !== null) {
        this.callbacks.onRightClickBuildingOrder(
          this.selectedBuildingId,
          clampedGrid,
          tile,
          markerWorld
        );
      }
      return;
    }

    // Left-click while in Attack-Move mode
    if (
      event.button === 0 &&
      this.attackMoveMode &&
      !this.callbacks.isSpaceHeld() &&
      !this.callbacks.isCameraPanning()
    ) {
      const view = this.callbacks.getCameraView();
      const world = screenToWorld(pt.sx, pt.sy, view);
      const grid = worldToGrid(world.wx, world.wy, ISO_CONFIG);
      const clampedGrid: GridPos = {
        x: Math.max(0.5, Math.min(this.mapWidth - 0.5, grid.x)),
        y: Math.max(0.5, Math.min(this.mapHeight - 0.5, grid.y)),
      };
      const markerWorld = gridToWorld(clampedGrid.x, clampedGrid.y, ISO_CONFIG);
      this.callbacks.onAttackMoveOrder(Array.from(this.selectedIds), clampedGrid, markerWorld);
      this.cancelAttackMoveMode();
      return;
    }

    // Left-click while in build placement mode: place foundation (Shift keeps mode active for chaining)
    if (
      event.button === 0 &&
      this.placementBuildingType !== null &&
      !this.callbacks.isSpaceHeld() &&
      !this.callbacks.isCameraPanning()
    ) {
      const view = this.callbacks.getCameraView();
      const tile = screenToTile(pt.sx, pt.sy, view, this.mapWidth, this.mapHeight, ISO_CONFIG);
      if (tile) {
        const buildingType = this.placementBuildingType;
        this.callbacks.onPlaceBuilding(
          buildingType,
          tile,
          event.shiftKey,
          Array.from(this.selectedIds)
        );
        if (!event.shiftKey) {
          this.cancelBuildPlacement();
        }
      }
      return;
    }

    // Left-click: start unit/building/resource selection or drag box (unless Space-panning)
    if (event.button === 0 && !this.callbacks.isSpaceHeld() && !this.callbacks.isCameraPanning()) {
      this.leftDown = true;
      this.isDraggingBox = false;
      this.startSx = pt.sx;
      this.startSy = pt.sy;
      this.currentSx = pt.sx;
      this.currentSy = pt.sy;
      this.shiftOnDown = event.shiftKey;
    }
  };

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    if (!this.leftDown) {
      return;
    }

    const pt = this.getCanvasPoint(event.clientX, event.clientY);
    this.currentSx = pt.sx;
    this.currentSy = pt.sy;

    const dist = Math.hypot(this.currentSx - this.startSx, this.currentSy - this.startSy);
    if (!this.isDraggingBox && dist >= CAMERA_CONFIG.dragThresholdPx) {
      this.isDraggingBox = true;
    }

    if (this.isDraggingBox) {
      this.callbacks.onSelectionBoxChange(this.computeBoxRect());
    }
  };

  private readonly onWindowPointerUp = (event: PointerEvent): void => {
    if (!this.leftDown || event.button !== 0) {
      return;
    }

    const pt = this.getCanvasPoint(event.clientX, event.clientY);
    this.currentSx = pt.sx;
    this.currentSy = pt.sy;
    this.leftDown = false;

    if (this.isDraggingBox) {
      const box = this.computeBoxRect();
      this.isDraggingBox = false;
      this.callbacks.onSelectionBoxChange(null);
      this.selectUnitsInBox(box, this.shiftOnDown || event.shiftKey);
      return;
    }

    this.handleSingleClick(pt.sx, pt.sy, this.shiftOnDown || event.shiftKey);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    // Prevent browser Save Page dialog on Ctrl+S / Cmd+S without triggering Stop
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') {
      event.preventDefault();
      return;
    }

    // Strict RTS Pause toggle (P) works even while paused so player can resume
    if (event.code === 'KeyP' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.callbacks.onTogglePause?.();
      return;
    }

    if (this.callbacks.isInteractionLocked?.()) {
      return;
    }

    // Control groups via physical key code Digit1..Digit9
    const groupDigit = parseControlGroupDigit(event.code);
    if (groupDigit !== null) {
      if (event.ctrlKey && !event.altKey) {
        event.preventDefault();
        if (this.selectedIds.size > 0) {
          this.controlGroups.set(groupDigit, Array.from(this.selectedIds));
        }
        return;
      }

      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        this.recallControlGroup(groupDigit);
        return;
      }
      return;
    }

    // Do not trigger plain game hotkeys when browser modifiers are held
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    // Idle villager cycle (.) or select all idle villagers (Shift+.)
    if (event.code === 'Period') {
      event.preventDefault();
      this.callbacks.onSelectIdleVillager?.(event.shiftKey);
      return;
    }

    if (event.code === 'Escape') {
      if (this.placementBuildingType !== null) {
        this.cancelBuildPlacement();
      } else if (this.attackMoveMode) {
        this.cancelAttackMoveMode();
      } else {
        this.clearSelection();
      }
      return;
    }

    if (event.code === 'KeyA') {
      if (this.selectedIds.size > 0) {
        this.startAttackMoveMode();
      }
      return;
    }

    if (event.code === 'KeyS') {
      if (this.selectedIds.size > 0) {
        this.cancelAttackMoveMode();
        this.callbacks.onIssueStop(Array.from(this.selectedIds));
      }
      return;
    }

    if (
      event.code === 'KeyQ' ||
      event.code === 'KeyW' ||
      event.code === 'KeyE' ||
      event.code === 'KeyR' ||
      event.code === 'Delete'
    ) {
      this.callbacks.onCommandHotkey(event.code);
    }
  };

  private readonly onWindowBlur = (): void => {
    if (this.leftDown) {
      this.leftDown = false;
      this.isDraggingBox = false;
      this.callbacks.onSelectionBoxChange(null);
    }
  };

  private recallControlGroup(slot: number): void {
    const savedIds = this.controlGroups.get(slot);
    if (!savedIds || savedIds.length === 0) {
      return;
    }

    const aliveMap = new Map<number, Unit>();
    for (const unit of this.callbacks.getUnits()) {
      if (unit.playerId === this.playerId) {
        aliveMap.set(unit.id, unit);
      }
    }

    const aliveUnits: Unit[] = [];
    for (const id of savedIds) {
      const unit = aliveMap.get(id);
      if (unit) {
        aliveUnits.push(unit);
      }
    }

    this.controlGroups.set(
      slot,
      aliveUnits.map((u) => u.id)
    );

    if (aliveUnits.length === 0) {
      return;
    }

    this.cancelBuildPlacement();
    this.cancelAttackMoveMode();
    if (this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onSelectedBuildingChange(null);
    }
    if (this.selectedResourceId !== null) {
      this.selectedResourceId = null;
      this.callbacks.onSelectedResourceChange(null);
    }
    if (this.inspectedEnemyUnitId !== null) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    if (this.inspectedWildlifeId !== null) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }

    this.selectedIds.clear();
    let sumX = 0;
    let sumY = 0;
    for (const unit of aliveUnits) {
      this.selectedIds.add(unit.id);
      sumX += unit.x;
      sumY += unit.y;
    }
    this.emitSelection();

    const centroidWorld = gridToWorld(
      sumX / aliveUnits.length,
      sumY / aliveUnits.length,
      ISO_CONFIG
    );
    this.callbacks.onFocusWorldPos(centroidWorld.wx, centroidWorld.wy);
  }

  private computeBoxRect(): SelectionBoxRect {
    const x = Math.min(this.startSx, this.currentSx);
    const y = Math.min(this.startSy, this.currentSy);
    return {
      x,
      y,
      width: Math.abs(this.currentSx - this.startSx),
      height: Math.abs(this.currentSy - this.startSy),
    };
  }

  private getUnitScreenAnchor(unit: Unit, view: CameraView): { sx: number; sy: number } {
    const world = gridToWorld(unit.x, unit.y, ISO_CONFIG);
    const stats = UNIT_STATS[unit.type];
    const screen = worldToScreen(world.wx, world.wy - stats.visualHeight * 0.42, view);
    return screen;
  }

  private pickWildlifeAtScreen(sx: number, sy: number, view: CameraView): Wildlife | null {
    const animals = this.callbacks.getWildlife();
    const pickRadius = Math.max(12, SELECTION_CONFIG.pickRadiusPx * 0.85 * Math.min(1.4, Math.max(0.75, view.zoom)));
    let best: Wildlife | null = null;
    let bestDist = pickRadius;

    for (const animal of animals) {
      if (animal.hp <= 0) continue;
      const world = gridToWorld(animal.x, animal.y, ISO_CONFIG);
      const centerYOffset = animal.kind === 'lion' ? 6 : 4;
      const anchor = worldToScreen(world.wx, world.wy - centerYOffset, view);
      const dist = Math.hypot(anchor.sx - sx, anchor.sy - sy);
      if (dist <= bestDist) {
        bestDist = dist;
        best = animal;
      }
    }
    return best;
  }

  private pickAnyBuilding(sx: number, sy: number, view: CameraView): Building | null {
    const directTile = screenToTile(sx, sy, view, this.mapWidth, this.mapHeight, ISO_CONFIG);
    if (directTile) {
      const b = this.callbacks.getBuildingAtTile(directTile.tx, directTile.ty);
      if (b) {
        return b;
      }
    }
    const roofTile = screenToTile(
      sx,
      sy + 18 * view.zoom,
      view,
      this.mapWidth,
      this.mapHeight,
      ISO_CONFIG
    );
    if (roofTile) {
      const b = this.callbacks.getBuildingAtTile(roofTile.tx, roofTile.ty);
      if (b && !b.walkable) {
        return b;
      }
    }
    return null;
  }

  private pickResourceNode(sx: number, sy: number, view: CameraView): ResourceNode | null {
    const directTile = screenToTile(sx, sy, view, this.mapWidth, this.mapHeight, ISO_CONFIG);
    if (directTile) {
      const node = this.callbacks.getResourceAtTile(directTile.tx, directTile.ty);
      if (node && node.remaining > 0) {
        return node;
      }
    }
    const tallTile = screenToTile(
      sx,
      sy + 10 * view.zoom,
      view,
      this.mapWidth,
      this.mapHeight,
      ISO_CONFIG
    );
    if (tallTile) {
      const node = this.callbacks.getResourceAtTile(tallTile.tx, tallTile.ty);
      if (node && node.remaining > 0) {
        return node;
      }
    }
    return null;
  }

  private handleSingleClick(sx: number, sy: number, shiftHeld: boolean): void {
    const view = this.callbacks.getCameraView();
    const units = this.callbacks.getUnits();
    const bestUnit = this.pickUnitAtScreen(sx, sy, view, 'own');

    const tile = screenToTile(sx, sy, view, this.mapWidth, this.mapHeight, ISO_CONFIG);
    this.callbacks.onSelectTile(tile);

    if (!bestUnit) {
      this.lastClickUnitId = null;

      if (!shiftHeld) {
        const enemyUnit = this.pickUnitAtScreen(sx, sy, view, 'enemy');
        if (enemyUnit) {
          this.selectInspectedEnemyUnit(enemyUnit.id);
          return;
        }

        const clickedWildlife = this.pickWildlifeAtScreen(sx, sy, view);
        if (clickedWildlife) {
          this.selectInspectedWildlife(clickedWildlife.id);
          return;
        }

        const clickedBuilding = this.pickAnyBuilding(sx, sy, view);
        if (clickedBuilding) {
          this.selectBuilding(clickedBuilding.id);
          return;
        }

        const clickedResource = this.pickResourceNode(sx, sy, view);
        if (clickedResource) {
          this.selectResource(clickedResource.id);
          return;
        }

        this.clearSelection();
      }
      return;
    }

    // Selecting own unit(s) clears building, resource, inspected enemy & wildlife selection
    if (this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.callbacks.onSelectedBuildingChange(null);
    }
    if (this.selectedResourceId !== null) {
      this.selectedResourceId = null;
      this.callbacks.onSelectedResourceChange(null);
    }
    if (this.inspectedEnemyUnitId !== null) {
      this.inspectedEnemyUnitId = null;
      this.callbacks.onInspectedEnemyUnitChange(null);
    }
    if (this.inspectedWildlifeId !== null) {
      this.inspectedWildlifeId = null;
      this.callbacks.onInspectedWildlifeChange(null);
    }

    const now = performance.now();
    const isDoubleClick =
      this.lastClickUnitId === bestUnit.id &&
      now - this.lastClickTimeMs <= SELECTION_CONFIG.doubleClickMs;
    this.lastClickUnitId = bestUnit.id;
    this.lastClickTimeMs = now;

    if (isDoubleClick) {
      if (!shiftHeld) {
        this.selectedIds.clear();
      }
      for (const unit of units) {
        if (unit.playerId !== this.playerId || unit.type !== bestUnit.type) continue;
        const anchor = this.getUnitScreenAnchor(unit, view);
        if (
          anchor.sx >= 0 &&
          anchor.sx <= view.viewportWidth &&
          anchor.sy >= 0 &&
          anchor.sy <= view.viewportHeight
        ) {
          this.selectedIds.add(unit.id);
        }
      }
      this.emitSelection();
      return;
    }

    if (shiftHeld) {
      if (this.selectedIds.has(bestUnit.id)) {
        this.selectedIds.delete(bestUnit.id);
      } else {
        this.selectedIds.add(bestUnit.id);
      }
    } else {
      this.selectedIds.clear();
      this.selectedIds.add(bestUnit.id);
    }

    this.emitSelection();
  }

  private selectUnitsInBox(box: SelectionBoxRect, additive: boolean): void {
    const view = this.callbacks.getCameraView();
    const units = this.callbacks.getUnits();

    if (!additive) {
      this.selectedIds.clear();
    }

    const right = box.x + box.width;
    const bottom = box.y + box.height;

    for (const unit of units) {
      if (unit.playerId !== this.playerId) continue;
      const world = gridToWorld(unit.x, unit.y, ISO_CONFIG);
      const feet = worldToScreen(world.wx, world.wy, view);
      const anchor = this.getUnitScreenAnchor(unit, view);

      const feetInside =
        feet.sx >= box.x && feet.sx <= right && feet.sy >= box.y && feet.sy <= bottom;
      const bodyInside =
        anchor.sx >= box.x && anchor.sx <= right && anchor.sy >= box.y && anchor.sy <= bottom;

      if (feetInside || bodyInside) {
        this.selectedIds.add(unit.id);
      }
    }

    if (this.selectedIds.size > 0) {
      if (this.selectedBuildingId !== null) {
        this.selectedBuildingId = null;
        this.callbacks.onSelectedBuildingChange(null);
      }
      if (this.selectedResourceId !== null) {
        this.selectedResourceId = null;
        this.callbacks.onSelectedResourceChange(null);
      }
      if (this.inspectedEnemyUnitId !== null) {
        this.inspectedEnemyUnitId = null;
        this.callbacks.onInspectedEnemyUnitChange(null);
      }
      if (this.inspectedWildlifeId !== null) {
        this.inspectedWildlifeId = null;
        this.callbacks.onInspectedWildlifeChange(null);
      }
    }

    this.emitSelection();
  }

  private emitSelection(): void {
    this.callbacks.onSelectionChange(Array.from(this.selectedIds));
  }
}

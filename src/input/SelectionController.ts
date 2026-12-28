import type { GridPos, PlayerId, TilePos, Unit } from '../core';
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
  readonly getUnits: () => readonly Unit[];
  readonly onSelectionChange: (selectedIds: readonly number[]) => void;
  readonly onSelectionBoxChange: (box: SelectionBoxRect | null) => void;
  readonly onSelectTile: (tile: TilePos | null) => void;
  readonly onFocusWorldPos: (wx: number, wy: number) => void;
  readonly onRightClickOrder: (
    unitIds: readonly number[],
    target: GridPos,
    tile: TilePos | null,
    worldPos: WorldPos
  ) => void;
  readonly onIssueStop: (unitIds: readonly number[]) => void;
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

  getControlGroup(slot: number): readonly number[] {
    return this.controlGroups.get(slot) ?? [];
  }

  clearSelection(): void {
    if (this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this.emitSelection();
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

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    const pt = this.getCanvasPoint(event.clientX, event.clientY);

    // Right-click: contextual order (gather resource, dropoff at TC, or move)
    if (event.button === 2) {
      if (this.selectedIds.size === 0) {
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
      this.callbacks.onRightClickOrder(
        Array.from(this.selectedIds),
        clampedGrid,
        tile,
        markerWorld
      );
      return;
    }

    // Left-click: start unit selection or drag box (unless Space-panning)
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

    if (event.code === 'KeyS') {
      if (this.selectedIds.size > 0) {
        this.callbacks.onIssueStop(Array.from(this.selectedIds));
      }
    } else if (event.code === 'Escape') {
      this.clearSelection();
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

  private handleSingleClick(sx: number, sy: number, shiftHeld: boolean): void {
    const view = this.callbacks.getCameraView();
    const units = this.callbacks.getUnits();

    let bestUnit: Unit | null = null;
    let bestScore = Infinity;
    const pickRadius = SELECTION_CONFIG.pickRadiusPx * Math.max(0.75, Math.min(1.5, view.zoom));

    for (const unit of units) {
      if (unit.playerId !== this.playerId) continue;
      const anchor = this.getUnitScreenAnchor(unit, view);
      const feet = worldToScreen(
        gridToWorld(unit.x, unit.y, ISO_CONFIG).wx,
        gridToWorld(unit.x, unit.y, ISO_CONFIG).wy,
        view
      );
      const dist = Math.min(
        Math.hypot(sx - anchor.sx, sy - anchor.sy),
        Math.hypot(sx - feet.sx, sy - feet.sy)
      );
      if (dist <= pickRadius && dist < bestScore) {
        bestScore = dist;
        bestUnit = unit;
      }
    }

    const tile = screenToTile(sx, sy, view, this.mapWidth, this.mapHeight, ISO_CONFIG);
    this.callbacks.onSelectTile(tile);

    if (!bestUnit) {
      this.lastClickUnitId = null;
      if (!shiftHeld && this.selectedIds.size > 0) {
        this.selectedIds.clear();
        this.emitSelection();
      }
      return;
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

    this.emitSelection();
  }

  private emitSelection(): void {
    this.callbacks.onSelectionChange(Array.from(this.selectedIds));
  }
}

import type { TilePos } from '../core';
import { CAMERA_CONFIG, ISO_CONFIG } from '../data/config';
import {
  clampCameraCenter,
  panCameraByScreenDelta,
  screenToTile,
  zoomCameraAtScreenPoint,
  type CameraView,
  type WorldBounds,
} from '../render/iso';

export interface CameraSnapshot {
  readonly view: CameraView;
  readonly edgeScrollEnabled: boolean;
}

export interface CameraControllerConfig {
  readonly width: number;
  readonly height: number;
  readonly homeCenterX: number;
  readonly homeCenterY: number;
}

export interface CameraControllerCallbacks {
  readonly onCameraChange: (snapshot: CameraSnapshot) => void;
  readonly onHoverTile: (tile: TilePos | null, pointerInsideCanvas: boolean) => void;
  readonly onSelectTile: (tile: TilePos | null) => void;
}

export class CameraController {
  private readonly canvas: HTMLCanvasElement;
  private readonly bounds: WorldBounds;
  private readonly config: CameraControllerConfig;
  private readonly callbacks: CameraControllerCallbacks;

  private view: CameraView;
  private edgeScrollEnabled: boolean = CAMERA_CONFIG.edgeScrollEnabledByDefault;

  private readonly keysDown = new Set<string>();
  private pointerScreenX: number | null = null;
  private pointerScreenY: number | null = null;
  private pointerInsideCanvas = false;

  private isPanning = false;
  private lastPanClientX = 0;
  private lastPanClientY = 0;

  private leftDownActive = false;
  private leftDownClientX = 0;
  private leftDownClientY = 0;
  private leftDownDragged = false;

  constructor(
    canvas: HTMLCanvasElement,
    initialView: CameraView,
    bounds: WorldBounds,
    config: CameraControllerConfig,
    callbacks: CameraControllerCallbacks
  ) {
    this.canvas = canvas;
    this.view = initialView;
    this.bounds = bounds;
    this.config = config;
    this.callbacks = callbacks;

    this.bindEvents();
  }

  getView(): CameraView {
    return this.view;
  }

  isEdgeScrollEnabled(): boolean {
    return this.edgeScrollEnabled;
  }

  setEdgeScrollEnabled(enabled: boolean): void {
    this.edgeScrollEnabled = enabled;
    this.emitCameraChange();
  }

  setViewport(viewportWidth: number, viewportHeight: number): void {
    this.view = {
      ...this.view,
      viewportWidth,
      viewportHeight,
    };
    this.emitCameraChange();
    this.emitHoverFromCurrentPointer();
  }

  resetToHome(): void {
    const clamped = clampCameraCenter(
      this.config.homeCenterX,
      this.config.homeCenterY,
      this.bounds
    );
    this.view = {
      ...this.view,
      centerX: clamped.centerX,
      centerY: clamped.centerY,
      zoom: CAMERA_CONFIG.defaultZoom,
    };
    this.emitCameraChange();
    this.emitHoverFromCurrentPointer();
  }

  zoomAtViewportCenter(direction: 1 | -1): void {
    const factor =
      direction > 0 ? CAMERA_CONFIG.zoomStepFactor : 1 / CAMERA_CONFIG.zoomStepFactor;
    const nextView = zoomCameraAtScreenPoint(
      this.view,
      this.view.zoom * factor,
      this.view.viewportWidth * 0.5,
      this.view.viewportHeight * 0.5,
      this.bounds
    );
    if (nextView !== this.view) {
      this.view = nextView;
      this.emitCameraChange();
      this.emitHoverFromCurrentPointer();
    }
  }

  update(dtSec: number): void {
    if (dtSec <= 0) {
      return;
    }

    let moveX = 0;
    let moveY = 0;

    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) moveX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) moveX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) moveY -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) moveY += 1;

    if (
      this.edgeScrollEnabled &&
      this.pointerInsideCanvas &&
      !this.isPanning &&
      this.pointerScreenX !== null &&
      this.pointerScreenY !== null
    ) {
      const m = CAMERA_CONFIG.edgeScrollMarginPx;
      if (this.pointerScreenX <= m) moveX -= 1;
      if (this.pointerScreenX >= this.view.viewportWidth - m) moveX += 1;
      if (this.pointerScreenY <= m) moveY -= 1;
      if (this.pointerScreenY >= this.view.viewportHeight - m) moveY += 1;
    }

    if (moveX === 0 && moveY === 0) {
      return;
    }

    const len = Math.hypot(moveX, moveY);
    const speedWorld = CAMERA_CONFIG.panSpeedPxPerSec / this.view.zoom;
    const clamped = clampCameraCenter(
      this.view.centerX + (moveX / len) * speedWorld * dtSec,
      this.view.centerY + (moveY / len) * speedWorld * dtSec,
      this.bounds
    );

    if (clamped.centerX !== this.view.centerX || clamped.centerY !== this.view.centerY) {
      this.view = {
        ...this.view,
        centerX: clamped.centerX,
        centerY: clamped.centerY,
      };
      this.emitCameraChange();
      this.emitHoverFromCurrentPointer();
    }
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    this.canvas.removeEventListener('pointerleave', this.onCanvasPointerLeave);
    this.canvas.removeEventListener('wheel', this.onCanvasWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    this.canvas.addEventListener('pointerleave', this.onCanvasPointerLeave);
    this.canvas.addEventListener('wheel', this.onCanvasWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private getCanvasPoint(clientX: number, clientY: number): { sx: number; sy: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      sx: clientX - rect.left,
      sy: clientY - rect.top,
    };
  }

  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    const pt = this.getCanvasPoint(event.clientX, event.clientY);
    this.pointerScreenX = pt.sx;
    this.pointerScreenY = pt.sy;
    this.pointerInsideCanvas = true;

    const isSpaceHeld = this.keysDown.has('Space');
    if (event.button === 1 || (event.button === 0 && isSpaceHeld)) {
      event.preventDefault();
      this.isPanning = true;
      this.lastPanClientX = event.clientX;
      this.lastPanClientY = event.clientY;
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    if (event.button === 0) {
      this.leftDownActive = true;
      this.leftDownClientX = event.clientX;
      this.leftDownClientY = event.clientY;
      this.leftDownDragged = false;
    }
  };

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const inside = sx >= 0 && sx <= rect.width && sy >= 0 && sy <= rect.height;

    this.pointerScreenX = sx;
    this.pointerScreenY = sy;
    this.pointerInsideCanvas = inside;

    if (this.isPanning) {
      const dx = event.clientX - this.lastPanClientX;
      const dy = event.clientY - this.lastPanClientY;
      this.lastPanClientX = event.clientX;
      this.lastPanClientY = event.clientY;
      this.view = panCameraByScreenDelta(this.view, dx, dy, this.bounds);
      this.emitCameraChange();
      this.emitHoverFromCurrentPointer();
      return;
    }

    if (this.leftDownActive) {
      const dist = Math.hypot(
        event.clientX - this.leftDownClientX,
        event.clientY - this.leftDownClientY
      );
      if (dist >= CAMERA_CONFIG.dragThresholdPx) {
        this.leftDownDragged = true;
      }
    }

    if (inside) {
      this.emitHoverFromCurrentPointer();
    } else {
      this.callbacks.onHoverTile(null, false);
    }
  };

  private readonly onWindowPointerUp = (event: PointerEvent): void => {
    if (this.isPanning && (event.button === 1 || event.button === 0)) {
      this.isPanning = false;
      this.canvas.style.cursor = this.keysDown.has('Space') ? 'grab' : 'default';
      return;
    }

    if (this.leftDownActive && event.button === 0) {
      this.leftDownActive = false;
      if (!this.leftDownDragged) {
        const pt = this.getCanvasPoint(event.clientX, event.clientY);
        const tile = screenToTile(
          pt.sx,
          pt.sy,
          this.view,
          this.config.width,
          this.config.height,
          ISO_CONFIG
        );
        this.callbacks.onSelectTile(tile);
      }
    }
  };

  private readonly onCanvasPointerLeave = (): void => {
    this.pointerInsideCanvas = false;
    if (!this.isPanning) {
      this.callbacks.onHoverTile(null, false);
    }
  };

  private readonly onCanvasWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (event.deltaY === 0) {
      return;
    }

    const pt = this.getCanvasPoint(event.clientX, event.clientY);
    this.pointerScreenX = pt.sx;
    this.pointerScreenY = pt.sy;
    this.pointerInsideCanvas = true;

    const factor =
      event.deltaY < 0 ? CAMERA_CONFIG.zoomStepFactor : 1 / CAMERA_CONFIG.zoomStepFactor;
    const nextView = zoomCameraAtScreenPoint(
      this.view,
      this.view.zoom * factor,
      pt.sx,
      pt.sy,
      this.bounds
    );

    if (nextView !== this.view) {
      this.view = nextView;
      this.emitCameraChange();
      this.emitHoverFromCurrentPointer();
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    this.keysDown.add(event.code);

    if (event.code === 'Space') {
      event.preventDefault();
      if (!this.isPanning) {
        this.canvas.style.cursor = 'grab';
      }
    } else if (event.code === 'KeyH') {
      this.resetToHome();
    } else if (event.code === 'Equal' || event.code === 'NumpadAdd') {
      this.zoomAtViewportCenter(1);
    } else if (event.code === 'Minus' || event.code === 'NumpadSubtract') {
      this.zoomAtViewportCenter(-1);
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
    if (event.code === 'Space' && !this.isPanning) {
      this.canvas.style.cursor = 'default';
    }
  };

  private readonly onWindowBlur = (): void => {
    this.keysDown.clear();
    this.isPanning = false;
    this.leftDownActive = false;
    this.pointerInsideCanvas = false;
    this.canvas.style.cursor = 'default';
  };

  private emitCameraChange(): void {
    this.callbacks.onCameraChange({
      view: this.view,
      edgeScrollEnabled: this.edgeScrollEnabled,
    });
  }

  private emitHoverFromCurrentPointer(): void {
    if (!this.pointerInsideCanvas || this.pointerScreenX === null || this.pointerScreenY === null) {
      this.callbacks.onHoverTile(null, false);
      return;
    }
    const tile = screenToTile(
      this.pointerScreenX,
      this.pointerScreenY,
      this.view,
      this.config.width,
      this.config.height,
      ISO_CONFIG
    );
    this.callbacks.onHoverTile(tile, true);
  }
}

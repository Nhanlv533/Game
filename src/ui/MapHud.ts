import type { Unit } from '../core';
import { SIMULATION_CONFIG } from '../data/config';
import { DEFAULT_LOCALE, t, type Locale, type TranslationKey } from '../data/i18n';
import { STARTING_RESOURCES, type ResourcePool } from '../data/resources';
import type { SelectionBoxRect } from '../input';
import type { HoverTileInfo } from '../render/MapScene';

export interface MapHudCallbacks {
  readonly onToggleLocale: () => void;
  readonly onToggleEdgeScroll: () => void;
  readonly onToggleFullscreen: () => void;
  readonly onResetCamera: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onSpeedUp: () => void;
  readonly onSpeedDown: () => void;
  readonly onSpeedCycle: () => void;
}

export class MapHud {
  private locale: Locale = DEFAULT_LOCALE;
  private resources: Readonly<ResourcePool> = STARTING_RESOURCES;
  private selectedUnits: readonly Unit[] = [];
  private hoverInfo: HoverTileInfo = {
    tile: null,
    terrain: null,
    resourceType: null,
    buildingType: null,
    pointerInsideCanvas: false,
  };
  private zoom = 1;
  private gameSpeed: number = SIMULATION_CONFIG.defaultSpeed;
  private edgeScrollEnabled = false;
  private fullscreenActive = false;

  private readonly woodLabelEl: HTMLElement | null;
  private readonly woodValueEl: HTMLElement | null;
  private readonly foodLabelEl: HTMLElement | null;
  private readonly foodValueEl: HTMLElement | null;
  private readonly goldLabelEl: HTMLElement | null;
  private readonly goldValueEl: HTMLElement | null;
  private readonly stoneLabelEl: HTMLElement | null;
  private readonly stoneValueEl: HTMLElement | null;

  private readonly unitsLabelEl: HTMLElement | null;
  private readonly unitsValueEl: HTMLElement | null;
  private readonly hoverLabelEl: HTMLElement | null;
  private readonly hoverValueEl: HTMLElement | null;
  private readonly zoomLabelEl: HTMLElement | null;
  private readonly zoomValueEl: HTMLElement | null;
  private readonly speedLabelEl: HTMLElement | null;
  private readonly hintEl: HTMLElement | null;
  private readonly selectionBoxEl: HTMLElement | null;

  private readonly localeButton: HTMLButtonElement | null;
  private readonly edgeScrollButton: HTMLButtonElement | null;
  private readonly fullscreenButton: HTMLButtonElement | null;
  private readonly resetCameraButton: HTMLButtonElement | null;
  private readonly zoomInButton: HTMLButtonElement | null;
  private readonly zoomOutButton: HTMLButtonElement | null;
  private readonly speedUpButton: HTMLButtonElement | null;
  private readonly speedDownButton: HTMLButtonElement | null;
  private readonly speedCycleButton: HTMLButtonElement | null;

  constructor(callbacks: MapHudCallbacks) {
    this.woodLabelEl = document.getElementById('res-wood-label');
    this.woodValueEl = document.getElementById('res-wood-value');
    this.foodLabelEl = document.getElementById('res-food-label');
    this.foodValueEl = document.getElementById('res-food-value');
    this.goldLabelEl = document.getElementById('res-gold-label');
    this.goldValueEl = document.getElementById('res-gold-value');
    this.stoneLabelEl = document.getElementById('res-stone-label');
    this.stoneValueEl = document.getElementById('res-stone-value');

    this.unitsLabelEl = document.getElementById('hud-units-label');
    this.unitsValueEl = document.getElementById('hud-units-value');
    this.hoverLabelEl = document.getElementById('hud-hover-label');
    this.hoverValueEl = document.getElementById('hud-hover-value');
    this.zoomLabelEl = document.getElementById('hud-zoom-label');
    this.zoomValueEl = document.getElementById('hud-zoom-value');
    this.speedLabelEl = document.getElementById('hud-speed-label');
    this.hintEl = document.getElementById('hud-controls-hint');
    this.selectionBoxEl = document.getElementById('selection-box');

    this.localeButton = document.getElementById('locale-toggle') as HTMLButtonElement | null;
    this.edgeScrollButton = document.getElementById('edge-scroll-toggle') as HTMLButtonElement | null;
    this.fullscreenButton = document.getElementById('fullscreen-btn') as HTMLButtonElement | null;
    this.resetCameraButton = document.getElementById('reset-camera-btn') as HTMLButtonElement | null;
    this.zoomInButton = document.getElementById('zoom-in-btn') as HTMLButtonElement | null;
    this.zoomOutButton = document.getElementById('zoom-out-btn') as HTMLButtonElement | null;
    this.speedUpButton = document.getElementById('speed-up-btn') as HTMLButtonElement | null;
    this.speedDownButton = document.getElementById('speed-down-btn') as HTMLButtonElement | null;
    this.speedCycleButton = document.getElementById('speed-cycle-btn') as HTMLButtonElement | null;

    this.localeButton?.addEventListener('click', callbacks.onToggleLocale);
    this.edgeScrollButton?.addEventListener('click', callbacks.onToggleEdgeScroll);
    this.fullscreenButton?.addEventListener('click', callbacks.onToggleFullscreen);
    this.resetCameraButton?.addEventListener('click', callbacks.onResetCamera);
    this.zoomInButton?.addEventListener('click', callbacks.onZoomIn);
    this.zoomOutButton?.addEventListener('click', callbacks.onZoomOut);
    this.speedUpButton?.addEventListener('click', callbacks.onSpeedUp);
    this.speedDownButton?.addEventListener('click', callbacks.onSpeedDown);
    this.speedCycleButton?.addEventListener('click', callbacks.onSpeedCycle);

    this.render();
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    document.documentElement.lang = locale;
    document.title = t('gameTitle', locale);
    this.render();
  }

  setResources(resources: Readonly<ResourcePool>): void {
    this.resources = resources;
    this.renderResources();
  }

  setSelectedUnits(units: readonly Unit[]): void {
    this.selectedUnits = units;
    this.renderSelectedUnits();
  }

  setSelectionBox(box: SelectionBoxRect | null): void {
    if (!this.selectionBoxEl) return;
    if (!box) {
      this.selectionBoxEl.style.display = 'none';
      return;
    }
    this.selectionBoxEl.style.display = 'block';
    this.selectionBoxEl.style.left = `${box.x}px`;
    this.selectionBoxEl.style.top = `${box.y}px`;
    this.selectionBoxEl.style.width = `${box.width}px`;
    this.selectionBoxEl.style.height = `${box.height}px`;
  }

  setHoverInfo(info: HoverTileInfo): void {
    this.hoverInfo = info;
    this.renderHover();
  }

  setCameraState(zoom: number, edgeScrollEnabled: boolean): void {
    this.zoom = zoom;
    this.edgeScrollEnabled = edgeScrollEnabled;
    this.renderCamera();
  }

  setGameSpeed(speed: number): void {
    this.gameSpeed = speed;
    this.renderSpeed();
  }

  setFullscreen(active: boolean): void {
    this.fullscreenActive = active;
    this.renderFullscreen();
  }

  private render(): void {
    if (this.woodLabelEl) this.woodLabelEl.textContent = t('resource_wood', this.locale);
    if (this.foodLabelEl) this.foodLabelEl.textContent = t('resource_food', this.locale);
    if (this.goldLabelEl) this.goldLabelEl.textContent = t('resource_gold', this.locale);
    if (this.stoneLabelEl) this.stoneLabelEl.textContent = t('resource_stone', this.locale);

    if (this.unitsLabelEl) this.unitsLabelEl.textContent = t('selectedUnitsLabel', this.locale);
    if (this.hoverLabelEl) this.hoverLabelEl.textContent = t('hoveredTileLabel', this.locale);
    if (this.zoomLabelEl) this.zoomLabelEl.textContent = t('zoomLabel', this.locale);
    if (this.speedLabelEl) this.speedLabelEl.textContent = t('speedLabel', this.locale);
    if (this.hintEl) this.hintEl.textContent = t('controlsHint', this.locale);
    if (this.localeButton) this.localeButton.textContent = t('languageToggle', this.locale);
    if (this.resetCameraButton) this.resetCameraButton.textContent = t('resetCamera', this.locale);

    this.renderResources();
    this.renderSelectedUnits();
    this.renderHover();
    this.renderCamera();
    this.renderSpeed();
    this.renderFullscreen();
  }

  private renderResources(): void {
    if (this.woodValueEl) this.woodValueEl.textContent = String(this.resources.wood);
    if (this.foodValueEl) this.foodValueEl.textContent = String(this.resources.food);
    if (this.goldValueEl) this.goldValueEl.textContent = String(this.resources.gold);
    if (this.stoneValueEl) this.stoneValueEl.textContent = String(this.resources.stone);
  }

  private renderSelectedUnits(): void {
    if (!this.unitsValueEl) return;
    const count = this.selectedUnits.length;
    if (count === 0) {
      this.unitsValueEl.textContent = t('noUnitsSelected', this.locale);
      return;
    }

    const firstType = this.selectedUnits[0]!.type;
    const sameType = this.selectedUnits.every((u) => u.type === firstType);
    if (sameType) {
      const unitLabel = t(`unit_${firstType}` as TranslationKey, this.locale);
      this.unitsValueEl.textContent = count === 1 ? unitLabel : `${count} × ${unitLabel}`;
      return;
    }

    this.unitsValueEl.textContent = t('unitsCount', this.locale, { count });
  }

  private renderHover(): void {
    if (!this.hoverValueEl) return;
    if (!this.hoverInfo.pointerInsideCanvas) {
      this.hoverValueEl.textContent = '—';
      return;
    }
    if (!this.hoverInfo.tile || !this.hoverInfo.terrain) {
      this.hoverValueEl.textContent = t('outOfBoundsLabel', this.locale);
      return;
    }

    let label: string;
    if (this.hoverInfo.buildingType) {
      label = t(`building_${this.hoverInfo.buildingType}` as TranslationKey, this.locale);
    } else if (this.hoverInfo.resourceType) {
      label = t(`resource_${this.hoverInfo.resourceType}` as TranslationKey, this.locale);
    } else {
      label = t(`terrain_${this.hoverInfo.terrain}` as TranslationKey, this.locale);
    }

    this.hoverValueEl.textContent = `(${this.hoverInfo.tile.tx}, ${this.hoverInfo.tile.ty}) • ${label}`;
  }

  private renderCamera(): void {
    if (this.zoomValueEl) {
      this.zoomValueEl.textContent = `${Math.round(this.zoom * 100)}%`;
    }
    if (this.edgeScrollButton) {
      this.edgeScrollButton.textContent = t(
        this.edgeScrollEnabled ? 'edgeScrollOn' : 'edgeScrollOff',
        this.locale
      );
      this.edgeScrollButton.dataset.active = String(this.edgeScrollEnabled);
    }
  }

  private renderSpeed(): void {
    if (this.speedCycleButton) {
      this.speedCycleButton.textContent = `${this.gameSpeed}×`;
      this.speedCycleButton.dataset.fast = String(this.gameSpeed > 1);
    }
    if (this.speedDownButton) {
      this.speedDownButton.disabled = this.gameSpeed <= SIMULATION_CONFIG.minSpeed;
    }
    if (this.speedUpButton) {
      this.speedUpButton.disabled = this.gameSpeed >= SIMULATION_CONFIG.maxSpeed;
    }
  }

  private renderFullscreen(): void {
    if (!this.fullscreenButton) return;
    this.fullscreenButton.textContent = t(
      this.fullscreenActive ? 'fullscreenExit' : 'fullscreenEnter',
      this.locale
    );
    this.fullscreenButton.dataset.active = String(this.fullscreenActive);
  }
}

import type { TerrainType, TilePos, Unit } from '../core';
import { DEFAULT_LOCALE, t, type Locale, type TranslationKey } from '../data/i18n';
import type { SelectionBoxRect } from '../input';

export interface MapHudCallbacks {
  readonly onToggleLocale: () => void;
  readonly onToggleEdgeScroll: () => void;
  readonly onToggleFullscreen: () => void;
  readonly onResetCamera: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
}

export class MapHud {
  private locale: Locale = DEFAULT_LOCALE;
  private selectedTile: TilePos | null = null;
  private selectedTerrain: TerrainType | null = null;
  private selectedUnits: readonly Unit[] = [];
  private hoveredTile: TilePos | null = null;
  private hoveredTerrain: TerrainType | null = null;
  private hasHoverPointer = false;
  private zoom = 1;
  private edgeScrollEnabled = false;
  private fullscreenActive = false;

  private readonly titleEl: HTMLElement | null;
  private readonly badgeEl: HTMLElement | null;
  private readonly unitsLabelEl: HTMLElement | null;
  private readonly unitsValueEl: HTMLElement | null;
  private readonly selectedLabelEl: HTMLElement | null;
  private readonly selectedValueEl: HTMLElement | null;
  private readonly hoverLabelEl: HTMLElement | null;
  private readonly hoverValueEl: HTMLElement | null;
  private readonly zoomLabelEl: HTMLElement | null;
  private readonly zoomValueEl: HTMLElement | null;
  private readonly hintEl: HTMLElement | null;
  private readonly selectionBoxEl: HTMLElement | null;
  private readonly localeButton: HTMLButtonElement | null;
  private readonly edgeScrollButton: HTMLButtonElement | null;
  private readonly fullscreenButton: HTMLButtonElement | null;
  private readonly resetCameraButton: HTMLButtonElement | null;
  private readonly zoomInButton: HTMLButtonElement | null;
  private readonly zoomOutButton: HTMLButtonElement | null;

  constructor(callbacks: MapHudCallbacks) {
    this.titleEl = document.getElementById('hud-title');
    this.badgeEl = document.getElementById('hud-stage-badge');
    this.unitsLabelEl = document.getElementById('hud-units-label');
    this.unitsValueEl = document.getElementById('hud-units-value');
    this.selectedLabelEl = document.getElementById('hud-selected-label');
    this.selectedValueEl = document.getElementById('hud-selected-value');
    this.hoverLabelEl = document.getElementById('hud-hover-label');
    this.hoverValueEl = document.getElementById('hud-hover-value');
    this.zoomLabelEl = document.getElementById('hud-zoom-label');
    this.zoomValueEl = document.getElementById('hud-zoom-value');
    this.hintEl = document.getElementById('hud-controls-hint');
    this.selectionBoxEl = document.getElementById('selection-box');

    this.localeButton = document.getElementById('locale-toggle') as HTMLButtonElement | null;
    this.edgeScrollButton = document.getElementById('edge-scroll-toggle') as HTMLButtonElement | null;
    this.fullscreenButton = document.getElementById('fullscreen-btn') as HTMLButtonElement | null;
    this.resetCameraButton = document.getElementById('reset-camera-btn') as HTMLButtonElement | null;
    this.zoomInButton = document.getElementById('zoom-in-btn') as HTMLButtonElement | null;
    this.zoomOutButton = document.getElementById('zoom-out-btn') as HTMLButtonElement | null;

    this.localeButton?.addEventListener('click', callbacks.onToggleLocale);
    this.edgeScrollButton?.addEventListener('click', callbacks.onToggleEdgeScroll);
    this.fullscreenButton?.addEventListener('click', callbacks.onToggleFullscreen);
    this.resetCameraButton?.addEventListener('click', callbacks.onResetCamera);
    this.zoomInButton?.addEventListener('click', callbacks.onZoomIn);
    this.zoomOutButton?.addEventListener('click', callbacks.onZoomOut);

    this.render();
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    document.documentElement.lang = locale;
    document.title = t('gameTitle', locale);
    this.render();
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

  setSelectedTile(tile: TilePos | null, terrain: TerrainType | null): void {
    this.selectedTile = tile;
    this.selectedTerrain = terrain;
    this.renderSelection();
  }

  setHoveredTile(
    tile: TilePos | null,
    terrain: TerrainType | null,
    pointerInsideCanvas: boolean = tile !== null
  ): void {
    this.hoveredTile = tile;
    this.hoveredTerrain = terrain;
    this.hasHoverPointer = pointerInsideCanvas;
    this.renderHover();
  }

  setCameraState(zoom: number, edgeScrollEnabled: boolean): void {
    this.zoom = zoom;
    this.edgeScrollEnabled = edgeScrollEnabled;
    this.renderCamera();
  }

  setFullscreen(active: boolean): void {
    this.fullscreenActive = active;
    this.renderFullscreen();
  }

  private render(): void {
    if (this.titleEl) this.titleEl.textContent = t('gameTitle', this.locale);
    if (this.badgeEl) this.badgeEl.textContent = t('stageBadge', this.locale);
    if (this.unitsLabelEl) this.unitsLabelEl.textContent = t('selectedUnitsLabel', this.locale);
    if (this.selectedLabelEl) this.selectedLabelEl.textContent = t('selectedTileLabel', this.locale);
    if (this.hoverLabelEl) this.hoverLabelEl.textContent = t('hoveredTileLabel', this.locale);
    if (this.zoomLabelEl) this.zoomLabelEl.textContent = t('zoomLabel', this.locale);
    if (this.hintEl) this.hintEl.textContent = t('controlsHint', this.locale);
    if (this.localeButton) this.localeButton.textContent = t('languageToggle', this.locale);
    if (this.resetCameraButton) this.resetCameraButton.textContent = t('resetCamera', this.locale);

    this.renderSelectedUnits();
    this.renderSelection();
    this.renderHover();
    this.renderCamera();
    this.renderFullscreen();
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
      this.unitsValueEl.textContent =
        count === 1 ? unitLabel : `${count} × ${unitLabel}`;
      return;
    }

    this.unitsValueEl.textContent = t('unitsCount', this.locale, { count });
  }

  private renderSelection(): void {
    if (!this.selectedValueEl) return;
    if (!this.selectedTile || !this.selectedTerrain) {
      this.selectedValueEl.textContent = t('noneLabel', this.locale);
      return;
    }
    const terrainName = t(`terrain_${this.selectedTerrain}` as TranslationKey, this.locale);
    this.selectedValueEl.textContent = `(${this.selectedTile.tx}, ${this.selectedTile.ty}) • ${terrainName}`;
  }

  private renderHover(): void {
    if (!this.hoverValueEl) return;
    if (!this.hasHoverPointer) {
      this.hoverValueEl.textContent = '—';
      return;
    }
    if (!this.hoveredTile || !this.hoveredTerrain) {
      this.hoverValueEl.textContent = t('outOfBoundsLabel', this.locale);
      return;
    }
    const terrainName = t(`terrain_${this.hoveredTerrain}` as TranslationKey, this.locale);
    this.hoverValueEl.textContent = `(${this.hoveredTile.tx}, ${this.hoveredTile.ty}) • ${terrainName}`;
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

  private renderFullscreen(): void {
    if (!this.fullscreenButton) return;
    this.fullscreenButton.textContent = t(
      this.fullscreenActive ? 'fullscreenExit' : 'fullscreenEnter',
      this.locale
    );
    this.fullscreenButton.dataset.active = String(this.fullscreenActive);
  }
}

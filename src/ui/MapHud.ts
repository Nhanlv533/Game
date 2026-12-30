import type {
  Building,
  MatchOutcome,
  NotificationCode,
  PopulationInfo,
  ResourceNode,
  Unit,
  Wildlife,
} from '../core';
import { BUILDING_CONFIG } from '../data/buildings';
import { SIMULATION_CONFIG } from '../data/config';
import { DEFAULT_LOCALE, t, type Locale, type TranslationKey } from '../data/i18n';
import { RESOURCE_GATHER_CONFIG, STARTING_RESOURCES, type ResourcePool } from '../data/resources';
import type { SelectionBoxRect } from '../input';
import type { HoverTileInfo } from '../render/MapScene';

export interface MapHudCallbacks {
  readonly onToggleLocale: () => void;
  readonly onToggleEdgeScroll: () => void;
  readonly onToggleFullscreen: () => void;
  readonly onResetCamera: () => void;
  readonly onOpenMenu: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onSpeedUp: () => void;
  readonly onSpeedDown: () => void;
  readonly onSpeedCycle: () => void;
  readonly onCycleIdleVillager: (selectAll: boolean) => void;
  readonly onTogglePause: () => void;
  readonly onToggleSound: () => void;
  readonly onSurrender: () => void;
  readonly onPlayAgain: () => void;
  readonly onSubmitCheatCommand?: (raw: string) => void;
}

export function formatMatchTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    const hh = String(hours).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export class MapHud {
  private locale: Locale = DEFAULT_LOCALE;
  private resources: Readonly<ResourcePool> = STARTING_RESOURCES;
  private population: PopulationInfo = {
    used: RESOURCE_GATHER_CONFIG.standardStartingVillagers,
    cap: 8,
    maxCap: BUILDING_CONFIG.maxPopulation,
  };
  private playerAge: 1 | 2 = 1;
  private gameTimeSeconds = 0;
  private idleVillagerCount: number = RESOURCE_GATHER_CONFIG.standardStartingVillagers;
  private userPaused = false;
  private soundMuted = false;
  private fpsVisible = false;
  private lastFps = 60;
  private lastUnitCount = 0;
  private selectedUnits: readonly Unit[] = [];
  private selectedBuilding: Building | null = null;
  private selectedBuildingIsAlly = false;
  private selectedResource: ResourceNode | null = null;
  private inspectedEnemyUnit: Unit | null = null;
  private inspectedUnitIsAlly = false;
  private inspectedWildlife: Wildlife | null = null;
  private matchOutcome: MatchOutcome = {
    status: 'playing',
    winner: null,
    winningTeam: null,
    winnerPlayerIds: [],
    reason: null,
  };
  private player0WasEliminated = false;
  private spectating = false;
  private hoverInfo: HoverTileInfo = {
    tile: null,
    terrain: null,
    resourceType: null,
    resourceSourceKind: null,
    buildingType: null,
    unexplored: false,
    pointerInsideCanvas: false,
  };
  private zoom = 1;
  private gameSpeed: number = SIMULATION_CONFIG.defaultSpeed;
  private edgeScrollEnabled = false;
  private fullscreenActive = false;
  private toastTimeoutId: number | null = null;

  private readonly woodLabelEl: HTMLElement | null;
  private readonly woodValueEl: HTMLElement | null;
  private readonly foodLabelEl: HTMLElement | null;
  private readonly foodValueEl: HTMLElement | null;
  private readonly goldLabelEl: HTMLElement | null;
  private readonly goldValueEl: HTMLElement | null;
  private readonly stoneLabelEl: HTMLElement | null;
  private readonly stoneValueEl: HTMLElement | null;
  private readonly popLabelEl: HTMLElement | null;
  private readonly popValueEl: HTMLElement | null;
  private readonly agePillEl: HTMLElement | null;
  private readonly idleVillagerButton: HTMLButtonElement | null;
  private readonly timerPanelEl: HTMLElement | null;
  private readonly timerValueEl: HTMLElement | null;
  private readonly timerSpeedEl: HTMLElement | null;
  private readonly timerPausedEl: HTMLElement | null;
  private readonly pauseToggleButton: HTMLButtonElement | null;
  private readonly pauseBannerEl: HTMLElement | null;
  private readonly fpsBadgeEl: HTMLElement | null;
  private readonly soundToggleButton: HTMLButtonElement | null;

  private readonly unitsLabelEl: HTMLElement | null;
  private readonly unitsValueEl: HTMLElement | null;
  private readonly hoverLabelEl: HTMLElement | null;
  private readonly hoverValueEl: HTMLElement | null;
  private readonly zoomLabelEl: HTMLElement | null;
  private readonly zoomValueEl: HTMLElement | null;
  private readonly speedLabelEl: HTMLElement | null;
  private readonly hintEl: HTMLElement | null;
  private readonly selectionBoxEl: HTMLElement | null;
  private readonly toastEl: HTMLElement | null;
  private readonly spectatorBannerEl: HTMLElement | null;

  private readonly localeButton: HTMLButtonElement | null;
  private readonly edgeScrollButton: HTMLButtonElement | null;
  private readonly fullscreenButton: HTMLButtonElement | null;
  private readonly resetCameraButton: HTMLButtonElement | null;
  private readonly menuButton: HTMLButtonElement | null;
  private readonly surrenderButton: HTMLButtonElement | null;
  private readonly zoomInButton: HTMLButtonElement | null;
  private readonly zoomOutButton: HTMLButtonElement | null;
  private readonly speedUpButton: HTMLButtonElement | null;
  private readonly speedDownButton: HTMLButtonElement | null;
  private readonly speedCycleButton: HTMLButtonElement | null;

  private readonly matchModalEl: HTMLElement | null;
  private readonly matchTitleEl: HTMLElement | null;
  private readonly matchReasonEl: HTMLElement | null;
  private readonly playAgainButton: HTMLButtonElement | null;
  private readonly backToMenuButton: HTMLButtonElement | null;
  private readonly cheatBarEl: HTMLElement | null;
  private readonly cheatInputEl: HTMLInputElement | null;
  private cheatBarOpen = false;

  constructor(callbacks: MapHudCallbacks) {
    this.woodLabelEl = document.getElementById('res-wood-label');
    this.woodValueEl = document.getElementById('res-wood-value');
    this.foodLabelEl = document.getElementById('res-food-label');
    this.foodValueEl = document.getElementById('res-food-value');
    this.goldLabelEl = document.getElementById('res-gold-label');
    this.goldValueEl = document.getElementById('res-gold-value');
    this.stoneLabelEl = document.getElementById('res-stone-label');
    this.stoneValueEl = document.getElementById('res-stone-value');
    this.popLabelEl = document.getElementById('res-pop-label');
    this.popValueEl = document.getElementById('res-pop-value');
    this.agePillEl = document.getElementById('res-age-pill');
    this.idleVillagerButton = document.getElementById('idle-villager-btn') as HTMLButtonElement | null;
    this.timerPanelEl = document.getElementById('hud-timer-panel');
    this.timerValueEl = document.getElementById('hud-timer-value');
    this.timerSpeedEl = document.getElementById('hud-timer-speed');
    this.timerPausedEl = document.getElementById('hud-timer-paused');
    this.pauseToggleButton = document.getElementById('pause-toggle-btn') as HTMLButtonElement | null;
    this.pauseBannerEl = document.getElementById('pause-banner');
    this.fpsBadgeEl = document.getElementById('fps-badge');
    this.soundToggleButton = document.getElementById('sound-toggle-btn') as HTMLButtonElement | null;

    this.unitsLabelEl = document.getElementById('hud-units-label');
    this.unitsValueEl = document.getElementById('hud-units-value');
    this.hoverLabelEl = document.getElementById('hud-hover-label');
    this.hoverValueEl = document.getElementById('hud-hover-value');
    this.zoomLabelEl = document.getElementById('hud-zoom-label');
    this.zoomValueEl = document.getElementById('hud-zoom-value');
    this.speedLabelEl = document.getElementById('hud-speed-label');
    this.hintEl = document.getElementById('hud-controls-hint');
    this.selectionBoxEl = document.getElementById('selection-box');
    this.toastEl = document.getElementById('hud-toast');
    this.spectatorBannerEl = document.getElementById('spectator-banner');

    this.localeButton = document.getElementById('locale-toggle') as HTMLButtonElement | null;
    this.edgeScrollButton = document.getElementById('edge-scroll-toggle') as HTMLButtonElement | null;
    this.fullscreenButton = document.getElementById('fullscreen-btn') as HTMLButtonElement | null;
    this.resetCameraButton = document.getElementById('reset-camera-btn') as HTMLButtonElement | null;
    this.menuButton = document.getElementById('menu-btn') as HTMLButtonElement | null;
    this.surrenderButton = document.getElementById('surrender-btn') as HTMLButtonElement | null;
    this.zoomInButton = document.getElementById('zoom-in-btn') as HTMLButtonElement | null;
    this.zoomOutButton = document.getElementById('zoom-out-btn') as HTMLButtonElement | null;
    this.speedUpButton = document.getElementById('speed-up-btn') as HTMLButtonElement | null;
    this.speedDownButton = document.getElementById('speed-down-btn') as HTMLButtonElement | null;
    this.speedCycleButton = document.getElementById('speed-cycle-btn') as HTMLButtonElement | null;

    this.matchModalEl = document.getElementById('match-result-modal');
    this.matchTitleEl = document.getElementById('match-result-title');
    this.matchReasonEl = document.getElementById('match-result-reason');
    this.playAgainButton = document.getElementById('play-again-btn') as HTMLButtonElement | null;
    this.backToMenuButton = document.getElementById('back-to-menu-btn') as HTMLButtonElement | null;
    this.cheatBarEl = document.getElementById('cheat-bar');
    this.cheatInputEl = document.getElementById('cheat-input') as HTMLInputElement | null;

    this.localeButton?.addEventListener('click', callbacks.onToggleLocale);
    this.edgeScrollButton?.addEventListener('click', callbacks.onToggleEdgeScroll);
    this.fullscreenButton?.addEventListener('click', callbacks.onToggleFullscreen);
    this.resetCameraButton?.addEventListener('click', callbacks.onResetCamera);
    this.menuButton?.addEventListener('click', callbacks.onOpenMenu);
    this.surrenderButton?.addEventListener('click', callbacks.onSurrender);
    this.soundToggleButton?.addEventListener('click', callbacks.onToggleSound);
    this.zoomInButton?.addEventListener('click', callbacks.onZoomIn);
    this.zoomOutButton?.addEventListener('click', callbacks.onZoomOut);
    this.speedUpButton?.addEventListener('click', callbacks.onSpeedUp);
    this.speedDownButton?.addEventListener('click', callbacks.onSpeedDown);
    this.speedCycleButton?.addEventListener('click', callbacks.onSpeedCycle);
    this.idleVillagerButton?.addEventListener('click', (e) => {
      callbacks.onCycleIdleVillager(e.shiftKey);
    });
    this.pauseToggleButton?.addEventListener('click', callbacks.onTogglePause);
    this.playAgainButton?.addEventListener('click', callbacks.onPlayAgain);
    this.backToMenuButton?.addEventListener('click', callbacks.onOpenMenu);

    if (this.cheatInputEl) {
      this.cheatInputEl.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault();
          const raw = this.cheatInputEl?.value ?? '';
          this.closeCheatBar();
          callbacks.onSubmitCheatCommand?.(raw);
        } else if (e.code === 'Escape') {
          e.preventDefault();
          this.closeCheatBar();
        }
      });
      this.cheatInputEl.addEventListener('blur', () => {
        if (this.cheatBarOpen) {
          this.closeCheatBar();
        }
      });
    }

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

  setPopulation(population: PopulationInfo): void {
    this.population = population;
    this.renderPopulation();
  }

  setPlayerAge(age: 1 | 2): void {
    this.playerAge = age;
    this.renderAge();
  }

  setGameTime(seconds: number): void {
    this.gameTimeSeconds = seconds;
    this.renderTimer();
  }

  setIdleVillagerCount(count: number): void {
    this.idleVillagerCount = count;
    this.renderIdleVillagers();
  }

  setUserPaused(paused: boolean): void {
    this.userPaused = paused;
    this.renderPauseState();
  }

  setSoundMuted(muted: boolean): void {
    this.soundMuted = muted;
    this.renderSoundState();
  }

  setFpsVisible(visible: boolean): void {
    this.fpsVisible = visible;
    this.renderFps();
  }

  toggleFpsVisible(): boolean {
    this.fpsVisible = !this.fpsVisible;
    this.renderFps();
    return this.fpsVisible;
  }

  setFpsInfo(fps: number, unitCount: number): void {
    this.lastFps = fps;
    this.lastUnitCount = unitCount;
    if (this.fpsVisible) {
      this.renderFps();
    }
  }

  setSelectedUnits(units: readonly Unit[]): void {
    this.selectedUnits = units;
    this.renderSelectionSummary();
  }

  setSelectedBuilding(building: Building | null, isAlly: boolean = false): void {
    this.selectedBuilding = building;
    this.selectedBuildingIsAlly = isAlly;
    this.renderSelectionSummary();
  }

  setSelectedResource(resource: ResourceNode | null): void {
    this.selectedResource = resource;
    this.renderSelectionSummary();
  }

  setInspectedEnemyUnit(unit: Unit | null, isAlly: boolean = false): void {
    this.inspectedEnemyUnit = unit;
    this.inspectedUnitIsAlly = isAlly;
    this.renderSelectionSummary();
  }

  setInspectedWildlife(animal: Wildlife | null): void {
    this.inspectedWildlife = animal;
    this.renderSelectionSummary();
  }

  setSpectating(spectating: boolean): void {
    this.spectating = spectating;
    this.renderSpectatorBanner();
  }

  setMatchOutcome(outcome: MatchOutcome, player0WasEliminated: boolean = false): void {
    this.matchOutcome = outcome;
    this.player0WasEliminated = player0WasEliminated;
    this.renderMatchModal();
  }

  hideMatchModal(): void {
    if (this.matchModalEl) {
      this.matchModalEl.dataset.visible = 'false';
    }
  }

  showNotification(code: NotificationCode): void {
    const key = `notify_${code}` as TranslationKey;
    this.showRawToast(t(key, this.locale), code);
  }

  showMessage(message: string, variant: 'success' | 'error' = 'success'): void {
    this.showRawToast(message, variant === 'success' ? 'cheat_ok' : 'cheat_err');
  }

  private showRawToast(message: string, code: string): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.dataset.visible = 'true';
    this.toastEl.dataset.code = code;

    if (this.toastTimeoutId !== null) {
      window.clearTimeout(this.toastTimeoutId);
    }
    this.toastTimeoutId = window.setTimeout(() => {
      if (this.toastEl) {
        this.toastEl.dataset.visible = 'false';
      }
      this.toastTimeoutId = null;
    }, 3400);
  }

  isCheatBarOpen(): boolean {
    return this.cheatBarOpen;
  }

  openCheatBar(): void {
    if (!this.cheatBarEl || !this.cheatInputEl) return;
    this.cheatBarOpen = true;
    this.cheatBarEl.dataset.visible = 'true';
    this.cheatInputEl.value = '';
    this.cheatInputEl.placeholder = t('cheatPlaceholder', this.locale);
    this.cheatInputEl.focus();
  }

  closeCheatBar(): void {
    if (!this.cheatBarEl || !this.cheatInputEl) return;
    this.cheatBarOpen = false;
    this.cheatBarEl.dataset.visible = 'false';
    this.cheatInputEl.value = '';
    if (document.activeElement === this.cheatInputEl) {
      this.cheatInputEl.blur();
    }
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
    if (this.popLabelEl) this.popLabelEl.textContent = t('populationLabel', this.locale);
    if (this.cheatInputEl) this.cheatInputEl.placeholder = t('cheatPlaceholder', this.locale);

    if (this.unitsLabelEl) this.unitsLabelEl.textContent = t('selectedUnitsLabel', this.locale);
    if (this.hoverLabelEl) this.hoverLabelEl.textContent = t('hoveredTileLabel', this.locale);
    if (this.zoomLabelEl) this.zoomLabelEl.textContent = t('zoomLabel', this.locale);
    if (this.speedLabelEl) this.speedLabelEl.textContent = t('speedLabel', this.locale);
    if (this.hintEl) this.hintEl.textContent = t('controlsHint', this.locale);
    if (this.localeButton) this.localeButton.textContent = t('languageToggle', this.locale);
    if (this.resetCameraButton) this.resetCameraButton.textContent = t('resetCamera', this.locale);
    if (this.menuButton) this.menuButton.textContent = t('menuBtn', this.locale);
    if (this.surrenderButton) this.surrenderButton.textContent = t('surrenderBtn', this.locale);

    this.renderResources();
    this.renderPopulation();
    this.renderAge();
    this.renderIdleVillagers();
    this.renderTimer();
    this.renderPauseState();
    this.renderSoundState();
    this.renderFps();
    this.renderSelectionSummary();
    this.renderHover();
    this.renderCamera();
    this.renderSpeed();
    this.renderFullscreen();
    this.renderSpectatorBanner();
    this.renderMatchModal();
  }

  private renderSoundState(): void {
    if (!this.soundToggleButton) return;
    this.soundToggleButton.textContent = this.soundMuted ? '🔇' : '🔊';
    this.soundToggleButton.dataset.muted = String(this.soundMuted);
    this.soundToggleButton.title = t(
      this.soundMuted ? 'soundOffTitle' : 'soundOnTitle',
      this.locale
    );
  }

  private renderFps(): void {
    if (!this.fpsBadgeEl) return;
    this.fpsBadgeEl.dataset.visible = String(this.fpsVisible);
    this.fpsBadgeEl.dataset.low = String(this.lastFps < 50);
    if (this.fpsVisible) {
      this.fpsBadgeEl.textContent = t('fpsLabel', this.locale, {
        fps: this.lastFps,
        units: this.lastUnitCount,
      });
    }
  }

  private renderTimer(): void {
    if (this.timerValueEl) {
      this.timerValueEl.textContent = formatMatchTime(this.gameTimeSeconds);
    }
  }

  private renderIdleVillagers(): void {
    if (!this.idleVillagerButton) return;
    this.idleVillagerButton.textContent = t('idleVillagersLabel', this.locale, {
      count: this.idleVillagerCount,
    });
    this.idleVillagerButton.title = t('idleVillagersTitle', this.locale);
    this.idleVillagerButton.dataset.hasIdle = String(this.idleVillagerCount > 0);
  }

  private renderPauseState(): void {
    if (this.timerPanelEl) {
      this.timerPanelEl.dataset.paused = String(this.userPaused);
    }
    if (this.timerPausedEl) {
      this.timerPausedEl.dataset.visible = String(this.userPaused);
      this.timerPausedEl.textContent = t('pausedLabel', this.locale);
    }
    if (this.pauseToggleButton) {
      this.pauseToggleButton.dataset.paused = String(this.userPaused);
      this.pauseToggleButton.textContent = this.userPaused ? '▶' : '⏸';
      this.pauseToggleButton.title = t('pauseBtnTitle', this.locale);
    }
    if (this.pauseBannerEl) {
      this.pauseBannerEl.dataset.visible = String(this.userPaused);
      if (this.userPaused) {
        this.pauseBannerEl.textContent = t('pauseBanner', this.locale);
      }
    }
  }

  private renderResources(): void {
    if (this.woodValueEl) this.woodValueEl.textContent = String(this.resources.wood);
    if (this.foodValueEl) this.foodValueEl.textContent = String(this.resources.food);
    if (this.goldValueEl) this.goldValueEl.textContent = String(this.resources.gold);
    if (this.stoneValueEl) this.stoneValueEl.textContent = String(this.resources.stone);
  }

  private renderPopulation(): void {
    if (!this.popValueEl) return;
    this.popValueEl.textContent = `${this.population.used}/${this.population.cap}`;
    this.popValueEl.dataset.capped = String(this.population.used >= this.population.cap);
  }

  private renderAge(): void {
    if (!this.agePillEl) return;
    this.agePillEl.textContent = t(this.playerAge >= 2 ? 'age2Label' : 'age1Label', this.locale);
    this.agePillEl.dataset.age = String(this.playerAge);
  }

  private renderSpectatorBanner(): void {
    if (!this.spectatorBannerEl) return;
    this.spectatorBannerEl.dataset.visible = String(this.spectating);
    if (this.spectating) {
      this.spectatorBannerEl.textContent = t('spectatorBanner', this.locale);
    }
  }

  private renderSelectionSummary(): void {
    if (!this.unitsValueEl) return;
    const count = this.selectedUnits.length;
    if (count > 0) {
      const firstType = this.selectedUnits[0]!.type;
      const sameType = this.selectedUnits.every((u) => u.type === firstType);
      if (sameType) {
        const unitLabel = t(`unit_${firstType}` as TranslationKey, this.locale);
        this.unitsValueEl.textContent = count === 1 ? unitLabel : `${count} × ${unitLabel}`;
        return;
      }
      this.unitsValueEl.textContent = t('unitsCount', this.locale, { count });
      return;
    }

    if (this.selectedBuilding) {
      const label = t(`building_${this.selectedBuilding.type}` as TranslationKey, this.locale);
      if (this.selectedBuilding.playerId !== 0) {
        const tag = t(this.selectedBuildingIsAlly ? 'panelAllyTag' : 'panelEnemyTag', this.locale);
        this.unitsValueEl.textContent = `${label} (${tag})`;
      } else {
        this.unitsValueEl.textContent = label;
      }
      return;
    }

    if (this.inspectedEnemyUnit) {
      const label = t(`unit_${this.inspectedEnemyUnit.type}` as TranslationKey, this.locale);
      const tag = t(this.inspectedUnitIsAlly ? 'panelAllyTag' : 'panelEnemyTag', this.locale);
      this.unitsValueEl.textContent = `${label} (${tag})`;
      return;
    }

    if (this.inspectedWildlife) {
      this.unitsValueEl.textContent = t(
        `wildlife_${this.inspectedWildlife.kind}` as TranslationKey,
        this.locale
      );
      return;
    }

    if (this.selectedResource) {
      const label = t(`source_${this.selectedResource.sourceKind}` as TranslationKey, this.locale);
      this.unitsValueEl.textContent = `${label} (${this.selectedResource.remaining})`;
      return;
    }

    this.unitsValueEl.textContent = t('noUnitsSelected', this.locale);
  }

  private renderMatchModal(): void {
    if (!this.matchModalEl) return;
    const ended = this.matchOutcome.status === 'ended';
    this.matchModalEl.dataset.visible = String(ended);
    if (this.surrenderButton) {
      this.surrenderButton.disabled = ended;
    }
    if (!ended) return;

    const isVictory =
      this.matchOutcome.winner === 0 || this.matchOutcome.winnerPlayerIds.includes(0);
    this.matchModalEl.dataset.result = isVictory ? 'victory' : 'defeat';

    if (this.matchTitleEl) {
      this.matchTitleEl.textContent = t(isVictory ? 'victoryTitle' : 'defeatTitle', this.locale);
    }
    if (this.matchReasonEl) {
      let reasonKey: TranslationKey;
      if (isVictory) {
        reasonKey = this.player0WasEliminated ? 'victoryReasonAllyCarry' : 'victoryReasonTc';
      } else if (this.matchOutcome.reason === 'surrender') {
        reasonKey = 'defeatReasonSurrender';
      } else {
        reasonKey = 'defeatReasonTc';
      }
      this.matchReasonEl.textContent = t(reasonKey, this.locale);
    }
    if (this.playAgainButton) {
      this.playAgainButton.textContent = t('playAgainBtn', this.locale);
    }
    if (this.backToMenuButton) {
      this.backToMenuButton.textContent = t('backToMenuBtn', this.locale);
    }
  }

  private renderHover(): void {
    if (!this.hoverValueEl) return;
    if (!this.hoverInfo.pointerInsideCanvas) {
      this.hoverValueEl.textContent = '—';
      return;
    }
    if (!this.hoverInfo.tile) {
      this.hoverValueEl.textContent = t('outOfBoundsLabel', this.locale);
      return;
    }
    if (this.hoverInfo.unexplored) {
      this.hoverValueEl.textContent = `(${this.hoverInfo.tile.tx}, ${this.hoverInfo.tile.ty}) • ${t('unexploredLabel', this.locale)}`;
      return;
    }
    if (!this.hoverInfo.terrain) {
      this.hoverValueEl.textContent = t('outOfBoundsLabel', this.locale);
      return;
    }

    let label: string;
    if (this.hoverInfo.buildingType) {
      label = t(`building_${this.hoverInfo.buildingType}` as TranslationKey, this.locale);
    } else if (this.hoverInfo.resourceSourceKind) {
      label = t(`source_${this.hoverInfo.resourceSourceKind}` as TranslationKey, this.locale);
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
    const isFast = this.gameSpeed > 1;
    if (this.speedCycleButton) {
      this.speedCycleButton.textContent = `${this.gameSpeed}×`;
      this.speedCycleButton.dataset.fast = String(isFast);
    }
    if (this.timerSpeedEl) {
      this.timerSpeedEl.textContent = `${this.gameSpeed}×`;
      this.timerSpeedEl.dataset.fast = String(isFast);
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

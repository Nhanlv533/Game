import './style.css';
import Phaser from 'phaser';
import { SoundEngine } from './audio';
import { GameWorld, generateMap, parseResourceCheatCommand } from './core';
import { TERRAIN_VISUAL_CONFIG } from './data/config';
import { DEFAULT_LOCALE, nextLocale, t, type Locale, type TranslationKey } from './data/i18n';
import { createDefaultMatchConfig, type MatchConfig } from './data/match';
import { CHEAT_RESOURCE_CONFIG } from './data/resources';
import { MapScene } from './render/MapScene';
import { CommandPanel, MainMenu, MapHud, Minimap } from './ui';

interface KeyboardLockNavigator extends Navigator {
  readonly keyboard?: {
    lock?: (keyCodes?: string[]) => Promise<void>;
    unlock?: () => void;
  };
}

const LOCKED_GAME_KEYS = [
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'KeyA',
  'KeyQ',
  'KeyW',
  'KeyE',
  'KeyR',
  'KeyS',
  'KeyH',
  'KeyP',
  'Period',
  'Delete',
];

async function lockGameKeyboard(): Promise<void> {
  const nav = navigator as KeyboardLockNavigator;
  if (typeof nav.keyboard?.lock === 'function') {
    try {
      await nav.keyboard.lock(LOCKED_GAME_KEYS);
    } catch {
      // Safe fallback when Keyboard Lock is unavailable.
    }
  }
}

function unlockGameKeyboard(): void {
  const nav = navigator as KeyboardLockNavigator;
  if (typeof nav.keyboard?.unlock === 'function') {
    try {
      nav.keyboard.unlock();
    } catch {
      // Safe no-op if not locked.
    }
  }
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      await lockGameKeyboard();
    } else {
      unlockGameKeyboard();
      await document.exitFullscreen();
    }
  } catch {
    // Ignore if user gesture or browser policy disallows fullscreen.
  }
}

function buildWorldFromConfig(config: MatchConfig): GameWorld {
  const gameMap = generateMap(config.seed, {
    mapSize: config.mapSize,
    playerCount: config.players.length,
  });
  const world = new GameWorld(gameMap, config.seed);
  world.setupInitialMatch({ matchConfig: config });
  return world;
}

function build200UnitBenchmarkWorld(seed: number): { world: GameWorld; config: MatchConfig } {
  const config: MatchConfig = {
    ...createDefaultMatchConfig(seed),
    mapSize: 'medium',
    fogMode: 'revealed',
  };
  const gameMap = generateMap(seed, { mapSize: 'medium', playerCount: 2 });
  const world = new GameWorld(gameMap, seed);
  world.setup200UnitBenchmark();
  return { world, config };
}

let currentLocale: Locale = DEFAULT_LOCALE;
let activeMatchConfig: MatchConfig = createDefaultMatchConfig();
let hasStartedMatch = false;
let matchEnded = false;

const soundEngine = new SoundEngine();
const autoBenchmark = new URLSearchParams(window.location.search).get('bench') === '200';
const initialBench = autoBenchmark ? build200UnitBenchmarkWorld(activeMatchConfig.seed) : null;
const initialWorld = initialBench ? initialBench.world : buildWorldFromConfig(activeMatchConfig);
if (initialBench) {
  activeMatchConfig = initialBench.config;
}

const syncAudioUi = (): void => {
  hud.setSoundMuted(soundEngine.isMuted());
  mainMenu.setAudioState(soundEngine.getVolume(), soundEngine.isMuted());
};

const minimap = new Minimap({
  onFocusGridPos: (pos) => {
    mapScene.centerCameraOnGrid(pos);
  },
  onRightClickGridPos: (pos) => {
    mapScene.issueMinimapRightClickOrder(pos);
  },
});

const commandPanel = new CommandPanel({
  onStartBuild: (buildingType) => {
    soundEngine.play('ui_click');
    mapScene.startBuildPlacement(buildingType);
  },
  onCancelPlacement: () => {
    mapScene.cancelBuildPlacement();
  },
  onCancelAttackMove: () => {
    mapScene.cancelAttackMoveMode();
  },
  onTrainUnit: (buildingId, unitType) => {
    soundEngine.play('ui_click');
    mapScene.issueTrainUnit(buildingId, unitType);
  },
  onCancelTrain: (buildingId, queueIndex) => {
    soundEngine.play('ui_click');
    mapScene.issueCancelTrain(buildingId, queueIndex);
  },
  onCancelConstruction: (buildingId) => {
    soundEngine.play('ui_click');
    mapScene.issueCancelConstruction(buildingId);
  },
  onAdvanceAge: (buildingId) => {
    soundEngine.play('ui_click');
    mapScene.issueAdvanceAge(buildingId);
  },
  onCancelAdvanceAge: (buildingId) => {
    soundEngine.play('ui_click');
    mapScene.issueCancelAdvanceAge(buildingId);
  },
});

const toggleAllLocales = (): void => {
  soundEngine.play('ui_click');
  currentLocale = nextLocale(currentLocale);
  hud.setLocale(currentLocale);
  commandPanel.setLocale(currentLocale);
  mainMenu.setLocale(currentLocale);
};

const launchMatch = (config: MatchConfig): void => {
  soundEngine.play('ui_click');
  activeMatchConfig = config;
  hasStartedMatch = true;
  matchEnded = false;
  hud.hideMatchModal();
  const freshWorld = buildWorldFromConfig(config);
  mapScene.startNewMatch(freshWorld, config);
  mapScene.setMenuPaused(false);
  hud.setGameSpeed(mapScene.getGameSpeed());
};

const launchBenchmark200 = (): void => {
  soundEngine.play('ui_click');
  const { world, config } = build200UnitBenchmarkWorld(activeMatchConfig.seed);
  activeMatchConfig = config;
  hasStartedMatch = true;
  matchEnded = false;
  hud.hideMatchModal();
  hud.setFpsVisible(true);
  mapScene.startNewMatch(world, config, { disableAi: true, centerOnMidMap: true });
  mapScene.setMenuPaused(false);
  hud.setGameSpeed(mapScene.setGameSpeed(1));
};

const mainMenu = new MainMenu(
  {
    onStartMatch: (config) => {
      launchMatch(config);
    },
    onStartBenchmark200: () => {
      launchBenchmark200();
    },
    onResumeMatch: () => {
      soundEngine.play('ui_click');
      mapScene.setMenuPaused(false);
    },
    onToggleLocale: toggleAllLocales,
    onVolumeChange: (vol) => {
      soundEngine.setVolume(vol);
      syncAudioUi();
    },
    onToggleMute: () => {
      soundEngine.toggleMute();
      syncAudioUi();
      soundEngine.play('ui_click');
    },
  },
  activeMatchConfig
);

const hud = new MapHud({
  onToggleLocale: toggleAllLocales,
  onToggleEdgeScroll: () => {
    soundEngine.play('ui_click');
    mapScene.setEdgeScrollEnabled(!mapScene.isEdgeScrollEnabled());
  },
  onToggleFullscreen: () => {
    soundEngine.play('ui_click');
    void toggleFullscreen();
  },
  onResetCamera: () => {
    soundEngine.play('ui_click');
    mapScene.resetCameraToHome();
  },
  onOpenMenu: () => {
    soundEngine.play('ui_click');
    hud.closeCheatBar();
    mapScene.setMenuPaused(true);
    hud.hideMatchModal();
    mainMenu.open(hasStartedMatch && !matchEnded);
  },
  onZoomIn: () => {
    mapScene.zoomByStep(1);
  },
  onZoomOut: () => {
    mapScene.zoomByStep(-1);
  },
  onSpeedUp: () => {
    soundEngine.play('ui_click');
    hud.setGameSpeed(mapScene.stepGameSpeed(1));
  },
  onSpeedDown: () => {
    soundEngine.play('ui_click');
    hud.setGameSpeed(mapScene.stepGameSpeed(-1));
  },
  onSpeedCycle: () => {
    soundEngine.play('ui_click');
    hud.setGameSpeed(mapScene.cycleQuickGameSpeed());
  },
  onCycleIdleVillager: (selectAll) => {
    mapScene.cycleIdleVillager(selectAll);
  },
  onTogglePause: () => {
    soundEngine.play('ui_click');
    mapScene.toggleUserPause();
  },
  onToggleSound: () => {
    soundEngine.toggleMute();
    syncAudioUi();
    soundEngine.play('ui_click');
  },
  onSurrender: () => {
    hud.closeCheatBar();
    mapScene.issueSurrender();
  },
  onPlayAgain: () => {
    launchMatch(activeMatchConfig);
  },
  onSubmitCheatCommand: (raw) => {
    const parsed = parseResourceCheatCommand(raw);
    if (!parsed.ok) {
      if (parsed.error === 'empty') {
        return;
      }
      soundEngine.play('error');
      if (parsed.error === 'out_of_range') {
        hud.showMessage(
          t('cheatOutOfRange', currentLocale, {
            min: CHEAT_RESOURCE_CONFIG.minAmount,
            max: CHEAT_RESOURCE_CONFIG.maxAmount,
          }),
          'error'
        );
      } else {
        hud.showMessage(t('cheatInvalidSyntax', currentLocale), 'error');
      }
      return;
    }

    const granted = mapScene.grantCheatResources(parsed.target, parsed.amount);
    if (!granted) {
      return;
    }
    soundEngine.play('ui_click');
    if (parsed.target === 'all') {
      hud.showMessage(t('cheatGrantedAll', currentLocale, { amount: parsed.amount }), 'success');
    } else {
      const resourceLabel = t(`resource_${parsed.target}` as TranslationKey, currentLocale);
      hud.showMessage(
        t('cheatGrantedOne', currentLocale, {
          amount: parsed.amount,
          resource: resourceLabel,
        }),
        'success'
      );
    }
  },
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'F3') {
    e.preventDefault();
    hud.toggleFpsVisible();
    return;
  }

  if (
    (e.code === 'Enter' || e.code === 'NumpadEnter') &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
  ) {
    if (!mapScene.isMenuPaused() && !matchEnded && !hud.isCheatBarOpen()) {
      e.preventDefault();
      hud.openCheatBar();
    }
  }
});

document.addEventListener('fullscreenchange', () => {
  const active = Boolean(document.fullscreenElement);
  hud.setFullscreen(active);
  if (active) {
    void lockGameKeyboard();
  } else {
    unlockGameKeyboard();
  }
});

const mapScene = new MapScene(
  initialWorld,
  {
    onHoverTile: (info) => {
      hud.setHoverInfo(info);
    },
    onSelectionChange: (selectedUnits) => {
      hud.setSelectedUnits(selectedUnits);
    },
    onSelectedBuildingChange: (building, isAlly) => {
      hud.setSelectedBuilding(building, isAlly);
    },
    onSelectedResourceChange: (resource) => {
      hud.setSelectedResource(resource);
    },
    onInspectedEnemyUnitChange: (unit, isAlly) => {
      hud.setInspectedEnemyUnit(unit, isAlly);
    },
    onInspectedWildlifeChange: (animal) => {
      hud.setInspectedWildlife(animal);
    },
    onSelectionBoxChange: (box) => {
      hud.setSelectionBox(box);
    },
    onCameraChange: (snapshot) => {
      hud.setCameraState(snapshot.view.zoom, snapshot.edgeScrollEnabled);
    },
    onResourcesChange: (resources) => {
      hud.setResources(resources);
    },
    onPopulationChange: (population) => {
      hud.setPopulation(population);
    },
    onAgeChange: (age) => {
      hud.setPlayerAge(age);
    },
    onNotification: (code) => {
      hud.showNotification(code);
    },
    onCommandPanelSync: (state) => {
      commandPanel.update(state);
    },
    onSpectatorChange: (spectating) => {
      hud.setSpectating(spectating);
    },
    onMatchOutcomeChange: (outcome, player0WasEliminated) => {
      matchEnded = outcome.status === 'ended';
      if (matchEnded) {
        hud.closeCheatBar();
      }
      hud.setMatchOutcome(outcome, player0WasEliminated);
    },
    onGameTimeChange: (seconds) => {
      hud.setGameTime(seconds);
    },
    onIdleVillagerCountChange: (count) => {
      hud.setIdleVillagerCount(count);
    },
    onUserPauseChange: (paused) => {
      hud.setUserPaused(paused);
    },
    onMinimapUpdate: (world, view, nowMs, force) => {
      minimap.render(world, view, nowMs, force);
    },
    onSoundEffect: (id) => {
      soundEngine.play(id);
    },
    onFpsSample: (fps, unitCount) => {
      hud.setFpsInfo(fps, unitCount);
    },
  },
  activeMatchConfig
);

syncAudioUi();
hud.setLocale(currentLocale);
commandPanel.setLocale(currentLocale);
mainMenu.setLocale(currentLocale);

if (autoBenchmark) {
  hasStartedMatch = true;
  mainMenu.close();
  hud.setFpsVisible(true);
  mapScene.setMenuPaused(false);
} else {
  // Start paused behind the Main Menu until the user clicks "Start New Game"
  mapScene.setMenuPaused(true);
}

const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: TERRAIN_VISUAL_CONFIG.backgroundColor,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [mapScene],
};

new Phaser.Game(gameConfig);

if (autoBenchmark) {
  // Center camera on mid-map clash once scene initializes
  window.setTimeout(() => {
    mapScene.centerCameraOnGrid({
      x: initialWorld.map.width * 0.5,
      y: initialWorld.map.height * 0.5,
    });
  }, 250);
}


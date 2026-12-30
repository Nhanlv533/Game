import './style.css';
import Phaser from 'phaser';
import { GameWorld, generateMap } from './core';
import { TERRAIN_VISUAL_CONFIG } from './data/config';
import { DEFAULT_LOCALE, nextLocale, type Locale } from './data/i18n';
import { createDefaultMatchConfig, type MatchConfig } from './data/match';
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

let currentLocale: Locale = DEFAULT_LOCALE;
let activeMatchConfig: MatchConfig = createDefaultMatchConfig();
let hasStartedMatch = false;
let matchEnded = false;

const initialWorld = buildWorldFromConfig(activeMatchConfig);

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
    mapScene.startBuildPlacement(buildingType);
  },
  onCancelPlacement: () => {
    mapScene.cancelBuildPlacement();
  },
  onCancelAttackMove: () => {
    mapScene.cancelAttackMoveMode();
  },
  onTrainUnit: (buildingId, unitType) => {
    mapScene.issueTrainUnit(buildingId, unitType);
  },
  onCancelTrain: (buildingId, queueIndex) => {
    mapScene.issueCancelTrain(buildingId, queueIndex);
  },
  onCancelConstruction: (buildingId) => {
    mapScene.issueCancelConstruction(buildingId);
  },
  onAdvanceAge: (buildingId) => {
    mapScene.issueAdvanceAge(buildingId);
  },
  onCancelAdvanceAge: (buildingId) => {
    mapScene.issueCancelAdvanceAge(buildingId);
  },
});

const toggleAllLocales = (): void => {
  currentLocale = nextLocale(currentLocale);
  hud.setLocale(currentLocale);
  commandPanel.setLocale(currentLocale);
  mainMenu.setLocale(currentLocale);
};

const launchMatch = (config: MatchConfig): void => {
  activeMatchConfig = config;
  hasStartedMatch = true;
  matchEnded = false;
  hud.hideMatchModal();
  const freshWorld = buildWorldFromConfig(config);
  mapScene.startNewMatch(freshWorld, config);
  mapScene.setMenuPaused(false);
  hud.setGameSpeed(mapScene.getGameSpeed());
};

const mainMenu = new MainMenu(
  {
    onStartMatch: (config) => {
      launchMatch(config);
    },
    onResumeMatch: () => {
      mapScene.setMenuPaused(false);
    },
    onToggleLocale: toggleAllLocales,
  },
  activeMatchConfig
);

const hud = new MapHud({
  onToggleLocale: toggleAllLocales,
  onToggleEdgeScroll: () => {
    mapScene.setEdgeScrollEnabled(!mapScene.isEdgeScrollEnabled());
  },
  onToggleFullscreen: () => {
    void toggleFullscreen();
  },
  onResetCamera: () => {
    mapScene.resetCameraToHome();
  },
  onOpenMenu: () => {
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
    hud.setGameSpeed(mapScene.stepGameSpeed(1));
  },
  onSpeedDown: () => {
    hud.setGameSpeed(mapScene.stepGameSpeed(-1));
  },
  onSpeedCycle: () => {
    hud.setGameSpeed(mapScene.cycleQuickGameSpeed());
  },
  onCycleIdleVillager: (selectAll) => {
    mapScene.cycleIdleVillager(selectAll);
  },
  onTogglePause: () => {
    mapScene.toggleUserPause();
  },
  onSurrender: () => {
    mapScene.issueSurrender();
  },
  onPlayAgain: () => {
    launchMatch(activeMatchConfig);
  },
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
  },
  activeMatchConfig
);

// Start paused behind the Main Menu until the user clicks "Start New Game"
mapScene.setMenuPaused(true);

hud.setLocale(currentLocale);
commandPanel.setLocale(currentLocale);
mainMenu.setLocale(currentLocale);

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

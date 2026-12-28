import './style.css';
import Phaser from 'phaser';
import { GameWorld, generateMap } from './core';
import { SIMULATION_CONFIG, TERRAIN_VISUAL_CONFIG } from './data/config';
import { DEFAULT_LOCALE, nextLocale, type Locale } from './data/i18n';
import { RESOURCE_GATHER_CONFIG } from './data/resources';
import { MapScene } from './render/MapScene';
import { CommandPanel, MapHud } from './ui';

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

let currentLocale: Locale = DEFAULT_LOCALE;
const gameMap = generateMap(SIMULATION_CONFIG.defaultSeed);
const world = new GameWorld(gameMap, SIMULATION_CONFIG.defaultSeed);
// Standard match start per KEHOACH.md: 1 Town Center, 3 villagers, 200W/200F/100G/100S each
world.setupInitialMatch({
  player0Villagers: RESOURCE_GATHER_CONFIG.standardStartingVillagers,
  player1Villagers: RESOURCE_GATHER_CONFIG.standardStartingVillagers,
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

const hud = new MapHud({
  onToggleLocale: () => {
    currentLocale = nextLocale(currentLocale);
    hud.setLocale(currentLocale);
    commandPanel.setLocale(currentLocale);
  },
  onToggleEdgeScroll: () => {
    mapScene.setEdgeScrollEnabled(!mapScene.isEdgeScrollEnabled());
  },
  onToggleFullscreen: () => {
    void toggleFullscreen();
  },
  onResetCamera: () => {
    mapScene.resetCameraToHome();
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
  onSurrender: () => {
    mapScene.issueSurrender();
  },
  onPlayAgain: () => {
    window.location.reload();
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

const mapScene = new MapScene(world, {
  onHoverTile: (info) => {
    hud.setHoverInfo(info);
  },
  onSelectionChange: (selectedUnits) => {
    hud.setSelectedUnits(selectedUnits);
  },
  onSelectedBuildingChange: (building) => {
    hud.setSelectedBuilding(building);
  },
  onSelectedResourceChange: (resource) => {
    hud.setSelectedResource(resource);
  },
  onInspectedEnemyUnitChange: (enemy) => {
    hud.setInspectedEnemyUnit(enemy);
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
  onMatchOutcomeChange: (outcome) => {
    hud.setMatchOutcome(outcome);
  },
});

hud.setLocale(currentLocale);
commandPanel.setLocale(currentLocale);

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

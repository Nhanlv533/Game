import './style.css';
import Phaser from 'phaser';
import { GameWorld, generateMap } from './core';
import { SIMULATION_CONFIG, TERRAIN_VISUAL_CONFIG } from './data/config';
import { DEFAULT_LOCALE, nextLocale, type Locale } from './data/i18n';
import { RESOURCE_GATHER_CONFIG } from './data/resources';
import { MapScene } from './render/MapScene';
import { MapHud } from './ui';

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
  'KeyS',
  'KeyH',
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
// Stage 3 sandbox starts Player 0 with 6 villagers for easy multi-villager gathering playtests
world.setupInitialMatch({
  player0Villagers: RESOURCE_GATHER_CONFIG.stage3Player0Villagers,
  player1Villagers: RESOURCE_GATHER_CONFIG.standardStartingVillagers,
});

const hud = new MapHud({
  onToggleLocale: () => {
    currentLocale = nextLocale(currentLocale);
    hud.setLocale(currentLocale);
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
  onSelectionBoxChange: (box) => {
    hud.setSelectionBox(box);
  },
  onCameraChange: (snapshot) => {
    hud.setCameraState(snapshot.view.zoom, snapshot.edgeScrollEnabled);
  },
  onResourcesChange: (resources) => {
    hud.setResources(resources);
  },
});

hud.setLocale(currentLocale);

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

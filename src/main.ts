import './style.css';
import Phaser from 'phaser';
import { GameWorld, generateMap } from './core';
import { SIMULATION_CONFIG, TERRAIN_VISUAL_CONFIG } from './data/config';
import { DEFAULT_LOCALE, nextLocale, type Locale } from './data/i18n';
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
      // Browser may decline Keyboard Lock outside trusted fullscreen contexts; safe to ignore.
    }
  }
}

function unlockGameKeyboard(): void {
  const nav = navigator as KeyboardLockNavigator;
  if (typeof nav.keyboard?.unlock === 'function') {
    try {
      nav.keyboard.unlock();
    } catch {
      // Safe no-op if keyboard was not locked.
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
world.spawnStage2SandboxArmy();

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
  onHoverTile: (tile, terrain, pointerInsideCanvas) => {
    hud.setHoveredTile(tile, terrain, pointerInsideCanvas);
  },
  onSelectTile: (tile, terrain) => {
    hud.setSelectedTile(tile, terrain);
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

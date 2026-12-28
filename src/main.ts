import './style.css';
import Phaser from 'phaser';
import { GameWorld, generateMap } from './core';
import { SIMULATION_CONFIG, TERRAIN_VISUAL_CONFIG } from './data/config';
import { DEFAULT_LOCALE, nextLocale, type Locale } from './data/i18n';
import { MapScene } from './render/MapScene';
import { MapHud } from './ui';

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

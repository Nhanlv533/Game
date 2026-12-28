import './style.css';
import Phaser from 'phaser';
import { BOOT_RENDER_CONFIG } from './data/config';
import { DEFAULT_LOCALE, nextLocale, t, type Locale } from './data/i18n';
import { BootScene } from './render/BootScene';

const bootScene = new BootScene();

const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: BOOT_RENDER_CONFIG.backgroundColor,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [bootScene],
};

new Phaser.Game(gameConfig);

let currentLocale: Locale = DEFAULT_LOCALE;
const localeButton = document.getElementById('locale-toggle');

function applyLocale(locale: Locale): void {
  currentLocale = locale;
  document.documentElement.lang = locale;
  document.title = t('gameTitle', locale);
  if (localeButton) {
    localeButton.textContent = t('languageToggle', locale);
  }
  bootScene.setLocale(locale);
}

applyLocale(currentLocale);

localeButton?.addEventListener('click', () => {
  applyLocale(nextLocale(currentLocale));
});

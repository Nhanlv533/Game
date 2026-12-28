import Phaser from 'phaser';
import { FixedClock, SeededRng } from '../core';
import { BOOT_RENDER_CONFIG, MAP_CONFIG, SIMULATION_CONFIG } from '../data/config';
import { DEFAULT_LOCALE, t, type Locale } from '../data/i18n';

export class BootScene extends Phaser.Scene {
  private clock = new FixedClock();
  private rng = new SeededRng(SIMULATION_CONFIG.defaultSeed);
  private locale: Locale = DEFAULT_LOCALE;

  private graphics!: Phaser.GameObjects.Graphics;
  private titleText!: Phaser.GameObjects.Text;
  private subtitleText!: Phaser.GameObjects.Text;
  private tickText!: Phaser.GameObjects.Text;
  private mapText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private pulsePhase = 0;
  private isCreated = false;

  constructor() {
    super({ key: 'BootScene' });
  }

  create(): void {
    this.cameras.main.setBackgroundColor(BOOT_RENDER_CONFIG.backgroundColor);

    this.graphics = this.add.graphics();
    const textResolution = Math.min(window.devicePixelRatio || 1, 2);

    this.titleText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: '40px',
        fontStyle: 'bold',
        color: BOOT_RENDER_CONFIG.titleColor,
        resolution: textResolution,
      })
      .setOrigin(0.5);

    this.subtitleText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: '20px',
        color: BOOT_RENDER_CONFIG.textColor,
        resolution: textResolution,
      })
      .setOrigin(0.5);

    this.tickText = this.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '16px',
        color: BOOT_RENDER_CONFIG.textColor,
        resolution: textResolution,
      })
      .setOrigin(0.5);

    this.mapText = this.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '15px',
        color: BOOT_RENDER_CONFIG.mutedTextColor,
        resolution: textResolution,
      })
      .setOrigin(0.5);

    this.statusText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: '14px',
        color: BOOT_RENDER_CONFIG.mutedTextColor,
        resolution: textResolution,
      })
      .setOrigin(0.5);

    this.isCreated = true;
    this.refreshCopy();
    this.layoutScene(this.scale.width, this.scale.height);

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.layoutScene(gameSize.width, gameSize.height);
    });
  }

  override update(_time: number, delta: number): void {
    const stepped = this.clock.advance(delta, (_tick, dtSec) => {
      this.pulsePhase += dtSec * 2.2;
    });

    if (stepped > 0) {
      this.updateTickText();
      this.drawEmblem(this.scale.width / 2, this.scale.height / 2);
    }
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    if (this.isCreated) {
      this.refreshCopy();
    }
  }

  private refreshCopy(): void {
    this.titleText.setText(t('gameTitle', this.locale));
    this.subtitleText.setText(
      t('stageSubtitle', this.locale, { stage: BOOT_RENDER_CONFIG.stageNumber })
    );
    this.mapText.setText(
      t('mapInfo', this.locale, {
        width: MAP_CONFIG.width,
        height: MAP_CONFIG.height,
        seed: this.rng.initialSeed,
      })
    );
    this.statusText.setText(t('readyStatus', this.locale));
    this.updateTickText();
  }

  private updateTickText(): void {
    this.tickText.setText(
      t('tickCounter', this.locale, {
        tick: this.clock.getTick(),
        rate: this.clock.tickRate,
      })
    );
  }

  private layoutScene(width: number, height: number): void {
    const cx = width / 2;
    const cy = height / 2;

    this.titleText.setPosition(cx, cy - 110);
    this.subtitleText.setPosition(cx, cy - 62);
    this.tickText.setPosition(cx, cy + 68);
    this.mapText.setPosition(cx, cy + 98);
    this.statusText.setPosition(cx, cy + 132);

    this.drawEmblem(cx, cy);
  }

  private drawEmblem(cx: number, cy: number): void {
    this.graphics.clear();

    const cardWidth = 540;
    const cardHeight = 340;
    this.graphics.fillStyle(BOOT_RENDER_CONFIG.cardFillColor, 0.92);
    this.graphics.fillRoundedRect(
      cx - cardWidth / 2,
      cy - cardHeight / 2,
      cardWidth,
      cardHeight,
      14
    );
    this.graphics.lineStyle(2, BOOT_RENDER_CONFIG.cardBorderColor, 0.7);
    this.graphics.strokeRoundedRect(
      cx - cardWidth / 2,
      cy - cardHeight / 2,
      cardWidth,
      cardHeight,
      14
    );

    // Subtle isometric tile emblem previewing Stage 1's 2:1 diamond grid
    const scale = 1 + Math.sin(this.pulsePhase) * 0.05;
    const halfW = 52 * scale;
    const halfH = 26 * scale;
    const emblemY = cy + 4;

    this.graphics.fillStyle(BOOT_RENDER_CONFIG.diamondFillColor, 0.85);
    this.graphics.lineStyle(2.5, BOOT_RENDER_CONFIG.diamondStrokeColor, 1);
    this.graphics.beginPath();
    this.graphics.moveTo(cx, emblemY - halfH);
    this.graphics.lineTo(cx + halfW, emblemY);
    this.graphics.lineTo(cx, emblemY + halfH);
    this.graphics.lineTo(cx - halfW, emblemY);
    this.graphics.closePath();
    this.graphics.fillPath();
    this.graphics.strokePath();
  }
}

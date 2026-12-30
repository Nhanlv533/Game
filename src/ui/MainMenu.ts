import { AI_DIFFICULTY_ORDER, type AiDifficulty } from '../data/ai';
import { DEFAULT_LOCALE, t, type Locale, type TranslationKey } from '../data/i18n';
import {
  createDefaultMatchConfig,
  createPresetMatchConfig,
  hasAtLeastTwoHostileTeams,
  MAP_SIZE_ORDER,
  MAX_BOT_COUNT,
  MIN_BOT_COUNT,
  PLAYER_COLOR_ORDER,
  PLAYER_COLORS,
  type FogMode,
  type MapSizeId,
  type MatchConfig,
  type MatchPresetId,
  type PlayerColorId,
  type PlayerId,
  type PlayerSlotConfig,
  type TeamSelection,
} from '../data/match';
import { FOG_MODE_ORDER } from '../data/vision';

export interface MainMenuCallbacks {
  readonly onStartMatch: (config: MatchConfig) => void;
  readonly onStartBenchmark200: () => void;
  readonly onResumeMatch: () => void;
  readonly onToggleLocale: () => void;
  readonly onVolumeChange?: (volume: number) => void;
  readonly onToggleMute?: () => void;
}

const TEAM_OPTIONS: readonly TeamSelection[] = [1, 2, 3, 4, 'ffa'];
const PRESET_ORDER: readonly MatchPresetId[] = ['1v1', '2v2', '1v3', 'ffa4'];

export class MainMenu {
  private readonly overlayEl: HTMLElement | null;
  private readonly callbacks: MainMenuCallbacks;
  private locale: Locale = DEFAULT_LOCALE;
  private config: MatchConfig = createDefaultMatchConfig();
  private visible = true;
  private hasActiveMatch = false;
  private volume = 0.55;
  private muted = false;

  constructor(callbacks: MainMenuCallbacks, initialConfig?: MatchConfig) {
    this.overlayEl = document.getElementById('main-menu-overlay');
    this.callbacks = callbacks;
    if (initialConfig) {
      this.config = initialConfig;
    }
    this.render();
  }

  setAudioState(volume: number, muted: boolean): void {
    this.volume = volume;
    this.muted = muted;
    if (this.visible) {
      this.render();
    }
  }

  getConfig(): MatchConfig {
    return this.config;
  }

  isVisible(): boolean {
    return this.visible;
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    this.render();
  }

  open(hasActiveMatch: boolean): void {
    this.hasActiveMatch = hasActiveMatch;
    this.visible = true;
    this.render();
  }

  close(): void {
    this.visible = false;
    if (this.overlayEl) {
      this.overlayEl.dataset.visible = 'false';
    }
  }

  private setBotCount(botCount: number): void {
    const clamped = Math.max(MIN_BOT_COUNT, Math.min(MAX_BOT_COUNT, botCount));
    const totalPlayers = 1 + clamped;
    const current = [...this.config.players];

    if (current.length > totalPlayers) {
      this.config = {
        ...this.config,
        players: current.slice(0, totalPlayers),
      };
      this.render();
      return;
    }

    const usedColors = new Set<PlayerColorId>(current.map((p) => p.colorId));
    while (current.length < totalPlayers) {
      const nextId = current.length as PlayerId;
      const nextColor =
        PLAYER_COLOR_ORDER.find((c) => !usedColors.has(c)) ?? PLAYER_COLOR_ORDER[nextId] ?? 'red';
      usedColors.add(nextColor);
      current.push({
        playerId: nextId,
        isHuman: false,
        team: 2,
        colorId: nextColor,
        difficulty: this.config.globalDifficulty,
      });
    }

    this.config = {
      ...this.config,
      players: current,
    };
    this.render();
  }

  private setGlobalDifficulty(difficulty: AiDifficulty): void {
    this.config = {
      ...this.config,
      globalDifficulty: difficulty,
      players: this.config.players.map((slot) =>
        slot.isHuman ? slot : { ...slot, difficulty }
      ),
    };
    this.render();
  }

  private setMapSize(mapSize: MapSizeId): void {
    this.config = {
      ...this.config,
      mapSize,
    };
    this.render();
  }

  private setSeed(seed: number): void {
    const sanitized = Math.max(1, Math.min(999_999_999, Math.floor(Math.abs(seed)) || 1));
    this.config = {
      ...this.config,
      seed: sanitized,
    };
  }

  private setFogMode(fogMode: FogMode): void {
    this.config = {
      ...this.config,
      fogMode,
    };
    this.render();
  }

  private applyPreset(preset: MatchPresetId): void {
    this.config = createPresetMatchConfig(
      preset,
      this.config.globalDifficulty,
      this.config.mapSize,
      this.config.seed,
      this.config.fogMode
    );
    this.render();
  }

  private updatePlayerTeam(playerId: PlayerId, team: TeamSelection): void {
    this.config = {
      ...this.config,
      players: this.config.players.map((slot) =>
        slot.playerId === playerId ? { ...slot, team } : slot
      ),
    };
    this.render();
  }

  private updatePlayerColor(playerId: PlayerId, newColor: PlayerColorId): void {
    const targetSlot = this.config.players.find((p) => p.playerId === playerId);
    if (!targetSlot || targetSlot.colorId === newColor) return;
    const oldColor = targetSlot.colorId;
    // Swap cleanly if another player currently holds newColor so all colors stay distinct
    this.config = {
      ...this.config,
      players: this.config.players.map((slot) => {
        if (slot.playerId === playerId) {
          return { ...slot, colorId: newColor };
        }
        if (slot.colorId === newColor) {
          return { ...slot, colorId: oldColor };
        }
        return slot;
      }),
    };
    this.render();
  }

  private updateBotDifficulty(playerId: PlayerId, difficulty: AiDifficulty): void {
    this.config = {
      ...this.config,
      players: this.config.players.map((slot) =>
        slot.playerId === playerId ? { ...slot, difficulty } : slot
      ),
    };
    this.render();
  }

  private render(): void {
    const root = this.overlayEl;
    if (!root) return;

    root.dataset.visible = String(this.visible);
    if (!this.visible) {
      return;
    }

    root.replaceChildren();

    const card = document.createElement('div');
    card.className = 'menu-card';

    // Header
    const header = document.createElement('div');
    header.className = 'menu-header';

    const titleGroup = document.createElement('div');
    const title = document.createElement('h1');
    title.className = 'menu-title';
    title.textContent = t('gameTitle', this.locale);
    const sub = document.createElement('p');
    sub.className = 'menu-subtitle';
    sub.textContent = t('menuSubtitle', this.locale);
    titleGroup.appendChild(title);
    titleGroup.appendChild(sub);
    header.appendChild(titleGroup);

    const langBtn = document.createElement('button');
    langBtn.type = 'button';
    langBtn.className = 'hud-btn hud-btn-accent';
    langBtn.id = 'menu-locale-btn';
    langBtn.textContent = t('languageToggle', this.locale);
    langBtn.addEventListener('click', () => this.callbacks.onToggleLocale());
    header.appendChild(langBtn);

    card.appendChild(header);

    // Quick Presets + Bot Count Row
    const topGrid = document.createElement('div');
    topGrid.className = 'menu-settings-grid';

    // 1. Difficulty section
    const diffSection = document.createElement('div');
    diffSection.className = 'menu-section';
    const diffLabel = document.createElement('div');
    diffLabel.className = 'menu-section-label';
    diffLabel.textContent = t('menuDifficultyLabel', this.locale);
    diffSection.appendChild(diffLabel);

    const diffRow = document.createElement('div');
    diffRow.className = 'menu-seg-group';
    for (const diff of AI_DIFFICULTY_ORDER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-seg-btn';
      btn.dataset.difficulty = diff;
      btn.dataset.active = String(this.config.globalDifficulty === diff);
      btn.textContent = t(`difficulty_${diff}` as TranslationKey, this.locale);
      btn.addEventListener('click', () => this.setGlobalDifficulty(diff));
      diffRow.appendChild(btn);
    }
    diffSection.appendChild(diffRow);

    const diffHint = document.createElement('div');
    diffHint.className = 'menu-hint';
    diffHint.textContent = t(
      `difficultyHint_${this.config.globalDifficulty}` as TranslationKey,
      this.locale
    );
    diffSection.appendChild(diffHint);
    topGrid.appendChild(diffSection);

    // 2. Map Size section
    const mapSection = document.createElement('div');
    mapSection.className = 'menu-section';
    const mapLabel = document.createElement('div');
    mapLabel.className = 'menu-section-label';
    mapLabel.textContent = t('menuMapSizeLabel', this.locale);
    mapSection.appendChild(mapLabel);

    const mapRow = document.createElement('div');
    mapRow.className = 'menu-seg-group';
    for (const sizeId of MAP_SIZE_ORDER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-seg-btn';
      btn.dataset.mapSize = sizeId;
      btn.dataset.active = String(this.config.mapSize === sizeId);
      btn.textContent = t(`mapSize_${sizeId}` as TranslationKey, this.locale);
      btn.addEventListener('click', () => this.setMapSize(sizeId));
      mapRow.appendChild(btn);
    }
    mapSection.appendChild(mapRow);
    topGrid.appendChild(mapSection);

    // 3. Bot Count & Quick Presets section
    const botSection = document.createElement('div');
    botSection.className = 'menu-section';
    const botLabel = document.createElement('div');
    botLabel.className = 'menu-section-label';
    botLabel.textContent = `${t('menuBotCountLabel', this.locale)} & ${t('menuPresetsLabel', this.locale)}`;
    botSection.appendChild(botLabel);

    const botControlsRow = document.createElement('div');
    botControlsRow.className = 'menu-inline-split';

    const botCountGroup = document.createElement('div');
    botCountGroup.className = 'menu-seg-group';
    const currentBots = this.config.players.length - 1;
    for (let count = MIN_BOT_COUNT; count <= MAX_BOT_COUNT; count += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-seg-btn';
      btn.dataset.botCount = String(count);
      btn.dataset.active = String(currentBots === count);
      btn.textContent = `${count} Bot`;
      btn.addEventListener('click', () => this.setBotCount(count));
      botCountGroup.appendChild(btn);
    }
    botControlsRow.appendChild(botCountGroup);

    const presetGroup = document.createElement('div');
    presetGroup.className = 'menu-seg-group';
    for (const preset of PRESET_ORDER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-seg-btn menu-preset-btn';
      btn.dataset.preset = preset;
      btn.textContent = t(`menuPreset_${preset}` as TranslationKey, this.locale);
      btn.addEventListener('click', () => this.applyPreset(preset));
      presetGroup.appendChild(btn);
    }
    botControlsRow.appendChild(presetGroup);
    botSection.appendChild(botControlsRow);
    topGrid.appendChild(botSection);

    // 4. Seed section
    const seedSection = document.createElement('div');
    seedSection.className = 'menu-section';
    const seedLabel = document.createElement('div');
    seedLabel.className = 'menu-section-label';
    seedLabel.textContent = t('menuSeedLabel', this.locale);
    seedSection.appendChild(seedLabel);

    const seedRow = document.createElement('div');
    seedRow.className = 'menu-seed-row';
    const seedInput = document.createElement('input');
    seedInput.type = 'number';
    seedInput.id = 'menu-seed-input';
    seedInput.className = 'menu-seed-input';
    seedInput.min = '1';
    seedInput.max = '999999999';
    seedInput.value = String(this.config.seed);
    seedInput.addEventListener('change', () => {
      this.setSeed(Number(seedInput.value));
      seedInput.value = String(this.config.seed);
    });
    seedRow.appendChild(seedInput);

    const randBtn = document.createElement('button');
    randBtn.type = 'button';
    randBtn.id = 'menu-seed-random-btn';
    randBtn.className = 'menu-seg-btn';
    randBtn.textContent = t('menuSeedRandom', this.locale);
    randBtn.addEventListener('click', () => {
      const nextSeed = Math.floor(Math.random() * 899_999_99) + 10_000_00;
      this.setSeed(nextSeed);
      seedInput.value = String(this.config.seed);
    });
    seedRow.appendChild(randBtn);
    seedSection.appendChild(seedRow);

    // 4b. Fog of War mode selector
    const fogLabel = document.createElement('div');
    fogLabel.className = 'menu-section-label menu-sub-label';
    fogLabel.textContent = t('menuFogLabel', this.locale);
    seedSection.appendChild(fogLabel);

    const fogRow = document.createElement('div');
    fogRow.className = 'menu-seg-group';
    for (const mode of FOG_MODE_ORDER) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-seg-btn';
      btn.dataset.fogMode = mode;
      btn.dataset.active = String(this.config.fogMode === mode);
      btn.textContent = t(`fogMode_${mode}` as TranslationKey, this.locale);
      btn.addEventListener('click', () => this.setFogMode(mode));
      fogRow.appendChild(btn);
    }
    seedSection.appendChild(fogRow);

    topGrid.appendChild(seedSection);

    card.appendChild(topGrid);

    // Players / Teams / Colors Table
    const playersSection = document.createElement('div');
    playersSection.className = 'menu-players-section';

    const playersTitle = document.createElement('div');
    playersTitle.className = 'menu-section-label';
    playersTitle.textContent = t('menuPlayersTitle', this.locale);
    playersSection.appendChild(playersTitle);

    const playersList = document.createElement('div');
    playersList.className = 'menu-players-list';

    this.config.players.forEach((slot: PlayerSlotConfig, index: number) => {
      const row = document.createElement('div');
      row.className = 'menu-player-row';
      row.dataset.playerId = String(slot.playerId);

      // Color indicator dot + color selector
      const colorWrap = document.createElement('div');
      colorWrap.className = 'menu-color-wrap';

      const swatch = document.createElement('span');
      swatch.className = 'menu-color-swatch';
      swatch.style.backgroundColor = PLAYER_COLORS[slot.colorId].css;
      colorWrap.appendChild(swatch);

      const colorSelect = document.createElement('select');
      colorSelect.className = 'menu-select menu-color-select';
      colorSelect.setAttribute('aria-label', `Color player ${slot.playerId}`);
      for (const cId of PLAYER_COLOR_ORDER) {
        const opt = document.createElement('option');
        opt.value = cId;
        opt.textContent = t(`color_${cId}` as TranslationKey, this.locale);
        opt.selected = slot.colorId === cId;
        colorSelect.appendChild(opt);
      }
      colorSelect.addEventListener('change', () => {
        this.updatePlayerColor(slot.playerId, colorSelect.value as PlayerColorId);
      });
      colorWrap.appendChild(colorSelect);
      row.appendChild(colorWrap);

      // Player Name
      const nameSpan = document.createElement('span');
      nameSpan.className = slot.isHuman ? 'menu-player-name menu-player-human' : 'menu-player-name';
      nameSpan.textContent = slot.isHuman
        ? t('menuHumanLabel', this.locale)
        : t('menuBotLabel', this.locale, { n: index });
      row.appendChild(nameSpan);

      // Team / Alliance selector
      const teamSelect = document.createElement('select');
      teamSelect.className = 'menu-select menu-team-select';
      teamSelect.dataset.playerTeam = String(slot.playerId);
      for (const teamOpt of TEAM_OPTIONS) {
        const opt = document.createElement('option');
        opt.value = String(teamOpt);
        opt.textContent = t(`team_${teamOpt}` as TranslationKey, this.locale);
        opt.selected = slot.team === teamOpt;
        teamSelect.appendChild(opt);
      }
      teamSelect.addEventListener('change', () => {
        const raw = teamSelect.value;
        const parsed: TeamSelection = raw === 'ffa' ? 'ffa' : (Number(raw) as 1 | 2 | 3 | 4);
        this.updatePlayerTeam(slot.playerId, parsed);
      });
      row.appendChild(teamSelect);

      // Difficulty selector (bots) or Human badge
      if (slot.isHuman) {
        const humanTag = document.createElement('span');
        humanTag.className = 'menu-human-badge';
        humanTag.textContent = 'P1';
        row.appendChild(humanTag);
      } else {
        const diffSelect = document.createElement('select');
        diffSelect.className = 'menu-select menu-diff-select';
        diffSelect.dataset.botDifficulty = String(slot.playerId);
        for (const d of AI_DIFFICULTY_ORDER) {
          const opt = document.createElement('option');
          opt.value = d;
          opt.textContent = t(`difficulty_${d}` as TranslationKey, this.locale);
          opt.selected = slot.difficulty === d;
          diffSelect.appendChild(opt);
        }
        diffSelect.addEventListener('change', () => {
          this.updateBotDifficulty(slot.playerId, diffSelect.value as AiDifficulty);
        });
        row.appendChild(diffSelect);
      }

      playersList.appendChild(row);
    });

    playersSection.appendChild(playersList);
    card.appendChild(playersSection);

    // Validation warning
    const validTeams = hasAtLeastTwoHostileTeams(this.config.players);
    if (!validTeams) {
      const err = document.createElement('div');
      err.id = 'menu-team-error';
      err.className = 'menu-error-banner';
      err.textContent = t('menuTeamError', this.locale);
      card.appendChild(err);
    }

    // Extras row: Quick counters/hotkeys guide + Audio slider
    const extrasRow = document.createElement('div');
    extrasRow.className = 'menu-extras-row';

    const guideBox = document.createElement('div');
    guideBox.className = 'menu-guide-box';
    const guideTitle = document.createElement('strong');
    guideTitle.textContent = t('menuGuideTitle', this.locale);
    const guideCounters = document.createElement('span');
    guideCounters.textContent = t('menuGuideCounters', this.locale);
    const guideHotkeys = document.createElement('span');
    guideHotkeys.textContent = t('menuGuideHotkeys', this.locale);
    guideBox.append(guideTitle, guideCounters, guideHotkeys);
    extrasRow.appendChild(guideBox);

    const audioRow = document.createElement('div');
    audioRow.className = 'menu-audio-row';
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'menu-seg-btn';
    muteBtn.textContent = `${this.muted ? '🔇' : '🔊'} ${t('menuVolumeLabel', this.locale)}`;
    muteBtn.addEventListener('click', () => {
      this.callbacks.onToggleMute?.();
    });
    const volSlider = document.createElement('input');
    volSlider.type = 'range';
    volSlider.min = '0';
    volSlider.max = '100';
    volSlider.value = String(Math.round((this.muted ? 0 : this.volume) * 100));
    volSlider.className = 'menu-volume-slider';
    volSlider.ariaLabel = t('menuVolumeLabel', this.locale);
    volSlider.addEventListener('input', () => {
      this.callbacks.onVolumeChange?.(Number(volSlider.value) / 100);
    });
    audioRow.append(muteBtn, volSlider);
    extrasRow.appendChild(audioRow);
    card.appendChild(extrasRow);

    // Footer actions
    const footer = document.createElement('div');
    footer.className = 'menu-footer';

    const benchBtn = document.createElement('button');
    benchBtn.type = 'button';
    benchBtn.id = 'menu-benchmark-btn';
    benchBtn.className = 'menu-benchmark-btn';
    benchBtn.textContent = t('menuBenchmarkBtn', this.locale);
    benchBtn.title = t('menuBenchmarkHint', this.locale);
    benchBtn.addEventListener('click', () => {
      this.hasActiveMatch = true;
      this.close();
      this.callbacks.onStartBenchmark200();
    });
    footer.appendChild(benchBtn);

    if (this.hasActiveMatch) {
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.id = 'menu-resume-btn';
      resumeBtn.className = 'menu-secondary-btn';
      resumeBtn.textContent = t('menuResumeGame', this.locale);
      resumeBtn.addEventListener('click', () => {
        this.close();
        this.callbacks.onResumeMatch();
      });
      footer.appendChild(resumeBtn);
    }

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.id = 'menu-start-btn';
    startBtn.className = 'menu-primary-btn';
    startBtn.disabled = !validTeams;
    startBtn.textContent = t('menuStartGame', this.locale);
    startBtn.addEventListener('click', () => {
      if (!hasAtLeastTwoHostileTeams(this.config.players)) return;
      this.hasActiveMatch = true;
      this.close();
      this.callbacks.onStartMatch(this.config);
    });
    footer.appendChild(startBtn);

    card.appendChild(footer);
    root.appendChild(card);
  }
}

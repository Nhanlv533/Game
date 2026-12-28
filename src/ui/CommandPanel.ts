import { BUILDING_CONFIG, BUILD_MENU_ORDER, BUILDING_STATS, type BuildingType } from '../data/buildings';
import { TOWER_COMBAT_STATS } from '../data/combat';
import { DEFAULT_LOCALE, t, type Locale, type TranslationKey } from '../data/i18n';
import { RESOURCE_TYPES, type ResourcePool, type ResourceType } from '../data/resources';
import { UNIT_STATS, type ResourceCost, type UnitType } from '../data/units';
import type { CommandPanelSyncState } from '../render/MapScene';

export interface CommandPanelCallbacks {
  readonly onStartBuild: (buildingType: BuildingType) => void;
  readonly onCancelPlacement: () => void;
  readonly onCancelAttackMove: () => void;
  readonly onTrainUnit: (buildingId: number, unitType: UnitType) => void;
  readonly onCancelTrain: (buildingId: number, queueIndex: number) => void;
  readonly onCancelConstruction: (buildingId: number) => void;
}

const RESOURCE_SHORT_VI: Record<ResourceType, string> = {
  wood: 'Gỗ',
  food: 'Thực',
  gold: 'Vàng',
  stone: 'Đá',
};

const RESOURCE_SHORT_EN: Record<ResourceType, string> = {
  wood: 'W',
  food: 'F',
  gold: 'G',
  stone: 'S',
};

function canAfford(resources: Readonly<ResourcePool>, cost: ResourceCost): boolean {
  return (
    resources.wood >= cost.wood &&
    resources.food >= cost.food &&
    resources.gold >= cost.gold &&
    resources.stone >= cost.stone
  );
}

function formatCostText(cost: ResourceCost, locale: Locale): string {
  const map = locale === 'vi' ? RESOURCE_SHORT_VI : RESOURCE_SHORT_EN;
  const parts: string[] = [];
  for (const type of RESOURCE_TYPES) {
    const val = cost[type];
    if (val > 0) {
      parts.push(`${val} ${map[type]}`);
    }
  }
  return parts.join(' • ');
}

export class CommandPanel {
  private readonly rootEl: HTMLElement | null;
  private readonly callbacks: CommandPanelCallbacks;
  private locale: Locale = DEFAULT_LOCALE;
  private state: CommandPanelSyncState | null = null;
  private lastStructureKey = '';

  // Live-patched element refs so ticking HP/progress never destroys clickable buttons
  private hpEl: HTMLElement | null = null;
  private buildStatusEl: HTMLElement | null = null;
  private progressFillEl: HTMLElement | null = null;
  private farmFoodEl: HTMLElement | null = null;
  private resRemainingEl: HTMLElement | null = null;
  private resBadgeEl: HTMLElement | null = null;

  constructor(callbacks: CommandPanelCallbacks) {
    this.rootEl = document.getElementById('command-panel');
    this.callbacks = callbacks;
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    this.lastStructureKey = '';
    this.render();
  }

  update(state: CommandPanelSyncState): void {
    this.state = state;
    this.render();
  }

  private computeStructureKey(st: CommandPanelSyncState): string {
    const hasVillager = st.selectedUnits.some((u) => u.type === 'villager');
    if (hasVillager) {
      const affordBits = BUILD_MENU_ORDER.map((type) =>
        canAfford(st.resources, BUILDING_STATS[type].cost) ? '1' : '0'
      ).join('');
      return `villager|${this.locale}|${st.playerAge}|${st.placementBuildingType ?? ''}|${st.attackMoveMode ? 1 : 0}|${affordBits}`;
    }

    if (st.selectedUnits.length > 0) {
      const firstType = st.selectedUnits[0]!.type;
      const sameType = st.selectedUnits.every((u) => u.type === firstType);
      return `combat|${this.locale}|${st.selectedUnits.length}|${firstType}|${sameType ? 1 : 0}|${st.attackMoveMode ? 1 : 0}`;
    }

    const b = st.selectedBuilding;
    if (b) {
      const stats = BUILDING_STATS[b.type];
      const trainAffordBits =
        b.playerId === 0
          ? stats.trainableUnits
              .map((u) => (canAfford(st.resources, UNIT_STATS[u].cost) ? '1' : '0'))
              .join('')
          : '';
      return `building|${this.locale}|${b.id}|${b.playerId}|${b.type}|${b.isComplete ? 1 : 0}|${b.trainQueue.join(',')}|${b.pausedByPopCap ? 1 : 0}|${trainAffordBits}`;
    }

    const enemy = st.inspectedEnemyUnit;
    if (enemy) {
      return `enemyUnit|${this.locale}|${enemy.id}|${enemy.type}`;
    }

    const r = st.selectedResource;
    if (r) {
      return `resource|${this.locale}|${r.id}|${r.type}`;
    }

    return 'empty';
  }

  private render(): void {
    const root = this.rootEl;
    if (!root) return;

    const st = this.state;
    if (!st) {
      root.style.display = 'none';
      this.lastStructureKey = '';
      return;
    }

    const structureKey = this.computeStructureKey(st);
    if (structureKey !== this.lastStructureKey) {
      this.lastStructureKey = structureKey;
      this.hpEl = null;
      this.buildStatusEl = null;
      this.progressFillEl = null;
      this.farmFoodEl = null;
      this.resRemainingEl = null;
      this.resBadgeEl = null;

      const hasVillager = st.selectedUnits.some((u) => u.type === 'villager');
      if (hasVillager) {
        root.style.display = 'flex';
        this.renderVillagerBuildMenu(root, st);
        return;
      }

      if (st.selectedUnits.length > 0) {
        root.style.display = 'flex';
        this.renderCombatUnitsPanel(root, st);
        return;
      }

      if (st.selectedBuilding) {
        root.style.display = 'flex';
        this.renderBuildingPanel(root, st);
        return;
      }

      if (st.inspectedEnemyUnit) {
        root.style.display = 'flex';
        this.renderEnemyUnitPanel(root, st);
        return;
      }

      if (st.selectedResource) {
        root.style.display = 'flex';
        this.renderResourcePanel(root, st);
        return;
      }

      root.style.display = 'none';
      root.replaceChildren();
      return;
    }

    // Fast in-place patch for ticking HP/progress/farm/resource values without recreating buttons
    this.patchLiveValues(st);
  }

  private patchLiveValues(st: CommandPanelSyncState): void {
    if (st.selectedUnits.length > 0 && !st.selectedUnits.some((u) => u.type === 'villager')) {
      if (st.selectedUnits.length === 1) {
        const u = st.selectedUnits[0]!;
        if (this.hpEl) {
          this.hpEl.textContent = `HP ${Math.ceil(u.hp)}/${u.maxHp}`;
        }
        if (this.progressFillEl) {
          const pct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
          this.progressFillEl.style.width = `${pct}%`;
        }
      } else {
        const totalHp = st.selectedUnits.reduce((s, u) => s + Math.ceil(u.hp), 0);
        const totalMax = st.selectedUnits.reduce((s, u) => s + u.maxHp, 0);
        if (this.hpEl) {
          this.hpEl.textContent = `HP ${totalHp}/${totalMax}`;
        }
        if (this.progressFillEl && totalMax > 0) {
          const pct = Math.max(0, Math.min(100, (totalHp / totalMax) * 100));
          this.progressFillEl.style.width = `${pct}%`;
        }
      }
      return;
    }

    const enemy = st.inspectedEnemyUnit;
    if (enemy) {
      if (this.hpEl) {
        this.hpEl.textContent = `HP ${Math.ceil(enemy.hp)}/${enemy.maxHp}`;
      }
      if (this.progressFillEl) {
        const pct = Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100));
        this.progressFillEl.style.width = `${pct}%`;
      }
      return;
    }

    const node = st.selectedResource;
    if (node) {
      if (this.resBadgeEl) {
        this.resBadgeEl.textContent = `${node.remaining}/${node.initialAmount}`;
      }
      if (this.resRemainingEl) {
        this.resRemainingEl.textContent = t('panelResourceRemaining', this.locale, {
          remaining: node.remaining,
          total: node.initialAmount,
        });
      }
      if (this.progressFillEl) {
        const pct = Math.max(0, Math.min(100, (node.remaining / node.initialAmount) * 100));
        this.progressFillEl.style.width = `${pct}%`;
      }
      return;
    }

    const building = st.selectedBuilding;
    if (!building) return;

    if (this.hpEl) {
      this.hpEl.textContent = `HP ${Math.ceil(building.hp)}/${building.maxHp}`;
    }

    if (building.playerId !== 0) {
      if (!building.isComplete && this.buildStatusEl) {
        const pct = Math.floor(building.buildProgress * 100);
        this.buildStatusEl.textContent = t('panelUnderConstruction', this.locale, { pct });
      }
      if (this.progressFillEl) {
        const pct = Math.max(0, Math.min(100, (building.hp / building.maxHp) * 100));
        this.progressFillEl.style.width = `${pct}%`;
      }
      return;
    }

    if (!building.isComplete) {
      const pct = Math.floor(building.buildProgress * 100);
      if (this.buildStatusEl) {
        this.buildStatusEl.textContent = t('panelUnderConstruction', this.locale, { pct });
      }
      if (this.progressFillEl) {
        this.progressFillEl.style.width = `${Math.max(2, pct)}%`;
      }
      return;
    }

    if (building.type === 'farm' && this.farmFoodEl) {
      this.farmFoodEl.textContent = `${t('resource_food', this.locale)}: ${building.farmFoodRemaining}/${BUILDING_CONFIG.farmFoodAmount}`;
      return;
    }

    if (building.trainQueue.length > 0 && this.progressFillEl) {
      const pct = Math.floor(building.trainProgress * 100);
      this.progressFillEl.style.width = `${Math.max(3, pct)}%`;
    }
  }

  private renderResourcePanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const node = st.selectedResource!;
    root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'cmd-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'cmd-title-row';

    const dot = document.createElement('span');
    dot.className = `res-dot res-dot-${node.type}`;
    titleWrap.appendChild(dot);

    const title = document.createElement('span');
    title.className = 'cmd-title';
    title.textContent = t(`resource_${node.type}` as TranslationKey, this.locale);
    titleWrap.appendChild(title);
    header.appendChild(titleWrap);

    const badge = document.createElement('span');
    badge.className = 'cmd-hp';
    badge.id = 'cmd-resource-amount';
    badge.textContent = `${node.remaining}/${node.initialAmount}`;
    this.resBadgeEl = badge;
    header.appendChild(badge);

    root.appendChild(header);

    const status = document.createElement('div');
    status.className = 'cmd-subtext';
    status.textContent = t('panelResourceRemaining', this.locale, {
      remaining: node.remaining,
      total: node.initialAmount,
    });
    this.resRemainingEl = status;
    root.appendChild(status);

    const barWrap = document.createElement('div');
    barWrap.className = 'cmd-progress-track';
    const barFill = document.createElement('div');
    barFill.className = `cmd-progress-fill cmd-progress-res-${node.type}`;
    const pct = Math.max(0, Math.min(100, (node.remaining / node.initialAmount) * 100));
    barFill.style.width = `${pct}%`;
    this.progressFillEl = barFill;
    barWrap.appendChild(barFill);
    root.appendChild(barWrap);

    const hint = document.createElement('div');
    hint.className = 'cmd-rally-hint';
    hint.textContent = `(${node.tx}, ${node.ty}) • ${t('panelResourceHint', this.locale)}`;
    root.appendChild(hint);
  }

  private renderCombatUnitsPanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const units = st.selectedUnits;
    const first = units[0]!;
    const sameType = units.every((u) => u.type === first.type);
    root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'cmd-header';

    const title = document.createElement('span');
    title.className = 'cmd-title';
    if (sameType) {
      const label = t(`unit_${first.type}` as TranslationKey, this.locale);
      title.textContent = units.length === 1 ? label : `${units.length} × ${label}`;
    } else {
      title.textContent = t('unitsCount', this.locale, { count: units.length });
    }
    header.appendChild(title);

    const hpSpan = document.createElement('span');
    hpSpan.className = 'cmd-hp';
    const totalHp = units.reduce((s, u) => s + Math.ceil(u.hp), 0);
    const totalMax = units.reduce((s, u) => s + u.maxHp, 0);
    hpSpan.textContent = `HP ${totalHp}/${totalMax}`;
    this.hpEl = hpSpan;
    header.appendChild(hpSpan);

    root.appendChild(header);

    const barWrap = document.createElement('div');
    barWrap.className = 'cmd-progress-track';
    const barFill = document.createElement('div');
    barFill.className = 'cmd-progress-fill cmd-progress-hp';
    barFill.style.width = `${totalMax > 0 ? Math.max(0, Math.min(100, (totalHp / totalMax) * 100)) : 0}%`;
    this.progressFillEl = barFill;
    barWrap.appendChild(barFill);
    root.appendChild(barWrap);

    if (sameType) {
      const statsEl = document.createElement('div');
      statsEl.className = 'cmd-subtext';
      statsEl.textContent = t('panelStatsLine', this.locale, {
        attack: first.attack,
        range: first.range,
      });
      root.appendChild(statsEl);
    }

    if (st.attackMoveMode) {
      const bannerRow = document.createElement('div');
      bannerRow.className = 'cmd-attack-banner';
      const txt = document.createElement('span');
      txt.textContent = t('panelAttackMoveHint', this.locale);
      bannerRow.appendChild(txt);

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'cmd-mini-btn';
      cancelBtn.textContent = 'Esc';
      cancelBtn.addEventListener('click', () => this.callbacks.onCancelAttackMove());
      bannerRow.appendChild(cancelBtn);
      root.appendChild(bannerRow);
    }
  }

  private renderEnemyUnitPanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const enemy = st.inspectedEnemyUnit!;
    root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'cmd-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'cmd-title-row';

    const title = document.createElement('span');
    title.className = 'cmd-title';
    title.textContent = t(`unit_${enemy.type}` as TranslationKey, this.locale);
    titleWrap.appendChild(title);

    const badge = document.createElement('span');
    badge.className = 'cmd-enemy-badge';
    badge.textContent = t('panelEnemyTag', this.locale);
    titleWrap.appendChild(badge);
    header.appendChild(titleWrap);

    const hpSpan = document.createElement('span');
    hpSpan.className = 'cmd-hp cmd-hp-enemy';
    hpSpan.textContent = `HP ${Math.ceil(enemy.hp)}/${enemy.maxHp}`;
    this.hpEl = hpSpan;
    header.appendChild(hpSpan);

    root.appendChild(header);

    const barWrap = document.createElement('div');
    barWrap.className = 'cmd-progress-track';
    const barFill = document.createElement('div');
    barFill.className = 'cmd-progress-fill cmd-progress-hp-enemy';
    barFill.style.width = `${Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100))}%`;
    this.progressFillEl = barFill;
    barWrap.appendChild(barFill);
    root.appendChild(barWrap);

    const statsEl = document.createElement('div');
    statsEl.className = 'cmd-subtext';
    statsEl.textContent = t('panelStatsLine', this.locale, {
      attack: enemy.attack,
      range: enemy.range,
    });
    root.appendChild(statsEl);
  }

  private renderVillagerBuildMenu(root: HTMLElement, st: CommandPanelSyncState): void {
    root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'cmd-header';

    const title = document.createElement('span');
    title.className = 'cmd-title';
    title.textContent = t('panelBuildTitle', this.locale);
    header.appendChild(title);

    if (st.placementBuildingType) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'cmd-mini-btn';
      cancelBtn.textContent = 'Esc';
      cancelBtn.addEventListener('click', () => this.callbacks.onCancelPlacement());
      header.appendChild(cancelBtn);
    } else if (st.attackMoveMode) {
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'cmd-mini-btn';
      cancelBtn.textContent = 'Esc';
      cancelBtn.addEventListener('click', () => this.callbacks.onCancelAttackMove());
      header.appendChild(cancelBtn);
    }

    root.appendChild(header);

    if (st.placementBuildingType) {
      const hint = document.createElement('div');
      hint.className = 'cmd-placing-banner';
      const bName = t(`building_${st.placementBuildingType}` as TranslationKey, this.locale);
      hint.textContent = t('panelPlacingHint', this.locale, { building: bName });
      root.appendChild(hint);
    } else if (st.attackMoveMode) {
      const hint = document.createElement('div');
      hint.className = 'cmd-attack-banner';
      hint.textContent = t('panelAttackMoveHint', this.locale);
      root.appendChild(hint);
    }

    const grid = document.createElement('div');
    grid.className = 'cmd-grid';

    for (const type of BUILD_MENU_ORDER) {
      const stats = BUILDING_STATS[type];
      const lockedByAge = st.playerAge < stats.requiredAge;
      const affordable = canAfford(st.resources, stats.cost);
      const isActive = st.placementBuildingType === type;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-card';
      btn.dataset.building = type;
      if (lockedByAge) btn.dataset.locked = 'true';
      if (!affordable && !lockedByAge) btn.dataset.unaffordable = 'true';
      if (isActive) btn.dataset.active = 'true';

      const topRow = document.createElement('div');
      topRow.className = 'cmd-card-top';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'cmd-card-name';
      nameSpan.textContent = t(`building_${type}` as TranslationKey, this.locale);
      topRow.appendChild(nameSpan);

      if (lockedByAge) {
        const badge = document.createElement('span');
        badge.className = 'cmd-badge cmd-badge-lock';
        badge.textContent = t('panelAge2Locked', this.locale);
        topRow.appendChild(badge);
      } else if (stats.hotkey) {
        const keyBadge = document.createElement('span');
        keyBadge.className = 'cmd-badge';
        keyBadge.textContent = stats.hotkey;
        topRow.appendChild(keyBadge);
      }

      const costDiv = document.createElement('div');
      costDiv.className = 'cmd-card-cost';
      costDiv.textContent = formatCostText(stats.cost, this.locale);

      btn.appendChild(topRow);
      btn.appendChild(costDiv);

      if (stats.populationBonus > 0) {
        const meta = document.createElement('div');
        meta.className = 'cmd-card-meta';
        meta.textContent = `+${stats.populationBonus} ${t('populationLabel', this.locale)}`;
        btn.appendChild(meta);
      }

      btn.addEventListener('click', () => {
        this.callbacks.onStartBuild(type);
      });
      grid.appendChild(btn);
    }

    root.appendChild(grid);
  }

  private renderBuildingPanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const building = st.selectedBuilding!;
    const stats = BUILDING_STATS[building.type];
    const isEnemy = building.playerId !== 0;
    root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'cmd-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'cmd-title-row';

    const title = document.createElement('span');
    title.className = 'cmd-title';
    title.textContent = t(`building_${building.type}` as TranslationKey, this.locale);
    titleWrap.appendChild(title);

    if (isEnemy) {
      const badge = document.createElement('span');
      badge.className = 'cmd-enemy-badge';
      badge.textContent = t('panelEnemyTag', this.locale);
      titleWrap.appendChild(badge);
    }
    header.appendChild(titleWrap);

    const hpSpan = document.createElement('span');
    hpSpan.className = isEnemy ? 'cmd-hp cmd-hp-enemy' : 'cmd-hp';
    hpSpan.textContent = `HP ${Math.ceil(building.hp)}/${building.maxHp}`;
    this.hpEl = hpSpan;
    header.appendChild(hpSpan);

    root.appendChild(header);

    // Strictly read-only inspection for enemy buildings
    if (isEnemy) {
      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = 'cmd-progress-fill cmd-progress-hp-enemy';
      barFill.style.width = `${Math.max(0, Math.min(100, (building.hp / building.maxHp) * 100))}%`;
      this.progressFillEl = barFill;
      barWrap.appendChild(barFill);
      root.appendChild(barWrap);

      if (!building.isComplete) {
        const pct = Math.floor(building.buildProgress * 100);
        const status = document.createElement('div');
        status.className = 'cmd-subtext';
        status.textContent = t('panelUnderConstruction', this.locale, { pct });
        this.buildStatusEl = status;
        root.appendChild(status);
      } else if (building.type === 'tower') {
        const towerStats = document.createElement('div');
        towerStats.className = 'cmd-subtext';
        towerStats.textContent = t('panelStatsLine', this.locale, {
          attack: TOWER_COMBAT_STATS.attack,
          range: TOWER_COMBAT_STATS.range,
        });
        root.appendChild(towerStats);
      }
      return;
    }

    // Unfinished foundation view
    if (!building.isComplete) {
      const pct = Math.floor(building.buildProgress * 100);
      const status = document.createElement('div');
      status.className = 'cmd-subtext';
      status.textContent = t('panelUnderConstruction', this.locale, { pct });
      this.buildStatusEl = status;
      root.appendChild(status);

      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = 'cmd-progress-fill cmd-progress-build';
      barFill.style.width = `${Math.max(2, pct)}%`;
      this.progressFillEl = barFill;
      barWrap.appendChild(barFill);
      root.appendChild(barWrap);

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'cmd-danger-btn';
      cancelBtn.id = 'cancel-construction-btn';
      cancelBtn.textContent = `${t('panelCancelBuild', this.locale)} (Del)`;
      cancelBtn.addEventListener('click', () => {
        this.callbacks.onCancelConstruction(building.id);
      });
      root.appendChild(cancelBtn);
      return;
    }

    // Completed Farm info
    if (building.type === 'farm') {
      const foodInfo = document.createElement('div');
      foodInfo.className = 'cmd-subtext';
      foodInfo.textContent = `${t('resource_food', this.locale)}: ${building.farmFoodRemaining}/${BUILDING_CONFIG.farmFoodAmount}`;
      this.farmFoodEl = foodInfo;
      root.appendChild(foodInfo);
      return;
    }

    // Completed non-production building (House, Storage, Tower)
    if (stats.trainableUnits.length === 0) {
      if (building.type === 'tower') {
        const towerStats = document.createElement('div');
        towerStats.className = 'cmd-subtext';
        towerStats.textContent = t('panelStatsLine', this.locale, {
          attack: TOWER_COMBAT_STATS.attack,
          range: TOWER_COMBAT_STATS.range,
        });
        root.appendChild(towerStats);
      } else if (stats.populationBonus > 0) {
        const popInfo = document.createElement('div');
        popInfo.className = 'cmd-subtext';
        popInfo.textContent = `+${stats.populationBonus} ${t('populationLabel', this.locale)}`;
        root.appendChild(popInfo);
      }
      return;
    }

    // Completed production building: Train buttons + Queue + Rally hint
    const trainRow = document.createElement('div');
    trainRow.className = 'cmd-train-row';

    stats.trainableUnits.forEach((unitType, idx) => {
      const uStats = UNIT_STATS[unitType];
      const affordable = canAfford(st.resources, uStats.cost);
      const queueFull = building.trainQueue.length >= BUILDING_CONFIG.maxQueueSize;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-card cmd-train-card';
      btn.dataset.trainUnit = unitType;
      if (!affordable || queueFull) {
        btn.dataset.unaffordable = 'true';
      }

      const topRow = document.createElement('div');
      topRow.className = 'cmd-card-top';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'cmd-card-name';
      nameSpan.textContent = t(`unit_${unitType}` as TranslationKey, this.locale);
      topRow.appendChild(nameSpan);

      if (idx === 0) {
        const keyBadge = document.createElement('span');
        keyBadge.className = 'cmd-badge';
        keyBadge.textContent = 'Q';
        topRow.appendChild(keyBadge);
      }

      const costDiv = document.createElement('div');
      costDiv.className = 'cmd-card-cost';
      costDiv.textContent = formatCostText(uStats.cost, this.locale);

      btn.appendChild(topRow);
      btn.appendChild(costDiv);

      btn.addEventListener('click', () => {
        this.callbacks.onTrainUnit(building.id, unitType);
      });
      trainRow.appendChild(btn);
    });

    root.appendChild(trainRow);

    if (building.trainQueue.length > 0) {
      const pct = Math.floor(building.trainProgress * 100);

      if (building.pausedByPopCap) {
        const warn = document.createElement('div');
        warn.className = 'cmd-pop-warning';
        warn.textContent = t('panelPopPaused', this.locale);
        root.appendChild(warn);
      }

      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = building.pausedByPopCap
        ? 'cmd-progress-fill cmd-progress-paused'
        : 'cmd-progress-fill cmd-progress-train';
      barFill.style.width = `${Math.max(3, pct)}%`;
      this.progressFillEl = barFill;
      barWrap.appendChild(barFill);
      root.appendChild(barWrap);

      const qLabel = document.createElement('div');
      qLabel.className = 'cmd-subtext';
      qLabel.textContent = t('panelQueueTitle', this.locale, {
        count: building.trainQueue.length,
        max: BUILDING_CONFIG.maxQueueSize,
      });
      root.appendChild(qLabel);

      const qStrip = document.createElement('div');
      qStrip.className = 'cmd-queue-strip';
      building.trainQueue.forEach((uType, idx) => {
        const slotBtn = document.createElement('button');
        slotBtn.type = 'button';
        slotBtn.className = 'cmd-queue-slot';
        slotBtn.dataset.queueIndex = String(idx);
        const unitLabel = t(`unit_${uType}` as TranslationKey, this.locale);
        slotBtn.title = `${unitLabel} (#${idx + 1})`;
        slotBtn.textContent = `${idx + 1}. ${unitLabel}`;
        slotBtn.addEventListener('click', () => {
          this.callbacks.onCancelTrain(building.id, idx);
        });
        qStrip.appendChild(slotBtn);
      });
      root.appendChild(qStrip);
    }

    const rallyHint = document.createElement('div');
    rallyHint.className = 'cmd-rally-hint';
    rallyHint.textContent = t('panelRallyHint', this.locale);
    root.appendChild(rallyHint);
  }
}

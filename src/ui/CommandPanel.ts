import type { Unit } from '../core';
import { AGE_2_CONFIG } from '../data/ages';
import { BUILDING_CONFIG, BUILD_MENU_ORDER, BUILDING_STATS, type BuildingType } from '../data/buildings';
import { TOWER_COMBAT_STATS } from '../data/combat';
import { DEFAULT_LOCALE, t, type Locale, type TranslationKey } from '../data/i18n';
import type { PlayerColorId } from '../data/match';
import {
  RESOURCE_STATS,
  RESOURCE_TYPES,
  type ResourcePool,
  type ResourceType,
} from '../data/resources';
import { UNIT_STATS, type ResourceCost, type UnitType } from '../data/units';
import type { CommandPanelSyncState } from '../render/MapScene';
import { getUnitPortraitDataUrl } from '../render/SpriteAtlasGenerator';

export interface CommandPanelCallbacks {
  readonly onStartBuild: (buildingType: BuildingType) => void;
  readonly onCancelPlacement: () => void;
  readonly onCancelAttackMove: () => void;
  readonly onTrainUnit: (buildingId: number, unitType: UnitType) => void;
  readonly onCancelTrain: (buildingId: number, queueIndex: number) => void;
  readonly onCancelConstruction: (buildingId: number) => void;
  readonly onAdvanceAge: (buildingId: number) => void;
  readonly onCancelAdvanceAge: (buildingId: number) => void;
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

  // Live-patched element refs so ticking HP/progress/cargo never destroys clickable buttons
  private hpEl: HTMLElement | null = null;
  private buildStatusEl: HTMLElement | null = null;
  private ageStatusEl: HTMLElement | null = null;
  private progressFillEl: HTMLElement | null = null;
  private farmFoodEl: HTMLElement | null = null;
  private resRemainingEl: HTMLElement | null = null;
  private resBadgeEl: HTMLElement | null = null;
  private unitPortraitImg: HTMLImageElement | null = null;
  private unitNameEl: HTMLElement | null = null;
  private unitCarryRowEl: HTMLElement | null = null;
  private unitCarryDotEl: HTMLElement | null = null;
  private unitCarryTextEl: HTMLElement | null = null;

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
      const singleFlag = st.selectedUnits.length === 1 ? '1' : `m${st.selectedUnits.length}`;
      const allVillagers = st.selectedUnits.every((u) => u.type === 'villager') ? 1 : 0;
      return `villager|${this.locale}|${singleFlag}|${allVillagers}|${st.playerColorId}|${st.playerAge}|${st.placementBuildingType ?? ''}|${st.attackMoveMode ? 1 : 0}|${affordBits}`;
    }

    if (st.selectedUnits.length > 0) {
      const firstType = st.selectedUnits[0]!.type;
      const sameType = st.selectedUnits.every((u) => u.type === firstType);
      return `combat|${this.locale}|${st.playerColorId}|${st.playerAge}|${st.selectedUnits.length}|${firstType}|${sameType ? 1 : 0}|${st.attackMoveMode ? 1 : 0}`;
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
      const ageAfford = b.playerId === 0 && canAfford(st.resources, AGE_2_CONFIG.cost) ? 1 : 0;
      return `building|${this.locale}|${b.id}|${b.playerId}|${b.type}|${b.isComplete ? 1 : 0}|${b.trainQueue.join(',')}|${b.pausedByPopCap ? 1 : 0}|${b.ageResearchActive ? 1 : 0}|${st.playerAge}|${st.isAdvancingAge ? 1 : 0}|${ageAfford}|${trainAffordBits}`;
    }

    const enemy = st.inspectedEnemyUnit;
    if (enemy) {
      return `enemyUnit|${this.locale}|${enemy.id}|${enemy.type}|${st.inspectedUnitColorId}`;
    }

    const animal = st.inspectedWildlife;
    if (animal) {
      return `wildlife|${this.locale}|${animal.id}|${animal.kind}`;
    }

    const r = st.selectedResource;
    if (r) {
      return `resource|${this.locale}|${r.id}|${r.sourceKind}`;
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
      this.ageStatusEl = null;
      this.progressFillEl = null;
      this.farmFoodEl = null;
      this.resRemainingEl = null;
      this.resBadgeEl = null;
      this.unitPortraitImg = null;
      this.unitNameEl = null;
      this.unitCarryRowEl = null;
      this.unitCarryDotEl = null;
      this.unitCarryTextEl = null;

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

      if (st.inspectedWildlife) {
        root.style.display = 'flex';
        this.renderWildlifePanel(root, st);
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
    if (st.selectedUnits.length > 0) {
      this.patchUnitInfoCard(st.selectedUnits, st.playerColorId);
      return;
    }

    const enemy = st.inspectedEnemyUnit;
    if (enemy) {
      this.patchUnitInfoCard([enemy], st.inspectedUnitColorId);
      return;
    }

    const animal = st.inspectedWildlife;
    if (animal) {
      if (this.hpEl) {
        this.hpEl.textContent = `HP ${Math.ceil(animal.hp)}/${animal.maxHp}`;
      }
      if (this.progressFillEl) {
        const pct = Math.max(0, Math.min(100, (animal.hp / animal.maxHp) * 100));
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

    if (building.ageResearchActive) {
      const pct = Math.floor(building.ageResearchProgress * 100);
      if (this.ageStatusEl) {
        this.ageStatusEl.textContent = t('panelAdvancingAge', this.locale, { pct });
      }
      if (this.progressFillEl) {
        this.progressFillEl.style.width = `${Math.max(3, pct)}%`;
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
    title.textContent = t(`source_${node.sourceKind}` as TranslationKey, this.locale);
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

  private renderWildlifePanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const animal = st.inspectedWildlife!;
    root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'cmd-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'cmd-title-row';

    const title = document.createElement('span');
    title.className = 'cmd-title';
    title.textContent = t(`wildlife_${animal.kind}` as TranslationKey, this.locale);
    titleWrap.appendChild(title);

    const badge = document.createElement('span');
    badge.className = animal.aggressive ? 'cmd-predator-badge' : 'cmd-wildlife-badge';
    badge.textContent = t(
      animal.aggressive ? 'wildlifePredatorTag' : 'wildlifeNeutralTag',
      this.locale
    );
    titleWrap.appendChild(badge);
    header.appendChild(titleWrap);

    const hpSpan = document.createElement('span');
    hpSpan.className = animal.aggressive ? 'cmd-hp cmd-hp-enemy' : 'cmd-hp';
    hpSpan.textContent = `HP ${Math.ceil(animal.hp)}/${animal.maxHp}`;
    this.hpEl = hpSpan;
    header.appendChild(hpSpan);

    root.appendChild(header);

    const barWrap = document.createElement('div');
    barWrap.className = 'cmd-progress-track';
    const barFill = document.createElement('div');
    barFill.className = animal.aggressive
      ? 'cmd-progress-fill cmd-progress-hp-enemy'
      : 'cmd-progress-fill cmd-progress-hp';
    barFill.style.width = `${Math.max(0, Math.min(100, (animal.hp / animal.maxHp) * 100))}%`;
    this.progressFillEl = barFill;
    barWrap.appendChild(barFill);
    root.appendChild(barWrap);

    if (animal.aggressive) {
      const statsEl = document.createElement('div');
      statsEl.className = 'cmd-subtext';
      statsEl.textContent = t('panelStatsLine', this.locale, {
        attack: animal.attack,
        range: animal.range,
      });
      root.appendChild(statsEl);
    }

    const hint = document.createElement('div');
    hint.className = 'cmd-rally-hint';
    hint.textContent = t(
      animal.aggressive ? 'panelWildlifePredatorHint' : 'panelWildlifeHuntHint',
      this.locale,
      { food: animal.foodYield }
    );
    root.appendChild(hint);
  }

  private getUnitDisplayTitle(units: readonly Unit[]): string {
    const first = units[0]!;
    if (units.length === 1) {
      if (first.type === 'villager') {
        return t(`role_${first.villagerRole}` as TranslationKey, this.locale);
      }
      return t(`unit_${first.type}` as TranslationKey, this.locale);
    }
    const sameType = units.every((u) => u.type === first.type);
    if (sameType) {
      const label = t(`unit_${first.type}` as TranslationKey, this.locale);
      return `${units.length} × ${label}`;
    }
    return t('unitsCount', this.locale, { count: units.length });
  }

  private renderUnitInfoCard(
    root: HTMLElement,
    units: readonly Unit[],
    colorId: PlayerColorId,
    badgeKind: 'none' | 'ally' | 'enemy' = 'none'
  ): void {
    const lead = units.find((u) => u.type === 'villager') ?? units[0]!;
    const isEnemy = badgeKind === 'enemy';
    const hasVillager = units.some((u) => u.type === 'villager');

    const card = document.createElement('div');
    card.className = isEnemy ? 'unit-info-card unit-info-card-enemy' : 'unit-info-card';

    // Left: framed portrait + HP bar + HP text underneath (classic AoE layout)
    const portraitCol = document.createElement('div');
    portraitCol.className = 'unit-portrait-col';

    const img = document.createElement('img');
    img.className = 'unit-portrait-img';
    img.alt = this.getUnitDisplayTitle(units);
    img.src = getUnitPortraitDataUrl(lead.type, colorId, lead.villagerRole);
    this.unitPortraitImg = img;
    portraitCol.appendChild(img);

    const hpTrack = document.createElement('div');
    hpTrack.className = 'unit-portrait-hp-track';
    const hpFill = document.createElement('div');
    hpFill.className = isEnemy
      ? 'cmd-progress-fill cmd-progress-hp-enemy'
      : 'cmd-progress-fill cmd-progress-hp';
    this.progressFillEl = hpFill;
    hpTrack.appendChild(hpFill);
    portraitCol.appendChild(hpTrack);

    const hpText = document.createElement('span');
    hpText.className = isEnemy
      ? 'unit-portrait-hp-text unit-portrait-hp-text-enemy'
      : 'unit-portrait-hp-text';
    this.hpEl = hpText;
    portraitCol.appendChild(hpText);

    card.appendChild(portraitCol);

    // Right: Name/Role + ATK / ARM / RNG + Carried Resource (for villagers)
    const body = document.createElement('div');
    body.className = 'unit-info-body';

    const nameRow = document.createElement('div');
    nameRow.className = 'unit-info-name-row';
    const nameEl = document.createElement('span');
    nameEl.className = 'unit-info-name';
    this.unitNameEl = nameEl;
    nameRow.appendChild(nameEl);

    if (badgeKind !== 'none') {
      const badge = document.createElement('span');
      badge.className = badgeKind === 'ally' ? 'cmd-ally-badge' : 'cmd-enemy-badge';
      badge.textContent = t(badgeKind === 'ally' ? 'panelAllyTag' : 'panelEnemyTag', this.locale);
      nameRow.appendChild(badge);
    }
    body.appendChild(nameRow);

    const sameType = units.every((u) => u.type === lead.type);
    if (sameType || units.length === 1) {
      const statsRow = document.createElement('div');
      statsRow.className = 'unit-stats-row';

      const atkPill = document.createElement('span');
      atkPill.className = 'unit-stat-pill';
      atkPill.title = t('statAttack', this.locale);
      atkPill.textContent = `⚔ ${lead.attack}`;
      statsRow.appendChild(atkPill);

      const armPill = document.createElement('span');
      armPill.className = 'unit-stat-pill';
      armPill.title = t('statArmor', this.locale);
      armPill.textContent = `🛡 ${lead.armor}`;
      statsRow.appendChild(armPill);

      if (lead.type !== 'villager') {
        const rngPill = document.createElement('span');
        rngPill.className = 'unit-stat-pill';
        rngPill.title = t('statRange', this.locale);
        rngPill.textContent = `🎯 ${lead.range}`;
        statsRow.appendChild(rngPill);
      }

      body.appendChild(statsRow);
    }

    if (hasVillager) {
      const carryRow = document.createElement('div');
      carryRow.className = 'unit-carry-row';
      carryRow.id = 'cmd-unit-carry';
      const dot = document.createElement('span');
      dot.className = 'res-dot';
      const text = document.createElement('span');
      carryRow.append(dot, text);
      this.unitCarryRowEl = carryRow;
      this.unitCarryDotEl = dot;
      this.unitCarryTextEl = text;
      body.appendChild(carryRow);
    }

    card.appendChild(body);
    root.appendChild(card);

    this.patchUnitInfoCard(units, colorId);
  }

  private patchUnitInfoCard(units: readonly Unit[], colorId: PlayerColorId): void {
    const lead = units.find((u) => u.type === 'villager') ?? units[0]!;
    const totalHp = units.reduce((s, u) => s + Math.ceil(u.hp), 0);
    const totalMax = units.reduce((s, u) => s + u.maxHp, 0);

    if (this.unitPortraitImg) {
      const nextSrc = getUnitPortraitDataUrl(lead.type, colorId, lead.villagerRole);
      if (this.unitPortraitImg.src !== nextSrc) {
        this.unitPortraitImg.src = nextSrc;
      }
    }
    if (this.unitNameEl) {
      this.unitNameEl.textContent = this.getUnitDisplayTitle(units);
    }
    if (this.hpEl) {
      this.hpEl.textContent = `${totalHp}/${totalMax}`;
    }
    if (this.progressFillEl && totalMax > 0) {
      const pct = Math.max(0, Math.min(100, (totalHp / totalMax) * 100));
      this.progressFillEl.style.width = `${pct}%`;
    }

    if (this.unitCarryRowEl && this.unitCarryDotEl && this.unitCarryTextEl) {
      if (units.length === 1 && lead.type === 'villager') {
        if (lead.carryType !== null && lead.carryAmount > 0) {
          const cap = RESOURCE_STATS[lead.carryType].carryCapacity;
          const resLabel = t(`resource_${lead.carryType}` as TranslationKey, this.locale);
          this.unitCarryRowEl.dataset.empty = 'false';
          this.unitCarryDotEl.className = `res-dot res-dot-${lead.carryType}`;
          this.unitCarryDotEl.style.display = 'inline-block';
          this.unitCarryTextEl.textContent = t('statCarryItem', this.locale, {
            type: resLabel,
            amount: lead.carryAmount,
            cap,
          });
        } else {
          this.unitCarryRowEl.dataset.empty = 'true';
          this.unitCarryDotEl.style.display = 'none';
          this.unitCarryTextEl.textContent = t('statCarryEmpty', this.locale);
        }
      } else {
        const villagers = units.filter((u) => u.type === 'villager');
        const totalCarry = villagers.reduce((sum, u) => sum + u.carryAmount, 0);
        if (totalCarry > 0) {
          const firstCarrier = villagers.find((u) => u.carryType !== null && u.carryAmount > 0);
          this.unitCarryRowEl.dataset.empty = 'false';
          if (firstCarrier?.carryType) {
            this.unitCarryDotEl.className = `res-dot res-dot-${firstCarrier.carryType}`;
            this.unitCarryDotEl.style.display = 'inline-block';
          } else {
            this.unitCarryDotEl.style.display = 'none';
          }
          this.unitCarryTextEl.textContent = t('statCarryTotal', this.locale, {
            amount: totalCarry,
          });
        } else {
          this.unitCarryRowEl.dataset.empty = 'true';
          this.unitCarryDotEl.style.display = 'none';
          this.unitCarryTextEl.textContent = t('statCarryEmpty', this.locale);
        }
      }
    }
  }

  private renderCombatUnitsPanel(root: HTMLElement, st: CommandPanelSyncState): void {
    root.replaceChildren();
    this.renderUnitInfoCard(root, st.selectedUnits, st.playerColorId, 'none');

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
    const other = st.inspectedEnemyUnit!;
    root.replaceChildren();
    this.renderUnitInfoCard(
      root,
      [other],
      st.inspectedUnitColorId,
      st.inspectedUnitIsAlly ? 'ally' : 'enemy'
    );
  }

  private renderVillagerBuildMenu(root: HTMLElement, st: CommandPanelSyncState): void {
    root.replaceChildren();

    // Classic AoE-style unit info header (portrait, HP bar, role, ATK, ARM, live cargo)
    this.renderUnitInfoCard(root, st.selectedUnits, st.playerColorId, 'none');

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
    const isOtherPlayer = building.playerId !== 0;
    const isAlly = isOtherPlayer && st.selectedBuildingIsAlly;
    root.replaceChildren();

    const header = document.createElement('div');
    header.className = 'cmd-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'cmd-title-row';

    const title = document.createElement('span');
    title.className = 'cmd-title';
    title.textContent = t(`building_${building.type}` as TranslationKey, this.locale);
    titleWrap.appendChild(title);

    if (isOtherPlayer) {
      const badge = document.createElement('span');
      badge.className = isAlly ? 'cmd-ally-badge' : 'cmd-enemy-badge';
      badge.textContent = t(isAlly ? 'panelAllyTag' : 'panelEnemyTag', this.locale);
      titleWrap.appendChild(badge);
    }
    header.appendChild(titleWrap);

    const hpSpan = document.createElement('span');
    hpSpan.className = isOtherPlayer && !isAlly ? 'cmd-hp cmd-hp-enemy' : 'cmd-hp';
    hpSpan.textContent = `HP ${Math.ceil(building.hp)}/${building.maxHp}`;
    this.hpEl = hpSpan;
    header.appendChild(hpSpan);

    root.appendChild(header);

    // Strictly read-only inspection for non-owned buildings (allies & enemies)
    if (isOtherPlayer) {
      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = isAlly
        ? 'cmd-progress-fill cmd-progress-hp'
        : 'cmd-progress-fill cmd-progress-hp-enemy';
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

    // Completed production building: Train buttons + Age 2 upgrade (Town Center) + Queue + Rally hint
    if (building.type === 'town_center' && building.ageResearchActive) {
      const pct = Math.floor(building.ageResearchProgress * 100);
      const status = document.createElement('div');
      status.className = 'cmd-subtext cmd-age-status';
      status.id = 'age-research-status';
      status.textContent = t('panelAdvancingAge', this.locale, { pct });
      this.ageStatusEl = status;
      root.appendChild(status);

      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = 'cmd-progress-fill cmd-progress-age';
      barFill.style.width = `${Math.max(3, pct)}%`;
      this.progressFillEl = barFill;
      barWrap.appendChild(barFill);
      root.appendChild(barWrap);

      const cancelAgeBtn = document.createElement('button');
      cancelAgeBtn.type = 'button';
      cancelAgeBtn.className = 'cmd-danger-btn';
      cancelAgeBtn.id = 'cancel-age-btn';
      cancelAgeBtn.textContent = t('panelCancelAge', this.locale);
      cancelAgeBtn.addEventListener('click', () => {
        this.callbacks.onCancelAdvanceAge(building.id);
      });
      root.appendChild(cancelAgeBtn);
      return;
    }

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

    if (building.type === 'town_center' && st.playerAge === 1 && !st.isAdvancingAge) {
      const blockedByQueue = building.trainQueue.length > 0;
      const affordable = canAfford(st.resources, AGE_2_CONFIG.cost);
      const ageBtn = document.createElement('button');
      ageBtn.type = 'button';
      ageBtn.id = 'advance-age-btn';
      ageBtn.className = 'cmd-card cmd-train-card cmd-age-card';
      if (blockedByQueue) {
        ageBtn.dataset.locked = 'true';
        ageBtn.title = t('panelAgeQueueBlocked', this.locale);
      } else if (!affordable) {
        ageBtn.dataset.unaffordable = 'true';
      }

      const topRow = document.createElement('div');
      topRow.className = 'cmd-card-top';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'cmd-card-name';
      nameSpan.textContent = t('panelAdvanceAgeBtn', this.locale);
      topRow.appendChild(nameSpan);

      const badge = document.createElement('span');
      badge.className = 'cmd-badge';
      badge.textContent = `${AGE_2_CONFIG.researchTimeSec}s`;
      topRow.appendChild(badge);

      const costDiv = document.createElement('div');
      costDiv.className = 'cmd-card-cost';
      costDiv.textContent = formatCostText(AGE_2_CONFIG.cost, this.locale);

      const metaDiv = document.createElement('div');
      metaDiv.className = 'cmd-card-meta';
      metaDiv.textContent = blockedByQueue
        ? t('panelAgeQueueBlocked', this.locale)
        : t('panelAdvanceAgeBonus', this.locale);

      ageBtn.appendChild(topRow);
      ageBtn.appendChild(costDiv);
      ageBtn.appendChild(metaDiv);
      ageBtn.addEventListener('click', () => {
        this.callbacks.onAdvanceAge(building.id);
      });
      trainRow.appendChild(ageBtn);
    }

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

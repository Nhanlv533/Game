import type { Building, Unit } from '../core';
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
import {
  getBuildingPortraitDataUrl,
  getResourcePortraitDataUrl,
  getUnitPortraitDataUrl,
  getWildlifePortraitDataUrl,
} from '../render/SpriteAtlasGenerator';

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

interface PortraitCardOptions {
  readonly imgSrc: string;
  readonly imgAlt: string;
  readonly title: string;
  readonly barClass: string;
  readonly barPct: number;
  readonly valueText: string;
  readonly valueDanger?: boolean;
  readonly valueId?: string;
  readonly dangerBorder?: boolean;
  readonly badgeText?: string;
  readonly badgeClass?: string;
}

interface PortraitCardRefs {
  readonly box: HTMLElement;
  readonly body: HTMLElement;
  readonly img: HTMLImageElement;
  readonly nameEl: HTMLElement;
  readonly barFillEl: HTMLElement;
  readonly valueEl: HTMLElement;
}

export class CommandPanel {
  private readonly rootEl: HTMLElement | null;
  private readonly callbacks: CommandPanelCallbacks;
  private locale: Locale = DEFAULT_LOCALE;
  private state: CommandPanelSyncState | null = null;
  private lastStructureKey = '';

  // Live-patched element refs so ticking HP/progress/cargo never destroys clickable buttons
  private hpEl: HTMLElement | null = null;
  private hpFillEl: HTMLElement | null = null;
  private actionProgressFillEl: HTMLElement | null = null;
  private buildStatusEl: HTMLElement | null = null;
  private ageStatusEl: HTMLElement | null = null;
  private farmFoodEl: HTMLElement | null = null;
  private resRemainingEl: HTMLElement | null = null;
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
      return `building|${this.locale}|${b.id}|${b.playerId}|${st.selectedBuildingColorId}|${b.type}|${b.isComplete ? 1 : 0}|${b.trainQueue.join(',')}|${b.pausedByPopCap ? 1 : 0}|${b.ageResearchActive ? 1 : 0}|${st.playerAge}|${st.isAdvancingAge ? 1 : 0}|${ageAfford}|${trainAffordBits}`;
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
      this.hpFillEl = null;
      this.actionProgressFillEl = null;
      this.buildStatusEl = null;
      this.ageStatusEl = null;
      this.farmFoodEl = null;
      this.resRemainingEl = null;
      this.unitPortraitImg = null;
      this.unitNameEl = null;
      this.unitCarryRowEl = null;
      this.unitCarryDotEl = null;
      this.unitCarryTextEl = null;

      const hasVillager = st.selectedUnits.some((u) => u.type === 'villager');
      if (hasVillager) {
        root.style.display = 'flex';
        this.renderVillagerPanels(root, st);
        return;
      }

      if (st.selectedUnits.length > 0) {
        root.style.display = 'flex';
        this.renderCombatUnitsPanel(root, st);
        return;
      }

      if (st.selectedBuilding) {
        root.style.display = 'flex';
        this.renderBuildingPanels(root, st);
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

    // Fast in-place patch for ticking HP/progress/farm/resource/cargo values without recreating buttons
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
        this.hpEl.textContent = `${Math.ceil(animal.hp)}/${animal.maxHp}`;
      }
      if (this.hpFillEl) {
        const pct = Math.max(0, Math.min(100, (animal.hp / animal.maxHp) * 100));
        this.hpFillEl.style.width = `${pct}%`;
      }
      return;
    }

    const node = st.selectedResource;
    if (node) {
      if (this.hpEl) {
        this.hpEl.textContent = `${node.remaining}/${node.initialAmount}`;
      }
      if (this.resRemainingEl) {
        this.resRemainingEl.textContent = t('panelResourceRemaining', this.locale, {
          remaining: node.remaining,
          total: node.initialAmount,
        });
      }
      if (this.hpFillEl) {
        const pct = Math.max(0, Math.min(100, (node.remaining / node.initialAmount) * 100));
        this.hpFillEl.style.width = `${pct}%`;
      }
      return;
    }

    const building = st.selectedBuilding;
    if (!building) return;

    if (this.hpEl) {
      this.hpEl.textContent = `${Math.ceil(building.hp)}/${building.maxHp}`;
    }
    if (this.hpFillEl) {
      const hpPct = Math.max(0, Math.min(100, (building.hp / building.maxHp) * 100));
      this.hpFillEl.style.width = `${hpPct}%`;
    }

    if (!building.isComplete) {
      const pct = Math.floor(building.buildProgress * 100);
      if (this.buildStatusEl) {
        this.buildStatusEl.textContent = t('panelUnderConstruction', this.locale, { pct });
      }
      if (this.actionProgressFillEl) {
        this.actionProgressFillEl.style.width = `${Math.max(2, pct)}%`;
      }
      return;
    }

    if (building.playerId !== 0) {
      return;
    }

    if (building.ageResearchActive) {
      const pct = Math.floor(building.ageResearchProgress * 100);
      if (this.ageStatusEl) {
        this.ageStatusEl.textContent = t('panelAdvancingAge', this.locale, { pct });
      }
      if (this.actionProgressFillEl) {
        this.actionProgressFillEl.style.width = `${Math.max(3, pct)}%`;
      }
      return;
    }

    if (building.type === 'farm' && this.farmFoodEl) {
      this.farmFoodEl.textContent = `${t('resource_food', this.locale)}: ${building.farmFoodRemaining}/${BUILDING_CONFIG.farmFoodAmount}`;
      return;
    }

    if (building.trainQueue.length > 0 && this.actionProgressFillEl) {
      const pct = Math.floor(building.trainProgress * 100);
      this.actionProgressFillEl.style.width = `${Math.max(3, pct)}%`;
    }
  }

  private createPortraitInfoBox(opts: PortraitCardOptions): PortraitCardRefs {
    const box = document.createElement('div');
    box.className = opts.dangerBorder
      ? 'cmd-box cmd-info-box cmd-info-box-enemy'
      : 'cmd-box cmd-info-box';

    const card = document.createElement('div');
    card.className = 'unit-info-card';

    // Left column: framed 48x48 sprite portrait + progress/HP bar + numbers underneath
    const portraitCol = document.createElement('div');
    portraitCol.className = 'unit-portrait-col';

    const img = document.createElement('img');
    img.className = 'unit-portrait-img';
    img.alt = opts.imgAlt;
    img.src = opts.imgSrc;
    portraitCol.appendChild(img);

    const track = document.createElement('div');
    track.className = 'unit-portrait-hp-track';
    const fill = document.createElement('div');
    fill.className = `cmd-progress-fill ${opts.barClass}`;
    fill.style.width = `${Math.max(0, Math.min(100, opts.barPct))}%`;
    track.appendChild(fill);
    portraitCol.appendChild(track);

    const valueEl = document.createElement('span');
    valueEl.className = opts.valueDanger
      ? 'unit-portrait-hp-text unit-portrait-hp-text-enemy'
      : 'unit-portrait-hp-text';
    if (opts.valueId) {
      valueEl.id = opts.valueId;
    }
    valueEl.textContent = opts.valueText;
    portraitCol.appendChild(valueEl);

    card.appendChild(portraitCol);

    // Right column: title + badge + entity details
    const body = document.createElement('div');
    body.className = 'unit-info-body';

    const nameRow = document.createElement('div');
    nameRow.className = 'unit-info-name-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'unit-info-name';
    nameEl.textContent = opts.title;
    nameRow.appendChild(nameEl);

    if (opts.badgeText && opts.badgeClass) {
      const badge = document.createElement('span');
      badge.className = opts.badgeClass;
      badge.textContent = opts.badgeText;
      nameRow.appendChild(badge);
    }

    body.appendChild(nameRow);
    card.appendChild(body);
    box.appendChild(card);

    return { box, body, img, nameEl, barFillEl: fill, valueEl };
  }

  private createActionBox(): HTMLElement {
    const box = document.createElement('div');
    box.className = 'cmd-box cmd-action-box';
    return box;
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

  private buildUnitInfoBox(
    units: readonly Unit[],
    colorId: PlayerColorId,
    badgeKind: 'none' | 'ally' | 'enemy' = 'none'
  ): HTMLElement {
    const lead = units.find((u) => u.type === 'villager') ?? units[0]!;
    const isEnemy = badgeKind === 'enemy';
    const hasVillager = units.some((u) => u.type === 'villager');
    const totalHp = units.reduce((s, u) => s + Math.ceil(u.hp), 0);
    const totalMax = units.reduce((s, u) => s + u.maxHp, 0);
    const title = this.getUnitDisplayTitle(units);

    const refs = this.createPortraitInfoBox({
      imgSrc: getUnitPortraitDataUrl(lead.type, colorId, lead.villagerRole),
      imgAlt: title,
      title,
      barClass: isEnemy ? 'cmd-progress-hp-enemy' : 'cmd-progress-hp',
      barPct: totalMax > 0 ? (totalHp / totalMax) * 100 : 100,
      valueText: `${totalHp}/${totalMax}`,
      valueDanger: isEnemy,
      dangerBorder: isEnemy,
      badgeText:
        badgeKind === 'none'
          ? undefined
          : t(badgeKind === 'ally' ? 'panelAllyTag' : 'panelEnemyTag', this.locale),
      badgeClass:
        badgeKind === 'none'
          ? undefined
          : badgeKind === 'ally'
            ? 'cmd-ally-badge'
            : 'cmd-enemy-badge',
    });

    this.unitPortraitImg = refs.img;
    this.unitNameEl = refs.nameEl;
    this.hpFillEl = refs.barFillEl;
    this.hpEl = refs.valueEl;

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

      refs.body.appendChild(statsRow);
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
      refs.body.appendChild(carryRow);
    }

    this.patchUnitInfoCard(units, colorId);
    return refs.box;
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
    if (this.hpFillEl && totalMax > 0) {
      const pct = Math.max(0, Math.min(100, (totalHp / totalMax) * 100));
      this.hpFillEl.style.width = `${pct}%`;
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

  private renderResourcePanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const node = st.selectedResource!;
    root.replaceChildren();

    const title = t(`source_${node.sourceKind}` as TranslationKey, this.locale);
    const pct = Math.max(0, Math.min(100, (node.remaining / node.initialAmount) * 100));

    const refs = this.createPortraitInfoBox({
      imgSrc: getResourcePortraitDataUrl(node.sourceKind),
      imgAlt: title,
      title,
      barClass: `cmd-progress-res-${node.type}`,
      barPct: pct,
      valueText: `${node.remaining}/${node.initialAmount}`,
      valueId: 'cmd-resource-amount',
    });

    this.hpEl = refs.valueEl;
    this.hpFillEl = refs.barFillEl;

    const statusRow = document.createElement('div');
    statusRow.className = 'unit-carry-row';
    const dot = document.createElement('span');
    dot.className = `res-dot res-dot-${node.type}`;
    const statusText = document.createElement('span');
    statusText.textContent = t('panelResourceRemaining', this.locale, {
      remaining: node.remaining,
      total: node.initialAmount,
    });
    this.resRemainingEl = statusText;
    statusRow.append(dot, statusText);
    refs.body.appendChild(statusRow);

    const hint = document.createElement('div');
    hint.className = 'cmd-rally-hint';
    hint.textContent = `(${node.tx}, ${node.ty}) • ${t('panelResourceHint', this.locale)}`;
    refs.body.appendChild(hint);

    root.appendChild(refs.box);
  }

  private renderWildlifePanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const animal = st.inspectedWildlife!;
    root.replaceChildren();

    const title = t(`wildlife_${animal.kind}` as TranslationKey, this.locale);
    const pct = Math.max(0, Math.min(100, (animal.hp / animal.maxHp) * 100));

    const refs = this.createPortraitInfoBox({
      imgSrc: getWildlifePortraitDataUrl(animal.kind),
      imgAlt: title,
      title,
      barClass: animal.aggressive ? 'cmd-progress-hp-enemy' : 'cmd-progress-hp',
      barPct: pct,
      valueText: `${Math.ceil(animal.hp)}/${animal.maxHp}`,
      valueDanger: animal.aggressive,
      dangerBorder: animal.aggressive,
      badgeText: t(
        animal.aggressive ? 'wildlifePredatorTag' : 'wildlifeNeutralTag',
        this.locale
      ),
      badgeClass: animal.aggressive ? 'cmd-predator-badge' : 'cmd-wildlife-badge',
    });

    this.hpEl = refs.valueEl;
    this.hpFillEl = refs.barFillEl;

    if (animal.aggressive) {
      const statsRow = document.createElement('div');
      statsRow.className = 'unit-stats-row';

      const atkPill = document.createElement('span');
      atkPill.className = 'unit-stat-pill';
      atkPill.title = t('statAttack', this.locale);
      atkPill.textContent = `⚔ ${animal.attack}`;
      statsRow.appendChild(atkPill);

      const rngPill = document.createElement('span');
      rngPill.className = 'unit-stat-pill';
      rngPill.title = t('statRange', this.locale);
      rngPill.textContent = `🎯 ${animal.range}`;
      statsRow.appendChild(rngPill);

      refs.body.appendChild(statsRow);
    }

    const hint = document.createElement('div');
    hint.className = 'cmd-rally-hint';
    hint.textContent = t(
      animal.aggressive ? 'panelWildlifePredatorHint' : 'panelWildlifeHuntHint',
      this.locale,
      { food: animal.foodYield }
    );
    refs.body.appendChild(hint);

    root.appendChild(refs.box);
  }

  private renderCombatUnitsPanel(root: HTMLElement, st: CommandPanelSyncState): void {
    root.replaceChildren();
    root.appendChild(this.buildUnitInfoBox(st.selectedUnits, st.playerColorId, 'none'));

    // Right action box only appears when Attack-Move mode is active
    if (st.attackMoveMode) {
      const actionBox = this.createActionBox();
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
      actionBox.appendChild(bannerRow);
      root.appendChild(actionBox);
    }
  }

  private renderEnemyUnitPanel(root: HTMLElement, st: CommandPanelSyncState): void {
    const other = st.inspectedEnemyUnit!;
    root.replaceChildren();
    root.appendChild(
      this.buildUnitInfoBox(
        [other],
        st.inspectedUnitColorId,
        st.inspectedUnitIsAlly ? 'ally' : 'enemy'
      )
    );
  }

  private renderVillagerPanels(root: HTMLElement, st: CommandPanelSyncState): void {
    root.replaceChildren();

    // Left box: Villager info (portrait, HP bar, role, ATK, ARM, live cargo)
    root.appendChild(this.buildUnitInfoBox(st.selectedUnits, st.playerColorId, 'none'));

    // Right box: Build Menu grid
    const actionBox = this.createActionBox();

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

    actionBox.appendChild(header);

    if (st.placementBuildingType) {
      const hint = document.createElement('div');
      hint.className = 'cmd-placing-banner';
      const bName = t(`building_${st.placementBuildingType}` as TranslationKey, this.locale);
      hint.textContent = t('panelPlacingHint', this.locale, { building: bName });
      actionBox.appendChild(hint);
    } else if (st.attackMoveMode) {
      const hint = document.createElement('div');
      hint.className = 'cmd-attack-banner';
      hint.textContent = t('panelAttackMoveHint', this.locale);
      actionBox.appendChild(hint);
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

    actionBox.appendChild(grid);
    root.appendChild(actionBox);
  }

  private buildBuildingInfoBox(
    building: Building,
    colorId: PlayerColorId,
    isOtherPlayer: boolean,
    isAlly: boolean
  ): HTMLElement {
    const stats = BUILDING_STATS[building.type];
    const isEnemy = isOtherPlayer && !isAlly;
    const title = t(`building_${building.type}` as TranslationKey, this.locale);
    const hpPct = Math.max(0, Math.min(100, (building.hp / building.maxHp) * 100));

    const refs = this.createPortraitInfoBox({
      imgSrc: getBuildingPortraitDataUrl(building.type, colorId, building.isComplete),
      imgAlt: title,
      title,
      barClass: isEnemy ? 'cmd-progress-hp-enemy' : 'cmd-progress-hp',
      barPct: hpPct,
      valueText: `${Math.ceil(building.hp)}/${building.maxHp}`,
      valueDanger: isEnemy,
      dangerBorder: isEnemy,
      badgeText: isOtherPlayer
        ? t(isAlly ? 'panelAllyTag' : 'panelEnemyTag', this.locale)
        : undefined,
      badgeClass: isOtherPlayer ? (isAlly ? 'cmd-ally-badge' : 'cmd-enemy-badge') : undefined,
    });

    this.hpEl = refs.valueEl;
    this.hpFillEl = refs.barFillEl;

    if (!building.isComplete) {
      const pct = Math.floor(building.buildProgress * 100);
      const status = document.createElement('div');
      status.className = 'cmd-subtext';
      status.textContent = t('panelUnderConstruction', this.locale, { pct });
      this.buildStatusEl = status;
      refs.body.appendChild(status);

      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = 'cmd-progress-fill cmd-progress-build';
      barFill.style.width = `${Math.max(2, pct)}%`;
      this.actionProgressFillEl = barFill;
      barWrap.appendChild(barFill);
      refs.body.appendChild(barWrap);
    } else if (building.type === 'tower') {
      const statsRow = document.createElement('div');
      statsRow.className = 'unit-stats-row';

      const atkPill = document.createElement('span');
      atkPill.className = 'unit-stat-pill';
      atkPill.title = t('statAttack', this.locale);
      atkPill.textContent = `⚔ ${TOWER_COMBAT_STATS.attack}`;
      statsRow.appendChild(atkPill);

      const rngPill = document.createElement('span');
      rngPill.className = 'unit-stat-pill';
      rngPill.title = t('statRange', this.locale);
      rngPill.textContent = `🎯 ${TOWER_COMBAT_STATS.range}`;
      statsRow.appendChild(rngPill);

      refs.body.appendChild(statsRow);
    } else if (building.type === 'farm' && !isOtherPlayer) {
      const foodRow = document.createElement('div');
      foodRow.className = 'unit-carry-row';
      const dot = document.createElement('span');
      dot.className = 'res-dot res-dot-food';
      const foodText = document.createElement('span');
      foodText.textContent = `${t('resource_food', this.locale)}: ${building.farmFoodRemaining}/${BUILDING_CONFIG.farmFoodAmount}`;
      this.farmFoodEl = foodText;
      foodRow.append(dot, foodText);
      refs.body.appendChild(foodRow);
    } else if (stats.populationBonus > 0) {
      const popRow = document.createElement('div');
      popRow.className = 'unit-carry-row';
      const dot = document.createElement('span');
      dot.className = 'res-dot res-dot-pop';
      const popText = document.createElement('span');
      popText.textContent = `+${stats.populationBonus} ${t('populationLabel', this.locale)}`;
      popRow.append(dot, popText);
      refs.body.appendChild(popRow);
    }

    return refs.box;
  }

  private renderBuildingPanels(root: HTMLElement, st: CommandPanelSyncState): void {
    const building = st.selectedBuilding!;
    const stats = BUILDING_STATS[building.type];
    const isOtherPlayer = building.playerId !== 0;
    const isAlly = isOtherPlayer && st.selectedBuildingIsAlly;
    root.replaceChildren();

    // Left box: Building Info (portrait, HP bar, status/stats)
    root.appendChild(
      this.buildBuildingInfoBox(building, st.selectedBuildingColorId, isOtherPlayer, isAlly)
    );

    // Strictly read-only for enemy & ally buildings -> no right action box
    if (isOtherPlayer) {
      return;
    }

    // Unfinished own foundation -> right box with Cancel Construction button
    if (!building.isComplete) {
      const actionBox = this.createActionBox();
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'cmd-danger-btn';
      cancelBtn.id = 'cancel-construction-btn';
      cancelBtn.textContent = `${t('panelCancelBuild', this.locale)} (Del)`;
      cancelBtn.addEventListener('click', () => {
        this.callbacks.onCancelConstruction(building.id);
      });
      actionBox.appendChild(cancelBtn);
      root.appendChild(actionBox);
      return;
    }

    // Completed non-production building (Farm, House, Storage, Tower) -> hide right action box
    if (stats.trainableUnits.length === 0) {
      return;
    }

    // Completed production building -> right action box (Age 2 progress OR Train/Age2 + Queue + Rally)
    const actionBox = this.createActionBox();

    if (building.type === 'town_center' && building.ageResearchActive) {
      const pct = Math.floor(building.ageResearchProgress * 100);
      const status = document.createElement('div');
      status.className = 'cmd-subtext cmd-age-status';
      status.id = 'age-research-status';
      status.textContent = t('panelAdvancingAge', this.locale, { pct });
      this.ageStatusEl = status;
      actionBox.appendChild(status);

      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = 'cmd-progress-fill cmd-progress-age';
      barFill.style.width = `${Math.max(3, pct)}%`;
      this.actionProgressFillEl = barFill;
      barWrap.appendChild(barFill);
      actionBox.appendChild(barWrap);

      const cancelAgeBtn = document.createElement('button');
      cancelAgeBtn.type = 'button';
      cancelAgeBtn.className = 'cmd-danger-btn';
      cancelAgeBtn.id = 'cancel-age-btn';
      cancelAgeBtn.textContent = t('panelCancelAge', this.locale);
      cancelAgeBtn.addEventListener('click', () => {
        this.callbacks.onCancelAdvanceAge(building.id);
      });
      actionBox.appendChild(cancelAgeBtn);
      root.appendChild(actionBox);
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

    actionBox.appendChild(trainRow);

    if (building.trainQueue.length > 0) {
      const pct = Math.floor(building.trainProgress * 100);

      if (building.pausedByPopCap) {
        const warn = document.createElement('div');
        warn.className = 'cmd-pop-warning';
        warn.textContent = t('panelPopPaused', this.locale);
        actionBox.appendChild(warn);
      }

      const barWrap = document.createElement('div');
      barWrap.className = 'cmd-progress-track';
      const barFill = document.createElement('div');
      barFill.className = building.pausedByPopCap
        ? 'cmd-progress-fill cmd-progress-paused'
        : 'cmd-progress-fill cmd-progress-train';
      barFill.style.width = `${Math.max(3, pct)}%`;
      this.actionProgressFillEl = barFill;
      barWrap.appendChild(barFill);
      actionBox.appendChild(barWrap);

      const qLabel = document.createElement('div');
      qLabel.className = 'cmd-subtext';
      qLabel.textContent = t('panelQueueTitle', this.locale, {
        count: building.trainQueue.length,
        max: BUILDING_CONFIG.maxQueueSize,
      });
      actionBox.appendChild(qLabel);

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
      actionBox.appendChild(qStrip);
    }

    const rallyHint = document.createElement('div');
    rallyHint.className = 'cmd-rally-hint';
    rallyHint.textContent = t('panelRallyHint', this.locale);
    actionBox.appendChild(rallyHint);

    root.appendChild(actionBox);
  }
}

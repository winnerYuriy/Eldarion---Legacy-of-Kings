import { findBuildingDefinition, type GameConfig } from '../../domain/config/gameConfig';
import {
  buildingAvailabilityErrors,
  demolishRefund,
  slotUnlockCost,
  upgradeRequirements,
} from '../../domain/construction/construction';
import { hasActiveMarket, remainingTradeLimit } from '../../domain/economy/market';
import {
  RESOURCE_TYPES,
  canAfford,
  missingResources,
  type ResourceBundle,
  type ResourceType,
} from '../../domain/economy/resources';
import { findSettlement, type GameState } from '../../domain/game/gameState';
import { assignedTo } from '../../domain/population/population';
import { housingCapacity, storageCapacity } from '../../domain/settlement/capacity';
import type { Settlement } from '../../domain/settlement/settlement';
import type { DomainErrorCode } from '../../domain/shared/errors';
import type { Id, Tier } from '../../domain/shared/schema';

/*
 * Запит GetSettlementQuery (TECHNICAL_DESIGN.md §7): готова до показу модель поселення.
 * Усі розрахунки (місткість, вартості, доступність) робить домен — UI лише відображає.
 */

export interface ResourceView {
  readonly type: ResourceType;
  readonly amount: number;
  readonly capacity: number;
}

export interface SlotBuildingView {
  readonly id: Id;
  readonly definitionId: Id;
  readonly status: 'constructing' | 'active';
  readonly turnsRemaining: number;
  readonly workers: number;
  readonly maxWorkers: number;
  readonly canAddWorker: boolean;
  readonly canRemoveWorker: boolean;
  readonly demolishable: boolean;
  readonly refund: ResourceBundle;
}

export interface SlotView {
  readonly id: Id;
  readonly index: number;
  readonly state: 'locked' | 'empty' | 'building';
  readonly unlockQueued: boolean;
  readonly building: SlotBuildingView | null;
}

export interface BuildOptionView {
  readonly definitionId: Id;
  readonly tier: Tier;
  readonly cost: ResourceBundle;
  readonly buildTime: number;
  readonly maxWorkers: number;
  /** Можна поставити в чергу просто зараз (у вільний відкритий слот). */
  readonly available: boolean;
  /** Причини, з яких будівля недоступна, крім слота. */
  readonly blockedBy: readonly DomainErrorCode[];
  readonly missing: ResourceBundle;
}

export interface QueueEntryView {
  readonly kind: 'build' | 'unlockSlot' | 'upgradeTier';
  /** ID визначення будівлі, номер слота або цільовий рівень — залежно від `kind`. */
  readonly target: string;
  readonly turnsRemaining: number;
  readonly inProgress: boolean;
}

export interface UpgradeView {
  readonly targetTier: Tier | null;
  readonly maxTierReached: boolean;
  readonly queued: boolean;
  readonly cost: ResourceBundle;
  readonly time: number;
  readonly activeBuildings: number;
  readonly minActiveBuildings: number;
  readonly missingBuildingIds: readonly Id[];
  readonly requiresStoryCondition: boolean;
  readonly affordable: boolean;
  readonly canStart: boolean;
}

export interface MarketOfferView {
  readonly resource: ResourceType;
  readonly sell: number;
  readonly buy: number;
  readonly remaining: number;
}

export interface SettlementView {
  readonly id: Id;
  readonly name: string;
  readonly tier: Tier;
  readonly turn: number;
  readonly resources: readonly ResourceView[];
  readonly population: { readonly civilians: number; readonly unemployed: number; readonly housing: number };
  readonly slots: readonly SlotView[];
  readonly buildOptions: readonly BuildOptionView[];
  readonly unlock: { readonly cost: ResourceBundle; readonly affordable: boolean };
  readonly queue: readonly QueueEntryView[];
  readonly queueLimit: number;
  readonly queueFull: boolean;
  readonly upgrade: UpgradeView;
  readonly market: { readonly active: boolean; readonly limit: number; readonly offers: readonly MarketOfferView[] };
}

function slotViews(settlement: Settlement, config: GameConfig): SlotView[] {
  return settlement.slots.map((slot) => {
    const unlockQueued = settlement.constructionQueue.some((t) => t.kind === 'unlockSlot' && t.slotId === slot.id);
    const instance = slot.buildingId === null ? undefined : settlement.buildings.find((b) => b.id === slot.buildingId);
    if (!instance) {
      return { id: slot.id, index: slot.index, state: slot.unlocked ? 'empty' : 'locked', unlockQueued, building: null };
    }
    const definition = findBuildingDefinition(config, instance.definitionId);
    const workers = assignedTo(settlement.population, instance.id);
    const maxWorkers = definition?.maxWorkers ?? 0;
    const active = instance.status === 'active';
    return {
      id: slot.id,
      index: slot.index,
      state: 'building',
      unlockQueued,
      building: {
        id: instance.id,
        definitionId: instance.definitionId,
        status: instance.status,
        turnsRemaining: instance.turnsRemaining,
        workers,
        maxWorkers,
        canAddWorker: active && workers < maxWorkers && settlement.population.unemployed > 0,
        canRemoveWorker: workers > 0,
        demolishable: active && (definition?.demolishable ?? false),
        refund: definition ? demolishRefund(definition, config) : {},
      },
    };
  });
}

function buildOptions(settlement: Settlement, config: GameConfig, queueFull: boolean): BuildOptionView[] {
  // Будівлі з нульовим часом (ратуша) існують від початку й не будуються.
  return config.buildings
    .filter((definition) => definition.buildTime > 0)
    .map((definition) => {
      const blockedBy: DomainErrorCode[] = buildingAvailabilityErrors(settlement, definition).map((e) => e.code);
      if (queueFull) blockedBy.push('QUEUE_FULL');
      const missing = missingResources(settlement.resources, definition.cost);
      if (Object.keys(missing).length > 0) blockedBy.push('INSUFFICIENT_RESOURCES');
      return {
        definitionId: definition.id,
        tier: definition.tier,
        cost: definition.cost,
        buildTime: definition.buildTime,
        maxWorkers: definition.maxWorkers,
        available: blockedBy.length === 0,
        blockedBy,
        missing,
      };
    });
}

function queueViews(settlement: Settlement): QueueEntryView[] {
  return settlement.constructionQueue.map((task, index) => {
    let target: string;
    switch (task.kind) {
      case 'build':
        target = settlement.buildings.find((b) => b.id === task.buildingId)?.definitionId ?? task.buildingId;
        break;
      case 'unlockSlot':
        target = String(settlement.slots.find((s) => s.id === task.slotId)?.index ?? task.slotId);
        break;
      case 'upgradeTier':
        target = String(task.targetTier);
        break;
    }
    return { kind: task.kind, target, turnsRemaining: task.turnsRemaining, inProgress: index === 0 };
  });
}

function upgradeView(settlement: Settlement, config: GameConfig, queueFull: boolean): UpgradeView {
  const queued = settlement.constructionQueue.some((t) => t.kind === 'upgradeTier');
  const requirements = upgradeRequirements(settlement, config);
  const maxTierReached = !requirements || settlement.tier >= config.construction.maxSettlementTier;
  if (!requirements) {
    return {
      targetTier: null, maxTierReached: true, queued, cost: {}, time: 0, activeBuildings: 0,
      minActiveBuildings: 0, missingBuildingIds: [], requiresStoryCondition: false, affordable: false, canStart: false,
    };
  }
  const affordable = canAfford(settlement.resources, requirements.cost);
  const requirementsMet =
    requirements.activeBuildings >= requirements.minActiveBuildings &&
    requirements.missingBuildingIds.length === 0 &&
    !requirements.requiresStoryCondition;
  return {
    ...requirements,
    maxTierReached,
    queued,
    affordable,
    canStart: !maxTierReached && !queued && !queueFull && affordable && requirementsMet,
  };
}

export function getSettlementView(state: GameState, settlementId: Id, config: GameConfig): SettlementView | null {
  const settlement = findSettlement(state, settlementId);
  if (!settlement) return null;

  const capacity = storageCapacity(settlement, config);
  const queueFull = settlement.constructionQueue.length >= config.construction.maxQueueLength;
  const unlockCost = slotUnlockCost(settlement, config);
  const marketActive = hasActiveMarket(settlement, config);

  return {
    id: settlement.id,
    name: settlement.name,
    tier: settlement.tier,
    turn: state.turn,
    resources: RESOURCE_TYPES.map((type) => ({ type, amount: settlement.resources[type], capacity: capacity[type] })),
    population: {
      civilians: settlement.population.civilians,
      unemployed: settlement.population.unemployed,
      housing: housingCapacity(settlement, config),
    },
    slots: slotViews(settlement, config),
    buildOptions: buildOptions(settlement, config, queueFull),
    unlock: { cost: unlockCost, affordable: canAfford(settlement.resources, unlockCost) && !queueFull },
    queue: queueViews(settlement),
    queueLimit: config.construction.maxQueueLength,
    queueFull,
    upgrade: upgradeView(settlement, config, queueFull),
    market: {
      active: marketActive,
      limit: config.market.limitPerResourcePerTurn,
      offers: RESOURCE_TYPES.flatMap((resource) => {
        const price = config.market.prices[resource];
        return price ? [{ resource, ...price, remaining: remainingTradeLimit(settlement, resource, config) }] : [];
      }),
    },
  };
}

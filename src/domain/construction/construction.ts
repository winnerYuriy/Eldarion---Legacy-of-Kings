import {
  findBuildingDefinition,
  findSettlementTier,
  type GameConfig,
} from '../config/gameConfig';
import {
  RESOURCE_TYPES,
  addResources,
  spendResources,
  type ResourceBundle,
} from '../economy/resources';
import { assignedTo, unassignWorkers } from '../population/population';
import { housingCapacity, storageCapacity } from '../settlement/capacity';
import { slotId } from '../settlement/initialSettlement';
import { placeBuildingInSlot } from '../settlement/operations';
import {
  activeBuildings,
  findBuilding,
  findSlot,
  type BuildingSlot,
  type ConstructionTask,
  type Settlement,
  type WorkshopOrder,
} from '../settlement/settlement';
import { domainError, type DomainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import { floorSafe, roundHalfUp } from '../shared/rounding';
import type { Id, Tier } from '../shared/schema';
import type { BuildingDefinition } from './buildingDefinition';

/* ------------------------------------------------------------------ */
/* Доступність                                                         */
/* ------------------------------------------------------------------ */

function queueFull(settlement: Settlement, config: GameConfig): DomainError | null {
  return settlement.constructionQueue.length >= config.construction.maxQueueLength
    ? domainError('QUEUE_FULL', { limit: config.construction.maxQueueLength })
    : null;
}

function countOfDefinition(settlement: Settlement, definitionId: Id): number {
  return settlement.buildings.filter((b) => b.definitionId === definitionId).length;
}

/**
 * Причини, з яких будівлю зараз не можна поставити в чергу (без перевірки слота й ресурсів).
 * Порожній список — будівля доступна.
 */
export function buildingAvailabilityErrors(
  settlement: Settlement,
  definition: BuildingDefinition,
): DomainError[] {
  const errors: DomainError[] = [];
  if (definition.tier > settlement.tier) {
    errors.push(domainError('TIER_TOO_LOW', { required: definition.tier, current: settlement.tier }));
  }
  if (
    definition.maxPerSettlement !== undefined &&
    countOfDefinition(settlement, definition.id) >= definition.maxPerSettlement
  ) {
    errors.push(domainError('BUILDING_LIMIT_REACHED', {
      definitionId: definition.id,
      limit: definition.maxPerSettlement,
    }));
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* Будівництво                                                         */
/* ------------------------------------------------------------------ */

/**
 * Ставить будівлю в чергу (GAME_BALANCE.md §5, §5.2): перевіряє чергу, рівень, ліміт,
 * слот і повну вартість; списує ресурси й резервує слот одразу.
 * @param buildingId ID нової споруди — генерує Application Layer.
 */
export function startConstruction(
  settlement: Settlement,
  targetSlotId: Id,
  definitionId: Id,
  buildingId: Id,
  config: GameConfig,
): Result<Settlement> {
  const full = queueFull(settlement, config);
  if (full) return fail(full);

  const definition = findBuildingDefinition(config, definitionId);
  if (!definition) return fail(domainError('BUILDING_DEFINITION_NOT_FOUND', { definitionId }));

  const [unavailable, ...moreUnavailable] = buildingAvailabilityErrors(settlement, definition);
  if (unavailable) return fail(unavailable, ...moreUnavailable);

  const placed = placeBuildingInSlot(settlement, targetSlotId, {
    id: buildingId,
    definitionId,
    slotId: targetSlotId,
    status: 'constructing',
    turnsRemaining: definition.buildTime,
  });
  if (!placed.ok) return placed;

  const paid = spendResources(settlement.resources, definition.cost);
  if (!paid.ok) return paid;

  return ok({
    ...placed.value,
    resources: paid.value,
    constructionQueue: [
      ...settlement.constructionQueue,
      { kind: 'build', buildingId, turnsRemaining: definition.buildTime },
    ],
  });
}

/* ------------------------------------------------------------------ */
/* Відкриття слотів                                                    */
/* ------------------------------------------------------------------ */

/**
 * Вартість наступного відкриття слота на поточному рівні (GAME_BALANCE.md §4.1):
 * baseCost × growthFactor^n з округленням, де n — кількість уже оплачених відкриттів.
 */
export function slotUnlockCost(settlement: Settlement, config: GameConfig): ResourceBundle {
  const { baseCost, growthFactor } = config.slotUnlock;
  const factor = growthFactor ** settlement.slotUnlocksThisTier;
  const cost: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const amount = baseCost[type];
    if (amount !== undefined) cost[type] = roundHalfUp(amount * factor);
  }
  return cost;
}

function unlockQueuedFor(settlement: Settlement, targetSlotId: Id): boolean {
  return settlement.constructionQueue.some((t) => t.kind === 'unlockSlot' && t.slotId === targetSlotId);
}

/** Ставить відкриття заблокованого слота в чергу й одразу списує вартість. */
export function unlockSlot(settlement: Settlement, targetSlotId: Id, config: GameConfig): Result<Settlement> {
  const full = queueFull(settlement, config);
  if (full) return fail(full);

  const slot = findSlot(settlement, targetSlotId);
  if (!slot) return fail(domainError('SLOT_NOT_FOUND', { slotId: targetSlotId }));
  if (slot.unlocked) return fail(domainError('SLOT_NOT_LOCKED', { slotId: targetSlotId }));
  if (unlockQueuedFor(settlement, targetSlotId)) {
    return fail(domainError('SLOT_UNLOCK_ALREADY_QUEUED', { slotId: targetSlotId }));
  }

  const paid = spendResources(settlement.resources, slotUnlockCost(settlement, config));
  if (!paid.ok) return paid;

  return ok({
    ...settlement,
    resources: paid.value,
    slotUnlocksThisTier: settlement.slotUnlocksThisTier + 1,
    constructionQueue: [
      ...settlement.constructionQueue,
      { kind: 'unlockSlot', slotId: targetSlotId, turnsRemaining: config.slotUnlock.time },
    ],
  });
}

/* ------------------------------------------------------------------ */
/* Підвищення рівня                                                    */
/* ------------------------------------------------------------------ */

export interface UpgradeRequirementStatus {
  readonly targetTier: Tier | null;
  readonly minActiveBuildings: number;
  readonly activeBuildings: number;
  readonly missingBuildingIds: readonly Id[];
  readonly requiresStoryCondition: boolean;
  readonly cost: ResourceBundle;
  readonly time: number;
}

function nextTier(settlement: Settlement): Tier | null {
  return settlement.tier < 4 ? ((settlement.tier + 1) as Tier) : null;
}

/** Вимоги переходу на наступний рівень — для перевірки й для показу гравцю (GAME_BALANCE.md §6). */
export function upgradeRequirements(settlement: Settlement, config: GameConfig): UpgradeRequirementStatus | null {
  const target = nextTier(settlement);
  const upgrade = target === null ? undefined : findSettlementTier(config, target)?.upgrade;
  if (target === null || !upgrade) return null;
  const active = activeBuildings(settlement);
  const activeIds = new Set(active.map((b) => b.definitionId));
  return {
    targetTier: target,
    minActiveBuildings: upgrade.minActiveBuildings,
    activeBuildings: active.length,
    missingBuildingIds: upgrade.requiredBuildingIds.filter((id) => !activeIds.has(id)),
    requiresStoryCondition: upgrade.requiresStoryCondition,
    cost: upgrade.cost,
    time: upgrade.time,
  };
}

/**
 * Ставить підвищення рівня в чергу. Вимоги перевіряються в момент постановки;
 * у MVP доступний лише перехід I → II (B-03, `construction.maxSettlementTier`).
 */
export function upgradeSettlement(settlement: Settlement, config: GameConfig): Result<Settlement> {
  const target = nextTier(settlement);
  if (target === null || target > config.construction.maxSettlementTier) {
    return fail(domainError('MAX_TIER_REACHED', { tier: settlement.tier }));
  }
  if (settlement.constructionQueue.some((t) => t.kind === 'upgradeTier')) {
    return fail(domainError('UPGRADE_ALREADY_QUEUED'));
  }
  const full = queueFull(settlement, config);
  if (full) return fail(full);

  const requirements = upgradeRequirements(settlement, config);
  if (!requirements) return fail(domainError('MAX_TIER_REACHED', { tier: settlement.tier }));
  if (
    requirements.activeBuildings < requirements.minActiveBuildings ||
    requirements.missingBuildingIds.length > 0 ||
    requirements.requiresStoryCondition
  ) {
    return fail(domainError('UPGRADE_REQUIREMENTS_NOT_MET', {
      activeBuildings: requirements.activeBuildings,
      minActiveBuildings: requirements.minActiveBuildings,
      missingBuildingIds: requirements.missingBuildingIds,
      requiresStoryCondition: requirements.requiresStoryCondition,
    }));
  }

  const paid = spendResources(settlement.resources, requirements.cost);
  if (!paid.ok) return paid;

  return ok({
    ...settlement,
    resources: paid.value,
    constructionQueue: [
      ...settlement.constructionQueue,
      { kind: 'upgradeTier', targetTier: target as 2 | 3 | 4, turnsRemaining: requirements.time },
    ],
  });
}

/** Застосовує новий рівень: додає слоти й відкриває їх до мінімуму рівня (GAME_BALANCE.md §4.1). */
function applyTierUpgrade(settlement: Settlement, targetTier: Tier, config: GameConfig): Settlement {
  const tier = findSettlementTier(config, targetTier);
  if (!tier) return settlement;

  const slots: BuildingSlot[] = [...settlement.slots];
  for (let index = slots.length + 1; index <= tier.totalSlots; index++) {
    slots.push({ id: slotId(index), index, unlocked: false, buildingId: null });
  }
  // Слоти, які вже оплачено для відкриття в черзі, не відкриваємо «безкоштовно» —
  // інакше гравець заплатив би за вже відкритий слот.
  let unlocked = slots.filter((s) => s.unlocked).length;
  const result = slots.map((slot) => {
    if (unlocked >= tier.openSlotsAtStart || slot.unlocked || unlockQueuedFor(settlement, slot.id)) {
      return slot;
    }
    unlocked += 1;
    return { ...slot, unlocked: true };
  });

  return { ...settlement, tier: targetTier, slots: result, slotUnlocksThisTier: 0 };
}

/* ------------------------------------------------------------------ */
/* Перебіг черги                                                       */
/* ------------------------------------------------------------------ */

export interface ConstructionProgress {
  readonly settlement: Settlement;
  /** Завдання, що завершилися в цьому ході. */
  readonly completed: readonly ConstructionTask[];
}

/**
 * Фаза оновлення будівельної черги (TECHNICAL_DESIGN.md §8, крок 8): відлічується
 * лише перше завдання; завершене завдання застосовується, а наступне почне
 * відлік з наступного ходу (GAME_BALANCE.md §5.2).
 */
export function progressConstruction(settlement: Settlement, config: GameConfig): ConstructionProgress {
  const [head, ...rest] = settlement.constructionQueue;
  if (!head) return { settlement, completed: [] };

  const remaining = Math.max(head.turnsRemaining - 1, 0);

  if (remaining > 0) {
    const updated = { ...head, turnsRemaining: remaining };
    return {
      settlement: {
        ...settlement,
        constructionQueue: [updated, ...rest],
        buildings:
          head.kind === 'build'
            ? settlement.buildings.map((b) => (b.id === head.buildingId ? { ...b, turnsRemaining: remaining } : b))
            : settlement.buildings,
      },
      completed: [],
    };
  }

  let next: Settlement = { ...settlement, constructionQueue: rest };
  switch (head.kind) {
    case 'build':
      next = {
        ...next,
        buildings: next.buildings.map((b) =>
          b.id === head.buildingId ? { ...b, status: 'active', turnsRemaining: 0 } : b,
        ),
      };
      break;
    case 'unlockSlot':
      next = {
        ...next,
        slots: next.slots.map((s) => (s.id === head.slotId ? { ...s, unlocked: true } : s)),
      };
      break;
    case 'upgradeTier':
      next = applyTierUpgrade(next, head.targetTier, config);
      break;
  }
  return { settlement: next, completed: [{ ...head, turnsRemaining: 0 }] };
}

/* ------------------------------------------------------------------ */
/* Демонтаж                                                            */
/* ------------------------------------------------------------------ */

/** Повернення за демонтаж: частка вартості кожного ресурсу з округленням вниз (GAME_BALANCE.md §4.2). */
export function demolishRefund(definition: BuildingDefinition, config: GameConfig): ResourceBundle {
  const refund: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const amount = definition.cost[type];
    if (amount !== undefined) {
      const value = floorSafe(amount * config.construction.demolishRefundRate);
      if (value > 0) refund[type] = value;
    }
  }
  return refund;
}

export interface DemolishOutcome {
  readonly settlement: Settlement;
  readonly refund: ResourceBundle;
  /** Частина повернення, що не вмістилася на складі. */
  readonly overflow: ResourceBundle;
  /** Скасовані замовлення будівлі — їхня вартість не повертається (I-25). */
  readonly cancelledOrders: readonly WorkshopOrder[];
  /** Скільки мешканців із скасованого найму повернулося у вільні (у межах житла). */
  readonly returnedResidents: number;
}

/**
 * Миттєвий демонтаж активної споруди (GAME_BALANCE.md §4.2): звільняє слот,
 * повертає працівників у резерв і 50% вартості в межах місткості складу. Замовлення
 * будівлі скасовуються без повернення золота, ресурсів і спорядження; мешканці зі
 * скасованого найму повертаються у вільні в межах житла (рішення власника, I-25).
 */
export function demolishBuilding(settlement: Settlement, buildingId: Id, config: GameConfig): Result<DemolishOutcome> {
  const building = findBuilding(settlement, buildingId);
  if (!building) return fail(domainError('BUILDING_NOT_FOUND', { buildingId }));
  if (building.status !== 'active') {
    return fail(domainError('BUILDING_NOT_ACTIVE', { buildingId, status: building.status }));
  }
  const definition = findBuildingDefinition(config, building.definitionId);
  if (!definition) return fail(domainError('BUILDING_DEFINITION_NOT_FOUND', { definitionId: building.definitionId }));
  if (!definition.demolishable) return fail(domainError('BUILDING_NOT_DEMOLISHABLE', { buildingId }));

  let population = settlement.population;
  const workers = assignedTo(population, buildingId);
  if (workers > 0) {
    const released = unassignWorkers(population, buildingId, workers);
    if (!released.ok) return released;
    population = released.value;
  }

  const cancelledOrders = settlement.orderQueue.filter((order) => order.buildingId === buildingId);
  const stripped: Settlement = {
    ...settlement,
    population,
    buildings: settlement.buildings.filter((b) => b.id !== buildingId),
    slots: settlement.slots.map((s) => (s.buildingId === buildingId ? { ...s, buildingId: null } : s)),
    orderQueue: settlement.orderQueue.filter((order) => order.buildingId !== buildingId),
  };
  // Житло рахується вже без знесеної будівлі; хто не вміщається — іде з поселення.
  const recruits = cancelledOrders.reduce((sum, order) => sum + (order.kind === 'recruitment' ? order.count : 0), 0);
  const room = Math.max(housingCapacity(stripped, config) - population.civilians, 0);
  const returnedResidents = Math.min(recruits, room);
  const withoutBuilding: Settlement = {
    ...stripped,
    population: {
      ...population,
      civilians: population.civilians + returnedResidents,
      unemployed: population.unemployed + returnedResidents,
    },
  };

  const refund = demolishRefund(definition, config);
  // Місткість рахується вже без знесеної будівлі (наприклад, складу).
  const credited = addResources(withoutBuilding.resources, refund, storageCapacity(withoutBuilding, config));
  if (!credited.ok) return credited;

  return ok({
    settlement: { ...withoutBuilding, resources: credited.value.stock },
    refund,
    overflow: credited.value.overflow,
    cancelledOrders,
    returnedResidents,
  });
}

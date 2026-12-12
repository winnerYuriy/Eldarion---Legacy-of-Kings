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
  type Settlement,
  type WorkshopOrder,
} from '../settlement/settlement';
import { domainError, type DomainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import { floorSafe, roundHalfUp } from '../shared/rounding';
import type { Id, Tier } from '../shared/schema';
import type { BuildingDefinition } from './buildingDefinition';
import { investedCost, upgradeBuildingErrors, upgradeCost } from './buildingLevels';

/* ------------------------------------------------------------------ */
/* Доступність                                                         */
/* ------------------------------------------------------------------ */

/** Одна будівельна дія на хід (I-28): будівля, розчистка або підвищення рівня. */
function alreadyBuilt(settlement: Settlement): DomainError | null {
  return settlement.builtThisTurn ? domainError('ALREADY_BUILT_THIS_TURN') : null;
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
 * Миттєве будівництво (GAME_BALANCE.md §5, §5.2; I-28): перевіряє будівельну дію ходу,
 * рівень, ліміт, слот і повну вартість; будівля одразу активна, дія ходу використана.
 * @param buildingId ID нової споруди — генерує Application Layer.
 */
export function constructBuilding(
  settlement: Settlement,
  targetSlotId: Id,
  definitionId: Id,
  buildingId: Id,
  config: GameConfig,
): Result<Settlement> {
  const used = alreadyBuilt(settlement);
  if (used) return fail(used);

  const definition = findBuildingDefinition(config, definitionId);
  if (!definition) return fail(domainError('BUILDING_DEFINITION_NOT_FOUND', { definitionId }));
  if (!definition.buildable) return fail(domainError('BUILDING_NOT_BUILDABLE', { definitionId }));

  const [unavailable, ...moreUnavailable] = buildingAvailabilityErrors(settlement, definition);
  if (unavailable) return fail(unavailable, ...moreUnavailable);

  const placed = placeBuildingInSlot(settlement, targetSlotId, {
    id: buildingId,
    definitionId,
    slotId: targetSlotId,
    status: 'active',
    turnsRemaining: 0,
    level: 1,
  });
  if (!placed.ok) return placed;

  const paid = spendResources(settlement.resources, definition.cost);
  if (!paid.ok) return paid;

  return ok({ ...placed.value, resources: paid.value, builtThisTurn: true });
}

/* ------------------------------------------------------------------ */
/* Покращення будівлі                                                  */
/* ------------------------------------------------------------------ */

/**
 * Миттєве покращення будівлі на один рівень (I-28, специфікація §7.2): будівельна дія ходу.
 * Рівень будівлі не вищий за рівень фортеці; ратуша росте разом із фортецею.
 */
export function upgradeBuilding(settlement: Settlement, buildingId: Id, config: GameConfig): Result<Settlement> {
  const used = alreadyBuilt(settlement);
  if (used) return fail(used);

  const building = findBuilding(settlement, buildingId);
  if (!building) return fail(domainError('BUILDING_NOT_FOUND', { buildingId }));
  if (building.status !== 'active') return fail(domainError('BUILDING_NOT_ACTIVE', { buildingId, status: building.status }));
  const definition = findBuildingDefinition(config, building.definitionId);
  if (!definition) return fail(domainError('BUILDING_DEFINITION_NOT_FOUND', { definitionId: building.definitionId }));

  const [blocked, ...moreBlocked] = upgradeBuildingErrors(settlement, building, definition, config);
  if (blocked) return fail(blocked, ...moreBlocked);

  const paid = spendResources(settlement.resources, upgradeCost(definition, building.level + 1, config));
  if (!paid.ok) return paid;

  return ok({
    ...settlement,
    resources: paid.value,
    buildings: settlement.buildings.map((b) => (b.id === buildingId ? { ...b, level: b.level + 1 } : b)),
    builtThisTurn: true,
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

/** Миттєво розчищає заблокований слот (I-28): будівельна дія ходу. */
export function unlockSlot(settlement: Settlement, targetSlotId: Id, config: GameConfig): Result<Settlement> {
  const used = alreadyBuilt(settlement);
  if (used) return fail(used);

  const slot = findSlot(settlement, targetSlotId);
  if (!slot) return fail(domainError('SLOT_NOT_FOUND', { slotId: targetSlotId }));
  if (slot.unlocked) return fail(domainError('SLOT_NOT_LOCKED', { slotId: targetSlotId }));

  const paid = spendResources(settlement.resources, slotUnlockCost(settlement, config));
  if (!paid.ok) return paid;

  return ok({
    ...settlement,
    resources: paid.value,
    slotUnlocksThisTier: settlement.slotUnlocksThisTier + 1,
    slots: settlement.slots.map((s) => (s.id === targetSlotId ? { ...s, unlocked: true } : s)),
    builtThisTurn: true,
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
  };
}

/**
 * Миттєве підвищення рівня (I-28): будівельна дія ходу. Вимоги перевіряються в момент дії;
 * найвищий доступний рівень — `construction.maxSettlementTier` (B-03).
 */
export function upgradeSettlement(settlement: Settlement, config: GameConfig): Result<Settlement> {
  const target = nextTier(settlement);
  if (target === null || target > config.construction.maxSettlementTier) {
    return fail(domainError('MAX_TIER_REACHED', { tier: settlement.tier }));
  }
  const used = alreadyBuilt(settlement);
  if (used) return fail(used);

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

  return ok({ ...applyTierUpgrade({ ...settlement, resources: paid.value }, target, config), builtThisTurn: true });
}

/**
 * Застосовує новий рівень: додає слоти й відкриває їх до мінімуму рівня (GAME_BALANCE.md §4.1).
 * `reservedSlotIds` — ділянки з уже оплаченою розчисткою, яку ще належить застосувати
 * (стара черга, I-28): їх не відкриваємо «безкоштовно».
 */
function applyTierUpgrade(
  settlement: Settlement,
  targetTier: Tier,
  config: GameConfig,
  reservedSlotIds: ReadonlySet<Id> = new Set(),
): Settlement {
  const tier = findSettlementTier(config, targetTier);
  if (!tier) return settlement;

  const slots: BuildingSlot[] = [...settlement.slots];
  for (let index = slots.length + 1; index <= tier.totalSlots; index++) {
    slots.push({ id: slotId(index), index, unlocked: false, buildingId: null });
  }
  let unlocked = slots.filter((s) => s.unlocked).length;
  const result = slots.map((slot) => {
    if (unlocked >= tier.openSlotsAtStart || slot.unlocked || reservedSlotIds.has(slot.id)) {
      return slot;
    }
    unlocked += 1;
    return { ...slot, unlocked: true };
  });

  return { ...settlement, tier: targetTier, slots: result, slotUnlocksThisTier: 0 };
}

/* ------------------------------------------------------------------ */
/* Старі збереження                                                    */
/* ------------------------------------------------------------------ */

/**
 * Добудовує колишню будівельну чергу зі старого збереження (I-28): усі завдання
 * застосовуються по порядку одразу, а кожна будівля зі статусом «будується» стає активною. Підвищення рівня не відкриває «безкоштовно»
 * ділянки, розчистку яких уже оплачено далі в черзі.
 */
export function finishQueuedConstruction(settlement: Settlement, config: GameConfig): Settlement {
  const pending = settlement.buildings.some((b) => b.status !== 'active');
  if (settlement.constructionQueue.length === 0 && !pending) return settlement;
  let next: Settlement = settlement;
  settlement.constructionQueue.forEach((task, index) => {
    switch (task.kind) {
      case 'build':
        next = {
          ...next,
          buildings: next.buildings.map((b) => (b.id === task.buildingId ? { ...b, status: 'active', turnsRemaining: 0 } : b)),
        };
        break;
      case 'unlockSlot':
        next = { ...next, slots: next.slots.map((s) => (s.id === task.slotId ? { ...s, unlocked: true } : s)) };
        break;
      case 'upgradeTier': {
        const reserved = new Set(
          settlement.constructionQueue.slice(index + 1).flatMap((t) => (t.kind === 'unlockSlot' ? [t.slotId] : [])),
        );
        next = applyTierUpgrade(next, task.targetTier, config, reserved);
        break;
      }
    }
  });
  // Будівля «будується» без завдання в черзі (пошкоджене збереження) теж стає активною.
  const buildings = next.buildings.map((b) => (b.status === 'active' ? b : { ...b, status: 'active' as const, turnsRemaining: 0 }));
  return { ...next, buildings, constructionQueue: [], builtThisTurn: false };
}

/* ------------------------------------------------------------------ */
/* Демонтаж                                                            */
/* ------------------------------------------------------------------ */

/**
 * Повернення за демонтаж: частка всього вкладеного (база + покращення, I-28) кожного
 * ресурсу з округленням вниз (GAME_BALANCE.md §4.2).
 */
export function demolishRefund(definition: BuildingDefinition, level: number, config: GameConfig): ResourceBundle {
  const invested = investedCost(definition, level, config);
  const refund: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const amount = invested[type];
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

  const refund = demolishRefund(definition, building.level, config);
  // Місткість рахується вже без знесеної будівлі (наприклад, складу); запаси понад
  // нову місткість пропадають (GAME_BALANCE.md §5.3), як і надлишок повернення.
  const capacity = storageCapacity(withoutBuilding, config);
  const kept = { ...withoutBuilding.resources };
  const overflow: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const cut = Math.max(kept[type] - capacity[type], 0);
    if (cut > 0) {
      kept[type] -= cut;
      overflow[type] = cut;
    }
  }
  const credited = addResources(kept, refund, capacity);
  if (!credited.ok) return credited;
  for (const type of RESOURCE_TYPES) {
    const lost = (overflow[type] ?? 0) + (credited.value.overflow[type] ?? 0);
    if (lost > 0) overflow[type] = lost;
  }

  return ok({
    settlement: { ...withoutBuilding, resources: credited.value.stock },
    refund,
    overflow,
    cancelledOrders,
    returnedResidents,
  });
}

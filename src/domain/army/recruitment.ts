import { findUnitDefinition, findUnitUpgrade, type GameConfig } from '../config/gameConfig';
import { scaleBundle, spendResources } from '../economy/resources';
import { activeBuildings, type BuildingInstance, type RecruitmentOrder, type Settlement } from '../settlement/settlement';
import { domainError, type DomainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { Id } from '../shared/schema';
import { ordersOf } from './equipmentProduction';
import { stackCountAfterMerge } from './stacks';
import type { UnitDefinition } from './unitDefinition';
import type { UnitStack } from './unitStack';

/** Активна будівля, що наймає юніт. */
export function recruiterOf(settlement: Settlement, unit: UnitDefinition): BuildingInstance | undefined {
  return activeBuildings(settlement).find((b) => b.definitionId === unit.recruitedAt);
}

/**
 * Юніти, яких пропонує казарма свого рівня (I-28): до рівня II — базові, далі замість
 * кожного базового — його покращена версія. Без казарми — базові.
 */
export function recruitableUnits(settlement: Settlement, config: GameConfig): UnitDefinition[] {
  return config.units
    .filter((unit) => unit.upgradeOf === null)
    .map((unit) => {
      const level = recruiterOf(settlement, unit)?.level ?? 1;
      return level >= config.army.upgradedUnitsLevel ? (findUnitUpgrade(config, unit.id) ?? unit) : unit;
    });
}

/** Найбільше замовлення найму за рівнем будівлі: 20 / 20 / 40 (I-28). */
export function recruitLimitAt(level: number, config: GameConfig): number {
  const limits = config.army.maxRecruitCountByLevel;
  return limits[Math.min(Math.max(level, 1), limits.length) - 1] ?? config.army.maxStackSize;
}

/** Найбільше замовлення найму в поселенні — за рівнем його казарми. */
export function maxRecruitCount(settlement: Settlement, config: GameConfig): number {
  const recruiters = new Set(config.units.map((unit) => unit.recruitedAt));
  const levels = activeBuildings(settlement).filter((b) => recruiters.has(b.definitionId)).map((b) => b.level);
  return recruitLimitAt(Math.max(1, ...levels), config);
}

/**
 * Чи може поселення взагалі наймати цей юніт (GAME_BALANCE.md §8; I-25): рівень поселення
 * не нижчий за рівень юніта, є активна будівля найму й усі додаткові будівлі (для рівня II —
 * кузня). Покращених наймає лише казарма II+, і там вони замінюють базових (I-28). Ресурси, мешканці й спорядження перевіряє queueRecruitment.
 */
export function recruitmentAccessErrors(settlement: Settlement, unit: UnitDefinition, config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  if (settlement.tier < unit.tier) {
    errors.push(domainError('TIER_TOO_LOW', { unitTypeId: unit.id, required: unit.tier, tier: settlement.tier }));
  }
  const active = new Set(activeBuildings(settlement).map((b) => b.definitionId));
  for (const buildingId of [unit.recruitedAt, ...unit.requiredBuildings]) {
    if (!active.has(buildingId)) {
      errors.push(domainError('RECRUITMENT_BUILDING_REQUIRED', { unitTypeId: unit.id, buildingId }));
    }
  }
  const recruiter = recruiterOf(settlement, unit);
  if (recruiter) {
    const required = config.army.upgradedUnitsLevel;
    if (unit.upgradeOf !== null && recruiter.level < required) {
      errors.push(domainError('BUILDING_LEVEL_TOO_LOW', { buildingId: unit.recruitedAt, required, level: recruiter.level }));
    } else if (unit.upgradeOf === null && recruiter.level >= required && findUnitUpgrade(config, unit.id)) {
      errors.push(domainError('UNIT_REPLACED_BY_UPGRADE', { unitTypeId: unit.id }));
    }
  }
  return errors;
}

/** Замовлення найму в чергах поселення. */
export function recruitmentOrders(settlement: Settlement): RecruitmentOrder[] {
  return settlement.orderQueue.filter((order): order is RecruitmentOrder => order.kind === 'recruitment');
}

/** Бійці, які вже чекають у чергах найму поселення. */
export function pendingRecruits(settlement: Settlement): { unitTypeId: Id; count: number }[] {
  return recruitmentOrders(settlement).map((order) => ({ unitTypeId: order.unitTypeId, count: order.count }));
}

/**
 * Ставить найм у спільну чергу казарми (GAME_BALANCE.md §8.1; I-25): замовлення чекає,
 * доки казарма виконає попередні. Під час постановки списуються золото, по одиниці
 * спорядження на бійця й вільні мешканці (цивільне населення зменшується).
 *
 * @param garrisonStacks загони гарнізону — щоб перевірити ліміт загонів в армії.
 */
export function queueRecruitment(
  settlement: Settlement,
  garrisonStacks: readonly UnitStack[],
  unitTypeId: Id,
  count: number,
  orderId: Id,
  config: GameConfig,
): Result<Settlement> {
  const unit = findUnitDefinition(config, unitTypeId);
  if (!unit) return fail(domainError('UNIT_DEFINITION_NOT_FOUND', { unitTypeId }));
  const rules = config.army;
  const maxCount = maxRecruitCount(settlement, config);
  if (!Number.isSafeInteger(count) || count < rules.minRecruitCount || count > maxCount) {
    return fail(domainError('INVALID_RECRUIT_COUNT', { count, min: rules.minRecruitCount, max: maxCount }));
  }
  const [accessError, ...moreAccess] = recruitmentAccessErrors(settlement, unit, config);
  if (accessError) return fail(accessError, ...moreAccess);
  const barracks = recruiterOf(settlement, unit);
  if (!barracks) return fail(domainError('RECRUITMENT_BUILDING_REQUIRED', { unitTypeId, buildingId: unit.recruitedAt }));
  if (ordersOf(settlement, barracks.id).length >= rules.maxOrdersPerBuilding) {
    return fail(domainError('QUEUE_FULL', { buildingId: barracks.id, limit: rules.maxOrdersPerBuilding }));
  }

  if (settlement.population.unemployed < count) {
    return fail(domainError('NOT_ENOUGH_FREE_WORKERS', { requested: count, available: settlement.population.unemployed }));
  }
  const equipment = { ...settlement.equipment };
  if (unit.equipmentId !== null) {
    const available = equipment[unit.equipmentId] ?? 0;
    if (available < count) {
      return fail(domainError('NOT_ENOUGH_EQUIPMENT', { equipmentId: unit.equipmentId, required: count, available }));
    }
    equipment[unit.equipmentId] = available - count;
  }
  const cost = scaleBundle(unit.recruitCost, count);
  if (!cost.ok) return cost;
  const resources = spendResources(settlement.resources, cost.value);
  if (!resources.ok) return resources;

  const stacks = stackCountAfterMerge(garrisonStacks, [...pendingRecruits(settlement), { unitTypeId, count }], rules.maxStackSize);
  if (stacks > rules.maxStacksPerArmy) {
    return fail(domainError('ARMY_STACK_LIMIT', { limit: rules.maxStacksPerArmy, stacks }));
  }

  const order: RecruitmentOrder = { kind: 'recruitment', id: orderId, buildingId: barracks.id, unitTypeId, count, turnsWorked: 0 };
  return ok({
    ...settlement,
    resources: resources.value,
    equipment,
    population: {
      ...settlement.population,
      civilians: settlement.population.civilians - count,
      unemployed: settlement.population.unemployed - count,
    },
    orderQueue: [...settlement.orderQueue, order],
  });
}

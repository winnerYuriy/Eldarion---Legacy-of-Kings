import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import { scaleBundle, spendResources } from '../economy/resources';
import { activeBuildings, type RecruitmentOrder, type Settlement } from '../settlement/settlement';
import { domainError, type DomainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { Id } from '../shared/schema';
import type { UnitDefinition } from './unitDefinition';
import { stackCountAfterMerge } from './stacks';
import type { UnitStack } from './unitStack';

/**
 * Чи може поселення взагалі наймати цей юніт (GAME_BALANCE.md §8; I-25): рівень поселення
 * не нижчий за рівень юніта й є активна будівля найму. Ресурси, мешканці й спорядження
 * перевіряє queueRecruitment.
 */
export function recruitmentAccessErrors(settlement: Settlement, unit: UnitDefinition): DomainError[] {
  const errors: DomainError[] = [];
  if (settlement.tier < unit.tier) {
    errors.push(domainError('TIER_TOO_LOW', { unitTypeId: unit.id, required: unit.tier, tier: settlement.tier }));
  }
  if (!activeBuildings(settlement).some((b) => b.definitionId === unit.recruitedAt)) {
    errors.push(domainError('RECRUITMENT_BUILDING_REQUIRED', { unitTypeId: unit.id, buildingId: unit.recruitedAt }));
  }
  return errors;
}

/** Бійці, які вже чекають у черзі найму поселення. */
export function pendingRecruits(settlement: Settlement): { unitTypeId: Id; count: number }[] {
  return settlement.recruitmentQueue.map((order) => ({ unitTypeId: order.unitTypeId, count: order.count }));
}

/**
 * Ставить найм у чергу казарми (GAME_BALANCE.md §8.1; I-25). Під час постановки
 * списуються золото, по одиниці спорядження на бійця й вільні мешканці (цивільне
 * населення зменшується). Бійці з'являться в гарнізоні після `recruitTime` ходів.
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
  if (!Number.isSafeInteger(count) || count < rules.minRecruitCount || count > rules.maxStackSize) {
    return fail(domainError('INVALID_RECRUIT_COUNT', { count, min: rules.minRecruitCount, max: rules.maxStackSize }));
  }
  const [accessError, ...moreAccess] = recruitmentAccessErrors(settlement, unit);
  if (accessError) return fail(accessError, ...moreAccess);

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

  const order: RecruitmentOrder = { id: orderId, unitTypeId, count, turnsRemaining: rules.recruitTime };
  return ok({
    ...settlement,
    resources: resources.value,
    equipment,
    population: {
      ...settlement.population,
      civilians: settlement.population.civilians - count,
      unemployed: settlement.population.unemployed - count,
    },
    recruitmentQueue: [...settlement.recruitmentQueue, order],
  });
}

import { findUnitDefinition, findUnitUpgrade, type GameConfig } from '../config/gameConfig';
import { RESOURCE_TYPES, scaleBundle, spendResources, type ResourceBundle } from '../economy/resources';
import { findSettlement, replaceSettlement, type GameState } from '../game/gameState';
import type { Settlement } from '../settlement/settlement';
import { domainError, type DomainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { Id } from '../shared/schema';
import { garrisonOf, heroArmyIn } from './garrison';
import { pendingRecruits, recruitmentAccessErrors } from './recruitment';
import { stackCountAfterMerge } from './stacks';
import type { UnitDefinition } from './unitDefinition';
import type { UnitStack } from './unitStack';

/*
 * Покращення наявних загонів у казармі II+ (I-28, специфікація §7.4): цілий загін змінює
 * тип на покращений. Миттєво, без обмежень за хід і без нового спорядження.
 */

/** Ціна покращення: різниця цін найму × кількість бійців. */
export function stackUpgradeCost(from: UnitDefinition, to: UnitDefinition, count: number): Result<ResourceBundle> {
  const difference: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const amount = (to.recruitCost[type] ?? 0) - (from.recruitCost[type] ?? 0);
    if (amount > 0) difference[type] = amount;
  }
  return scaleBundle(difference, count);
}

/**
 * Причини, з яких загін не можна покращити (без перевірки ресурсів): казарма нижча за
 * рівень II, немає кузні або в гарнізоні разом із чергою найму стало б забагато загонів
 * (базові новобранці вже не доповнять покращений загін).
 */
export function stackUpgradeErrors(
  settlement: Settlement,
  garrison: readonly UnitStack[],
  stack: UnitStack,
  upgraded: UnitDefinition,
  config: GameConfig,
): DomainError[] {
  const errors = recruitmentAccessErrors(settlement, upgraded, config);
  if (garrison.some((s) => s.id === stack.id)) {
    const after = garrison.map((s) => (s.id === stack.id ? { ...s, unitTypeId: upgraded.id } : s));
    const { maxStackSize, maxStacksPerArmy } = config.army;
    const stacks = stackCountAfterMerge(after, pendingRecruits(settlement), maxStackSize);
    if (stacks > maxStacksPerArmy) errors.push(domainError('ARMY_STACK_LIMIT', { limit: maxStacksPerArmy, stacks }));
  }
  return errors;
}

/** Покращує загін гарнізону або армії героя, що стоїть у поселенні. ID, чисельність і мораль лишаються. */
export function upgradeStack(state: GameState, settlementId: Id, stackId: Id, config: GameConfig): Result<GameState> {
  const settlement = findSettlement(state, settlementId);
  if (!settlement) return fail(domainError('SETTLEMENT_NOT_FOUND', { settlementId }));
  const garrison = garrisonOf(state, settlement);
  const army = [garrison, heroArmyIn(state, settlement)].find((a) => a?.unitStacks.some((s) => s.id === stackId));
  const stack = army?.unitStacks.find((s) => s.id === stackId);
  if (!army || !stack) return fail(domainError('STACK_NOT_FOUND', { stackId }));

  const unit = findUnitDefinition(config, stack.unitTypeId);
  if (!unit) return fail(domainError('UNIT_DEFINITION_NOT_FOUND', { unitTypeId: stack.unitTypeId }));
  const upgraded = findUnitUpgrade(config, unit.id);
  if (!upgraded) return fail(domainError('UNIT_HAS_NO_UPGRADE', { unitTypeId: unit.id }));

  const [blocked, ...more] = stackUpgradeErrors(settlement, garrison?.unitStacks ?? [], stack, upgraded, config);
  if (blocked) return fail(blocked, ...more);
  const cost = stackUpgradeCost(unit, upgraded, stack.count);
  if (!cost.ok) return cost;
  const resources = spendResources(settlement.resources, cost.value);
  if (!resources.ok) return resources;

  const paid = replaceSettlement(state, { ...settlement, resources: resources.value });
  return ok({
    ...paid,
    armies: paid.armies.map((a) =>
      a.id === army.id
        ? { ...a, unitStacks: a.unitStacks.map((s) => (s.id === stackId ? { ...s, unitTypeId: upgraded.id } : s)) }
        : a,
    ),
  });
}

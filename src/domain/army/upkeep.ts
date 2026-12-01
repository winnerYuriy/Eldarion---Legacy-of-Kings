import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import { ceilSafe } from '../shared/rounding';
import type { UnitStack } from './unitStack';

/** Сумарна кількість бійців у загонах. */
export function armyPersonnel(stacks: readonly UnitStack[]): number {
  return stacks.reduce((sum, stack) => sum + stack.count, 0);
}

/**
 * Їжа армії за хід: ceil(Σ count × foodPerTurn) по всіх загонах
 * (GAME_BALANCE.md §3.3, OPEN_QUESTIONS.md I-16).
 */
export function armyFoodDemand(stacks: readonly UnitStack[], config: GameConfig): Result<number> {
  let total = 0;
  for (const stack of stacks) {
    const definition = findUnitDefinition(config, stack.unitTypeId);
    if (!definition) {
      return fail(domainError('UNIT_DEFINITION_NOT_FOUND', { unitTypeId: stack.unitTypeId }));
    }
    total += stack.count * definition.foodPerTurn;
  }
  return ok(ceilSafe(total));
}

/** Грошове утримання армії: ceil(armyPersonnel / soldiersPerGold) (GAME_BALANCE.md §3.5). */
export function armyGoldUpkeep(stacks: readonly UnitStack[], config: GameConfig): number {
  return ceilSafe(armyPersonnel(stacks) / config.economy.soldiersPerGold);
}

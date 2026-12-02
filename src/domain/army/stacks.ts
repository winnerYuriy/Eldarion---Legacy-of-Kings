import { roundHalfUp } from '../shared/rounding';
import type { Id } from '../shared/schema';
import type { UnitStack } from './unitStack';

/**
 * Додає бійців до загонів армії (GAME_BALANCE.md §8.1; I-25): спершу доповнює загони
 * того самого типу до `maxStackSize` у порядку загонів, а надлишок утворює нові загони
 * в кінці списку. Мораль доповненого загону — середня, зважена за кількістю бійців,
 * з округленням половини вгору. Вхідний масив не змінюється.
 *
 * @param newId видає ID для кожного нового загону.
 */
export function mergeUnits(
  stacks: readonly UnitStack[],
  unitTypeId: Id,
  count: number,
  morale: number,
  maxStackSize: number,
  newId: () => Id,
): UnitStack[] {
  let left = count;
  const merged = stacks.map((stack) => {
    if (left === 0 || stack.unitTypeId !== unitTypeId || stack.count >= maxStackSize) return stack;
    const added = Math.min(left, maxStackSize - stack.count);
    left -= added;
    const total = stack.count + added;
    return { ...stack, count: total, morale: roundHalfUp((stack.count * stack.morale + added * morale) / total) };
  });
  while (left > 0) {
    const size = Math.min(left, maxStackSize);
    merged.push({ id: newId(), unitTypeId, count: size, morale });
    left -= size;
  }
  return merged;
}

/** Скільки загонів стане в армії після злиття — для перевірки ліміту без зміни стану. */
export function stackCountAfterMerge(
  stacks: readonly UnitStack[],
  additions: readonly { unitTypeId: Id; count: number }[],
  maxStackSize: number,
): number {
  let projected: UnitStack[] = [...stacks];
  let seq = 0;
  for (const addition of additions) {
    projected = mergeUnits(projected, addition.unitTypeId, addition.count, 0, maxStackSize, () => `projected-${seq++}`);
  }
  return projected.length;
}

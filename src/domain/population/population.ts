import { z } from 'zod';
import { domainError, type DomainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import { idSchema, nonNegativeIntSchema, positiveIntSchema, type Id } from '../shared/schema';

/**
 * Цивільне населення поселення (GAME_BALANCE.md §3, TECHNICAL_DESIGN.md §6).
 *
 * Інваріант: civilians = unemployed + сума призначених працівників.
 * `assigned` містить лише будівлі з принаймні одним працівником,
 * щоб однаковий стан мав однакове JSON-представлення.
 */
export const populationSchema = z.object({
  civilians: nonNegativeIntSchema,
  unemployed: nonNegativeIntSchema,
  assigned: z.record(idSchema, positiveIntSchema),
});
export type Population = z.infer<typeof populationSchema>;

export function assignedTo(population: Population, buildingId: Id): number {
  return population.assigned[buildingId] ?? 0;
}

export function totalAssigned(population: Population): number {
  return Object.values(population.assigned).reduce((sum, count) => sum + count, 0);
}

function invalidCount(count: number): DomainError | null {
  return Number.isSafeInteger(count) && count > 0
    ? null
    : domainError('INVALID_AMOUNT', { count });
}

/**
 * Призначає вільних мешканців на будівлю.
 * @param capacity максимум працівників будівлі з її визначення.
 */
export function assignWorkers(
  population: Population,
  buildingId: Id,
  count: number,
  capacity: number,
): Result<Population> {
  const invalid = invalidCount(count);
  if (invalid) return fail(invalid);

  if (count > population.unemployed) {
    return fail(
      domainError('NOT_ENOUGH_FREE_WORKERS', {
        requested: count,
        available: population.unemployed,
      }),
    );
  }
  const current = assignedTo(population, buildingId);
  if (current + count > capacity) {
    return fail(
      domainError('WORKER_CAPACITY_EXCEEDED', {
        buildingId,
        requested: count,
        assigned: current,
        capacity,
      }),
    );
  }
  return ok({
    civilians: population.civilians,
    unemployed: population.unemployed - count,
    assigned: { ...population.assigned, [buildingId]: current + count },
  });
}

/** Повертає працівників будівлі у вільний резерв. */
export function unassignWorkers(
  population: Population,
  buildingId: Id,
  count: number,
): Result<Population> {
  const invalid = invalidCount(count);
  if (invalid) return fail(invalid);

  const current = assignedTo(population, buildingId);
  if (count > current) {
    return fail(
      domainError('NOT_ENOUGH_ASSIGNED_WORKERS', {
        buildingId,
        requested: count,
        assigned: current,
      }),
    );
  }
  const assigned =
    current === count
      ? Object.fromEntries(Object.entries(population.assigned).filter(([id]) => id !== buildingId))
      : { ...population.assigned, [buildingId]: current - count };
  return ok({
    civilians: population.civilians,
    unemployed: population.unemployed + count,
    assigned,
  });
}

export function checkPopulationInvariants(population: Population): DomainError[] {
  const expected = population.unemployed + totalAssigned(population);
  if (population.civilians !== expected) {
    return [
      domainError('STATE_INVARIANT_VIOLATION', {
        rule: 'civilians = unemployed + assigned',
        civilians: population.civilians,
        unemployedPlusAssigned: expected,
      }),
    ];
  }
  return [];
}

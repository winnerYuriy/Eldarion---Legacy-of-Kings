import { describe, expect, it } from 'vitest';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import {
  assignWorkers,
  assignedTo,
  checkPopulationInvariants,
  totalAssigned,
  unassignWorkers,
  type Population,
} from './population';

const start = (): Population =>
  deepFreeze({
    civilians: 40,
    unemployed: 20,
    assigned: { farm: 10, sawmill: 5, quarry: 5 },
  });

function expectError(result: { ok: boolean; errors?: readonly { code: string }[] }, code: string) {
  expect(result.ok).toBe(false);
  expect(result.errors?.[0]?.code).toBe(code);
}

describe('assignWorkers', () => {
  it('переводить вільних мешканців на будівлю', () => {
    const result = assignWorkers(start(), 'mine', 4, 6);
    expect(result).toEqual({
      ok: true,
      value: {
        civilians: 40,
        unemployed: 16,
        assigned: { farm: 10, sawmill: 5, quarry: 5, mine: 4 },
      },
    });
  });

  it('не призначає більше, ніж є вільних мешканців', () => {
    expectError(assignWorkers(start(), 'mine', 21, 100), 'NOT_ENOUGH_FREE_WORKERS');
  });

  it('не перевищує місткість будівлі з урахуванням уже призначених', () => {
    expectError(assignWorkers(start(), 'sawmill', 4, 8), 'WORKER_CAPACITY_EXCEEDED');
    expect(assignWorkers(start(), 'sawmill', 3, 8).ok).toBe(true);
  });

  it.each([0, -1, 2.5, Number.NaN])('відхиляє кількість %d', (count) => {
    expectError(assignWorkers(start(), 'mine', count, 6), 'INVALID_AMOUNT');
  });
});

describe('unassignWorkers', () => {
  it('повертає працівників у резерв', () => {
    const result = unassignWorkers(start(), 'farm', 3);
    expect(result.ok && result.value).toEqual({
      civilians: 40,
      unemployed: 23,
      assigned: { farm: 7, sawmill: 5, quarry: 5 },
    });
  });

  it('прибирає будівлю з assigned, коли працівників не лишилося', () => {
    const result = unassignWorkers(start(), 'quarry', 5);
    expect(result.ok && result.value.assigned).toEqual({ farm: 10, sawmill: 5 });
  });

  it('не звільняє більше, ніж призначено', () => {
    expectError(unassignWorkers(start(), 'quarry', 6), 'NOT_ENOUGH_ASSIGNED_WORKERS');
    expectError(unassignWorkers(start(), 'unknown', 1), 'NOT_ENOUGH_ASSIGNED_WORKERS');
  });
});

describe('інваріант civilians = unemployed + assigned', () => {
  it('зберігається після будь-якої послідовності операцій', () => {
    let population = start();
    const steps: [string, string, number][] = [
      ['assign', 'mine', 6],
      ['unassign', 'farm', 10],
      ['assign', 'farm', 4],
      ['unassign', 'mine', 2],
    ];
    for (const [op, id, count] of steps) {
      const result = op === 'assign'
        ? assignWorkers(population, id, count, 10)
        : unassignWorkers(population, id, count);
      expect(result.ok).toBe(true);
      if (result.ok) population = result.value;
      expect(checkPopulationInvariants(population)).toEqual([]);
    }
    // 20 + 6 − 10 + 4 − 2
    expect(totalAssigned(population)).toBe(18);
    expect(assignedTo(population, 'mine')).toBe(4);
  });

  it('виявляє порушення', () => {
    const broken = { civilians: 40, unemployed: 25, assigned: { farm: 10 } };
    expect(checkPopulationInvariants(broken)[0]?.code).toBe('STATE_INVARIANT_VIOLATION');
  });
});

import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { createInitialGameState, type GameState } from '../../domain/game/gameState';
import { executeCommand } from './commands';

const config = testConfig();
const initial = (): GameState => deepFreeze(createInitialGameState(config));

describe('AssignWorker / UnassignWorker', () => {
  it('призначає працівників і повертає новий стан', () => {
    const before = initial();
    const result = executeCommand(
      before,
      { type: 'AssignWorker', settlementId: 'fort_ashford', buildingId: 'building-3', count: 3 },
      config,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.settlements[0]?.population).toMatchObject({
      unemployed: 17,
      assigned: { 'building-3': 8 },
    });
    expect(before.settlements[0]?.population.unemployed).toBe(20);
  });

  it('звільняє працівників', () => {
    const result = executeCommand(
      initial(),
      { type: 'UnassignWorker', settlementId: 'fort_ashford', buildingId: 'building-2', count: 10 },
      config,
    );
    expect(result.ok && result.value.settlements[0]?.population.unemployed).toBe(30);
  });

  it('доменні помилки передаються без зміни стану', () => {
    const result = executeCommand(
      initial(),
      { type: 'AssignWorker', settlementId: 'fort_ashford', buildingId: 'building-2', count: 1 },
      config,
    );
    expect(!result.ok && result.errors[0].code).toBe('WORKER_CAPACITY_EXCEEDED');
  });

  it.each([
    ['невідомий тип', { type: 'Teleport' }],
    ['нульова кількість', { type: 'AssignWorker', settlementId: 'fort_ashford', buildingId: 'building-3', count: 0 }],
    ['дробова кількість', { type: 'AssignWorker', settlementId: 'fort_ashford', buildingId: 'building-3', count: 1.5 }],
    ['не об\'єкт', 'AssignWorker'],
  ])('некоректні вхідні дані: %s', (_label, input) => {
    const result = executeCommand(initial(), input, config);
    expect(!result.ok && result.errors[0].code).toBe('INVALID_COMMAND');
  });

  it('невідоме поселення', () => {
    const result = executeCommand(
      initial(),
      { type: 'AssignWorker', settlementId: 'nowhere', buildingId: 'building-3', count: 1 },
      config,
    );
    expect(!result.ok && result.errors[0].code).toBe('SETTLEMENT_NOT_FOUND');
  });

  it('чуже поселення', () => {
    const state = { ...initial(), activePlayerId: 'bandits' };
    const result = executeCommand(
      state,
      { type: 'AssignWorker', settlementId: 'fort_ashford', buildingId: 'building-3', count: 1 },
      config,
    );
    expect(!result.ok && result.errors[0].code).toBe('NOT_OWNER');
  });
});

import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { createInitialGameState } from '../../domain/game/gameState';
import { resolveEconomyPhase } from './economyPhase';

const config = testConfig();

describe('resolveEconomyPhase', () => {
  it('обробляє всі поселення й позначає хід як оброблений', () => {
    const result = resolveEconomyPhase(deepFreeze(createInitialGameState(config)), config);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.state.lastEconomyTurn).toBe(1);
    expect(result.value.state.settlements[0]?.resources.gold).toBe(545);
    expect(result.value.reports['fort_ashford']?.populationGrowth).toBe(2);
  });

  it('повторний виклик у тому ж ході нічого не нараховує (TECHNICAL_DESIGN.md §8)', () => {
    const first = resolveEconomyPhase(createInitialGameState(config), config);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const second = resolveEconomyPhase(deepFreeze(first.value.state), config);
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.errors[0]).toEqual({
        code: 'PHASE_ALREADY_RESOLVED',
        details: { phase: 'economy', turn: 1 },
      });
    }
  });

  it('у наступному ході фаза знову доступна', () => {
    const first = resolveEconomyPhase(createInitialGameState(config), config);
    if (!first.ok) throw new Error('first phase failed');
    const nextTurn = { ...first.value.state, turn: 2 };
    expect(resolveEconomyPhase(nextTurn, config).ok).toBe(true);
  });
});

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
    // Ратуша 45 × 1.10 «Управління» = 49; утримання 8 ополченців героя — 2 золота й 4 їжі.
    expect(result.value.state.settlements[0]?.resources).toMatchObject({ gold: 547, food: 188 });
    const report = result.value.reports['fort_ashford'];
    expect(report?.gold).toEqual({ income: 49, upkeepDue: 2, upkeepPaid: 2 });
    expect(report?.food).toMatchObject({ civilianDemand: 8, armyDemand: 4 });
    expect(report?.populationGrowth).toBe(2);
  });

  it('захоплене джерело дає дохід у головне поселення власника', () => {
    const state = createInitialGameState(config);
    const captured = {
      ...state,
      world: {
        ...state.world,
        objects: state.world.objects.map((o) => (o.id === 'stone_outcrop' ? { ...o, ownerId: 'player' } : o)),
      },
    };
    const result = resolveEconomyPhase(captured, config);
    expect(result.ok && result.value.reports['fort_ashford']?.log).toContainEqual({
      resource: 'stone',
      amount: 2,
      reason: 'objectIncome',
      sourceId: 'stone_outcrop',
    });
    // 60 + 5 (каменоломня) + 2 (джерело)
    expect(result.ok && result.value.state.settlements[0]?.resources.stone).toBe(67);
  });

  it('об\'єкти розбійників не дають доходу гравцю', () => {
    const result = resolveEconomyPhase(createInitialGameState(config), config);
    expect(result.ok && result.value.reports['fort_ashford']?.log.some((e) => e.reason === 'objectIncome')).toBe(false);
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

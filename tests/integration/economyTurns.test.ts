import { describe, expect, it } from 'vitest';
import { executeCommand } from '../../src/application/commands/commands';
import { resolveEconomyPhase } from '../../src/application/turn/economyPhase';
import { createInitialGameState, gameStateSchema, type GameState } from '../../src/domain/game/gameState';
import { housingCapacity } from '../../src/domain/settlement/capacity';
import { checkSettlementInvariants } from '../../src/domain/settlement/invariants';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import { logTotals, stockDelta } from '../fixtures/settlements';

const config = loadGameConfig();

/** Тимчасова заміна завершення ходу (Етап 4): економічна фаза + наступний хід. */
function playTurn(state: GameState) {
  const result = resolveEconomyPhase(state, config);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return { state: { ...result.value.state, turn: state.turn + 1 }, reports: result.value.reports };
}

describe('економіка за кілька ходів (MVP_ROADMAP.md Етап 2)', () => {
  it('20 ходів без дій гравця: інваріанти, житло, журнал, без дефіциту їжі', () => {
    let state = createInitialGameState(config);
    for (let turn = 1; turn <= 20; turn++) {
      const before = state.settlements[0]!;
      const played = playTurn(state);
      state = played.state;
      const after = state.settlements[0]!;
      const report = played.reports[after.id]!;

      expect(checkSettlementInvariants(after, config)).toEqual([]);
      expect(after.population.civilians).toBeLessThanOrEqual(housingCapacity(after, config));
      expect(logTotals(report.log)).toEqual(stockDelta(before.resources, after.resources));
      // Критерій балансу №1: стартове населення утримується працюючою фермою.
      expect(report.foodDeficit).toBe(false);
    }
    const settlement = state.settlements[0]!;
    expect(settlement.population.civilians).toBe(50);
    expect(state.turn).toBe(21);
  });

  it('звільнення фермерів призводить до дефіциту, повернення — до відновлення', () => {
    let state = createInitialGameState(config);
    // Їжа на складі 180: без фермерів запасу вистачить на кілька ходів.
    const unassigned = executeCommand(
      state,
      { type: 'UnassignWorker', settlementId: 'fort_ashford', buildingId: 'building-2', count: 10 },
      config,
    );
    if (!unassigned.ok) throw new Error('unassign failed');
    state = unassigned.value;

    let deficitTurn: number | null = null;
    for (let i = 0; i < 30 && deficitTurn === null; i++) {
      const played = playTurn(state);
      if (played.reports['fort_ashford']!.foodDeficit) deficitTurn = state.turn;
      state = played.state;
    }
    expect(deficitTurn).not.toBeNull();
    expect(state.settlements[0]!.resources.food).toBe(0);

    const reassigned = executeCommand(
      state,
      { type: 'AssignWorker', settlementId: 'fort_ashford', buildingId: 'building-2', count: 10 },
      config,
    );
    if (!reassigned.ok) throw new Error('reassign failed');
    const recovered = playTurn(reassigned.value);
    expect(recovered.reports['fort_ashford']!.foodDeficit).toBe(false);
    expect(recovered.state.settlements[0]!.resources.food).toBeGreaterThan(0);
  });

  it('стан гри проходить JSON round-trip і валідацію схеми', () => {
    const { state } = playTurn(createInitialGameState(config));
    const restored: unknown = JSON.parse(JSON.stringify(state));
    expect(restored).toEqual(state);
    expect(gameStateSchema.safeParse(restored).success).toBe(true);
  });
});

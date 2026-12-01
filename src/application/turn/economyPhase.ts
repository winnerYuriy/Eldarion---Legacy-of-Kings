import type { GameConfig } from '../../domain/config/gameConfig';
import {
  NO_ARMY_CONTEXT,
  resolveSettlementEconomy,
  type EconomyReport,
} from '../../domain/economy/settlementEconomy';
import type { GameState } from '../../domain/game/gameState';
import type { Settlement } from '../../domain/settlement/settlement';
import { domainError } from '../../domain/shared/errors';
import { fail, ok, type Result } from '../../domain/shared/result';
import type { Id } from '../../domain/shared/schema';

export interface EconomyPhaseResult {
  readonly state: GameState;
  /** Звіт кожного поселення — для журналу ходу в інтерфейсі. */
  readonly reports: Readonly<Record<Id, EconomyReport>>;
}

/**
 * Економічна фаза глобального ходу (TECHNICAL_DESIGN.md §8, кроки 5–7, 11)
 * для всіх поселень. Виконується рівно один раз за хід: повторний виклик
 * повертає PHASE_ALREADY_RESOLVED і нічого не нараховує.
 *
 * Армії, герой і захоплені об'єкти підключаться на Етапах 4–5 через EconomyContext.
 */
export function resolveEconomyPhase(state: GameState, config: GameConfig): Result<EconomyPhaseResult> {
  if (state.lastEconomyTurn >= state.turn) {
    return fail(domainError('PHASE_ALREADY_RESOLVED', { phase: 'economy', turn: state.turn }));
  }

  const settlements: Settlement[] = [];
  const reports: Record<Id, EconomyReport> = {};
  for (const settlement of state.settlements) {
    const outcome = resolveSettlementEconomy(settlement, config, NO_ARMY_CONTEXT);
    if (!outcome.ok) return outcome;
    settlements.push(outcome.value.settlement);
    reports[settlement.id] = outcome.value.report;
  }

  return ok({
    state: { ...state, settlements, lastEconomyTurn: state.turn },
    reports,
  });
}

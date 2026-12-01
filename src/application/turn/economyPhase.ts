import {
  NO_ARMY_CONTEXT,
  resolveSettlementEconomy,
  type EconomyContext,
  type EconomyReport,
} from '../../domain/economy/settlementEconomy';
import { findWorldObjectDefinition, type GameConfig } from '../../domain/config/gameConfig';
import { mainSettlementOf, type GameState } from '../../domain/game/gameState';
import type { Settlement } from '../../domain/settlement/settlement';
import { domainError } from '../../domain/shared/errors';
import { fail, ok, type Result } from '../../domain/shared/result';
import type { Id } from '../../domain/shared/schema';

/**
 * Що утримує й отримує поселення (GAME_BALANCE.md §3.3, §3.5, §12, §13): головне поселення
 * власника годує й платить усім його арміям, отримує дохід захоплених об'єктів і бонус
 * «Управління» героя. Інші поселення (після MVP) — лише власну економіку.
 */
export function economyContextFor(state: GameState, settlement: Settlement, config: GameConfig): EconomyContext {
  if (mainSettlementOf(state, settlement.ownerId)?.id !== settlement.id) return NO_ARMY_CONTEXT;
  return {
    armyStacks: state.armies.filter((a) => a.ownerId === settlement.ownerId).flatMap((a) => a.unitStacks),
    hasManagementSkill: state.heroes.some((h) => h.ownerId === settlement.ownerId && h.skills.includes('management')),
    objectIncomes: state.world.objects.flatMap((object) => {
      if (object.ownerId !== settlement.ownerId) return [];
      const income = findWorldObjectDefinition(config, object.definitionId)?.income;
      return income ? [{ objectId: object.id, resource: income.resource, amount: income.amount }] : [];
    }),
  };
}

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
 * Армії, герой і захоплені об'єкти враховуються через economyContextFor.
 */
export function resolveEconomyPhase(state: GameState, config: GameConfig): Result<EconomyPhaseResult> {
  if (state.lastEconomyTurn >= state.turn) {
    return fail(domainError('PHASE_ALREADY_RESOLVED', { phase: 'economy', turn: state.turn }));
  }

  const settlements: Settlement[] = [];
  const reports: Record<Id, EconomyReport> = {};
  for (const settlement of state.settlements) {
    const outcome = resolveSettlementEconomy(settlement, config, economyContextFor(state, settlement, config));
    if (!outcome.ok) return outcome;
    settlements.push(outcome.value.settlement);
    reports[settlement.id] = outcome.value.report;
  }

  return ok({
    state: { ...state, settlements, lastEconomyTurn: state.turn },
    reports,
  });
}

import type { GameConfig } from '../../domain/config/gameConfig';
import { progressConstruction } from '../../domain/construction/construction';
import type { EconomyReport } from '../../domain/economy/settlementEconomy';
import type { GameState } from '../../domain/game/gameState';
import type { ConstructionTask } from '../../domain/settlement/settlement';
import { ok, type Result } from '../../domain/shared/result';
import type { Id } from '../../domain/shared/schema';
import { resolveEconomyPhase } from './economyPhase';

export interface SettlementTurnReport {
  readonly economy: EconomyReport;
  readonly completedConstruction: readonly ConstructionTask[];
}

export interface TurnReport {
  /** Номер ходу, який щойно завершився. */
  readonly turn: number;
  readonly settlements: Readonly<Record<Id, SettlementTurnReport>>;
}

export interface EndTurnResult {
  readonly state: GameState;
  readonly report: TurnReport;
}

/**
 * Завершення ходу гравця (TECHNICAL_DESIGN.md §8). Поки реалізовано кроки, що
 * стосуються поселення:
 *   5–7, 11 — економічна фаза (виробництво, дохід, їжа, утримання, приріст);
 *   8 — будівельна черга;
 *   скидання лімітів ринку за хід;
 *   14–15 — наступний хід.
 * AI, найм, спорядження, події та перемога додаються на Етапах 4–7.
 */
export function endPlayerTurn(state: GameState, config: GameConfig): Result<EndTurnResult> {
  const economy = resolveEconomyPhase(state, config);
  if (!economy.ok) return economy;

  const reports: Record<Id, SettlementTurnReport> = {};
  const settlements = economy.value.state.settlements.map((settlement) => {
    const progress = progressConstruction(settlement, config);
    const economyReport = economy.value.reports[settlement.id];
    if (economyReport) {
      reports[settlement.id] = { economy: economyReport, completedConstruction: progress.completed };
    }
    return { ...progress.settlement, marketTradedThisTurn: {} };
  });

  return ok({
    state: { ...economy.value.state, settlements, turn: state.turn + 1 },
    report: { turn: state.turn, settlements: reports },
  });
}

import type { GameConfig } from '../../domain/config/gameConfig';
import { progressEquipment } from '../../domain/army/equipmentProduction';
import { progressRecruitment } from '../../domain/army/garrison';
import { progressConstruction } from '../../domain/construction/construction';
import type { EconomyReport } from '../../domain/economy/settlementEconomy';
import { MORALE_MIN } from '../../domain/army/unitStack';
import { movementAllowance, type GameState } from '../../domain/game/gameState';
import type { ConstructionTask, EquipmentOrder, RecruitmentOrder } from '../../domain/settlement/settlement';
import { ok, type Result } from '../../domain/shared/result';
import type { Id } from '../../domain/shared/schema';
import { resolveEconomyPhase } from './economyPhase';

/** Втрата моралі за хід через нестачу їжі чи золота (GAME_BALANCE.md §3.4, §3.5; I-23). */
const DEFICIT_MORALE_PENALTY = 5;

export interface SettlementTurnReport {
  readonly economy: EconomyReport;
  readonly completedConstruction: readonly ConstructionTask[];
  /** Готове спорядження цього ходу (крок 9). */
  readonly completedEquipment: readonly EquipmentOrder[];
  /** Новобранці, що прибули в гарнізон цього ходу (крок 10). */
  readonly completedRecruitment: readonly RecruitmentOrder[];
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
 *   9 — черги спорядження казарми й кузні;
 *   10 — черга найму: новобранці приходять у гарнізон;
 *   скидання лімітів ринку за хід;
 *   12 — мораль армій за нестачу їжі чи золота (−5 за хід, не більше, I-23);
 *   відновлення запасу руху армій (§11);
 *   14–15 — наступний хід.
 * AI, події та перемога додаються на Етапах 6–7.
 */
export function endPlayerTurn(state: GameState, config: GameConfig): Result<EndTurnResult> {
  const economy = resolveEconomyPhase(state, config);
  if (!economy.ok) return economy;

  const construction = new Map<Id, readonly ConstructionTask[]>();
  const equipment = new Map<Id, readonly EquipmentOrder[]>();
  const settlements = economy.value.state.settlements.map((settlement) => {
    const built = progressConstruction(settlement, config);
    const crafted = progressEquipment(built.settlement, config);
    construction.set(settlement.id, built.completed);
    equipment.set(settlement.id, crafted.completed);
    return { ...crafted.settlement, marketTradedThisTurn: {} };
  });
  const recruitment = progressRecruitment({ ...economy.value.state, settlements }, config);

  const reports: Record<Id, SettlementTurnReport> = {};
  for (const settlement of settlements) {
    const economyReport = economy.value.reports[settlement.id];
    if (!economyReport) continue;
    reports[settlement.id] = {
      economy: economyReport,
      completedConstruction: construction.get(settlement.id) ?? [],
      completedEquipment: equipment.get(settlement.id) ?? [],
      completedRecruitment: recruitment.completed[settlement.id] ?? [],
    };
  }

  // Мораль: −5 за хід, якщо бракує їжі або золота на утримання; обидві нестачі
  // разом теж дають лише −5 (I-23).
  const moralePenalty = new Map<Id, number>();
  for (const settlement of economy.value.state.settlements) {
    const report = economy.value.reports[settlement.id];
    if (report && (report.foodDeficit || report.goldDeficit)) moralePenalty.set(settlement.ownerId, DEFICIT_MORALE_PENALTY);
  }
  const heroes = recruitment.state.heroes;
  const armies = recruitment.state.armies.map((army) => {
    const penalty = moralePenalty.get(army.ownerId) ?? 0;
    return {
      ...army,
      movementRemaining: movementAllowance(army, heroes, config),
      unitStacks:
        penalty === 0
          ? army.unitStacks
          : army.unitStacks.map((stack) => ({ ...stack, morale: Math.max(MORALE_MIN, stack.morale - penalty) })),
    };
  });

  return ok({
    state: { ...recruitment.state, armies, turn: state.turn + 1 },
    report: { turn: state.turn, settlements: reports },
  });
}

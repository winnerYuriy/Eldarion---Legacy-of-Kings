import type { GameConfig } from '../../domain/config/gameConfig';
import { progressOrders } from '../../domain/army/garrison';
import { progressConstruction } from '../../domain/construction/construction';
import type { EconomyReport } from '../../domain/economy/settlementEconomy';
import { MORALE_MIN } from '../../domain/army/unitStack';
import { movementAllowance, type GameState } from '../../domain/game/gameState';
import type { ConstructionTask, EquipmentOrder, RecruitmentOrder } from '../../domain/settlement/settlement';
import { domainError } from '../../domain/shared/errors';
import { fail, ok, type Result } from '../../domain/shared/result';
import type { Id } from '../../domain/shared/schema';
import { resolveEconomyPhase } from './economyPhase';
import { checkTimeLimit, fireTurnEvents, pendingChoice, updateCampaign } from '../../domain/campaign/campaign';
import { runEnemyTurn } from './enemyTurn';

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
 *   скидання лімітів ринку за хід;
 *   12 — мораль армій за нестачу їжі чи золота (−5 за хід, не більше, I-23);
 *   відновлення запасу руху армій (§11) і героя після поразки (§13);
 *   9–10 — черги казарми й кузні: спорядження на склад, новобранці в гарнізон.
 *          Ідуть після моралі, щоб новобранців цього ходу штраф не зачепив (I-25);
 *   14–15 — наступний хід;
 *   кампанія (Етап 7, I-27): після останнього ходу без обов'язкових цілей — поразка;
 *   інакше події нового ходу (набіг з'являється), потім хід суперників на карті
 *   (може почати битву, яку гравець проводить до своїх дій) і перевірка цілей.
 */
export function endPlayerTurn(state: GameState, config: GameConfig): Result<EndTurnResult> {
  if (state.activeBattle) return fail(domainError('BATTLE_IN_PROGRESS', { battleId: state.activeBattle.id }));
  if (state.campaign.result !== 'inProgress') return fail(domainError('CAMPAIGN_OVER', { result: state.campaign.result }));
  const choice = pendingChoice(state, config);
  if (choice) return fail(domainError('EVENT_PENDING', { eventId: choice }));
  const economy = resolveEconomyPhase(state, config);
  if (!economy.ok) return economy;

  const construction = new Map<Id, readonly ConstructionTask[]>();
  const settlements = economy.value.state.settlements.map((settlement) => {
    const built = progressConstruction(settlement, config);
    construction.set(settlement.id, built.completed);
    return { ...built.settlement, marketTradedThisTurn: {} };
  });

  // Мораль: −5 за хід, якщо бракує їжі або золота на утримання; обидві нестачі
  // разом теж дають лише −5 (I-23).
  const moralePenalty = new Map<Id, number>();
  for (const settlement of economy.value.state.settlements) {
    const report = economy.value.reports[settlement.id];
    if (report && (report.foodDeficit || report.goldDeficit)) moralePenalty.set(settlement.ownerId, DEFICIT_MORALE_PENALTY);
  }
  const heroes = economy.value.state.heroes;
  // Відновлення героя після знищення армії (§13): запас руху рахується до зменшення лічильника.
  const recovered = heroes.map((hero) =>
    hero.recoveryTurnsRemaining > 0 ? { ...hero, recoveryTurnsRemaining: hero.recoveryTurnsRemaining - 1 } : hero,
  );
  const armies = economy.value.state.armies.map((army) => {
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

  const orders = progressOrders({ ...economy.value.state, settlements, armies, heroes: recovered }, config);

  const reports: Record<Id, SettlementTurnReport> = {};
  for (const settlement of settlements) {
    const economyReport = economy.value.reports[settlement.id];
    if (!economyReport) continue;
    const completed = orders.completed[settlement.id];
    reports[settlement.id] = {
      economy: economyReport,
      completedConstruction: construction.get(settlement.id) ?? [],
      completedEquipment: completed?.equipment ?? [],
      completedRecruitment: completed?.recruitment ?? [],
    };
  }

  const report = { turn: state.turn, settlements: reports };
  const limited = checkTimeLimit(orders.state, config);
  if (limited.campaign.result !== 'inProgress') return ok({ state: limited, report });

  const enemy = runEnemyTurn(fireTurnEvents({ ...orders.state, turn: state.turn + 1 }, config), config);
  if (!enemy.ok) return enemy;
  return ok({ state: updateCampaign(enemy.value, config), report });
}

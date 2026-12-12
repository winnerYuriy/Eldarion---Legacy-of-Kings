import type { GameConfig } from '../../domain/config/gameConfig';
import type { BanditUpgrade, Difficulty } from '../../domain/campaign/difficulty';
import type { CampaignState, ObjectiveStatus } from '../../domain/campaign/campaignDefinition';
import { mainSettlementOf, type GameState } from '../../domain/game/gameState';
import type { Id } from '../../domain/shared/schema';

export interface ObjectiveView {
  readonly id: Id;
  readonly required: boolean;
  readonly status: Exclude<ObjectiveStatus, 'hidden'>;
}

export interface CampaignEventView {
  readonly id: Id;
  /** Варіанти вибору; порожньо — подію просто закривають. */
  readonly choices: readonly Id[];
}

export interface CampaignView {
  readonly turn: number;
  readonly maxTurns: number;
  readonly difficulty: Difficulty;
  readonly banditUpgrade: BanditUpgrade;
  /** Видимі цілі в порядку сценарію. */
  readonly objectives: readonly ObjectiveView[];
  /** Подія, яку треба показати гравцю зараз (перша в черзі). */
  readonly event: CampaignEventView | null;
  readonly result: CampaignState['result'];
  readonly defeatReason: CampaignState['defeatReason'];
  /** Підсумки для вікна завершення місії. */
  readonly summary: {
    readonly heroName: string;
    readonly turns: number;
    readonly population: number;
    readonly tier: number;
    readonly objectivesDone: number;
    readonly objectivesTotal: number;
  };
}

/** Стан місії для інтерфейсу: цілі, поточна подія, результат (SCENARIO_01.md §5–§7). */
export function getCampaignView(state: GameState, config: GameConfig): CampaignView {
  const campaign = state.campaign;
  const definition = config.scenario.campaign;
  const objectives = definition.objectives.flatMap((objective): ObjectiveView[] => {
    const status = campaign.objectives[objective.id] ?? (objective.initiallyActive ? 'active' : 'hidden');
    return status === 'hidden' ? [] : [{ id: objective.id, required: objective.required, status }];
  });
  const eventId = campaign.pendingEventIds[0];
  const event = eventId ? definition.events.find((e) => e.id === eventId) : undefined;
  const settlement = mainSettlementOf(state, config.scenario.playerId);
  return {
    turn: state.turn,
    maxTurns: definition.maxTurns,
    difficulty: state.difficulty,
    banditUpgrade: config.difficulty[state.difficulty].banditUpgrade,
    objectives,
    event: event ? { id: event.id, choices: event.choices.map((c) => c.id) } : null,
    result: campaign.result,
    defeatReason: campaign.defeatReason,
    summary: {
      heroName: state.heroes[0]?.name ?? '',
      turns: campaign.endedOnTurn ?? state.turn,
      population: settlement?.population.civilians ?? 0,
      tier: settlement?.tier ?? 1,
      objectivesDone: objectives.filter((o) => o.status === 'completed').length,
      objectivesTotal: objectives.length,
    },
  };
}

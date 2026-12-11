import type { GameConfig } from '../../src/domain/config/gameConfig';
import type { GameSession } from '../../src/application/session/gameSession';

/**
 * Завершує хід, як зробив би гравець: спершу закриває вікна подій місії
 * (на вибір перебіжчика — «прогнати», щоб не змінювати населення).
 */
export function endTurnClosingEvents(session: GameSession) {
  for (const eventId of session.getSnapshot().state.campaign.pendingEventIds) {
    const choiceId = eventId === 'ev_deserter' ? 'reject' : null;
    const result = session.execute({ type: 'ResolveEvent', eventId, choiceId });
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
  }
  return session.endTurn();
}

/**
 * Конфігурація без подій місії й без ліміту ходів — для довгих тестів економіки
 * й будівництва, де набіг розбійників і поразка за часом лише заважали б.
 */
export function withoutCampaignPressure(config: GameConfig): GameConfig {
  return {
    ...config,
    scenario: { ...config.scenario, campaign: { ...config.scenario.campaign, maxTurns: 1000, events: [] } },
  };
}

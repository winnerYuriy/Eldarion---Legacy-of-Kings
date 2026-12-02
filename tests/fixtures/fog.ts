import type { GameState } from '../../src/domain/game/gameState';

/** Стан без туману війни: уся карта розвідана (для тестів руху, де туман не є предметом перевірки). */
export function revealAll(state: GameState): GameState {
  return { ...state, explored: '1'.repeat(state.world.width * state.world.height) };
}

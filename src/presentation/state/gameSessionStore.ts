import { createContext, useContext, useSyncExternalStore } from 'react';
import { createGameSession, type GameSession, type GameSessionSnapshot } from '../../application/session/gameSession';
import type { GameConfig } from '../../domain/config/gameConfig';
import { createInitialGameState, type NewGameOptions } from '../../domain/game/gameState';

/**
 * Зв'язок Presentation з ігровою сесією Application Layer.
 * Сесія — єдине джерело істини про гру; React лише підписується на її знімки.
 */

/** Валідована конфігурація гри; надає корінь застосунку (src/app). */
export const GameConfigContext = createContext<GameConfig | null>(null);

export function useGameConfig(): GameConfig {
  const config = useContext(GameConfigContext);
  if (!config) throw new Error('GameConfigContext не надано — оберніть застосунок у провайдер');
  return config;
}

let current: GameSession | null = null;
const listeners = new Set<() => void>();

function subscribeToSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Починає нову кампанію з чистого стартового стану (з іменем героя з вікна «Нова гра»). */
export function startNewGameSession(config: GameConfig, options: NewGameOptions = {}): GameSession {
  current = createGameSession(config, createInitialGameState(config, options));
  listeners.forEach((listener) => listener());
  return current;
}

export function useCurrentGameSession(): GameSession | null {
  return useSyncExternalStore(subscribeToSession, () => current);
}

export function useGameSnapshot(session: GameSession): GameSessionSnapshot {
  return useSyncExternalStore(session.subscribe, session.getSnapshot);
}

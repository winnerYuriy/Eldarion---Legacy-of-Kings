import { createContext, useContext, useSyncExternalStore } from 'react';
import { createSaveRecord, type SaveRecord, type SaveStore } from '../../application/save/saveGame';
import { createGameSession, type GameSession, type GameSessionSnapshot } from '../../application/session/gameSession';
import type { GameConfig } from '../../domain/config/gameConfig';
import { createInitialGameState, type GameState, type NewGameOptions } from '../../domain/game/gameState';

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

/** Сховище збережень; надає корінь застосунку (src/app). null — без збережень (тести). */
export const SaveStoreContext = createContext<SaveStore | null>(null);

export function useSaveStore(): SaveStore | null {
  return useContext(SaveStoreContext);
}

let current: GameSession | null = null;
const listeners = new Set<() => void>();

function subscribeToSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function autosaveTo(store: SaveStore | null, config: GameConfig) {
  if (!store) return undefined;
  return (state: GameState) =>
    store.write(createSaveRecord(state, config, { gameVersion: __APP_VERSION__, savedAt: new Date().toISOString() }));
}

function begin(config: GameConfig, state: GameState, store: SaveStore | null): GameSession {
  current = createGameSession(config, state, { autosave: autosaveTo(store, config) });
  listeners.forEach((listener) => listener());
  return current;
}

/** Починає нову кампанію з чистого стартового стану (з іменем героя з вікна «Нова гра»). */
export function startNewGameSession(config: GameConfig, options: NewGameOptions = {}, store: SaveStore | null = null): GameSession {
  return begin(config, createInitialGameState(config, options), store);
}

/** Продовжує кампанію з перевіреного збереження (вікно «Продовжити»). */
export function resumeGameSession(config: GameConfig, record: SaveRecord, store: SaveStore | null = null): GameSession {
  return begin(config, record.state, store);
}

export function useCurrentGameSession(): GameSession | null {
  return useSyncExternalStore(subscribeToSession, () => current);
}

export function useGameSnapshot(session: GameSession): GameSessionSnapshot {
  return useSyncExternalStore(session.subscribe, session.getSnapshot);
}

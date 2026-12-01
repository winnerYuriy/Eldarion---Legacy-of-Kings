import type { GameConfig } from '../../domain/config/gameConfig';
import { createInitialGameState, type GameState } from '../../domain/game/gameState';
import type { Result } from '../../domain/shared/result';
import { executeCommand } from '../commands/commands';
import { endPlayerTurn, type TurnReport } from '../turn/endTurn';

export interface GameSessionSnapshot {
  readonly state: GameState;
  /** Звіт останнього завершеного ходу; null — ще жодного ходу не завершено. */
  readonly lastReport: TurnReport | null;
}

/**
 * Сховище ігрового стану Application Layer (TECHNICAL_DESIGN.md §3.5):
 * єдине джерело істини про гру. Presentation лише читає знімок і надсилає команди.
 * Знімок незмінний: кожна зміна створює новий об'єкт, тож підписники бачать зміну за посиланням.
 */
export interface GameSession {
  getSnapshot(): GameSessionSnapshot;
  subscribe(listener: () => void): () => void;
  execute(command: unknown): Result<GameState>;
  endTurn(): Result<TurnReport>;
  readonly config: GameConfig;
}

export function createGameSession(
  config: GameConfig,
  initialState: GameState = createInitialGameState(config),
): GameSession {
  let snapshot: GameSessionSnapshot = { state: initialState, lastReport: null };
  const listeners = new Set<() => void>();
  const publish = (next: GameSessionSnapshot) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  return {
    config,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    execute(command) {
      const result = executeCommand(snapshot.state, command, config);
      if (result.ok) publish({ ...snapshot, state: result.value });
      return result;
    },
    endTurn() {
      const result = endPlayerTurn(snapshot.state, config);
      if (!result.ok) return result;
      publish({ state: result.value.state, lastReport: result.value.report });
      return { ok: true, value: result.value.report };
    },
  };
}

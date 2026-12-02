import type { GameConfig } from '../../domain/config/gameConfig';
import { createInitialGameState, type GameState } from '../../domain/game/gameState';
import type { Result } from '../../domain/shared/result';
import { executeCommand } from '../commands/commands';
import { endPlayerTurn, type TurnReport } from '../turn/endTurn';

export interface GameSessionSnapshot {
  readonly state: GameState;
  /** Звіт останнього завершеного ходу; null — ще жодного ходу не завершено. */
  readonly lastReport: TurnReport | null;
  /** Результат останнього автозбереження: для якого ходу й чи вдалося; null — ще не було. */
  readonly lastAutosave: { readonly turn: number; readonly ok: boolean } | null;
}

export interface GameSessionOptions {
  /**
   * Автозбереження після кожного успішного «Завершити хід» (I-24): отримує стан
   * на початку нового ходу; повертає, чи вдалося зберегти.
   */
  readonly autosave?: (state: GameState) => boolean;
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

/** Збій сховища не має зупиняти гру: хід уже завершено, збереження лише не вдалося. */
function safely(save: () => boolean): boolean {
  try {
    return save();
  } catch {
    return false;
  }
}

export function createGameSession(
  config: GameConfig,
  initialState: GameState = createInitialGameState(config),
  options: GameSessionOptions = {},
): GameSession {
  let snapshot: GameSessionSnapshot = { state: initialState, lastReport: null, lastAutosave: null };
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
      const state = result.value.state;
      const lastAutosave = options.autosave ? { turn: state.turn, ok: safely(() => options.autosave?.(state) ?? false) } : snapshot.lastAutosave;
      publish({ state, lastReport: result.value.report, lastAutosave });
      return { ok: true, value: result.value.report };
    },
  };
}

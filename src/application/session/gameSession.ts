import { startCampaign } from '../../domain/campaign/campaign';
import { finishQueuedConstruction } from '../../domain/construction/construction';
import type { GameConfig } from '../../domain/config/gameConfig';
import { createInitialGameState, type GameState } from '../../domain/game/gameState';
import type { Result } from '../../domain/shared/result';
import { executeCommand } from '../commands/commands';
import { endPlayerTurn, type TurnReport } from '../turn/endTurn';

export interface GameSessionSnapshot {
  readonly state: GameState;
  /** Звіт останнього завершеного ходу; null — ще жодного ходу не завершено. */
  readonly lastReport: TurnReport | null;
  /** Останнє автозбереження не вдалося (сховище недоступне чи переповнене). */
  readonly autosaveFailed: boolean;
}

export interface GameSessionOptions {
  /**
   * Автозбереження після кожної успішної дії та кожного «Завершити хід» (I-24):
   * отримує новий стан; повертає, чи вдалося зберегти. Гра не чекає на запис.
   */
  readonly autosave?: (state: GameState) => Promise<boolean>;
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
  options: GameSessionOptions = {},
): GameSession {
  // Нова гра чи збереження: стара будівельна черга добудовується (I-28), далі цілі місії
  // й події поточного ходу (вступ Яреми на 1-му ході).
  const loaded = withFinishedConstruction(initialState, config);
  let snapshot: GameSessionSnapshot = { state: startCampaign(loaded, config), lastReport: null, autosaveFailed: false };
  const listeners = new Set<() => void>();
  const publish = (next: GameSessionSnapshot) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  // Автозбереження після кожної вдалої дії та кожного «Завершити хід» (I-24, правило 7).
  // Гра не чекає на запис; збій сховища не зупиняє гру, лише вмикає позначку в знімку.
  const autosave = (state: GameState) => {
    if (!options.autosave) return;
    let saving: Promise<boolean>;
    try {
      saving = options.autosave(state);
    } catch {
      saving = Promise.resolve(false);
    }
    void saving
      .catch(() => false)
      .then((ok) => {
        if (snapshot.autosaveFailed === !ok) return;
        publish({ ...snapshot, autosaveFailed: !ok });
      });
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
      if (!result.ok) return result;
      publish({ ...snapshot, state: result.value });
      autosave(result.value);
      return result;
    },
    endTurn() {
      const result = endPlayerTurn(snapshot.state, config);
      if (!result.ok) return result;
      const state = result.value.state;
      publish({ ...snapshot, state, lastReport: result.value.report });
      autosave(state);
      return { ok: true, value: result.value.report };
    },
  };
}

/** Старі збереження: будівельну чергу кожного поселення добудовано одразу (I-28). */
function withFinishedConstruction(state: GameState, config: GameConfig): GameState {
  return { ...state, settlements: state.settlements.map((settlement) => finishQueuedConstruction(settlement, config)) };
}

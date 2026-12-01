import { z } from 'zod';
import type { GameConfig } from '../config/gameConfig';
import { createInitialSettlement } from '../settlement/initialSettlement';
import { settlementSchema, type Settlement } from '../settlement/settlement';
import { idSchema, nonNegativeIntSchema, positiveIntSchema, type Id } from '../shared/schema';

/** Поточна версія формату стану (TECHNICAL_DESIGN.md §12). */
export const GAME_STATE_SCHEMA_VERSION = 1;

/**
 * Глобальний стан гри (TECHNICAL_DESIGN.md §6).
 *
 * Поля додаються поетапно: світ, герой, армії, кампанія, RNG і битва
 * з'являться на Етапах 4–7; до Етапу 8 (збереження) формат може змінюватися
 * без міграцій.
 */
export const gameStateSchema = z.object({
  schemaVersion: z.literal(GAME_STATE_SCHEMA_VERSION),
  turn: positiveIntSchema,
  activePlayerId: idSchema,
  settlements: z.array(settlementSchema),
  /** Хід, для якого вже виконано економічну фазу; захищає від повторного нарахування (§8). */
  lastEconomyTurn: nonNegativeIntSchema,
  /** Лічильник для детермінованих ID нових сутностей (споруд тощо). */
  nextId: positiveIntSchema,
});
export type GameState = z.infer<typeof gameStateSchema>;

export function createInitialGameState(config: GameConfig): GameState {
  const settlement = createInitialSettlement(config);
  return {
    schemaVersion: GAME_STATE_SCHEMA_VERSION,
    turn: 1,
    activePlayerId: settlement.ownerId,
    settlements: [settlement],
    lastEconomyTurn: 0,
    nextId: 1,
  };
}

export function findSettlement(state: GameState, settlementId: Id): Settlement | undefined {
  return state.settlements.find((settlement) => settlement.id === settlementId);
}

export function replaceSettlement(state: GameState, settlement: Settlement): GameState {
  return {
    ...state,
    settlements: state.settlements.map((s) => (s.id === settlement.id ? settlement : s)),
  };
}

/** Видає новий унікальний ID і повертає стан із наступним значенням лічильника. */
export function allocateId(state: GameState, prefix: string): { id: Id; state: GameState } {
  return { id: `${prefix}-${state.nextId}`, state: { ...state, nextId: state.nextId + 1 } };
}

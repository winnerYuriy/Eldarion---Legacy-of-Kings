import { z } from 'zod';
import type { GameConfig } from '../../domain/config/gameConfig';
import { gameStateSchema, type GameState } from '../../domain/game/gameState';
import { idSchema, positiveIntSchema } from '../../domain/shared/schema';

/*
 * Збереження гри (TECHNICAL_DESIGN.md §12). Поки є лише автозбереження після кожного
 * «Завершити хід» і кожної дії (I-24); три ручні слоти й IndexedDB — Етап 8. Формат версіонується,
 * перед завантаженням запис проходить Zod-валідацію; пошкоджений запис не завантажується.
 */

export const SAVE_FORMAT_VERSION = 1;

export const saveRecordSchema = z.object({
  formatVersion: z.literal(SAVE_FORMAT_VERSION),
  gameVersion: z.string(),
  /** ISO-рядок дати й часу збереження. */
  savedAt: z.string(),
  slot: z.literal('auto'),
  /** Що показати у вікні «Продовжити», не розбираючи весь стан. */
  summary: z.object({
    scenarioId: idSchema,
    heroName: z.string(),
    turn: positiveIntSchema,
  }),
  state: gameStateSchema,
});
export type SaveRecord = z.infer<typeof saveRecordSchema>;

/** Порт сховища збережень; реалізація — в Infrastructure (файл `avtosave` в OPFS браузера). */
export interface SaveStore {
  /** Атомарно перезаписує автозбереження; false — сховище недоступне або переповнене. */
  write(record: SaveRecord): Promise<boolean>;
  /** Сирі дані автозбереження; undefined — збереження немає. */
  read(): Promise<unknown>;
}

export interface SaveMeta {
  readonly gameVersion: string;
  readonly savedAt: string;
}

export function createSaveRecord(state: GameState, config: GameConfig, meta: SaveMeta): SaveRecord {
  const hero = state.heroes.find((h) => h.ownerId === state.activePlayerId);
  return {
    formatVersion: SAVE_FORMAT_VERSION,
    gameVersion: meta.gameVersion,
    savedAt: meta.savedAt,
    slot: 'auto',
    summary: { scenarioId: config.scenario.id, heroName: hero?.name ?? '', turn: state.turn },
    state,
  };
}

export type SaveReadResult =
  | { readonly status: 'empty' }
  | { readonly status: 'corrupted' }
  | { readonly status: 'ok'; readonly record: SaveRecord };

/** Читає й перевіряє автозбереження: схема, сценарій і розмір карти мають збігатися з конфігурацією. */
export async function readSave(store: SaveStore, config: GameConfig): Promise<SaveReadResult> {
  const raw = await store.read();
  if (raw === undefined) return { status: 'empty' };
  const parsed = saveRecordSchema.safeParse(raw);
  if (!parsed.success) return { status: 'corrupted' };
  const { state, summary } = parsed.data;
  const cells = config.scenario.map.width * config.scenario.map.height;
  const consistent =
    summary.scenarioId === config.scenario.id &&
    state.world.width === config.scenario.map.width &&
    state.world.height === config.scenario.map.height &&
    state.world.tiles.length === cells &&
    state.explored.length === cells;
  return consistent ? { status: 'ok', record: parsed.data } : { status: 'corrupted' };
}

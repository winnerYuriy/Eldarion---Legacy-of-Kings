import { z } from 'zod';
import { nonNegativeIntSchema, positiveIntSchema } from '../shared/schema';

/** Складність нової гри (I-28; GAME_BALANCE.md §11.2). Впливає лише на посилення розбійників. */
export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export const difficultySchema = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof difficultySchema>;

/** Одноразове посилення кожного бійця розбійників. */
export const banditUpgradeSchema = z.object({
  /** Початок якого ходу. */
  turn: positiveIntSchema,
  /** Надбавка до HP, відсотки. */
  hpPercent: nonNegativeIntSchema,
  attack: nonNegativeIntSchema,
  armor: nonNegativeIntSchema,
});
export type BanditUpgrade = z.infer<typeof banditUpgradeSchema>;

const levelSchema = z.object({ banditUpgrade: banditUpgradeSchema });
export const difficultyRulesSchema = z.object({ easy: levelSchema, normal: levelSchema, hard: levelSchema });

/** Позначка кампанії: армії цього власника загартовані — і наявні, і ті, що з'являться пізніше. */
export function hardenedFlag(ownerId: string): string {
  return `hardened:${ownerId}`;
}

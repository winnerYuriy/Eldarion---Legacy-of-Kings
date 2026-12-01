import { z } from 'zod';
import { idSchema, positiveIntSchema } from '../shared/schema';

/** Межі моралі (GAME_BALANCE.md §9.6). */
export const MORALE_MIN = 0;
export const MORALE_MAX = 100;

/** Загін на глобальній карті (TECHNICAL_DESIGN.md §6). */
export const unitStackSchema = z.object({
  id: idSchema,
  unitTypeId: idSchema,
  count: positiveIntSchema,
  morale: z.int().min(MORALE_MIN).max(MORALE_MAX),
});
export type UnitStack = z.infer<typeof unitStackSchema>;

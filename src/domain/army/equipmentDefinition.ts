import { z } from 'zod';
import { resourceBundleSchema } from '../economy/resources';
import { idSchema, positiveIntSchema } from '../shared/schema';

/** Рецепт спорядження (GAME_BALANCE.md §7). */
export const equipmentDefinitionSchema = z.object({
  id: idSchema,
  /** Будівля-виробник: казарма або кузня. */
  producedAt: idSchema,
  /** Витрати на один предмет. */
  cost: resourceBundleSchema,
  /** Тривалість виготовлення одного предмета одним працівником, у ходах. */
  time: positiveIntSchema,
});
export type EquipmentDefinition = z.infer<typeof equipmentDefinitionSchema>;

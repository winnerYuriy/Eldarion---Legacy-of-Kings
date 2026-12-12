import { z } from 'zod';
import { resourceBundleSchema } from '../economy/resources';
import { idSchema, nonNegativeIntSchema, positiveIntSchema, tierSchema } from '../shared/schema';

/** Визначення типу юніта; характеристики — на одного бійця (GAME_BALANCE.md §8). */
export const unitDefinitionSchema = z.object({
  id: idSchema,
  /** Рівень поселення, з якого юніт стає доступним за природною прогресією. */
  tier: tierSchema,
  hp: positiveIntSchema,
  attack: positiveIntSchema,
  armor: nonNegativeIntSchema,
  movement: positiveIntSchema,
  range: positiveIntSchema,
  /** Вартість найму одного бійця. */
  recruitCost: resourceBundleSchema,
  /**
   * Їжа на одного бійця за хід. Дробове значення допустиме: сума по загонах
   * округлюється вгору (GAME_BALANCE.md §3.3).
   */
  foodPerTurn: z.number().nonnegative().max(100),
  /** Спорядження, потрібне на кожного бійця; null — не потрібне. */
  equipmentId: idSchema.nullable(),
  /** Будівля, що наймає юніт. */
  recruitedAt: idSchema,
  /** Інші будівлі, що мають бути активними для найму (юнітам рівня II — кузня, I-25). */
  requiredBuildings: z.array(idSchema).default([]),
  /** Базовий юніт, покращеною версією якого є цей (I-28); null — це базовий юніт. */
  upgradeOf: idSchema.nullable().default(null),
});
export type UnitDefinition = z.infer<typeof unitDefinitionSchema>;

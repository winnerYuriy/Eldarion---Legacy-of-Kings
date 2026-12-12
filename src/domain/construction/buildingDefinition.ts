import { z } from 'zod';
import { resourceBundleSchema, resourceTypeSchema } from '../economy/resources';
import { idSchema, nonNegativeIntSchema, positiveIntSchema, tierSchema } from '../shared/schema';

/**
 * Виробництво ресурсу працівниками: кожні `perWorkers` працівників дають
 * `amount` одиниць за хід; неповні групи нічого не дають (GAME_BALANCE.md §5.1).
 * Ферма: 2 їжі на 1 працівника. Залізна шахта: 1 залізо на 2 працівників.
 */
export const resourceOutputSchema = z.object({
  resource: resourceTypeSchema,
  amount: positiveIntSchema,
  perWorkers: positiveIntSchema,
  /** Виробництво не зменшується під час дефіциту їжі — ферми (GAME_BALANCE.md §3.4). */
  deficitExempt: z.boolean().optional(),
});
export type ResourceOutput = z.infer<typeof resourceOutputSchema>;

/** Дохід золота ратуші: base + floor(civilians / perCivilians) (GAME_BALANCE.md §3.5). */
export const goldIncomeSchema = z.object({
  base: nonNegativeIntSchema,
  perCivilians: positiveIntSchema,
});
export type GoldIncome = z.infer<typeof goldIncomeSchema>;

/**
 * Виготовлення спорядження (GAME_BALANCE.md §7.1). Якщо задано `fixedWorkers`,
 * будівля виробляє так, ніби має стільки працівників (казарма); інакше
 * рахуються призначені працівники (кузня).
 */
export const craftingSchema = z.object({
  fixedWorkers: positiveIntSchema.optional(),
});
export type Crafting = z.infer<typeof craftingSchema>;

/** Визначення типу будівлі (GAME_BALANCE.md §5). */
export const buildingDefinitionSchema = z.object({
  id: idSchema,
  tier: tierSchema,
  cost: resourceBundleSchema,
  /** Чи можна звести будівлю (ратуша існує від початку й не будується). */
  buildable: z.boolean().default(true),
  /** Чи покращується окремо (ратуша росте разом із фортецею, I-28). */
  upgradeable: z.boolean().default(true),
  maxWorkers: nonNegativeIntSchema,
  /** Максимальна кількість таких будівель у поселенні; відсутнє — без обмеження. */
  maxPerSettlement: positiveIntSchema.optional(),
  /** Чи можна демонтувати (ратушу — ні, GAME_BALANCE.md §4.2). */
  demolishable: z.boolean(),
  output: resourceOutputSchema.optional(),
  goldIncome: goldIncomeSchema.optional(),
  /** Місця житла (GAME_BALANCE.md §3.2). */
  housing: nonNegativeIntSchema.optional(),
  /** Додаткова місткість складу для кожного ресурсу (GAME_BALANCE.md §5.3). */
  storageBonus: nonNegativeIntSchema.optional(),
  crafting: craftingSchema.optional(),
  /** Будівля наймає війська (GAME_BALANCE.md §8.1). */
  recruitment: z.boolean().optional(),
  /** Будівля дає доступ до ринку (GAME_BALANCE.md §5.4). */
  market: z.boolean().optional(),
});
export type BuildingDefinition = z.infer<typeof buildingDefinitionSchema>;

import { z } from 'zod';
import { positiveIntSchema, tierSchema } from '../shared/schema';

/** Параметри будівництва (GAME_BALANCE.md §4, §5.2, §6). */
export const constructionRulesSchema = z.object({
  /** Максимум завдань у будівельній черзі, включно з поточним (§5.2). */
  maxQueueLength: positiveIntSchema,
  /** Найвищий рівень поселення, доступний у поточній версії гри (B-03: у MVP — II). */
  maxSettlementTier: tierSchema,
  /** Частка вартості, що повертається під час демонтажу (§4.2). */
  demolishRefundRate: z.number().min(0).max(1),
});
export type ConstructionRules = z.infer<typeof constructionRulesSchema>;

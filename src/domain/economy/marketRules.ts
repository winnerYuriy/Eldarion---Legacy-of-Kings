import { z } from 'zod';
import { positiveIntSchema } from '../shared/schema';
import { resourceTypeSchema } from './resources';

/** Ціна ресурсу на ринку в золоті за одиницю (GAME_BALANCE.md §5.4). */
export const marketPriceSchema = z.object({
  sell: positiveIntSchema,
  buy: positiveIntSchema,
});
export type MarketPrice = z.infer<typeof marketPriceSchema>;

export const marketRulesSchema = z.object({
  /** Ліміт одиниць кожного ресурсу за хід, сумарно для купівлі й продажу (§5.4, I-19). */
  limitPerResourcePerTurn: positiveIntSchema,
  /** Ціни; ресурс без ціни (золото) не торгується. */
  prices: z.partialRecord(resourceTypeSchema, marketPriceSchema),
});
export type MarketRules = z.infer<typeof marketRulesSchema>;

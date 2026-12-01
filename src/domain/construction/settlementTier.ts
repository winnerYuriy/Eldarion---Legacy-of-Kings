import { z } from 'zod';
import { resourceBundleSchema } from '../economy/resources';
import { idSchema, nonNegativeIntSchema, positiveIntSchema, tierSchema } from '../shared/schema';

/** Вимоги й вартість переходу на рівень (GAME_BALANCE.md §6). */
export const tierUpgradeSchema = z.object({
  cost: resourceBundleSchema,
  time: positiveIntSchema,
  /** Мінімум активних будівель, включно з обов'язковими. */
  minActiveBuildings: nonNegativeIntSchema,
  requiredBuildingIds: z.array(idSchema),
  /** Потрібна сюжетна умова (рівень IV). */
  requiresStoryCondition: z.boolean(),
});
export type TierUpgrade = z.infer<typeof tierUpgradeSchema>;

/** Рівень поселення та його слоти (GAME_BALANCE.md §4). */
export const settlementTierSchema = z.object({
  tier: tierSchema,
  totalSlots: positiveIntSchema,
  openSlotsAtStart: positiveIntSchema,
  /** Перехід із попереднього рівня; для рівня I відсутній. */
  upgrade: tierUpgradeSchema.optional(),
});
export type SettlementTier = z.infer<typeof settlementTierSchema>;

/**
 * Відкриття заблокованих слотів за ресурси (GAME_BALANCE.md §4.1):
 * n-те відкриття в межах рівня коштує baseCost × growthFactor^(n−1) з округленням.
 */
export const slotUnlockSchema = z.object({
  baseCost: resourceBundleSchema,
  time: positiveIntSchema,
  growthFactor: z.number().min(1).max(10),
});
export type SlotUnlock = z.infer<typeof slotUnlockSchema>;

import { z } from 'zod';
import { positiveIntSchema } from '../shared/schema';

/** Загальні економічні параметри (GAME_BALANCE.md §3, §13). */
export const economyRulesSchema = z.object({
  /** civilianFood = ceil(civilians / civiliansPerFood) (§3.3). */
  civiliansPerFood: positiveIntSchema,
  /** armyGoldUpkeep = ceil(armyPersonnel / soldiersPerGold) (§3.5). */
  soldiersPerGold: positiveIntSchema,
  /** Приріст населення за хід за виконання умов (§3.2). */
  populationGrowthPerTurn: positiveIntSchema,
  /** Множник виробництва будівель без звільнення під час дефіциту їжі (§3.4). */
  foodDeficitProductionMultiplier: z.number().min(0).max(1),
  /** Множник доходу ратуші з навичкою героя «Управління» (§13). */
  managementGoldMultiplier: z.number().min(1).max(10),
});
export type EconomyRules = z.infer<typeof economyRulesSchema>;

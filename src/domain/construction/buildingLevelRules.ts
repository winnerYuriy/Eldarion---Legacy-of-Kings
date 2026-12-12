import { z } from 'zod';
import { resourceBundleSchema } from '../economy/resources';

const factorsSchema = z.array(z.number().min(1)).min(1);

/**
 * Рівні будівель (I-28, специфікація §7.2). Множники індексуються рівнем будівлі
 * (рівень 1 — індекс 0); `housingFactorByTier` — рівнем фортеці (I–IV).
 * Ціна покращення до рівня L: базова ціна × `upgradeCostFactor[L − 2]` (вгору)
 * + `upgradeExtraCost[L − 2]`.
 */
export const buildingLevelsSchema = z.object({
  maxLevel: z.number().int().min(1).max(3),
  workerFactor: factorsSchema,
  storageFactor: factorsSchema,
  marketLimitFactor: factorsSchema,
  housingFactorByTier: factorsSchema.length(4),
  upgradeCostFactor: factorsSchema,
  upgradeExtraCost: z.array(resourceBundleSchema),
});
export type BuildingLevels = z.infer<typeof buildingLevelsSchema>;

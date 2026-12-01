import { z } from 'zod';
import { gridPositionSchema, idSchema, nonNegativeIntSchema } from '../shared/schema';
import { unitStackSchema } from './unitStack';

/** Армія на глобальній карті (TECHNICAL_DESIGN.md §6). */
export const armySchema = z.object({
  id: idSchema,
  ownerId: idSchema,
  position: gridPositionSchema,
  /** Герой, що командує армією; null — армія без героя (охорона, набіг). */
  heroId: idSchema.nullable(),
  unitStacks: z.array(unitStackSchema),
  movementRemaining: nonNegativeIntSchema,
  /** Охорона об'єкта ніколи не рухається (SCENARIO_01.md §6). */
  stationary: z.boolean(),
});
export type Army = z.infer<typeof armySchema>;

export function armySize(army: Army): number {
  return army.unitStacks.reduce((sum, stack) => sum + stack.count, 0);
}

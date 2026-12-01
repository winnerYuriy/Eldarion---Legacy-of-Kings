import { z } from 'zod';
import { nonNegativeIntSchema } from '../shared/schema';
import { resourceTypeSchema } from './resources';

/** Визначення ресурсу: базова місткість складу без будівель (GAME_BALANCE.md §5.3). */
export const resourceDefinitionSchema = z.object({
  id: resourceTypeSchema,
  baseCapacity: nonNegativeIntSchema,
});
export type ResourceDefinition = z.infer<typeof resourceDefinitionSchema>;

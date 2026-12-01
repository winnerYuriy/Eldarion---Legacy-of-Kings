import { z } from 'zod';
import { idSchema, nonNegativeIntSchema } from '../shared/schema';

/** Навички героя MVP (GAME_BALANCE.md §13). */
export const HERO_SKILLS = ['tactics', 'logistics', 'management'] as const;
export const heroSkillSchema = z.enum(HERO_SKILLS);
export type HeroSkill = z.infer<typeof heroSkillSchema>;

/**
 * Ім'я героя, яке гравець вводить на старті (GDD §8): 1–24 символи — літери
 * (зокрема українські), пробіли, апостроф і дефіс; пробіли по краях обрізаються.
 */
export const HERO_NAME_MAX_LENGTH = 24;
export const heroNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(HERO_NAME_MAX_LENGTH)
  .regex(/^[\p{L}][\p{L}'’ʼ\- ]*$/u);

export const heroSchema = z.object({
  id: idSchema,
  ownerId: idSchema,
  name: heroNameSchema,
  skills: z.array(heroSkillSchema),
  /** Армія героя; позиція героя — позиція цієї армії. */
  armyId: idSchema.nullable(),
  /** Ходи відновлення після знищення армії (§13; Етап 6). */
  recoveryTurnsRemaining: nonNegativeIntSchema,
});
export type Hero = z.infer<typeof heroSchema>;

export function hasSkill(hero: Hero | undefined, skill: HeroSkill): boolean {
  return hero?.skills.includes(skill) ?? false;
}

import { z } from 'zod';

/** Стабільний ідентифікатор сутності або визначення. */
export const idSchema = z.string().min(1);
export type Id = z.infer<typeof idSchema>;

/** Ціле невід'ємне число: кількості, ресурси, тривалості. */
export const nonNegativeIntSchema = z.int().nonnegative();

/** Ціле додатне число. */
export const positiveIntSchema = z.int().positive();

/** Рівень поселення та доступності будівель і юнітів. */
export const tierSchema = z.literal([1, 2, 3, 4]);
export type Tier = z.infer<typeof tierSchema>;

/** Позиція на сітці (квадратна сітка, TECHNICAL_DESIGN.md §6). */
export const gridPositionSchema = z.object({
  x: nonNegativeIntSchema,
  y: nonNegativeIntSchema,
});
export type GridPosition = z.infer<typeof gridPositionSchema>;

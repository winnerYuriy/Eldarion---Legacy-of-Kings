import { z } from 'zod';
import { positiveIntSchema } from '../shared/schema';
import { MORALE_MAX, MORALE_MIN } from './unitStack';

/** Параметри найму, загонів і виробництва спорядження (GAME_BALANCE.md §7.1, §8.1, §9.6; I-25). */
export const armyRulesSchema = z.object({
  /** Найменший розмір замовлення найму (§8.1). */
  minRecruitCount: positiveIntSchema,
  /** Найбільший розмір загону (§8.1). */
  maxStackSize: positiveIntSchema,
  /** Найбільше замовлення найму за рівнем казарми (рівень 1 — індекс 0; I-28). */
  maxRecruitCountByLevel: z.array(positiveIntSchema).min(1),
  /** З якого рівня казарма наймає покращених воїнів замість базових і покращує загони (I-28). */
  upgradedUnitsLevel: positiveIntSchema,
  /** Тривалість найму в ходах (§8.1). */
  recruitTime: positiveIntSchema,
  /** Мораль новобранців — стартова мораль (§9.6). */
  recruitMorale: z.int().min(MORALE_MIN).max(MORALE_MAX),
  /** Найбільша кількість загонів в одній армії, зокрема в гарнізоні (I-25). */
  maxStacksPerArmy: positiveIntSchema,
  /** Найбільша кількість замовлень у черзі однієї будівлі; у казармі — разом із наймом (I-25). */
  maxOrdersPerBuilding: positiveIntSchema,
  /** Найбільша кількість предметів в одному замовленні (I-25). */
  maxEquipmentOrderQuantity: positiveIntSchema,
});
export type ArmyRules = z.infer<typeof armyRulesSchema>;

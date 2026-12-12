import { z } from 'zod';
import { resourceBundleSchema, resourceStockSchema } from '../economy/resources';
import { populationSchema } from '../population/population';
import {
  gridPositionSchema,
  idSchema,
  nonNegativeIntSchema,
  positiveIntSchema,
  tierSchema,
  type Id,
} from '../shared/schema';

/** Будівельний слот. Усі слоти універсальні (OPEN_QUESTIONS.md I-04). */
export const buildingSlotSchema = z.object({
  id: idSchema,
  index: positiveIntSchema,
  unlocked: z.boolean(),
  /** BuildingInstance.id або null, якщо слот вільний. */
  buildingId: idSchema.nullable(),
});
export type BuildingSlot = z.infer<typeof buildingSlotSchema>;

/** Споруда в поселенні. */
export const buildingInstanceSchema = z.object({
  id: idSchema,
  definitionId: idSchema,
  slotId: idSchema,
  status: z.enum(['constructing', 'active']),
  turnsRemaining: nonNegativeIntSchema,
  /** Рівень будівлі I–III (I-28); старі збереження — I. */
  level: z.number().int().min(1).max(3).default(1),
});
export type BuildingInstance = z.infer<typeof buildingInstanceSchema>;

/**
 * Завдання колишньої будівельної черги. Будівництво тепер миттєве (I-28): черга
 * лишилася в схемі лише для старих збережень — її добудовує `finishQueuedConstruction`.
 */
export const constructionTaskSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('build'), buildingId: idSchema, turnsRemaining: nonNegativeIntSchema }),
  z.object({ kind: z.literal('unlockSlot'), slotId: idSchema, turnsRemaining: nonNegativeIntSchema }),
  z.object({
    kind: z.literal('upgradeTier'),
    targetTier: z.literal([2, 3, 4]),
    turnsRemaining: nonNegativeIntSchema,
  }),
]);
export type ConstructionTask = z.infer<typeof constructionTaskSchema>;

/**
 * Спільні поля замовлень казарми й кузні (I-25): у кожної будівлі одна черга, замовлення
 * виконуються по одному. `turnsWorked` — скільки ходів над замовленням уже працювали;
 * скільки лишилося, рахується щоходу з поточною кількістю працівників.
 */
const workshopOrderBase = {
  id: idSchema,
  buildingId: idSchema,
  turnsWorked: nonNegativeIntSchema,
};

/** Замовлення спорядження (GAME_BALANCE.md §7.1). */
export const equipmentOrderSchema = z.object({
  kind: z.literal('equipment'),
  ...workshopOrderBase,
  equipmentId: idSchema,
  quantity: positiveIntSchema,
});
export type EquipmentOrder = z.infer<typeof equipmentOrderSchema>;

/** Замовлення найму (GAME_BALANCE.md §8.1): стоїть у спільній черзі казарми (I-25). */
export const recruitmentOrderSchema = z.object({
  kind: z.literal('recruitment'),
  ...workshopOrderBase,
  unitTypeId: idSchema,
  count: positiveIntSchema,
});
export type RecruitmentOrder = z.infer<typeof recruitmentOrderSchema>;

export const workshopOrderSchema = z.discriminatedUnion('kind', [equipmentOrderSchema, recruitmentOrderSchema]);
export type WorkshopOrder = z.infer<typeof workshopOrderSchema>;

/** Поселення (TECHNICAL_DESIGN.md §6). */
export const settlementSchema = z.object({
  id: idSchema,
  ownerId: idSchema,
  name: z.string().min(1),
  position: gridPositionSchema,
  tier: tierSchema,
  population: populationSchema,
  resources: resourceStockSchema,
  /** Склад спорядження: EquipmentDefinition.id → кількість. */
  equipment: z.record(idSchema, nonNegativeIntSchema),
  slots: z.array(buildingSlotSchema),
  buildings: z.array(buildingInstanceSchema),
  /** Скільки слотів відкрито за ресурси на поточному рівні (GAME_BALANCE.md §4.1). */
  slotUnlocksThisTier: nonNegativeIntSchema,
  /** Лише старі збереження (I-28); у новій грі завжди порожня. */
  constructionQueue: z.array(constructionTaskSchema).default([]),
  /** Будівельну дію цього ходу вже використано: одна на хід (I-28). */
  builtThisTurn: z.boolean().default(false),
  /** Черги казарми й кузні: спорядження й найм (GAME_BALANCE.md §7.1, §8.1; I-25). */
  orderQueue: z.array(workshopOrderSchema).default([]),
  /** Обсяг торгівлі на ринку за поточний хід (GAME_BALANCE.md §5.4). */
  marketTradedThisTurn: resourceBundleSchema,
  garrisonArmyId: idSchema.nullable(),
});
export type Settlement = z.infer<typeof settlementSchema>;

export function findSlot(settlement: Settlement, slotId: Id): BuildingSlot | undefined {
  return settlement.slots.find((slot) => slot.id === slotId);
}

export function findBuilding(settlement: Settlement, buildingId: Id): BuildingInstance | undefined {
  return settlement.buildings.find((building) => building.id === buildingId);
}

export function activeBuildings(settlement: Settlement): BuildingInstance[] {
  return settlement.buildings.filter((building) => building.status === 'active');
}

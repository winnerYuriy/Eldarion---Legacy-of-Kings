import { z } from 'zod';
import { idSchema, positiveIntSchema } from '../shared/schema';

/*
 * Сценарна логіка місії (SCENARIO_01.md §5–§7; TECHNICAL_DESIGN.md §6 «CampaignState»):
 * описи цілей і подій у конфігурації та стан кампанії в GameState.
 * Тексти подій — у словнику strings.uk.ts за ID події (P-07).
 */

export const stackSpecSchema = z.object({
  unitTypeId: idSchema,
  count: positiveIntSchema,
});

/** Умова, яку перевіряє сценарій. */
export const campaignConditionSchema = z.discriminatedUnion('type', [
  /** Об'єкт належить гравцю. */
  z.object({ type: z.literal('objectOwned'), objectId: idSchema }),
  /** Об'єкт досі охороняє армія. */
  z.object({ type: z.literal('objectGuarded'), objectId: idSchema }),
  /** Армію, яку створила подія, розбито: її більше немає на карті. */
  z.object({ type: z.literal('armyDefeated'), armyId: idSchema }),
  /** Головне поселення гравця досягло рівня. */
  z.object({ type: z.literal('settlementTier'), tier: positiveIntSchema }),
]);
export type CampaignCondition = z.infer<typeof campaignConditionSchema>;

/** Наслідок події чи вибору гравця. */
export const campaignEffectSchema = z.discriminatedUnion('type', [
  /** Нові вільні мешканці в головному поселенні, у межах місткості житла. */
  z.object({ type: z.literal('addCivilians'), amount: positiveIntSchema }),
  /** Нова армія на клітині об'єкта (набіг). */
  z.object({
    type: z.literal('spawnArmy'),
    armyId: idSchema,
    ownerId: idSchema,
    objectId: idSchema,
    stacks: z.array(stackSpecSchema).min(1),
  }),
  /** Показати приховану ціль. */
  z.object({ type: z.literal('activateObjective'), objectiveId: idSchema }),
  /** Позначка сценарію (наприклад, перебіжчик розповів про охорону). */
  z.object({ type: z.literal('setFlag'), flag: idSchema }),
  /** Усі армії власника загартовані — надбавка за складністю гри (I-28). */
  z.object({ type: z.literal('hardenArmies'), ownerId: idSchema }),
]);
export type CampaignEffect = z.infer<typeof campaignEffectSchema>;

/** Коли спрацьовує подія. */
export const campaignTriggerSchema = z.discriminatedUnion('type', [
  /** На початку ходу з цим номером. */
  z.object({ type: z.literal('turn'), turn: positiveIntSchema }),
  /** На початку ходу посилення розбійників — його задає складність (I-28). */
  z.object({ type: z.literal('banditUpgrade') }),
  /** Одразу після виконання цілі. */
  z.object({ type: z.literal('objectiveCompleted'), objectiveId: idSchema }),
  /** Армія підійшла до головного поселення ближче за distance клітин, а в ньому немає жодного загону. */
  z.object({ type: z.literal('armyNearUndefended'), armyId: idSchema, distance: positiveIntSchema }),
]);
export type CampaignTrigger = z.infer<typeof campaignTriggerSchema>;

export const campaignEventDefinitionSchema = z.object({
  id: idSchema,
  trigger: campaignTriggerSchema,
  /** Подія спрацьовує, лише якщо всі умови виконані; інакше її пропущено назавжди. */
  requires: z.array(campaignConditionSchema).default([]),
  effects: z.array(campaignEffectSchema).default([]),
  /** Вибір гравця; без вибору подію просто закривають. */
  choices: z.array(z.object({ id: idSchema, effects: z.array(campaignEffectSchema).default([]) })).default([]),
});
export type CampaignEventDefinition = z.infer<typeof campaignEventDefinitionSchema>;

export const objectiveDefinitionSchema = z.object({
  id: idSchema,
  /** Обов'язкова ціль: усі обов'язкові разом — перемога. */
  required: z.boolean(),
  /** Видима з початку місії; прихована з'являється ефектом activateObjective. */
  initiallyActive: z.boolean(),
  condition: campaignConditionSchema,
});
export type ObjectiveDefinition = z.infer<typeof objectiveDefinitionSchema>;

export const campaignDefinitionSchema = z.object({
  /** Останній хід місії (SCENARIO_01.md §5.2). */
  maxTurns: positiveIntSchema,
  objectives: z.array(objectiveDefinitionSchema).min(1),
  events: z.array(campaignEventDefinitionSchema),
});
export type CampaignDefinition = z.infer<typeof campaignDefinitionSchema>;

export const OBJECTIVE_STATUSES = ['hidden', 'active', 'completed'] as const;
export const objectiveStatusSchema = z.enum(OBJECTIVE_STATUSES);
export type ObjectiveStatus = z.infer<typeof objectiveStatusSchema>;

export const CAMPAIGN_RESULTS = ['inProgress', 'victory', 'defeat'] as const;
export const DEFEAT_REASONS = ['fortressCaptured', 'timeUp'] as const;

/** Стан кампанії в GameState (TECHNICAL_DESIGN.md §6). */
export const campaignStateSchema = z.object({
  objectives: z.record(idSchema, objectiveStatusSchema),
  /** Події, що вже спрацювали або пропущені назавжди. */
  firedEventIds: z.array(idSchema),
  /** Події, які гравець ще не закрив; перша показується у вікні. */
  pendingEventIds: z.array(idSchema),
  flags: z.record(idSchema, z.boolean()),
  result: z.enum(CAMPAIGN_RESULTS),
  defeatReason: z.enum(DEFEAT_REASONS).nullable(),
  /** Хід, на якому кампанія завершилася. */
  endedOnTurn: positiveIntSchema.nullable(),
});
export type CampaignState = z.infer<typeof campaignStateSchema>;

/** Стан без цілей: так завантажуються збереження до Етапу 7; цілі доповнює updateCampaign. */
export function emptyCampaign(): CampaignState {
  return {
    objectives: {},
    firedEventIds: [],
    pendingEventIds: [],
    flags: {},
    result: 'inProgress',
    defeatReason: null,
    endedOnTurn: null,
  };
}

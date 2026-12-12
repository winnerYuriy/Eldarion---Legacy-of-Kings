import { z } from 'zod';
import { MORALE_MAX, MORALE_MIN } from '../army/unitStack';
import { gridPositionSchema, idSchema, nonNegativeIntSchema, positiveIntSchema, type GridPosition } from '../shared/schema';
import { battleTerrainSchema } from './battleRules';

/*
 * Модель покрокової битви (TECHNICAL_DESIGN.md §10; GAME_BALANCE.md §9).
 * Битва — чисті серіалізовані дані в `GameState.activeBattle`, тож автозбереження
 * посеред бою працює без окремого коду.
 */

export const BATTLE_SIDES = ['attacker', 'defender'] as const;
export const battleSideSchema = z.enum(BATTLE_SIDES);
export type BattleSide = z.infer<typeof battleSideSchema>;

export function otherSide(side: BattleSide): BattleSide {
  return side === 'attacker' ? 'defender' : 'attacker';
}

export const battleMapSchema = z.object({
  templateId: idSchema,
  width: positiveIntSchema,
  height: positiveIntSchema,
  /** Рядками: index = y * width + x. */
  tiles: z.array(battleTerrainSchema),
});
export type BattleMap = z.infer<typeof battleMapSchema>;

/** Надбавка до характеристик кожного бійця загону (загартовані розбійники, I-28). */
export const stackBonusSchema = z.object({ hp: nonNegativeIntSchema, attack: nonNegativeIntSchema, armor: nonNegativeIntSchema });
export type StackBonus = z.infer<typeof stackBonusSchema>;

/**
 * Загін у битві. ID збігається з ID загону армії (`UnitStack.id`), тож результат
 * легко записати назад. Чисельність не зберігається: `ceil(currentHp / unit.hp)`.
 * Знищений загін лишається в списку з `currentHp = 0` — для підсумку втрат.
 */
export const battleStackSchema = z.object({
  id: idSchema,
  armyId: idSchema,
  side: battleSideSchema,
  unitTypeId: idSchema,
  currentHp: nonNegativeIntSchema,
  /** Чисельність на початку битви — для підсумку втрат. */
  initialCount: positiveIntSchema,
  /** Чисельність на початку раунду — для штрафу моралі за втрати (§9.6). */
  countAtRoundStart: nonNegativeIntSchema,
  morale: z.int().min(MORALE_MIN).max(MORALE_MAX),
  /** Мораль до битви: після битви вона відновлюється (I-26). */
  initialMorale: z.int().min(MORALE_MIN).max(MORALE_MAX),
  position: gridPositionSchema,
  activated: z.boolean(),
  actionPoints: nonNegativeIntSchema,
  /** Уже атакував у поточній активації (атака двічі заборонена, §9.2). */
  attacked: z.boolean(),
  /** Дія «Захист»: броня ×1.5 до початку наступної активації загону. */
  defending: z.boolean(),
  /** Загін армії героя з навичкою «Тактика» (§13). */
  tactics: z.boolean(),
  /** Надбавка, з якою загін вийшов на битву; null — звичайний. */
  bonus: stackBonusSchema.nullable().default(null),
});
export type BattleStack = z.infer<typeof battleStackSchema>;

const positionPair = { from: gridPositionSchema, to: gridPositionSchema };

/** Запис журналу битви — для показу в інтерфейсі. */
export const battleLogEntrySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('round'), round: positiveIntSchema }),
  z.object({ kind: z.literal('move'), stackId: idSchema, ...positionPair }),
  z.object({
    kind: z.literal('attack'),
    stackId: idSchema,
    targetId: idSchema,
    ranged: z.boolean(),
    retaliation: z.boolean(),
    flank: z.boolean(),
    damage: positiveIntSchema,
    killed: nonNegativeIntSchema,
  }),
  z.object({ kind: z.literal('defend'), stackId: idSchema }),
  z.object({ kind: z.literal('wait'), stackId: idSchema }),
  z.object({ kind: z.literal('skip'), stackId: idSchema }),
  z.object({ kind: z.literal('destroyed'), stackId: idSchema }),
  z.object({ kind: z.literal('morale'), stackId: idSchema, change: z.int() }),
  z.object({ kind: z.literal('retreat'), side: battleSideSchema }),
  z.object({ kind: z.literal('end'), winner: battleSideSchema, reason: z.enum(['destroyed', 'broken', 'roundLimit']) }),
]);
export type BattleLogEntry = z.infer<typeof battleLogEntrySchema>;

export const battleStateSchema = z.object({
  id: idSchema,
  round: positiveIntSchema,
  activeSide: battleSideSchema,
  /** Загін, що зараз діє; null — сторона ще не обрала загін. */
  activeStackId: idSchema.nullable(),
  status: z.enum(['inProgress', 'finished']),
  /** Переможець; null — битва триває. Нічиїх немає (I-26). */
  winner: battleSideSchema.nullable(),
  /**
   * Чим скінчилася битва: `destroyed` — суперника знищено; `broken` — бойовий дух суперника
   * зламано й він відступив; `roundLimit` — після останнього раунду відступила слабша сторона.
   */
  endReason: z.enum(['destroyed', 'broken', 'roundLimit']).nullable(),
  /** Клітина глобальної карти, де стоїть захисник. */
  position: gridPositionSchema,
  /** Об'єкт карти, охорону якого атакують; null — бій з армією поза об'єктом. */
  objectId: idSchema.nullable(),
  sides: z.object({
    attacker: z.object({ ownerId: idSchema, armyIds: z.array(idSchema) }),
    defender: z.object({ ownerId: idSchema, armyIds: z.array(idSchema) }),
  }),
  map: battleMapSchema,
  stacks: z.array(battleStackSchema),
  log: z.array(battleLogEntrySchema),
});
export type BattleState = z.infer<typeof battleStateSchema>;

export function isAlive(stack: BattleStack): boolean {
  return stack.currentHp > 0;
}

export function aliveStacks(battle: BattleState, side?: BattleSide): BattleStack[] {
  return battle.stacks.filter((s) => isAlive(s) && (side === undefined || s.side === side));
}

export function findBattleStack(battle: BattleState, stackId: string): BattleStack | undefined {
  return battle.stacks.find((s) => s.id === stackId);
}

export function battleTileAt(map: BattleMap, position: GridPosition) {
  if (position.x < 0 || position.y < 0 || position.x >= map.width || position.y >= map.height) return undefined;
  return map.tiles[position.y * map.width + position.x];
}

/** Відстань Чебишева (§9.7). */
export function chebyshev(a: GridPosition, b: GridPosition): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function stackAt(battle: BattleState, position: GridPosition): BattleStack | undefined {
  return battle.stacks.find((s) => isAlive(s) && s.position.x === position.x && s.position.y === position.y);
}

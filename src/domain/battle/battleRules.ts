import { z } from 'zod';
import { idSchema, nonNegativeIntSchema, positiveIntSchema } from '../shared/schema';
import { TERRAIN_TYPES } from '../world/world';

/** Типи місцевості бойової карти (GAME_BALANCE.md §10; TECHNICAL_DESIGN.md §10). */
export const BATTLE_TERRAINS = ['plain', 'forest', 'hill', 'swamp', 'rocky', 'fortification', 'impassable'] as const;
export const battleTerrainSchema = z.enum(BATTLE_TERRAINS);
export type BattleTerrain = z.infer<typeof battleTerrainSchema>;

/** Символи шаблонів бойових карт: один символ — одна клітина. */
export const BATTLE_TERRAIN_LEGEND: Readonly<Record<string, BattleTerrain>> = {
  '.': 'plain',
  f: 'forest',
  h: 'hill',
  s: 'swamp',
  r: 'rocky',
  '#': 'fortification',
  X: 'impassable',
};

const multiplierSchema = z.number().positive();
const fractionSchema = z.number().min(0).max(1);

/** Місцевість у битві (§10): бонус захисту цілі й надбавка до вартості руху; null — непрохідна. */
export const battleTerrainRulesSchema = z.object({
  defenseBonus: fractionSchema,
  extraMoveCost: nonNegativeIntSchema.nullable(),
});

/** Шаблон бойової карти (§9.8): рядки символів `BATTLE_TERRAIN_LEGEND`. */
export const battleTemplateSchema = z.object({
  id: idSchema,
  rows: z.array(z.string().min(1)).min(1),
});
export type BattleTemplate = z.infer<typeof battleTemplateSchema>;

/** Параметри бойової системи (GAME_BALANCE.md §9, §10, §13; I-26). */
export const battleRulesSchema = z.object({
  width: positiveIntSchema,
  height: positiveIntSchema,
  /** Скільки стовпців з кожного краю займає зона розстановки (§9.8). */
  deployColumns: positiveIntSchema,
  actionPoints: positiveIntSchema,
  /** Після цього раунду відступає слабша сторона — нічиїх немає (I-26). */
  maxRounds: positiveIntSchema,
  /** Частка броні цілі, що зменшує шкоду: `attack − floor(armor × armorFactor)` (§9.3). */
  armorFactor: fractionSchema,
  defendArmorMultiplier: multiplierSchema,
  flankMultiplier: multiplierSchema,
  heightMultiplier: multiplierSchema,
  tacticsMultiplier: multiplierSchema,
  shakenMultiplier: multiplierSchema,
  retaliationMultiplier: multiplierSchema,
  /** Стрілець у ближньому бою б'є вполовину (I-26). */
  rangedMeleeMultiplier: multiplierSchema,
  morale: z.object({
    shakenThreshold: nonNegativeIntSchema,
    /** Частка чисельності, втрата якої за раунд знижує мораль (§9.6). */
    roundLossFraction: fractionSchema,
    roundLossPenalty: nonNegativeIntSchema,
    allyDestroyedPenalty: nonNegativeIntSchema,
    victoryBonus: nonNegativeIntSchema,
  }),
  /** Ходи, протягом яких герой не рухається після знищення його армії (§13). */
  heroRecoveryTurns: nonNegativeIntSchema,
  terrain: z.record(battleTerrainSchema, battleTerrainRulesSchema),
  templates: z.array(battleTemplateSchema),
  /** Який шаблон узяти для місцевості глобальної карти (§9.8). */
  templateByTerrain: z.record(z.enum(TERRAIN_TYPES), idSchema),
  /** Шаблон для битви в поселенні. */
  settlementTemplate: idSchema,
});
export type BattleRules = z.infer<typeof battleRulesSchema>;

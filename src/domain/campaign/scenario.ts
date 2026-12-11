import { z } from 'zod';
import { heroSkillSchema } from '../hero/hero';
import { gridPositionSchema, idSchema, positiveIntSchema } from '../shared/schema';
import type { TerrainType, WorldState, WorldTile } from '../world/world';
import { campaignDefinitionSchema, stackSpecSchema } from './campaignDefinition';

/**
 * Легенда символів карти сценарію: рядки тексту легко читати й редагувати.
 * Кожен рядок — один ряд клітин (y), кожен символ — клітина (x).
 */
export const TERRAIN_LEGEND: Readonly<Record<string, TerrainType>> = {
  '.': 'plain',
  f: 'forest',
  h: 'hill',
  s: 'swamp',
  m: 'mountain',
  w: 'water',
  d: 'ford',
  b: 'bridge',
};
export const ROAD_SYMBOL = '=';

/** Стартові дані сценарію (SCENARIO_01.md §3–§4). */
export const scenarioSchema = z.object({
  id: idSchema,
  playerId: idSchema,
  map: z.object({
    width: positiveIntSchema,
    height: positiveIntSchema,
    terrainRows: z.array(z.string()),
    roadRows: z.array(z.string()),
  }),
  hero: z.object({
    id: idSchema,
    skills: z.array(heroSkillSchema),
    /** Ім'я за замовчуванням у вікні «Нова гра»; гравець може змінити. */
    defaultName: z.string().min(1),
  }),
  playerArmy: z.object({
    id: idSchema,
    stacks: z.array(stackSpecSchema).min(1),
  }),
  /** Стартова мораль усіх загонів (GAME_BALANCE.md §9.6). */
  startingMorale: z.int().min(0).max(100),
  objects: z.array(
    z.object({
      id: idSchema,
      definitionId: idSchema,
      position: gridPositionSchema,
      ownerId: idSchema.nullable(),
      guard: z
        .object({
          ownerId: idSchema,
          stacks: z.array(stackSpecSchema).min(1),
        })
        .nullable(),
    }),
  ),
  /** Цілі, події й ліміт ходів місії (SCENARIO_01.md §5–§7). */
  campaign: campaignDefinitionSchema,
});
export type Scenario = z.infer<typeof scenarioSchema>;

/** Перетворює текстову карту на клітини; невідомі символи відсікає валідація конфігурації. */
export function buildTiles(scenario: Scenario): WorldTile[] {
  const tiles: WorldTile[] = [];
  for (let y = 0; y < scenario.map.height; y++) {
    const terrainRow = scenario.map.terrainRows[y] ?? '';
    const roadRow = scenario.map.roadRows[y] ?? '';
    for (let x = 0; x < scenario.map.width; x++) {
      tiles.push({
        terrain: TERRAIN_LEGEND[terrainRow[x] ?? '.'] ?? 'plain',
        road: roadRow[x] === ROAD_SYMBOL,
      });
    }
  }
  return tiles;
}

/** ID армії охорони об'єкта — детермінований, щоб стан був відтворюваним. */
export function guardArmyId(objectId: string): string {
  return `guard-${objectId}`;
}

export function buildWorld(scenario: Scenario): WorldState {
  return {
    width: scenario.map.width,
    height: scenario.map.height,
    tiles: buildTiles(scenario),
    objects: scenario.objects.map((object) => ({
      id: object.id,
      definitionId: object.definitionId,
      position: { ...object.position },
      ownerId: object.ownerId,
      guardArmyId: object.guard ? guardArmyId(object.id) : null,
    })),
  };
}

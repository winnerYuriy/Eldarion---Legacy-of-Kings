import { z } from 'zod';
import { resourceTypeSchema } from '../economy/resources';
import {
  gridPositionSchema,
  idSchema,
  nonNegativeIntSchema,
  positiveIntSchema,
  type GridPosition,
  type Id,
} from '../shared/schema';

/** Типи місцевості глобальної карти (GAME_BALANCE.md §11). */
export const TERRAIN_TYPES = ['plain', 'forest', 'hill', 'swamp', 'mountain', 'water', 'ford', 'bridge'] as const;
export const terrainTypeSchema = z.enum(TERRAIN_TYPES);
export type TerrainType = z.infer<typeof terrainTypeSchema>;

export const worldTileSchema = z.object({
  terrain: terrainTypeSchema,
  road: z.boolean(),
});
export type WorldTile = z.infer<typeof worldTileSchema>;

/** Об'єкт карти: джерело ресурсу або табір розбійників (SCENARIO_01.md §3.3). */
export const worldObjectSchema = z.object({
  id: idSchema,
  definitionId: idSchema,
  position: gridPositionSchema,
  ownerId: idSchema.nullable(),
  /** Армія охорони, що стоїть на клітині об'єкта; null — без охорони. */
  guardArmyId: idSchema.nullable(),
});
export type WorldObject = z.infer<typeof worldObjectSchema>;

/** Сітка карти: квадратна, 8 сусідів (B-11); `tiles` — рядками, index = y * width + x. */
export const worldStateSchema = z.object({
  width: positiveIntSchema,
  height: positiveIntSchema,
  tiles: z.array(worldTileSchema),
  objects: z.array(worldObjectSchema),
});
export type WorldState = z.infer<typeof worldStateSchema>;

/** Визначення типу об'єкта карти (GAME_BALANCE.md §12). */
export const worldObjectDefinitionSchema = z.object({
  id: idSchema,
  kind: z.enum(['resourceSite', 'banditCamp']),
  /** Дохід власнику за хід (для джерел ресурсів). */
  income: z
    .object({
      resource: resourceTypeSchema,
      amount: positiveIntSchema,
    })
    .optional(),
});
export type WorldObjectDefinition = z.infer<typeof worldObjectDefinitionSchema>;

/** Правила руху (GAME_BALANCE.md §11). Вартість null — клітина непрохідна. */
export const worldRulesSchema = z.object({
  baseMovement: positiveIntSchema,
  roadCost: positiveIntSchema,
  terrainCosts: z.record(terrainTypeSchema, positiveIntSchema.nullable()),
  /** Бонус до руху за навичку героя «Логістика» (§13). */
  logisticsBonus: nonNegativeIntSchema,
  /**
   * Межі приблизного розміру чужої армії (I-23): до `small` бійців — «невеликий загін»,
   * до `medium` — «загін», більше — «велике військо».
   */
  armySizeThresholds: z.object({ small: positiveIntSchema, medium: positiveIntSchema }),
  /** Туман війни (I-24): скільки клітин навколо себе розвідує армія гравця на кожному кроці. */
  visionRadius: positiveIntSchema,
  /** Розвідане на старті коло навколо головного поселення. */
  startVisionRadius: positiveIntSchema,
});

export type ArmySizeEstimate = 'small' | 'medium' | 'large';

/** Приблизний розмір армії за кількістю бійців (точний склад прихований). */
export function estimateArmySize(fighters: number, rules: WorldRules): ArmySizeEstimate {
  if (fighters <= rules.armySizeThresholds.small) return 'small';
  if (fighters <= rules.armySizeThresholds.medium) return 'medium';
  return 'large';
}
export type WorldRules = z.infer<typeof worldRulesSchema>;

export function positionKey(position: GridPosition): string {
  return `${position.x},${position.y}`;
}

export function samePosition(a: GridPosition, b: GridPosition): boolean {
  return a.x === b.x && a.y === b.y;
}

export function inBounds(world: Pick<WorldState, 'width' | 'height'>, position: GridPosition): boolean {
  return position.x >= 0 && position.y >= 0 && position.x < world.width && position.y < world.height;
}

export function tileAt(world: WorldState, position: GridPosition): WorldTile | undefined {
  return inBounds(world, position) ? world.tiles[position.y * world.width + position.x] : undefined;
}

/** Вісім сусідів клітини в межах карти (діагональ — як прямий крок, B-11). */
export function neighbors(world: Pick<WorldState, 'width' | 'height'>, position: GridPosition): GridPosition[] {
  const result: GridPosition[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const next = { x: position.x + dx, y: position.y + dy };
      if (inBounds(world, next)) result.push(next);
    }
  }
  return result;
}

/**
 * Вартість входу в клітину (GAME_BALANCE.md §11): дорога завжди коштує `roadCost`
 * на прохідній місцевості; null — непрохідна клітина (гори, вода без броду й мосту).
 */
export function enterCost(tile: WorldTile, rules: WorldRules): number | null {
  const terrainCost = rules.terrainCosts[tile.terrain];
  if (terrainCost === null) return null;
  return tile.road ? rules.roadCost : terrainCost;
}

export function findObjectAt(world: WorldState, position: GridPosition): WorldObject | undefined {
  return world.objects.find((object) => samePosition(object.position, position));
}

export function findObject(world: WorldState, objectId: Id): WorldObject | undefined {
  return world.objects.find((object) => object.id === objectId);
}

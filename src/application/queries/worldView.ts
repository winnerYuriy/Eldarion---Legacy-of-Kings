import { findWorldObjectDefinition, type GameConfig } from '../../domain/config/gameConfig';
import type { ResourceType } from '../../domain/economy/resources';
import { movementAllowance, type GameState } from '../../domain/game/gameState';
import type { HeroSkill } from '../../domain/hero/hero';
import type { GridPosition, Id } from '../../domain/shared/schema';
import { reachableForArmy } from '../../domain/world/movement';
import type { TerrainType } from '../../domain/world/world';

/*
 * Запит карти для Presentation (TECHNICAL_DESIGN.md §11): read-only знімок,
 * з якого Canvas малює карту. Склад чужих армій прихований (SCENARIO_01_STORY.md:
 * розвіддані з'являться з подіями на Етапі 7).
 */

export type Allegiance = 'player' | 'enemy' | 'neutral';

export interface WorldObjectView {
  readonly id: Id;
  readonly definitionId: Id;
  readonly kind: 'resourceSite' | 'banditCamp';
  readonly position: GridPosition;
  readonly owner: Allegiance;
  readonly guarded: boolean;
  readonly income: { readonly resource: ResourceType; readonly amount: number } | null;
}

export interface ArmyView {
  readonly id: Id;
  readonly position: GridPosition;
  readonly owner: Allegiance;
  readonly heroName: string | null;
  /** Склад відомий лише для власних армій. */
  readonly stacks: readonly { readonly unitTypeId: Id; readonly count: number; readonly morale: number }[] | null;
  readonly stationary: boolean;
}

export interface HeroView {
  readonly id: Id;
  readonly name: string;
  readonly skills: readonly HeroSkill[];
  readonly armyId: Id;
  readonly position: GridPosition;
  readonly movementRemaining: number;
  readonly movementAllowance: number;
}

export interface ReachableCellView {
  readonly x: number;
  readonly y: number;
  readonly cost: number;
}

export interface WorldView {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly { readonly terrain: TerrainType; readonly road: boolean }[];
  readonly objects: readonly WorldObjectView[];
  readonly armies: readonly ArmyView[];
  readonly settlements: readonly { readonly id: Id; readonly name: string; readonly position: GridPosition; readonly owner: Allegiance }[];
  readonly hero: HeroView | null;
  /** Куди армія героя може піти цього ходу (без стартової клітини). */
  readonly reachable: readonly ReachableCellView[];
}

export function getWorldView(state: GameState, config: GameConfig): WorldView {
  const player = state.activePlayerId;
  const allegiance = (ownerId: Id | null): Allegiance =>
    ownerId === null ? 'neutral' : ownerId === player ? 'player' : 'enemy';

  const hero = state.heroes.find((h) => h.ownerId === player);
  const heroArmy = hero?.armyId ? state.armies.find((a) => a.id === hero.armyId) : undefined;

  const reachable = heroArmy
    ? [...reachableForArmy(state, heroArmy.id, config).values()]
        .filter((cell) => cell.cost > 0)
        .map((cell) => ({ x: cell.position.x, y: cell.position.y, cost: cell.cost }))
    : [];

  return {
    width: state.world.width,
    height: state.world.height,
    tiles: state.world.tiles,
    objects: state.world.objects.map((object) => {
      const definition = findWorldObjectDefinition(config, object.definitionId);
      return {
        id: object.id,
        definitionId: object.definitionId,
        kind: definition?.kind ?? 'resourceSite',
        position: object.position,
        owner: allegiance(object.ownerId),
        guarded: object.guardArmyId !== null,
        income: definition?.income ?? null,
      };
    }),
    armies: state.armies.map((army) => {
      const owner = allegiance(army.ownerId);
      const armyHero = army.heroId === null ? undefined : state.heroes.find((h) => h.id === army.heroId);
      return {
        id: army.id,
        position: army.position,
        owner,
        heroName: armyHero?.name ?? null,
        stacks: owner === 'player' ? army.unitStacks.map(({ unitTypeId, count, morale }) => ({ unitTypeId, count, morale })) : null,
        stationary: army.stationary,
      };
    }),
    settlements: state.settlements.map((s) => ({ id: s.id, name: s.name, position: s.position, owner: allegiance(s.ownerId) })),
    hero:
      hero && heroArmy
        ? {
            id: hero.id,
            name: hero.name,
            skills: hero.skills,
            armyId: heroArmy.id,
            position: heroArmy.position,
            movementRemaining: heroArmy.movementRemaining,
            movementAllowance: movementAllowance(heroArmy, state.heroes, config),
          }
        : null,
    reachable,
  };
}

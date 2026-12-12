import { hardenedFlag, type BanditUpgrade } from '../../domain/campaign/difficulty';
import { findWorldObjectDefinition, type GameConfig } from '../../domain/config/gameConfig';
import type { ResourceType } from '../../domain/economy/resources';
import { movementAllowance, type GameState } from '../../domain/game/gameState';
import type { HeroSkill } from '../../domain/hero/hero';
import type { GridPosition, Id } from '../../domain/shared/schema';
import { isExplored } from '../../domain/world/fog';
import { createRoutePlanner, reachableForArmy } from '../../domain/world/movement';
import { estimateArmySize, type ArmySizeEstimate, type TerrainType } from '../../domain/world/world';
import { armySize } from '../../domain/army/army';
import { isGarrison } from '../../domain/army/garrison';

/*
 * Запит карти для Presentation (TECHNICAL_DESIGN.md §11): read-only знімок,
 * з якого Canvas малює карту. Точний склад чужих армій прихований — лише приблизний
 * розмір (I-23); розвіддані з'являться з подіями на Етапі 7.
 */

export type Allegiance = 'player' | 'enemy' | 'neutral';

export interface WorldObjectView {
  readonly id: Id;
  readonly definitionId: Id;
  readonly kind: 'resourceSite' | 'banditCamp';
  readonly position: GridPosition;
  readonly owner: Allegiance;
  readonly guarded: boolean;
  /** Приблизний розмір охорони; null — без охорони. */
  readonly guardEstimate: ArmySizeEstimate | null;
  readonly income: { readonly resource: ResourceType; readonly amount: number } | null;
}

export interface ArmyView {
  readonly id: Id;
  readonly position: GridPosition;
  readonly owner: Allegiance;
  readonly heroName: string | null;
  /** Склад відомий для власних армій і для охорони, про яку розповів перебіжчик (SCENARIO_01.md §7). */
  readonly stacks: readonly { readonly unitTypeId: Id; readonly count: number; readonly morale: number }[] | null;
  /** Приблизний розмір для чужих армій; null — для власних (там є точний склад). */
  readonly sizeEstimate: ArmySizeEstimate | null;
  readonly stationary: boolean;
  /** Надбавка загартованих розбійників (I-28); null — звичайна армія. */
  readonly hardening: BanditUpgrade | null;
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
  /** Попередня клітина найдешевшого шляху — для показу маршруту. */
  readonly from: GridPosition | null;
}

export interface WorldView {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly { readonly terrain: TerrainType; readonly road: boolean }[];
  /** Туман війни (I-24): «1» — клітина розвідана, index = y * width + x. */
  readonly explored: string;
  /** Об'єкти, армії й чужі поселення — лише на розвіданих клітинах. */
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

  const seen = (position: GridPosition) => isExplored(state.explored, state.world, position);
  const hero = state.heroes.find((h) => h.ownerId === player);
  const heroArmy = hero?.armyId ? state.armies.find((a) => a.id === hero.armyId) : undefined;
  // Охорона, склад якої розповів перебіжчик (позначка intel:<об'єкт>).
  const knownGuard = (armyId: Id) =>
    state.world.objects.some((o) => o.guardArmyId === armyId && state.campaign.flags[`intel:${o.id}`] === true);

  const reachable = heroArmy
    ? [...reachableForArmy(state, heroArmy.id, config).values()]
        .filter((cell) => cell.cost > 0)
        .map((cell) => {
          const [fx, fy] = cell.previous ? cell.previous.split(',').map(Number) : [];
          return {
            x: cell.position.x,
            y: cell.position.y,
            cost: cell.cost,
            from: fx !== undefined && fy !== undefined ? { x: fx, y: fy } : null,
          };
        })
    : [];

  return {
    width: state.world.width,
    height: state.world.height,
    tiles: state.world.tiles,
    explored: state.explored,
    objects: state.world.objects.filter((object) => seen(object.position)).map((object) => {
      const definition = findWorldObjectDefinition(config, object.definitionId);
      const guard = object.guardArmyId === null ? undefined : state.armies.find((a) => a.id === object.guardArmyId);
      return {
        id: object.id,
        definitionId: object.definitionId,
        kind: definition?.kind ?? 'resourceSite',
        position: object.position,
        owner: allegiance(object.ownerId),
        guarded: object.guardArmyId !== null,
        guardEstimate: guard ? estimateArmySize(armySize(guard), config.world) : null,
        income: definition?.income ?? null,
      };
    }),
    // Гарнізон стоїть у поселенні й на карті окремо не показується (I-25).
    armies: state.armies.filter((army) => !isGarrison(state, army.id) && (army.ownerId === player || seen(army.position))).map((army) => {
      const owner = allegiance(army.ownerId);
      const armyHero = army.heroId === null ? undefined : state.heroes.find((h) => h.id === army.heroId);
      return {
        id: army.id,
        position: army.position,
        owner,
        heroName: armyHero?.name ?? null,
        stacks:
          owner === 'player' || knownGuard(army.id)
            ? army.unitStacks.map(({ unitTypeId, count, morale }) => ({ unitTypeId, count, morale }))
            : null,
        stationary: army.stationary,
        hardening: state.campaign.flags[hardenedFlag(army.ownerId)] ? config.difficulty[state.difficulty].banditUpgrade : null,
        sizeEstimate: owner === 'player' ? null : estimateArmySize(armySize(army), config.world),
      };
    }),
    settlements: state.settlements.filter((s) => s.ownerId === player || seen(s.position)).map((s) => ({ id: s.id, name: s.name, position: s.position, owner: allegiance(s.ownerId) })),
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

export interface RoutePlanView {
  readonly target: GridPosition;
  /** Кроки без стартової клітини; turn 1 — цей хід, 2 — наступний… */
  readonly steps: readonly { readonly x: number; readonly y: number; readonly turn: number }[];
  readonly totalCost: number;
  readonly turns: number;
  /** На цілі чужа армія: маршрут веде впритул, далі — бій. */
  readonly attack: boolean;
}

/**
 * Планувальник маршрутів героя гравця на будь-яку відстань (GAME_BALANCE.md §11).
 * Найдешевші шляхи рахуються один раз на знімок стану; виклик для клітини дешевий.
 */
export function createHeroRoutePlanner(state: GameState, config: GameConfig): (target: GridPosition) => RoutePlanView | null {
  const hero = state.heroes.find((h) => h.ownerId === state.activePlayerId);
  const planner = hero?.armyId ? createRoutePlanner(state, hero.armyId, config) : null;
  if (!planner) return () => null;
  return (target) => {
    const plan = planner(target);
    if (!plan) return null;
    return {
      target: plan.target,
      steps: plan.steps.map((step) => ({ x: step.position.x, y: step.position.y, turn: step.turn })),
      totalCost: plan.totalCost,
      turns: plan.turns,
      attack: plan.attackArmyId !== null,
    };
  };
}

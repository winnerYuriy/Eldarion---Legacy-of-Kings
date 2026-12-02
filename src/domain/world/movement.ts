import type { GameConfig } from '../config/gameConfig';
import { findArmy, movementAllowance, type GameState } from '../game/gameState';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { GridPosition, Id } from '../shared/schema';
import { isExplored, revealAround, unexploredKeys } from './fog';
import { pathTo, reachableCells, type ReachableCell } from './pathfinding';
import { enterCost, findObjectAt, inBounds, neighbors, positionKey, samePosition, tileAt } from './world';

/**
 * Клітини, куди армія власника не йде: з чужими арміями (лише через битву, Етап 6)
 * і — для гравця — нерозвідані (туман війни, I-24).
 */
export function blockedCellsFor(state: GameState, ownerId: Id): Set<string> {
  const blocked = ownerId === state.activePlayerId ? unexploredKeys(state.explored, state.world) : new Set<string>();
  for (const army of state.armies) if (army.ownerId !== ownerId) blocked.add(positionKey(army.position));
  return blocked;
}

/** Чи бачить гравець клітину (розвідана). Для чужих власників туману немає. */
function knows(state: GameState, ownerId: Id, position: GridPosition): boolean {
  return ownerId !== state.activePlayerId || isExplored(state.explored, state.world, position);
}

/** Досяжні клітини армії на поточний хід — для перевірки ходу й підсвічування на карті. */
export function reachableForArmy(state: GameState, armyId: Id, config: GameConfig): Map<string, ReachableCell> {
  const army = findArmy(state, armyId);
  if (!army || army.stationary) return new Map();
  return reachableCells(state.world, army.position, army.movementRemaining, config.world, blockedCellsFor(state, army.ownerId));
}

export interface MoveOutcome {
  readonly state: GameState;
  readonly path: readonly GridPosition[];
  readonly cost: number;
  /** Об'єкт, захоплений на клітині призначення. */
  readonly capturedObjectId: Id | null;
}

/**
 * Переміщує армію на досяжну клітину найдешевшим шляхом (GAME_BALANCE.md §11)
 * і захоплює неохоронюваний об'єкт на клітині призначення (§12).
 */
export function moveArmy(state: GameState, armyId: Id, target: GridPosition, config: GameConfig): Result<MoveOutcome> {
  const army = findArmy(state, armyId);
  if (!army) return fail(domainError('ARMY_NOT_FOUND', { armyId }));
  if (army.stationary) return fail(domainError('ARMY_STATIONARY', { armyId }));
  if (!inBounds(state.world, target)) return fail(domainError('OUT_OF_BOUNDS', { target }));
  if (samePosition(army.position, target)) return fail(domainError('ALREADY_THERE', { target }));
  if (!knows(state, army.ownerId, target)) return fail(domainError('UNEXPLORED', { target }));

  const enemy = state.armies.find((a) => a.ownerId !== army.ownerId && samePosition(a.position, target));
  if (enemy) {
    return fail(domainError('BATTLE_REQUIRED', { armyId: enemy.id, objectId: findObjectAt(state.world, target)?.id ?? null }));
  }
  const tile = tileAt(state.world, target);
  if (!tile || enterCost(tile, config.world) === null) {
    return fail(domainError('TERRAIN_IMPASSABLE', { target, terrain: tile?.terrain }));
  }

  const reachable = reachableForArmy(state, armyId, config);
  const destination = reachable.get(positionKey(target));
  if (!destination) {
    return fail(domainError('NOT_ENOUGH_MOVEMENT', { target, movementRemaining: army.movementRemaining }));
  }

  const object = findObjectAt(state.world, target);
  const capture = object && object.ownerId !== army.ownerId && object.guardArmyId === null ? object : null;
  const path = pathTo(reachable, target);
  // Армія гравця розвідує місцевість на кожному кроці шляху (I-24).
  const explored =
    army.ownerId === state.activePlayerId ? revealAround(state.explored, state.world, path, config.world.visionRadius) : state.explored;

  return ok({
    state: {
      ...state,
      explored,
      armies: state.armies.map((a) =>
        a.id === armyId
          ? { ...a, position: { ...target }, movementRemaining: a.movementRemaining - destination.cost }
          : a,
      ),
      world: capture
        ? {
            ...state.world,
            objects: state.world.objects.map((o) => (o.id === capture.id ? { ...o, ownerId: army.ownerId } : o)),
          }
        : state.world,
    },
    path,
    cost: destination.cost,
    capturedObjectId: capture?.id ?? null,
  });
}

export interface RouteStep {
  readonly position: GridPosition;
  /** Вартість входу на цю клітину. */
  readonly cost: number;
  /** Хід маршруту, у який армія ступить на клітину: 1 — цей хід, 2 — наступний… */
  readonly turn: number;
}

export interface RoutePlan {
  /** Клітина, яку обрав гравець. */
  readonly target: GridPosition;
  /** Кроки без стартової клітини; для атаки — до сусідньої з ціллю клітини. */
  readonly steps: readonly RouteStep[];
  readonly totalCost: number;
  /** Скільки ходів займе маршрут (0 — атака сусідньої клітини). */
  readonly turns: number;
  /** Чужа армія на цілі: маршрут веде до неї впритул, далі — бій. */
  readonly attackArmyId: Id | null;
}

/**
 * Планувальник маршрутів армії на будь-яку відстань (GAME_BALANCE.md §11):
 * найдешевші шляхи рахуються один раз (Дейкстра без межі руху), а кожен маршрут
 * ділиться на ходи — цього ходу армія йде, скільки вистачить залишку руху, далі
 * щоходу на повний запас. null — армії немає або вона нерухома.
 */
export function createRoutePlanner(
  state: GameState,
  armyId: Id,
  config: GameConfig,
): ((target: GridPosition) => RoutePlan | null) | null {
  const army = findArmy(state, armyId);
  if (!army || army.stationary) return null;
  const field = reachableCells(state.world, army.position, Infinity, config.world, blockedCellsFor(state, army.ownerId));
  const allowance = movementAllowance(army, state.heroes, config);

  return (target) => {
    if (!inBounds(state.world, target) || samePosition(army.position, target) || !knows(state, army.ownerId, target)) return null;
    const enemy = state.armies.find((a) => a.ownerId !== army.ownerId && samePosition(a.position, target));

    let destination: GridPosition | null = target;
    if (enemy) {
      const adjacent = Math.max(Math.abs(army.position.x - target.x), Math.abs(army.position.y - target.y)) <= 1;
      if (adjacent) return { target, steps: [], totalCost: 0, turns: 0, attackArmyId: enemy.id };
      // Найдешевша сусідня з ворогом клітина.
      destination = null;
      let best = Infinity;
      for (const cell of neighbors(state.world, target)) {
        const cost = field.get(positionKey(cell))?.cost;
        if (cost !== undefined && cost < best) {
          best = cost;
          destination = cell;
        }
      }
    }
    if (!destination || !field.has(positionKey(destination))) return null;

    const steps: RouteStep[] = [];
    let remaining = army.movementRemaining;
    let turn = 1;
    let spent = 0;
    for (const position of pathTo(field, destination)) {
      const tile = tileAt(state.world, position);
      const cost = (tile && enterCost(tile, config.world)) ?? 0;
      if (remaining < cost) {
        turn += 1;
        remaining = allowance;
      }
      remaining -= cost;
      spent += cost;
      steps.push({ position, cost, turn });
    }
    return { target, steps, totalCost: spent, turns: turn, attackArmyId: enemy?.id ?? null };
  };
}

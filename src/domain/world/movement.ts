import type { GameConfig } from '../config/gameConfig';
import { findArmy, type GameState } from '../game/gameState';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { GridPosition, Id } from '../shared/schema';
import { pathTo, reachableCells, type ReachableCell } from './pathfinding';
import { enterCost, findObjectAt, inBounds, positionKey, samePosition, tileAt } from './world';

/** Клітини з чужими арміями: увійти можна лише через битву (Етап 6). */
export function blockedCellsFor(state: GameState, ownerId: Id): Set<string> {
  return new Set(state.armies.filter((a) => a.ownerId !== ownerId).map((a) => positionKey(a.position)));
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

  return ok({
    state: {
      ...state,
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
    path: pathTo(reachable, target),
    cost: destination.cost,
    capturedObjectId: capture?.id ?? null,
  });
}

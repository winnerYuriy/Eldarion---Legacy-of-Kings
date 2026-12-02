import type { UnitDefinition } from '../army/unitDefinition';
import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { GridPosition, Id } from '../shared/schema';
import { battleTileAt, chebyshev, findBattleStack, isAlive, type BattleStack, type BattleState } from './battle';
import { attackKind, isFlanked, reachableBattleCells } from './battleGeometry';
import { canActivate, checkVictory, endActivation, handleDestroyed, nextStackOf } from './battleFlow';
import { computeDamage, isShaken, stackCount } from './damage';

/*
 * Дії загону в битві (GAME_BALANCE.md §9.2–§9.5): рух, атака з відповіддю, захист,
 * очікування. Кожна дія — чиста функція (битва, загін, …) → нова битва або помилка.
 */

/** Дія загону — те, що надсилає гравець і обирає AI. */
export type BattleAction =
  | { readonly type: 'move'; readonly stackId: Id; readonly to: GridPosition }
  | { readonly type: 'attack'; readonly stackId: Id; readonly targetId: Id }
  | { readonly type: 'defend'; readonly stackId: Id }
  | { readonly type: 'wait'; readonly stackId: Id };

interface Actor {
  readonly battle: BattleState;
  readonly stack: BattleStack;
  readonly unit: UnitDefinition;
}

/**
 * Перевіряє, що загін може діяти зараз (§9.1; I-26): битва триває, черга його сторони,
 * загін ще не активувався, не діє інший загін і настала його черга за ініціативою.
 * Перша дія розпочинає активацію: 2 ОД, «Захист» з минулої активації спадає.
 */
function activate(battle: BattleState, stackId: Id, config: GameConfig): Result<Actor> {
  if (battle.status === 'finished') return fail(domainError('BATTLE_FINISHED', { battleId: battle.id }));
  const stack = findBattleStack(battle, stackId);
  if (!stack || !isAlive(stack)) return fail(domainError('STACK_NOT_FOUND', { stackId }));
  if (stack.side !== battle.activeSide) return fail(domainError('BATTLE_NOT_YOUR_TURN', { stackId, activeSide: battle.activeSide }));
  if (battle.activeStackId !== null && battle.activeStackId !== stackId) {
    return fail(domainError('ANOTHER_STACK_ACTIVE', { stackId, activeStackId: battle.activeStackId }));
  }
  const unit = findUnitDefinition(config, stack.unitTypeId);
  if (!unit) return fail(domainError('UNIT_DEFINITION_NOT_FOUND', { unitTypeId: stack.unitTypeId }));
  if (battle.activeStackId === stackId) return ok({ battle, stack, unit });
  if (!canActivate(stack)) {
    return fail(domainError(stack.activated ? 'STACK_ALREADY_ACTIVATED' : 'STACK_CANNOT_ACT', { stackId }));
  }
  const next = nextStackOf(battle, stack.side, config);
  if (next && next.id !== stackId) return fail(domainError('NOT_STACK_TURN', { stackId, nextStackId: next.id }));
  const started: BattleStack = { ...stack, actionPoints: config.battle.actionPoints, attacked: false, defending: false };
  return ok({
    battle: { ...battle, activeStackId: stackId, stacks: battle.stacks.map((s) => (s.id === stackId ? started : s)) },
    stack: started,
    unit,
  });
}

function replaceStack(battle: BattleState, stack: BattleStack): BattleState {
  return { ...battle, stacks: battle.stacks.map((s) => (s.id === stack.id ? stack : s)) };
}

/** Витрачає 1 ОД; коли ОД скінчилися, активація завершується. */
function spendActionPoint(battle: BattleState, stackId: Id, config: GameConfig): BattleState {
  const stack = findBattleStack(battle, stackId);
  if (!stack) return battle;
  const actionPoints = Math.max(stack.actionPoints - 1, 0);
  const next = replaceStack(battle, { ...stack, actionPoints });
  return actionPoints === 0 || !isAlive(stack) ? endActivation(next, config) : next;
}

function requireActionPoint(actor: Actor): Result<Actor> {
  return actor.stack.actionPoints >= 1 ? ok(actor) : fail(domainError('NO_ACTION_POINTS', { stackId: actor.stack.id }));
}

/** Рух (1 ОД): на клітину, досяжну в межах `Рух` очок руху. */
export function moveBattleStack(battle: BattleState, stackId: Id, to: GridPosition, config: GameConfig): Result<BattleState> {
  const actor = activate(battle, stackId, config);
  if (!actor.ok) return actor;
  const ready = requireActionPoint(actor.value);
  if (!ready.ok) return ready;
  const { stack, unit } = ready.value;
  const reach = reachableBattleCells(ready.value.battle, stack, unit, config.battle);
  if (!reach.some((cell) => cell.position.x === to.x && cell.position.y === to.y)) {
    return fail(domainError('BATTLE_CELL_UNREACHABLE', { stackId, to }));
  }
  const moved = replaceStack(ready.value.battle, { ...stack, position: { ...to } });
  const logged: BattleState = { ...moved, log: [...moved.log, { kind: 'move', stackId, from: stack.position, to: { ...to } }] };
  return ok(spendActionPoint(logged, stackId, config));
}

/** Завдає шкоди цілі; повертає битву й кількість загиблих бійців. */
function strike(
  battle: BattleState,
  attacker: BattleStack,
  attackerUnit: UnitDefinition,
  target: BattleStack,
  targetUnit: UnitDefinition,
  options: { ranged: boolean; retaliation: boolean; flank: boolean },
  config: GameConfig,
): BattleState {
  const damage = computeDamage(
    {
      attacker,
      attackerUnit,
      target,
      targetUnit,
      attackerTerrain: battleTileAt(battle.map, attacker.position) ?? 'plain',
      targetTerrain: battleTileAt(battle.map, target.position) ?? 'plain',
      ...options,
    },
    config.battle,
  );
  const before = stackCount(target, targetUnit);
  const hit: BattleStack = { ...target, currentHp: Math.max(target.currentHp - damage, 0) };
  const killed = before - stackCount(hit, targetUnit);
  let next = replaceStack(battle, hit);
  next = {
    ...next,
    log: [...next.log, { kind: 'attack', stackId: attacker.id, targetId: target.id, ...options, damage, killed }],
  };
  return isAlive(hit) ? next : handleDestroyed(next, hit, config);
}

/**
 * Атака (1 ОД, раз за активацію; §9.2–§9.5). Сусідня ціль — ближня атака з бонусом флангу
 * й відповіддю цілі (×0.5; загін з моралью 0 не відповідає). Дальня — у межах дальності
 * й прямої видимості, без флангу й відповіді. Shaken-загін першим не атакує.
 */
export function attackBattleStack(battle: BattleState, stackId: Id, targetId: Id, config: GameConfig): Result<BattleState> {
  const actor = activate(battle, stackId, config);
  if (!actor.ok) return actor;
  const ready = requireActionPoint(actor.value);
  if (!ready.ok) return ready;
  const { stack, unit } = ready.value;
  if (stack.attacked) return fail(domainError('ALREADY_ATTACKED', { stackId }));
  if (isShaken(stack, config.battle)) return fail(domainError('STACK_SHAKEN', { stackId }));
  const target = findBattleStack(ready.value.battle, targetId);
  if (!target || !isAlive(target) || target.side === stack.side) return fail(domainError('INVALID_TARGET', { targetId }));
  const targetUnit = findUnitDefinition(config, target.unitTypeId);
  if (!targetUnit) return fail(domainError('UNIT_DEFINITION_NOT_FOUND', { unitTypeId: target.unitTypeId }));
  const kind = attackKind(ready.value.battle.map, stack.position, target.position, unit);
  if (!kind) {
    const distance = chebyshev(stack.position, target.position);
    const code = unit.range > 1 && distance <= unit.range ? 'NO_LINE_OF_SIGHT' : 'TARGET_OUT_OF_RANGE';
    return fail(domainError(code, { stackId, targetId, range: unit.range }));
  }

  const ranged = kind === 'ranged';
  const flank = !ranged && isFlanked(ready.value.battle, stack, target);
  let next = replaceStack(ready.value.battle, { ...stack, attacked: true });
  const attacker = findBattleStack(next, stackId) ?? stack;
  next = strike(next, attacker, unit, target, targetUnit, { ranged, retaliation: false, flank }, config);

  const defender = findBattleStack(next, targetId);
  if (!ranged && defender && isAlive(defender) && defender.morale > 0) {
    const current = findBattleStack(next, stackId) ?? attacker;
    next = strike(next, defender, targetUnit, current, unit, { ranged: false, retaliation: true, flank: false }, config);
  }

  next = checkVictory(next);
  if (next.status === 'finished') return ok(next);
  return ok(spendActionPoint(next, stackId, config));
}

/** Захист (1 ОД): броня ×1.5 до початку наступної активації загону (§9.2). */
export function defendBattleStack(battle: BattleState, stackId: Id, config: GameConfig): Result<BattleState> {
  const actor = activate(battle, stackId, config);
  if (!actor.ok) return actor;
  const ready = requireActionPoint(actor.value);
  if (!ready.ok) return ready;
  if (ready.value.stack.defending) return fail(domainError('ALREADY_DEFENDING', { stackId }));
  const defended = replaceStack(ready.value.battle, { ...ready.value.stack, defending: true });
  return ok(spendActionPoint({ ...defended, log: [...defended.log, { kind: 'defend', stackId }] }, stackId, config));
}

/** Очікування (0 ОД): завершує активацію; невикористані ОД згоряють (§9.2). */
export function waitBattleStack(battle: BattleState, stackId: Id, config: GameConfig): Result<BattleState> {
  const actor = activate(battle, stackId, config);
  if (!actor.ok) return actor;
  const logged: BattleState = { ...actor.value.battle, log: [...actor.value.battle.log, { kind: 'wait', stackId }] };
  return ok(endActivation(logged, config));
}

export function applyBattleAction(battle: BattleState, action: BattleAction, config: GameConfig): Result<BattleState> {
  switch (action.type) {
    case 'move':
      return moveBattleStack(battle, action.stackId, action.to, config);
    case 'attack':
      return attackBattleStack(battle, action.stackId, action.targetId, config);
    case 'defend':
      return defendBattleStack(battle, action.stackId, config);
    case 'wait':
      return waitBattleStack(battle, action.stackId, config);
  }
}

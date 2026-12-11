import { applyBattleAction, type BattleAction } from '../../domain/battle/battleActions';
import { chooseAiAction } from '../../domain/battle/battleAi';
import { applyBattleResult } from '../../domain/battle/battleResolution';
import { startBattle } from '../../domain/battle/battleSetup';
import type { BattleSide, BattleState } from '../../domain/battle/battle';
import type { GameConfig } from '../../domain/config/gameConfig';
import { allocateId, findArmy, type GameState } from '../../domain/game/gameState';
import { domainError } from '../../domain/shared/errors';
import { fail, ok, type Result } from '../../domain/shared/result';
import type { GridPosition, Id } from '../../domain/shared/schema';

/*
 * Битва в Application Layer (TECHNICAL_DESIGN.md §7, §10): команди гравця, хід AI
 * за сторону суперника й передача результату в кампанію.
 */

/** Запобіжник: AI не може робити дії нескінченно. */
const MAX_AI_ACTIONS = 2000;

/** Сторона гравця в битві; null — гравець у битві не бере участі. */
export function playerSide(state: GameState, battle: BattleState): BattleSide | null {
  if (battle.sides.attacker.ownerId === state.activePlayerId) return 'attacker';
  if (battle.sides.defender.ownerId === state.activePlayerId) return 'defender';
  return null;
}

/**
 * Записує битву в стан: спершу AI діє за суперника, доки черга не повернеться
 * до гравця; завершена битва одразу передає результат кампанії (I-26).
 */
function withBattle(state: GameState, battle: BattleState, config: GameConfig): Result<GameState> {
  let current = battle;
  const human = playerSide(state, current);
  for (let i = 0; i < MAX_AI_ACTIONS && current.status === 'inProgress' && current.activeSide !== human; i++) {
    const action = chooseAiAction(current, config);
    if (!action) break;
    const next = applyBattleAction(current, action, config);
    if (!next.ok) return next;
    current = next.value;
  }
  const withActive: GameState = { ...state, activeBattle: current };
  return ok(current.status === 'finished' ? applyBattleResult(withActive, current, config) : withActive);
}

export function startBattleCommand(state: GameState, armyId: Id, target: GridPosition, config: GameConfig): Result<GameState> {
  if (state.activeBattle) return fail(domainError('BATTLE_IN_PROGRESS', { battleId: state.activeBattle.id }));
  const army = findArmy(state, armyId);
  if (!army) return fail(domainError('ARMY_NOT_FOUND', { armyId }));
  if (army.ownerId !== state.activePlayerId) return fail(domainError('NOT_OWNER', { armyId, playerId: state.activePlayerId }));
  return openBattle(state, armyId, target, config);
}

/**
 * Починає битву армії з сусідньою клітиною — і для гравця, і для AI на карті (Етап 7):
 * якщо нападає суперник, AI робить свої активації, доки черга не дійде до гравця.
 */
export function openBattle(state: GameState, armyId: Id, target: GridPosition, config: GameConfig): Result<GameState> {
  if (state.activeBattle) return fail(domainError('BATTLE_IN_PROGRESS', { battleId: state.activeBattle.id }));
  const allocated = allocateId(state, 'battle');
  const battle = startBattle(allocated.state, armyId, target, allocated.id, config);
  if (!battle.ok) return battle;
  return withBattle(allocated.state, battle.value, config);
}

/** Дія загону гравця; лише своїми загонами й лише в незавершеній битві. */
export function battleActionCommand(state: GameState, action: BattleAction, config: GameConfig): Result<GameState> {
  const battle = state.activeBattle;
  if (!battle) return fail(domainError('NO_ACTIVE_BATTLE'));
  if (battle.status === 'finished') return fail(domainError('BATTLE_FINISHED', { battleId: battle.id }));
  const stack = battle.stacks.find((s) => s.id === action.stackId);
  if (stack && stack.side !== playerSide(state, battle)) {
    return fail(domainError('NOT_OWNER', { stackId: action.stackId, playerId: state.activePlayerId }));
  }
  const next = applyBattleAction(battle, action, config);
  if (!next.ok) return next;
  return withBattle(state, next.value, config);
}

/** Закриває вікно результату завершеної битви — повернення на глобальну карту. */
export function closeBattleCommand(state: GameState): Result<GameState> {
  const battle = state.activeBattle;
  if (!battle) return fail(domainError('NO_ACTIVE_BATTLE'));
  if (battle.status !== 'finished') return fail(domainError('BATTLE_NOT_FINISHED', { battleId: battle.id }));
  return ok({ ...state, activeBattle: null });
}

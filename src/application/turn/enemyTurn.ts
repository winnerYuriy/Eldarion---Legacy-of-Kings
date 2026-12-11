import type { Army } from '../../domain/army/army';
import type { GameConfig } from '../../domain/config/gameConfig';
import { findArmy, mainSettlementOf, type GameState } from '../../domain/game/gameState';
import { fail, ok, type Result } from '../../domain/shared/result';
import type { GridPosition, Id } from '../../domain/shared/schema';
import { pathTo, reachableCells } from '../../domain/world/pathfinding';
import { enterCost, positionKey, samePosition, tileAt } from '../../domain/world/world';
import { openBattle } from '../battle/battleCommands';
import { domainError } from '../../domain/shared/errors';

/*
 * Хід суперника на глобальній карті (MVP_ROADMAP.md Етап 7; SCENARIO_01.md §6; I-27).
 * Охорона об'єктів стоїть на місці. Рухома армія (набіг) щоходу йде найкоротшим шляхом
 * до фортеці гравця; армія гравця на шляху — ціль атаки; порожня фортеця — захоплення.
 * AI діє лише тут, між ходами гравця, і за тими самими правилами руху й битви.
 */

/** Чи є на клітині армія гравця з бійцями (саме її атакують). */
function defenderAt(state: GameState, cell: GridPosition, playerId: Id): Army | undefined {
  return state.armies.find((a) => a.ownerId === playerId && a.unitStacks.length > 0 && samePosition(a.position, cell));
}

/**
 * Один рейдер: іде кроками найкоротшого шляху до фортеці, поки вистачає руху.
 * Шлях прокладається крізь армії гравця — на першій такій клітині рейдер атакує (потрібне ≥ 1 очко руху).
 */
function advanceRaider(state: GameState, armyId: Id, config: GameConfig): Result<GameState> {
  const army = findArmy(state, armyId);
  const playerId = config.scenario.playerId;
  const fortress = mainSettlementOf(state, playerId);
  if (!army || !fortress || army.stationary || army.unitStacks.length === 0) return ok(state);

  // Обходить лише армії третіх сторін; армії гравця — це цілі, а не перешкоди.
  const blocked = new Set(
    state.armies.filter((a) => a.ownerId !== army.ownerId && a.ownerId !== playerId).map((a) => positionKey(a.position)),
  );
  const field = reachableCells(state.world, army.position, Infinity, config.world, blocked);
  const path = pathTo(field, fortress.position);

  const current = state;
  let position = army.position;
  let movement = army.movementRemaining;
  for (const cell of path) {
    if (defenderAt(current, cell, playerId)) {
      if (movement < 1) break;
      const moved = { ...current, armies: current.armies.map((a) => (a.id === armyId ? { ...a, position, movementRemaining: movement } : a)) };
      return openBattle(moved, armyId, cell, config);
    }
    const tile = tileAt(current.world, cell);
    const cost = tile ? enterCost(tile, config.world) : null;
    if (cost === null || movement < cost) break;
    position = cell;
    movement -= cost;
    // Увійшли в порожню фортецю — далі не йдемо; поразку оголошує updateCampaign.
    if (samePosition(cell, fortress.position)) break;
  }
  return ok({
    ...current,
    armies: current.armies.map((a) => (a.id === armyId ? { ...a, position: { ...position }, movementRemaining: movement } : a)),
  });
}

/**
 * Хід усіх армій суперників. Якщо котрась почала битву, решта чекає: одночасно
 * може тривати лише одна битва, і гравець проводить її до своїх дій.
 */
export function runEnemyTurn(state: GameState, config: GameConfig): Result<GameState> {
  if (state.activeBattle) return fail(domainError('BATTLE_IN_PROGRESS', { battleId: state.activeBattle.id }));
  const playerId = config.scenario.playerId;
  const raiders = state.armies.filter((a) => a.ownerId !== playerId && !a.stationary).map((a) => a.id);
  let current = state;
  for (const id of raiders) {
    if (current.activeBattle) break;
    const next = advanceRaider(current, id, config);
    if (!next.ok) return next;
    current = next.value;
  }
  return ok(current);
}

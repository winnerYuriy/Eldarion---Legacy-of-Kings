import type { UnitDefinition } from '../army/unitDefinition';
import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import type { GridPosition } from '../shared/schema';
import { aliveStacks, battleTileAt, chebyshev, findBattleStack, otherSide, type BattleStack, type BattleState } from './battle';
import type { BattleAction } from './battleActions';
import { canActivate } from './battleFlow';
import { attackKind, isFlanked, reachableBattleCells } from './battleGeometry';
import { computeDamage, isShaken } from './damage';

/*
 * Простий детермінований AI сторони в битві (I-26; повний AI — Етап 7):
 * загін атакує ціль, якій завдасть найбільше шкоди; якщо атакувати нікого — іде
 * до найближчого ворога (так, щоб атакувати вже цієї активації, якщо вийде);
 * Shaken-загін захищається. Без випадковості — тести відтворювані.
 */

interface Target {
  readonly target: BattleStack;
  readonly damage: number;
}

function bestTarget(battle: BattleState, stack: BattleStack, unit: UnitDefinition, from: GridPosition, config: GameConfig): Target | null {
  let best: Target | null = null;
  const attacker = { ...stack, position: from };
  for (const target of aliveStacks(battle, otherSide(stack.side))) {
    const kind = attackKind(battle.map, from, target.position, unit);
    const targetUnit = findUnitDefinition(config, target.unitTypeId);
    if (!kind || !targetUnit) continue;
    const damage = computeDamage(
      {
        attacker,
        attackerUnit: unit,
        target,
        targetUnit,
        attackerTerrain: battleTileAt(battle.map, from) ?? 'plain',
        targetTerrain: battleTileAt(battle.map, target.position) ?? 'plain',
        ranged: kind === 'ranged',
        retaliation: false,
        flank: kind === 'melee' && isFlanked(battle, attacker, target),
      },
      config.battle,
    );
    if (!best || damage > best.damage || (damage === best.damage && target.currentHp < best.target.currentHp)) {
      best = { target, damage };
    }
  }
  return best;
}

function nearestEnemyDistance(battle: BattleState, side: BattleStack['side'], from: GridPosition): number {
  return Math.min(...aliveStacks(battle, otherSide(side)).map((enemy) => chebyshev(from, enemy.position)));
}

/** Наступна дія AI для сторони, що зараз ходить; null — битва завершена. */
export function chooseAiAction(battle: BattleState, config: GameConfig): BattleAction | null {
  if (battle.status === 'finished') return null;
  const stack =
    (battle.activeStackId ? findBattleStack(battle, battle.activeStackId) : undefined) ??
    battle.stacks.find((s) => s.side === battle.activeSide && canActivate(s));
  if (!stack) return null;
  const unit = findUnitDefinition(config, stack.unitTypeId);
  const fresh = battle.activeStackId !== stack.id;
  const actionPoints = fresh ? config.battle.actionPoints : stack.actionPoints;
  const attacked = fresh ? false : stack.attacked;
  const defending = fresh ? false : stack.defending;
  const rest: BattleAction = actionPoints >= 1 && !defending ? { type: 'defend', stackId: stack.id } : { type: 'wait', stackId: stack.id };
  if (!unit || actionPoints < 1) return { type: 'wait', stackId: stack.id };
  if (isShaken(stack, config.battle) || attacked) return rest;

  const now = bestTarget(battle, stack, unit, stack.position, config);
  if (now) return { type: 'attack', stackId: stack.id, targetId: now.target.id };

  const cells = reachableBattleCells(battle, stack, unit, config.battle);
  // Рух з атакою в ту саму активацію — якщо після руху лишиться ОД.
  if (actionPoints >= 2) {
    let best: { to: GridPosition; damage: number; cost: number } | null = null;
    for (const cell of cells) {
      const option = bestTarget(battle, stack, unit, cell.position, config);
      if (option && (!best || option.damage > best.damage || (option.damage === best.damage && cell.cost < best.cost))) {
        best = { to: cell.position, damage: option.damage, cost: cell.cost };
      }
    }
    if (best) return { type: 'move', stackId: stack.id, to: best.to };
  }

  const here = nearestEnemyDistance(battle, stack.side, stack.position);
  let closer: { to: GridPosition; distance: number; cost: number } | null = null;
  for (const cell of cells) {
    const distance = nearestEnemyDistance(battle, stack.side, cell.position);
    if (distance < here && (!closer || distance < closer.distance || (distance === closer.distance && cell.cost < closer.cost))) {
      closer = { to: cell.position, distance, cost: cell.cost };
    }
  }
  if (closer) return { type: 'move', stackId: stack.id, to: closer.to };
  return rest;
}

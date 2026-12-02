import { MORALE_MAX, MORALE_MIN } from '../army/unitStack';
import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import { aliveStacks, chebyshev, isAlive, otherSide, type BattleLogEntry, type BattleSide, type BattleStack, type BattleState } from './battle';
import { stackCount } from './damage';

/*
 * Черговість битви (GAME_BALANCE.md §9.1, §9.6, §9.9): раунди, почергова активація
 * загонів, мораль за втрати й завершення битви.
 */

const clampMorale = (value: number) => Math.min(MORALE_MAX, Math.max(MORALE_MIN, value));

export function countOf(stack: BattleStack, config: GameConfig): number {
  const unit = findUnitDefinition(config, stack.unitTypeId);
  return unit ? stackCount(stack, unit) : 0;
}

/** Загін може активуватися: живий, ще не активувався в раунді, мораль вища за 0 (§9.6). */
export function canActivate(stack: BattleStack): boolean {
  return isAlive(stack) && !stack.activated && stack.morale > MORALE_MIN;
}

export function sideCanAct(battle: BattleState, side: BattleSide): boolean {
  return battle.stacks.some((s) => s.side === side && canActivate(s));
}

function withLog(battle: BattleState, ...entries: BattleLogEntry[]): BattleState {
  return { ...battle, log: [...battle.log, ...entries] };
}

function updateStacks(battle: BattleState, update: (stack: BattleStack) => BattleStack): BattleState {
  return { ...battle, stacks: battle.stacks.map(update) };
}

/** Змінює мораль загону з записом у журнал. */
export function changeMorale(battle: BattleState, stackId: string, change: number): BattleState {
  const stack = battle.stacks.find((s) => s.id === stackId);
  if (!stack || change === 0) return battle;
  const morale = clampMorale(stack.morale + change);
  if (morale === stack.morale) return battle;
  return withLog(
    updateStacks(battle, (s) => (s.id === stackId ? { ...s, morale } : s)),
    { kind: 'morale', stackId, change: morale - stack.morale },
  );
}

/**
 * Перемога — знищення всіх загонів суперника (§9.9). Переможці отримують +5 моралі (§9.6).
 */
export function checkVictory(battle: BattleState, config: GameConfig): BattleState {
  if (battle.status === 'finished') return battle;
  const attackerAlive = aliveStacks(battle, 'attacker').length > 0;
  const defenderAlive = aliveStacks(battle, 'defender').length > 0;
  if (attackerAlive && defenderAlive) return battle;
  const winner: BattleSide | null = attackerAlive ? 'attacker' : defenderAlive ? 'defender' : null;
  let next = battle;
  if (winner) {
    for (const stack of aliveStacks(next, winner)) next = changeMorale(next, stack.id, config.battle.morale.victoryBonus);
  }
  return withLog({ ...next, status: 'finished', winner, activeStackId: null }, { kind: 'end', winner });
}

/** Нічия після останнього раунду без переможця (§9.9). */
function finishDraw(battle: BattleState): BattleState {
  return withLog({ ...battle, status: 'finished', winner: null, activeStackId: null }, { kind: 'end', winner: null });
}

/** Мораль за втрату 25% чисельності за раунд (§9.6). */
function applyRoundLosses(battle: BattleState, config: GameConfig): BattleState {
  const { roundLossFraction, roundLossPenalty } = config.battle.morale;
  let next = battle;
  for (const stack of aliveStacks(battle)) {
    const lost = stack.countAtRoundStart - countOf(stack, config);
    if (stack.countAtRoundStart > 0 && lost > 0 && lost >= stack.countAtRoundStart * roundLossFraction) {
      next = changeMorale(next, stack.id, -roundLossPenalty);
    }
  }
  return next;
}

/**
 * Новий раунд: усі живі загони знову можуть діяти, першою діє сторона нападника.
 * Загін з моралью 0 пропускає активацію (§9.6). Якщо діяти не може жоден загін,
 * раунди минають до нічиєї.
 */
function startRound(battle: BattleState, round: number, config: GameConfig): BattleState {
  let next: BattleState = withLog(
    updateStacks({ ...battle, round, activeSide: 'attacker', activeStackId: null }, (s) =>
      isAlive(s)
        ? { ...s, activated: false, actionPoints: 0, attacked: false, countAtRoundStart: countOf(s, config) }
        : s,
    ),
    { kind: 'round', round },
  );
  for (const stack of aliveStacks(next)) {
    if (stack.morale <= MORALE_MIN) {
      next = withLog(
        updateStacks(next, (s) => (s.id === stack.id ? { ...s, activated: true, defending: false } : s)),
        { kind: 'skip', stackId: stack.id },
      );
    }
  }
  if (sideCanAct(next, 'attacker')) return next;
  if (sideCanAct(next, 'defender')) return { ...next, activeSide: 'defender' };
  return endRound(next, config);
}

function endRound(battle: BattleState, config: GameConfig): BattleState {
  const next = applyRoundLosses(battle, config);
  if (next.round >= config.battle.maxRounds) return finishDraw(next);
  return startRound(next, next.round + 1, config);
}

/** Перший раунд нової битви. */
export function beginFirstRound(battle: BattleState, config: GameConfig): BattleState {
  return startRound(battle, 1, config);
}

/**
 * Завершує активацію поточного загону й передає хід (§9.1): іншій стороні, якщо в неї
 * є кому діяти, інакше — тій самій; коли не може діяти ніхто, починається новий раунд.
 */
export function endActivation(battle: BattleState, config: GameConfig): BattleState {
  if (battle.status === 'finished') return battle;
  const activeId = battle.activeStackId;
  const next = updateStacks({ ...battle, activeStackId: null }, (s) =>
    s.id === activeId ? { ...s, activated: true, actionPoints: 0 } : s,
  );
  const preferred = otherSide(battle.activeSide);
  if (sideCanAct(next, preferred)) return { ...next, activeSide: preferred };
  if (sideCanAct(next, battle.activeSide)) return next;
  return endRound(next, config);
}

/**
 * Знищення загону: запис у журнал і −8 моралі дружнім загонам поруч (§9.6).
 */
export function handleDestroyed(battle: BattleState, destroyed: BattleStack, config: GameConfig): BattleState {
  let next = withLog(battle, { kind: 'destroyed', stackId: destroyed.id });
  for (const ally of aliveStacks(next, destroyed.side)) {
    if (chebyshev(ally.position, destroyed.position) === 1) {
      next = changeMorale(next, ally.id, -config.battle.morale.allyDestroyedPenalty);
    }
  }
  return next;
}

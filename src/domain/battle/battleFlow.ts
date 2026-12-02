import { MORALE_MAX, MORALE_MIN } from '../army/unitStack';
import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import { aliveStacks, chebyshev, isAlive, otherSide, type BattleLogEntry, type BattleSide, type BattleStack, type BattleState } from './battle';
import { isShaken, stackCount } from './damage';

/*
 * Черговість битви (GAME_BALANCE.md §9.1, §9.6, §9.9; I-26): раунди, почергова активація
 * загонів за ініціативою, мораль за втрати, перемога й відступ (нічиїх немає).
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

/**
 * Чия черга в стороні (I-26): серед загонів, що ще можуть діяти, — з найбільшим «Рухом»;
 * за рівного — у порядку армії. Під час активації — загін, що діє.
 */
export function nextStackOf(battle: BattleState, side: BattleSide, config: GameConfig): BattleStack | undefined {
  if (battle.activeStackId) {
    const active = battle.stacks.find((s) => s.id === battle.activeStackId);
    if (active && active.side === side) return active;
  }
  let best: BattleStack | undefined;
  let bestMovement = -Infinity;
  for (const stack of battle.stacks) {
    if (stack.side !== side || !canActivate(stack)) continue;
    const movement = findUnitDefinition(config, stack.unitTypeId)?.movement ?? 0;
    if (movement > bestMovement) {
      best = stack;
      bestMovement = movement;
    }
  }
  return best;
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

function finish(battle: BattleState, winner: BattleSide, reason: NonNullable<BattleState['endReason']>): BattleState {
  const retreat: BattleLogEntry[] = reason === 'destroyed' ? [] : [{ kind: 'retreat', side: otherSide(winner) }];
  return withLog(
    { ...battle, status: 'finished', winner, endReason: reason, activeStackId: null },
    ...retreat,
    { kind: 'end', winner, reason },
  );
}

/** Перемога знищенням усіх загонів суперника (§9.9). */
export function checkVictory(battle: BattleState): BattleState {
  if (battle.status === 'finished') return battle;
  const attackerAlive = aliveStacks(battle, 'attacker').length > 0;
  const defenderAlive = aliveStacks(battle, 'defender').length > 0;
  if (attackerAlive && defenderAlive) return battle;
  // Обидві сторони не можуть загинути одночасно: атакувальник гине лише від відповіді живої цілі.
  return finish(battle, attackerAlive ? 'attacker' : 'defender', 'destroyed');
}

/** Частка уцілілого HP сторони — сила для рішення, хто відступає (I-26). */
export function strengthShare(battle: BattleState, side: BattleSide, config: GameConfig): number {
  let current = 0;
  let initial = 0;
  for (const stack of battle.stacks) {
    if (stack.side !== side) continue;
    current += stack.currentHp;
    initial += stack.initialCount * (findUnitDefinition(config, stack.unitTypeId)?.hp ?? 1);
  }
  return initial > 0 ? current / initial : 0;
}

/** Хто з двох відступає: слабша сторона; за рівної сили — нападник. */
function weakerSide(battle: BattleState, config: GameConfig): BattleSide {
  return strengthShare(battle, 'defender', config) < strengthShare(battle, 'attacker', config) ? 'defender' : 'attacker';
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
 * Загін з моралью 0 пропускає активацію (§9.6).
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

/**
 * Кінець раунду (I-26): мораль за втрати; сторона, у якої всі уцілілі загони в стані Shaken,
 * відступає (якщо обидві — слабша); після останнього раунду відступає слабша сторона.
 */
function endRound(battle: BattleState, config: GameConfig): BattleState {
  const next = applyRoundLosses(battle, config);
  const broken = (side: BattleSide) => aliveStacks(next, side).every((s) => isShaken(s, config.battle));
  const attackerBroken = broken('attacker');
  const defenderBroken = broken('defender');
  if (attackerBroken || defenderBroken) {
    const loser = attackerBroken && defenderBroken ? weakerSide(next, config) : attackerBroken ? 'attacker' : 'defender';
    return finish(next, otherSide(loser), 'broken');
  }
  if (next.round >= config.battle.maxRounds) return finish(next, otherSide(weakerSide(next, config)), 'roundLimit');
  return startRound(next, next.round + 1, config);
}

/** Перший раунд нової битви. */
export function beginFirstRound(battle: BattleState, config: GameConfig): BattleState {
  return startRound(battle, 1, config);
}

/**
 * Завершує активацію поточного загону й передає хід (§9.1): іншій стороні, якщо в неї
 * є кому діяти, інакше — тій самій; коли не може діяти ніхто, раунд завершується.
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

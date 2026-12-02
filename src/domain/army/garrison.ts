import type { GameConfig } from '../config/gameConfig';
import { allocateId, findSettlement, type GameState } from '../game/gameState';
import type { RecruitmentOrder, Settlement } from '../settlement/settlement';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { Id } from '../shared/schema';
import type { Army } from './army';
import { mergeUnits, stackCountAfterMerge } from './stacks';
import type { UnitStack } from './unitStack';

/*
 * Гарнізон (I-25): армія без героя, що стоїть у поселенні й не рухається. Створюється,
 * коли до поселення приходять перші бійці, і зникає, коли в ньому не лишається загонів.
 * На карті окремо не показується. Їсть і отримує платню, як і решта армій гравця.
 */

/** ID гарнізону поселення — стабільний, щоб гарнізон легко знайти. */
export function garrisonArmyIdFor(settlementId: Id): Id {
  return `${settlementId}-garrison`;
}

export function garrisonOf(state: GameState, settlement: Settlement): Army | undefined {
  return settlement.garrisonArmyId === null ? undefined : state.armies.find((a) => a.id === settlement.garrisonArmyId);
}

/** Чи є армія гарнізоном якогось поселення. */
export function isGarrison(state: GameState, armyId: Id): boolean {
  return state.settlements.some((s) => s.garrisonArmyId === armyId);
}

/** Армія героя власника, що стоїть у поселенні. */
export function heroArmyIn(state: GameState, settlement: Settlement): Army | undefined {
  return state.armies.find(
    (a) =>
      a.heroId !== null &&
      a.ownerId === settlement.ownerId &&
      a.position.x === settlement.position.x &&
      a.position.y === settlement.position.y,
  );
}

/** Записує нові загони гарнізону: створює його, оновлює або прибирає порожній. */
function withGarrisonStacks(state: GameState, settlement: Settlement, stacks: UnitStack[]): GameState {
  const current = garrisonOf(state, settlement);
  if (stacks.length === 0) {
    if (!current) return state;
    return {
      ...state,
      armies: state.armies.filter((a) => a.id !== current.id),
      settlements: state.settlements.map((s) => (s.id === settlement.id ? { ...s, garrisonArmyId: null } : s)),
    };
  }
  if (current) {
    return { ...state, armies: state.armies.map((a) => (a.id === current.id ? { ...a, unitStacks: stacks } : a)) };
  }
  const garrison: Army = {
    id: garrisonArmyIdFor(settlement.id),
    ownerId: settlement.ownerId,
    position: { ...settlement.position },
    heroId: null,
    unitStacks: stacks,
    movementRemaining: 0,
    stationary: true,
  };
  return {
    ...state,
    armies: [...state.armies, garrison],
    settlements: state.settlements.map((s) => (s.id === settlement.id ? { ...s, garrisonArmyId: garrison.id } : s)),
  };
}

/** Генератор ID нових загонів, що просуває лічильник стану. */
function stackIds(state: GameState): { next: () => Id; state: () => GameState } {
  let current = state;
  return {
    next: () => {
      const allocated = allocateId(current, 'stack');
      current = allocated.state;
      return allocated.id;
    },
    state: () => current,
  };
}

export interface RecruitmentProgress {
  readonly state: GameState;
  /** Завершені замовлення кожного поселення в порядку черги. */
  readonly completed: Readonly<Record<Id, readonly RecruitmentOrder[]>>;
}

/**
 * Фаза черг найму (TECHNICAL_DESIGN.md §8, крок 10): відлік усіх замовлень іде
 * одночасно; готові замовлення в порядку черги стають бійцями гарнізону
 * (доповнюють загони того самого типу до максимуму, решта — нові загони).
 */
export function progressRecruitment(state: GameState, config: GameConfig): RecruitmentProgress {
  let next = state;
  const completed: Record<Id, RecruitmentOrder[]> = {};

  for (const original of state.settlements) {
    if (original.recruitmentQueue.length === 0) continue;
    const ready: RecruitmentOrder[] = [];
    const waiting: RecruitmentOrder[] = [];
    for (const order of original.recruitmentQueue) {
      const remaining = Math.max(order.turnsRemaining - 1, 0);
      if (remaining === 0) ready.push({ ...order, turnsRemaining: 0 });
      else waiting.push({ ...order, turnsRemaining: remaining });
    }
    next = {
      ...next,
      settlements: next.settlements.map((s) => (s.id === original.id ? { ...s, recruitmentQueue: waiting } : s)),
    };
    if (ready.length === 0) continue;

    const settlement = findSettlement(next, original.id) ?? original;
    const ids = stackIds(next);
    let stacks = [...(garrisonOf(next, settlement)?.unitStacks ?? [])];
    for (const order of ready) {
      stacks = mergeUnits(stacks, order.unitTypeId, order.count, config.army.recruitMorale, config.army.maxStackSize, ids.next);
    }
    next = withGarrisonStacks(ids.state(), settlement, stacks);
    completed[original.id] = ready;
  }
  return { state: next, completed };
}

/**
 * Переводить цілий загін між армією героя й гарнізоном поселення (I-25). Можна, лише коли
 * армія героя стоїть у поселенні. Загін доповнює загін того самого типу до максимуму,
 * решта стає окремим загоном. Армія героя може лишитися без загонів (GAME_BALANCE.md §13).
 */
export function transferStack(state: GameState, settlementId: Id, stackId: Id, config: GameConfig): Result<GameState> {
  const settlement = findSettlement(state, settlementId);
  if (!settlement) return fail(domainError('SETTLEMENT_NOT_FOUND', { settlementId }));
  const heroArmy = heroArmyIn(state, settlement);
  if (!heroArmy) return fail(domainError('HERO_NOT_IN_SETTLEMENT', { settlementId }));
  const garrison = garrisonOf(state, settlement);

  const fromHero = heroArmy.unitStacks.find((s) => s.id === stackId);
  const fromGarrison = garrison?.unitStacks.find((s) => s.id === stackId);
  const stack = fromHero ?? fromGarrison;
  if (!stack) return fail(domainError('STACK_NOT_FOUND', { stackId }));

  const source = fromHero ? heroArmy.unitStacks : (garrison?.unitStacks ?? []);
  const target = fromHero ? (garrison?.unitStacks ?? []) : heroArmy.unitStacks;
  const { maxStackSize, maxStacksPerArmy } = config.army;
  const projected = stackCountAfterMerge(target, [stack], maxStackSize);
  if (projected > maxStacksPerArmy) {
    return fail(domainError('ARMY_STACK_LIMIT', { limit: maxStacksPerArmy, stacks: projected }));
  }

  // Перший новий загін зберігає ID переведеного — так загін «переходить», а не з'являється заново.
  const ids = stackIds(state);
  let reused = false;
  const newId = () => {
    if (reused) return ids.next();
    reused = true;
    return stack.id;
  };
  const moved = mergeUnits(target, stack.unitTypeId, stack.count, stack.morale, maxStackSize, newId);
  const remaining = source.filter((s) => s.id !== stack.id);

  const heroStacks = fromHero ? remaining : moved;
  const garrisonStacks = fromHero ? moved : remaining;
  const withHero: GameState = {
    ...ids.state(),
    armies: ids.state().armies.map((a) => (a.id === heroArmy.id ? { ...a, unitStacks: heroStacks } : a)),
  };
  return ok(withGarrisonStacks(withHero, settlement, garrisonStacks));
}

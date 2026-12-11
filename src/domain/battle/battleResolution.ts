import type { Army } from '../army/army';
import { MORALE_MAX, type UnitStack } from '../army/unitStack';
import type { GameConfig } from '../config/gameConfig';
import { mainSettlementOf, type GameState } from '../game/gameState';
import type { GridPosition } from '../shared/schema';
import { enterCost, neighbors, samePosition, tileAt } from '../world/world';
import { chebyshev, findBattleStack, isAlive, type BattleSide, type BattleState } from './battle';
import { countOf } from './battleFlow';

/**
 * Загони армії після битви: загиблі зникають, живі — з новою чисельністю. Мораль
 * повертається до тієї, що була до битви; переможці отримують +5 (§9.6; I-26).
 */
function survivingStacks(army: Army, battle: BattleState, won: boolean, config: GameConfig): UnitStack[] {
  const bonus = won ? config.battle.morale.victoryBonus : 0;
  return army.unitStacks.flatMap((stack) => {
    const fought = findBattleStack(battle, stack.id);
    if (!fought) return [stack];
    if (!isAlive(fought)) return [];
    return [{ ...stack, count: countOf(fought, config), morale: Math.min(MORALE_MAX, fought.initialMorale + bonus) }];
  });
}

/** Вільна сусідня клітина для відступу — якнайдалі від нападника; null — відступати нікуди. */
function retreatCell(state: GameState, armies: readonly Army[], battle: BattleState, from: GridPosition, config: GameConfig): GridPosition | null {
  let best: GridPosition | null = null;
  let bestDistance = -1;
  for (const cell of neighbors(state.world, battle.position)) {
    const tile = tileAt(state.world, cell);
    if (!tile || enterCost(tile, config.world) === null) continue;
    if (armies.some((a) => samePosition(a.position, cell))) continue;
    if (state.settlements.some((s) => samePosition(s.position, cell))) continue;
    const distance = chebyshev(cell, from);
    if (distance > bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Передає результат завершеної битви в кампанію (TECHNICAL_DESIGN.md §6, §10; I-26):
 * - чисельність уцілілих записується назад, мораль повертається до довоєнної (+5 переможцям);
 * - армія без героя, що втратила всі загони, зникає; армія героя без загонів повертається
 *   в головне поселення, герой 2 наступні ходи не рухається (§13);
 * - сторона, що відступила: нападник лишається на своїй клітині без руху; стаціонарна охорона
 *   розбігається; рухома армія відходить на вільну сусідню клітину подалі від нападника,
 *   а якщо такої немає — розбігається;
 * - переможець-нападник займає клітину (вхід коштує як звичайний крок) і захоплює об'єкт,
 *   охорону якого розбив; решта руху лишається.
 */
export function applyBattleResult(state: GameState, battle: BattleState, config: GameConfig): GameState {
  const sideOf = new Map<string, BattleSide>([
    ...battle.sides.attacker.armyIds.map((id) => [id, 'attacker'] as const),
    ...battle.sides.defender.armyIds.map((id) => [id, 'defender'] as const),
  ]);
  const attackerId = battle.sides.attacker.armyIds[0];
  const attackerFrom = state.armies.find((a) => a.id === attackerId)?.position ?? battle.position;
  const retreated = battle.endReason !== 'destroyed';
  const removed = new Set<string>();
  const defeatedHeroes = new Set<string>();

  let armies: Army[] = state.armies.flatMap((army): Army[] => {
    const side = sideOf.get(army.id);
    if (!side) return [army];
    const won = side === battle.winner;
    const next: Army = { ...army, unitStacks: survivingStacks(army, battle, won, config) };
    if (next.unitStacks.length === 0) {
      if (army.heroId === null) {
        removed.add(army.id);
        return [];
      }
      defeatedHeroes.add(army.heroId);
      const home = mainSettlementOf(state, army.ownerId)?.position ?? army.position;
      return [{ ...next, position: { ...home }, movementRemaining: 0 }];
    }
    if (!won && retreated) {
      if (side === 'attacker') return [{ ...next, movementRemaining: 0 }];
      // Гарнізон, що відступив, ховається за стінами з уцілілими (I-27); охорона об'єкта розбігається.
      if (army.stationary && state.settlements.some((s) => s.garrisonArmyId === army.id)) return [next];
      if (army.stationary) {
        removed.add(army.id);
        return [];
      }
    }
    return [next];
  });

  // Рухомий захисник, що відступив, відходить на вільну сусідню клітину.
  if (retreated && battle.winner === 'attacker') {
    armies = armies.flatMap((army) => {
      if (sideOf.get(army.id) !== 'defender' || army.stationary || !samePosition(army.position, battle.position)) return [army];
      const cell = retreatCell(state, armies, battle, attackerFrom, config);
      if (!cell) {
        removed.add(army.id);
        return [];
      }
      return [{ ...army, position: cell }];
    });
  }

  const attacker = armies.find((a) => a.id === attackerId);
  const cellFree = !armies.some((a) => a.ownerId !== attacker?.ownerId && samePosition(a.position, battle.position));
  const settlementThere = state.settlements.some((s) => samePosition(s.position, battle.position));
  const advance = battle.winner === 'attacker' && attacker !== undefined && attacker.unitStacks.length > 0 && cellFree && !settlementThere;
  if (advance) {
    const tile = tileAt(state.world, battle.position);
    const step = (tile && enterCost(tile, config.world)) ?? 0;
    armies = armies.map((a) =>
      a.id === attackerId
        ? { ...a, position: { ...battle.position }, movementRemaining: Math.max(a.movementRemaining - step, 0) }
        : a,
    );
  }
  const capturer = advance ? attacker?.ownerId : undefined;

  return {
    ...state,
    armies,
    heroes: state.heroes.map((hero) =>
      defeatedHeroes.has(hero.id) ? { ...hero, recoveryTurnsRemaining: config.battle.heroRecoveryTurns } : hero,
    ),
    settlements: state.settlements.map((s) =>
      s.garrisonArmyId !== null && removed.has(s.garrisonArmyId) ? { ...s, garrisonArmyId: null } : s,
    ),
    world: {
      ...state.world,
      objects: state.world.objects.map((object) => {
        const guardGone = object.guardArmyId !== null && removed.has(object.guardArmyId);
        const captured = capturer !== undefined && object.id === battle.objectId;
        if (!guardGone && !captured) return object;
        return {
          ...object,
          guardArmyId: guardGone ? null : object.guardArmyId,
          ownerId: captured ? capturer : object.ownerId,
        };
      }),
    },
  };
}

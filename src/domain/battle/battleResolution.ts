import type { Army } from '../army/army';
import type { UnitStack } from '../army/unitStack';
import type { GameConfig } from '../config/gameConfig';
import { mainSettlementOf, type GameState } from '../game/gameState';
import { samePosition } from '../world/world';
import { findBattleStack, isAlive, type BattleState } from './battle';
import { countOf } from './battleFlow';

/** Загони армії після битви: загиблі зникають, живі — з новою чисельністю й моральлю. */
function survivingStacks(army: Army, battle: BattleState, config: GameConfig): UnitStack[] {
  return army.unitStacks.flatMap((stack) => {
    const fought = findBattleStack(battle, stack.id);
    if (!fought) return [stack];
    if (!isAlive(fought)) return [];
    return [{ ...stack, count: countOf(fought, config), morale: fought.morale }];
  });
}

/**
 * Передає результат завершеної битви в кампанію (TECHNICAL_DESIGN.md §6, §10; I-26):
 * - чисельність і мораль загонів записуються назад; загиблі загони зникають;
 * - армія без героя, що втратила всі загони, зникає (охорона звільняє об'єкт,
 *   порожній гарнізон знімається з поселення);
 * - армія героя без загонів повертається в головне поселення, герой 2 ходи не рухається (§13);
 * - переможець-нападник займає клітину й захоплює об'єкт, охорону якого розбив (§12);
 * - битва забирає в нападника решту руху на цей хід.
 */
export function applyBattleResult(state: GameState, battle: BattleState, config: GameConfig): GameState {
  const fought = new Set([...battle.sides.attacker.armyIds, ...battle.sides.defender.armyIds]);
  const attackerId = battle.sides.attacker.armyIds[0];
  const removed = new Set<string>();
  const defeatedHeroes = new Set<string>();

  let armies = state.armies.flatMap((army): Army[] => {
    if (!fought.has(army.id)) return [army];
    const unitStacks = survivingStacks(army, battle, config);
    const next: Army = { ...army, unitStacks, movementRemaining: army.id === attackerId ? 0 : army.movementRemaining };
    if (unitStacks.length > 0) return [next];
    if (army.heroId === null) {
      removed.add(army.id);
      return [];
    }
    defeatedHeroes.add(army.heroId);
    const home = mainSettlementOf(state, army.ownerId)?.position ?? army.position;
    return [{ ...next, position: { ...home }, movementRemaining: 0 }];
  });

  const attacker = armies.find((a) => a.id === attackerId);
  const cellFree = !armies.some((a) => a.ownerId !== attacker?.ownerId && samePosition(a.position, battle.position));
  const settlementThere = state.settlements.some((s) => samePosition(s.position, battle.position));
  const advance = battle.winner === 'attacker' && attacker !== undefined && attacker.unitStacks.length > 0 && cellFree && !settlementThere;
  if (advance) {
    armies = armies.map((a) => (a.id === attackerId ? { ...a, position: { ...battle.position } } : a));
  }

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
        const captured = advance && object.id === battle.objectId && attacker !== undefined;
        return guardGone || captured
          ? { ...object, guardArmyId: guardGone ? null : object.guardArmyId, ownerId: captured ? attacker.ownerId : object.ownerId }
          : object;
      }),
    },
  };
}

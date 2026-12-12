import { hardenedFlag } from '../campaign/difficulty';
import type { Army } from '../army/army';
import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import { findArmy, findHero, type GameState } from '../game/gameState';
import { hasSkill } from '../hero/hero';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { GridPosition, Id } from '../shared/schema';
import { findObjectAt, samePosition, tileAt } from '../world/world';
import { chebyshev, type BattleMap, type BattleSide, type BattleStack, type BattleState } from './battle';
import { beginFirstRound } from './battleFlow';
import { stackBonus } from './battleUnit';
import { BATTLE_TERRAIN_LEGEND, type BattleRules } from './battleRules';

/** Бойова карта за шаблоном (§9.8): для поселення — «Фортеця», інакше за місцевістю клітини. */
export function battleMapFor(state: GameState, position: GridPosition, rules: BattleRules): BattleMap | null {
  const inSettlement = state.settlements.some((s) => samePosition(s.position, position));
  const terrain = tileAt(state.world, position)?.terrain;
  const templateId = inSettlement ? rules.settlementTemplate : terrain ? rules.templateByTerrain[terrain] : undefined;
  const template = rules.templates.find((t) => t.id === templateId);
  if (!template) return null;
  const tiles = template.rows.flatMap((row) => [...row].map((symbol) => BATTLE_TERRAIN_LEGEND[symbol] ?? 'plain'));
  return { templateId: template.id, width: rules.width, height: rules.height, tiles };
}

/**
 * Клітини зони розстановки (§9.8): нападник — ліві стовпці, захисник — праві;
 * зверху вниз, спершу дальній від центру стовпець. Непрохідні клітини пропускаються.
 */
export function deploymentCells(map: BattleMap, side: BattleSide, rules: BattleRules): GridPosition[] {
  const columns = Array.from({ length: rules.deployColumns }, (_, i) => (side === 'attacker' ? i : map.width - 1 - i));
  const cells: GridPosition[] = [];
  for (const x of columns) {
    for (let y = 0; y < map.height; y++) {
      const terrain = map.tiles[y * map.width + x];
      if (terrain !== undefined && rules.terrain[terrain]?.extraMoveCost !== null) cells.push({ x, y });
    }
  }
  return cells;
}

function battleStacksFor(
  state: GameState,
  armies: readonly Army[],
  side: BattleSide,
  cells: readonly GridPosition[],
  config: GameConfig,
): Result<BattleStack[]> {
  const stacks: BattleStack[] = [];
  for (const army of armies) {
    const hardened = state.campaign.flags[hardenedFlag(army.ownerId)] === true;
    const hero = army.heroId === null ? undefined : findHero(state, army.heroId);
    for (const stack of army.unitStacks) {
      const unit = findUnitDefinition(config, stack.unitTypeId);
      if (!unit) return fail(domainError('UNIT_DEFINITION_NOT_FOUND', { unitTypeId: stack.unitTypeId }));
      const position = cells[stacks.length];
      if (!position) return fail(domainError('ARMY_STACK_LIMIT', { limit: cells.length, side }));
      const bonus = hardened ? stackBonus(unit, config.difficulty[state.difficulty].banditUpgrade) : null;
      stacks.push({
        id: stack.id,
        armyId: army.id,
        side,
        unitTypeId: stack.unitTypeId,
        currentHp: stack.count * (unit.hp + (bonus?.hp ?? 0)),
        initialCount: stack.count,
        countAtRoundStart: stack.count,
        morale: stack.morale,
        initialMorale: stack.morale,
        position,
        activated: false,
        actionPoints: 0,
        attacked: false,
        defending: false,
        tactics: hasSkill(hero, 'tactics'),
        bonus,
      });
    }
  }
  return ok(stacks);
}

/**
 * Початок битви (TECHNICAL_DESIGN.md §10; I-26): армія атакує чужу армію на сусідній
 * клітині глобальної карти. Потрібні хоча б один загін і хоча б 1 очко руху. Захищається
 * одна армія — та, яку атакують: армія героя, якщо вона на клітині, інакше перша з загонами
 * (гарнізон б'ється окремим боєм).
 */
export function startBattle(
  state: GameState,
  attackerArmyId: Id,
  target: GridPosition,
  battleId: Id,
  config: GameConfig,
): Result<BattleState> {
  const attacker = findArmy(state, attackerArmyId);
  if (!attacker) return fail(domainError('ARMY_NOT_FOUND', { armyId: attackerArmyId }));
  if (attacker.stationary) return fail(domainError('ARMY_STATIONARY', { armyId: attackerArmyId }));
  if (attacker.unitStacks.length === 0) return fail(domainError('ARMY_HAS_NO_STACKS', { armyId: attackerArmyId }));
  const defenders = state.armies.filter((a) => a.ownerId !== attacker.ownerId && samePosition(a.position, target));
  const defenderOwner = defenders[0]?.ownerId;
  if (!defenderOwner) return fail(domainError('NO_ENEMY_THERE', { target }));
  if (chebyshev(attacker.position, target) !== 1) return fail(domainError('TARGET_NOT_ADJACENT', { target }));
  if (attacker.movementRemaining < 1) {
    return fail(domainError('NOT_ENOUGH_MOVEMENT', { target, movementRemaining: attacker.movementRemaining }));
  }
  const candidates = defenders.filter((a) => a.ownerId === defenderOwner && a.unitStacks.length > 0);
  const defender = candidates.find((a) => a.heroId !== null) ?? candidates[0];
  if (!defender) return fail(domainError('NO_ENEMY_THERE', { target }));
  const defenderArmies = [defender];

  const rules = config.battle;
  const map = battleMapFor(state, target, rules);
  if (!map) return fail(domainError('BATTLE_TEMPLATE_NOT_FOUND', { target }));
  const attackerStacks = battleStacksFor(state, [attacker], 'attacker', deploymentCells(map, 'attacker', rules), config);
  if (!attackerStacks.ok) return attackerStacks;
  const defenderStacks = battleStacksFor(state, defenderArmies, 'defender', deploymentCells(map, 'defender', rules), config);
  if (!defenderStacks.ok) return defenderStacks;

  const object = findObjectAt(state.world, target);
  const battle: BattleState = {
    id: battleId,
    round: 1,
    activeSide: 'attacker',
    activeStackId: null,
    status: 'inProgress',
    winner: null,
    endReason: null,
    position: { ...target },
    objectId: object && defenderArmies.some((a) => a.id === object.guardArmyId) ? object.id : null,
    sides: {
      attacker: { ownerId: attacker.ownerId, armyIds: [attacker.id] },
      defender: { ownerId: defenderOwner, armyIds: defenderArmies.map((a) => a.id) },
    },
    map,
    stacks: [...attackerStacks.value, ...defenderStacks.value],
    log: [],
  };
  return ok(beginFirstRound(battle, config));
}

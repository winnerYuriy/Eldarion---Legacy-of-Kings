import type { Army } from '../army/army';
import { garrisonOf, heroArmyIn } from '../army/garrison';
import type { GameConfig } from '../config/gameConfig';
import { mainSettlementOf, movementAllowance, replaceSettlement, type GameState } from '../game/gameState';
import { housingCapacity } from '../settlement/capacity';
import type { Settlement } from '../settlement/settlement';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { Id } from '../shared/schema';
import { findObject, samePosition } from '../world/world';
import { hardenedFlag } from './difficulty';
import {
  emptyCampaign,
  type CampaignCondition,
  type CampaignEffect,
  type CampaignEventDefinition,
  type CampaignState,
} from './campaignDefinition';

/*
 * Сценарна логіка (SCENARIO_01.md §5–§7): цілі, події, перемога й поразка.
 * Усе — чисті функції над GameState; Application викликає updateCampaign після
 * кожної дії гравця й на зміні ходу.
 */

/** Позначка, що подія створила армію: так «армію розбито» відрізняє від «ще не з'явилася». */
export function spawnedFlag(armyId: Id): string {
  return `spawned:${armyId}`;
}

function withCampaign(state: GameState, campaign: Partial<CampaignState>): GameState {
  return { ...state, campaign: { ...state.campaign, ...campaign } };
}

/** Скільки бійців гравця в поселенні: гарнізон і армія героя, що стоїть у ньому. */
export function defendersIn(state: GameState, settlement: Settlement): number {
  const armies = [garrisonOf(state, settlement), heroArmyIn(state, settlement)].filter((a): a is Army => a !== undefined);
  return armies.reduce((sum, army) => sum + army.unitStacks.reduce((s, stack) => s + stack.count, 0), 0);
}

export function conditionMet(state: GameState, condition: CampaignCondition, config: GameConfig): boolean {
  const playerId = config.scenario.playerId;
  switch (condition.type) {
    case 'objectOwned':
      return findObject(state.world, condition.objectId)?.ownerId === playerId;
    case 'objectGuarded': {
      const object = findObject(state.world, condition.objectId);
      return object?.guardArmyId != null && state.armies.some((a) => a.id === object.guardArmyId);
    }
    case 'armyDefeated':
      return state.campaign.flags[spawnedFlag(condition.armyId)] === true && !state.armies.some((a) => a.id === condition.armyId);
    case 'settlementTier':
      return (mainSettlementOf(state, playerId)?.tier ?? 0) >= condition.tier;
  }
}

function addCivilians(state: GameState, amount: number, config: GameConfig): GameState {
  const settlement = mainSettlementOf(state, config.scenario.playerId);
  if (!settlement) return state;
  const room = Math.max(housingCapacity(settlement, config) - settlement.population.civilians, 0);
  const added = Math.min(amount, room);
  if (added === 0) return state;
  return replaceSettlement(state, {
    ...settlement,
    population: {
      ...settlement.population,
      civilians: settlement.population.civilians + added,
      unemployed: settlement.population.unemployed + added,
    },
  });
}

function applyEffect(state: GameState, effect: CampaignEffect, config: GameConfig): GameState {
  switch (effect.type) {
    case 'addCivilians':
      return addCivilians(state, effect.amount, config);
    case 'setFlag':
      return withCampaign(state, { flags: { ...state.campaign.flags, [effect.flag]: true } });
    case 'hardenArmies':
      return withCampaign(state, { flags: { ...state.campaign.flags, [hardenedFlag(effect.ownerId)]: true } });
    case 'activateObjective':
      return state.campaign.objectives[effect.objectiveId] === 'hidden'
        ? withCampaign(state, { objectives: { ...state.campaign.objectives, [effect.objectiveId]: 'active' } })
        : state;
    case 'spawnArmy': {
      const object = findObject(state.world, effect.objectId);
      if (!object || state.armies.some((a) => a.id === effect.armyId)) return state;
      const army: Army = {
        id: effect.armyId,
        ownerId: effect.ownerId,
        position: { ...object.position },
        heroId: null,
        unitStacks: effect.stacks.map((spec, index) => ({
          id: `${effect.armyId}-stack-${index + 1}`,
          unitTypeId: spec.unitTypeId,
          count: spec.count,
          morale: config.scenario.startingMorale,
        })),
        movementRemaining: 0,
        stationary: false,
      };
      army.movementRemaining = movementAllowance(army, state.heroes, config);
      return withCampaign(
        { ...state, armies: [...state.armies, army] },
        { flags: { ...state.campaign.flags, [spawnedFlag(effect.armyId)]: true } },
      );
    }
  }
}

function applyEffects(state: GameState, effects: readonly CampaignEffect[], config: GameConfig): GameState {
  return effects.reduce((current, effect) => applyEffect(current, effect, config), state);
}

/**
 * Подія спрацьовує один раз: застосовує наслідки й стає в чергу на показ.
 * Якщо умови не виконані, подію пропущено назавжди (наприклад, набігу немає, бо лігво вже знищено).
 */
function fireEvent(state: GameState, event: CampaignEventDefinition, config: GameConfig): GameState {
  if (state.campaign.firedEventIds.includes(event.id)) return state;
  const skipped = !event.requires.every((condition) => conditionMet(state, condition, config));
  const fired = withCampaign(state, { firedEventIds: [...state.campaign.firedEventIds, event.id] });
  if (skipped) return fired;
  const applied = applyEffects(fired, event.effects, config);
  return withCampaign(applied, { pendingEventIds: [...applied.campaign.pendingEventIds, event.id] });
}

/** Доповнює стан цілями зі сценарію (нова гра або збереження до Етапу 7). */
function ensureObjectives(state: GameState, config: GameConfig): GameState {
  const definitions = config.scenario.campaign.objectives;
  if (definitions.every((d) => d.id in state.campaign.objectives)) return state;
  const objectives = { ...state.campaign.objectives };
  for (const definition of definitions) {
    objectives[definition.id] ??= definition.initiallyActive ? 'active' : 'hidden';
  }
  return withCampaign(state, { objectives });
}

/** Хід, на початку якого спрацьовує подія; null — вона залежить не від ходу. */
function turnOf(event: CampaignEventDefinition, state: GameState, config: GameConfig): number | null {
  if (event.trigger.type === 'turn') return event.trigger.turn;
  if (event.trigger.type === 'banditUpgrade') return config.difficulty[state.difficulty].banditUpgrade.turn;
  return null;
}

/** Події поточного ходу: лише точний номер — пропущені в старих збереженнях не наздоганяються. */
export function fireTurnEvents(state: GameState, config: GameConfig): GameState {
  if (state.campaign.result !== 'inProgress') return state;
  return config.scenario.campaign.events
    .filter((event) => turnOf(event, state, config) === state.turn)
    .reduce((current, event) => fireEvent(current, event, config), ensureObjectives(state, config));
}

function chebyshev(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function finish(state: GameState, result: 'victory' | 'defeat', reason: CampaignState['defeatReason']): GameState {
  return withCampaign(state, { result, defeatReason: reason, endedOnTurn: state.turn });
}

function requiredDone(state: GameState, config: GameConfig): boolean {
  return config.scenario.campaign.objectives.filter((o) => o.required).every((o) => state.campaign.objectives[o.id] === 'completed');
}

/**
 * Перевіряє сценарій після будь-якої зміни стану: виконані цілі, події за цілями
 * й наближенням ворога, захоплення фортеці (поразка) і перемогу (SCENARIO_01.md §5).
 */
export function updateCampaign(state: GameState, config: GameConfig): GameState {
  let current = ensureObjectives(state, config);
  if (current.campaign.result !== 'inProgress') return current;
  const definition = config.scenario.campaign;
  const playerId = config.scenario.playerId;

  // Цілі виконуються лише видимі; виконання може відкрити нову ціль (O1 → O4), тож кілька проходів.
  for (let pass = 0; pass < definition.objectives.length + 1; pass++) {
    let changed = false;
    for (const objective of definition.objectives) {
      if (current.campaign.objectives[objective.id] !== 'active' || !conditionMet(current, objective.condition, config)) continue;
      current = withCampaign(current, { objectives: { ...current.campaign.objectives, [objective.id]: 'completed' } });
      changed = true;
      for (const event of definition.events) {
        if (event.trigger.type === 'objectiveCompleted' && event.trigger.objectiveId === objective.id) {
          current = fireEvent(current, event, config);
        }
      }
    }
    if (!changed) break;
  }

  const fortress = mainSettlementOf(current, playerId);
  if (fortress) {
    for (const event of definition.events) {
      if (event.trigger.type !== 'armyNearUndefended') continue;
      const army = current.armies.find((a) => a.id === (event.trigger as { armyId: Id }).armyId);
      if (army && chebyshev(army.position, fortress.position) <= event.trigger.distance && defendersIn(current, fortress) === 0) {
        current = fireEvent(current, event, config);
      }
    }
    // Ворожа армія увійшла у фортецю — фортецю захоплено (§5.2, §6).
    if (current.armies.some((a) => a.ownerId !== playerId && samePosition(a.position, fortress.position))) {
      return finish(current, 'defeat', 'fortressCaptured');
    }
  }

  return requiredDone(current, config) ? finish(current, 'victory', null) : current;
}

/** Кінець останнього ходу без обов'язкових цілей — поразка (SCENARIO_01.md §5.2). */
export function checkTimeLimit(state: GameState, config: GameConfig): GameState {
  if (state.campaign.result !== 'inProgress' || state.turn < config.scenario.campaign.maxTurns) return state;
  return requiredDone(state, config) ? state : finish(state, 'defeat', 'timeUp');
}

/** Подія з вибором, на яку гравець ще не відповів: без відповіді хід не завершити. */
export function pendingChoice(state: GameState, config: GameConfig): Id | null {
  return (
    state.campaign.pendingEventIds.find(
      (id) => (config.scenario.campaign.events.find((e) => e.id === id)?.choices.length ?? 0) > 0,
    ) ?? null
  );
}

/** Гравець закриває подію або відповідає на вибір. */
export function resolveEvent(state: GameState, eventId: Id, choiceId: Id | null, config: GameConfig): Result<GameState> {
  if (!state.campaign.pendingEventIds.includes(eventId)) return fail(domainError('EVENT_NOT_PENDING', { eventId }));
  const event = config.scenario.campaign.events.find((e) => e.id === eventId);
  if (!event) return fail(domainError('EVENT_NOT_PENDING', { eventId }));
  let next = state;
  if (event.choices.length > 0) {
    const choice = event.choices.find((c) => c.id === choiceId);
    if (!choice) return fail(domainError('INVALID_CHOICE', { eventId, choiceId }));
    next = applyEffects(next, choice.effects, config);
    next = withCampaign(next, { flags: { ...next.campaign.flags, [`${eventId}:${choice.id}`]: true } });
  }
  next = withCampaign(next, { pendingEventIds: next.campaign.pendingEventIds.filter((id) => id !== eventId) });
  return ok(updateCampaign(next, config));
}

/** Початок місії: цілі й події першого ходу (вступ Яреми). */
export function startCampaign(state: GameState, config: GameConfig): GameState {
  const base = state.campaign ? state : { ...state, campaign: emptyCampaign() };
  return updateCampaign(fireTurnEvents(base, config), config);
}

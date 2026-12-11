import { describe, expect, it } from 'vitest';
import { getBattleView } from '../../src/application/queries/battleView';
import { createGameSession, type GameSession } from '../../src/application/session/gameSession';
import { chooseAiAction } from '../../src/domain/battle/battleAi';
import { applyBattleResult } from '../../src/domain/battle/battleResolution';
import type { BattleState } from '../../src/domain/battle/battle';
import { emptyCampaign } from '../../src/domain/campaign/campaignDefinition';
import { validateGameConfig } from '../../src/domain/config/gameConfig';
import { createInitialGameState, findArmy, gameStateSchema, type GameState } from '../../src/domain/game/gameState';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import { gameConfigInput as rawConfig } from '../../src/config/balance';
import { endTurnClosingEvents } from './sessionHelpers';

const config = loadGameConfig();
const FORT = { x: 6, y: 18 };
const LAIR = { x: 40, y: 24 };

const state = (session: GameSession) => session.getSnapshot().state;
const pending = (session: GameSession) => state(session).campaign.pendingEventIds;
const objectives = (session: GameSession) => state(session).campaign.objectives;
const raid = (session: GameSession) => findArmy(state(session), 'army-raid');

/** Стан на заданому ході: попередні події вважаються вже показаними. */
function atTurn(turn: number, change: (s: GameState) => GameState = (s) => s): GameState {
  const base = createInitialGameState(config);
  return change({ ...base, turn });
}

function heroAt(s: GameState, position: { x: number; y: number }): GameState {
  return { ...s, armies: s.armies.map((a) => (a.id === 'army-player' ? { ...a, position } : a)) };
}

/** Проводить битву, у якій за гравця діє той самий простий AI. */
function fightOut(session: GameSession) {
  for (let i = 0; i < 500 && state(session).activeBattle?.status === 'inProgress'; i++) {
    const battle = state(session).activeBattle as BattleState;
    const action = chooseAiAction(battle, config);
    if (!action) break;
    const command =
      action.type === 'move'
        ? { type: 'MoveBattleUnit', stackId: action.stackId, x: action.to.x, y: action.to.y }
        : action.type === 'attack'
          ? { type: 'AttackBattleUnit', stackId: action.stackId, targetId: action.targetId }
          : action.type === 'defend'
            ? { type: 'DefendBattleUnit', stackId: action.stackId }
            : { type: 'EndBattleUnitActivation', stackId: action.stackId };
    const result = session.execute(command);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
  }
}

describe('кампанія «Вигнанець»: цілі й події (SCENARIO_01.md §5, §7)', () => {
  it('на старті видно шахту й лігво, Ярема вітає героя; додаткові цілі приховані', () => {
    const session = createGameSession(config);
    expect(objectives(session)).toEqual({ O1: 'active', O2: 'active', O3: 'hidden', O4: 'hidden' });
    expect(pending(session)).toEqual(['ev_intro']);
    expect(state(session).campaign.result).toBe('inProgress');
    // Подію просто закривають; повторно її не закрити.
    expect(session.execute({ type: 'ResolveEvent', eventId: 'ev_intro' }).ok).toBe(true);
    const again = session.execute({ type: 'ResolveEvent', eventId: 'ev_intro' });
    expect(again.ok || again.errors[0]?.code).toBe('EVENT_NOT_PENDING');
  });

  it('5-й хід: шестеро біженців стають вільними мешканцями, але не більше, ніж вміщує житло', () => {
    const session = createGameSession(config, atTurn(4));
    const before = state(session).settlements[0]!.population;
    endTurnClosingEvents(session);
    expect(pending(session)).toContain('ev_refugees');
    const after = state(session).settlements[0]!.population;
    // Стартове житло 50, мешканців 40 + 2 приросту за хід → вміщується вся шістка.
    expect(after.civilians - before.civilians).toBe(6 + 2);
    expect(after.unemployed - before.unemployed).toBe(6 + 2);

    // Житло заповнене — біженцям нема де жити.
    const full = createGameSession(
      config,
      atTurn(4, (s) => ({
        ...s,
        settlements: s.settlements.map((st) => ({ ...st, population: { ...st.population, civilians: 50, unemployed: 30 } })),
      })),
    );
    endTurnClosingEvents(full);
    expect(state(full).settlements[0]!.population.civilians).toBe(50);
  });

  it('7-й хід: перебіжчик — без відповіді хід не завершити; «прийняти» дає мешканця й склад охорони', () => {
    const session = createGameSession(config, atTurn(6));
    endTurnClosingEvents(session);
    expect(pending(session)).toEqual(['ev_deserter']);
    const blocked = session.endTurn();
    expect(blocked.ok || blocked.errors[0]?.code).toBe('EVENT_PENDING');
    const wrong = session.execute({ type: 'ResolveEvent', eventId: 'ev_deserter', choiceId: 'bribe' });
    expect(wrong.ok || wrong.errors[0]?.code).toBe('INVALID_CHOICE');

    const civilians = state(session).settlements[0]!.population.civilians;
    expect(session.execute({ type: 'ResolveEvent', eventId: 'ev_deserter', choiceId: 'accept' }).ok).toBe(true);
    expect(state(session).settlements[0]!.population.civilians).toBe(civilians + 1);
    expect(state(session).campaign.flags).toMatchObject({ 'intel:iron_mine': true, 'intel:bandit_lair': true, 'ev_deserter:accept': true });
    expect(session.endTurn().ok).toBe(true);

    const rejecting = createGameSession(config, atTurn(6));
    endTurnClosingEvents(rejecting);
    expect(rejecting.execute({ type: 'ResolveEvent', eventId: 'ev_deserter', choiceId: 'reject' }).ok).toBe(true);
    expect(state(rejecting).campaign.flags['intel:iron_mine']).toBeUndefined();
  });

  it('якщо лігво знищено до 9-го і 12-го ходу, попередження й набігу немає', () => {
    const withoutLair = (s: GameState): GameState => ({
      ...s,
      armies: s.armies.filter((a) => a.id !== 'guard-bandit_lair'),
      world: { ...s.world, objects: s.world.objects.map((o) => (o.id === 'bandit_lair' ? { ...o, guardArmyId: null } : o)) },
    });
    const session = createGameSession(config, atTurn(8, withoutLair));
    endTurnClosingEvents(session);
    expect(pending(session)).not.toContain('ev_warning');
    const raidless = createGameSession(config, atTurn(11, withoutLair));
    endTurnClosingEvents(raidless);
    expect(raid(raidless)).toBeUndefined();
    expect(state(raidless).campaign.firedEventIds).toContain('ev_raid');
    expect(objectives(raidless)['O3']).toBe('hidden');
  });

  it('шахта: ціль O1 виконано одразу після битви, Ярема радіє, з\'являється ціль «Кам\'яні стіни»', () => {
    const start = heroAt(createInitialGameState(config), { x: 27, y: 12 });
    const strong = {
      ...start,
      armies: start.armies.map((a) =>
        a.id === 'army-player'
          ? { ...a, unitStacks: [{ id: 'p-1', unitTypeId: 'spearman', count: 30, morale: 70 }, { id: 'p-2', unitTypeId: 'archer', count: 15, morale: 70 }] }
          : a,
      ),
    };
    const session = createGameSession(config, strong);
    expect(session.execute({ type: 'StartBattle', armyId: 'army-player', x: 28, y: 12 }).ok).toBe(true);
    fightOut(session);
    expect(objectives(session)).toMatchObject({ O1: 'completed', O4: 'active' });
    expect(pending(session)).toContain('ev_mine_taken');
    expect(state(session).campaign.result).toBe('inProgress');
  });
});

describe('перемога й поразка (SCENARIO_01.md §5.1–§5.2)', () => {
  it('шахта й лігво — перемога одразу; далі можна лише закрити вікно битви', () => {
    const s = createInitialGameState(config);
    const mineTaken: GameState = {
      ...s,
      armies: s.armies.filter((a) => a.id !== 'guard-iron_mine'),
      world: { ...s.world, objects: s.world.objects.map((o) => (o.id === 'iron_mine' ? { ...o, ownerId: 'player', guardArmyId: null } : o)) },
    };
    const nextToLair = {
      ...heroAt(mineTaken, { x: 39, y: 24 }),
      armies: heroAt(mineTaken, { x: 39, y: 24 }).armies.map((a) =>
        a.id === 'army-player'
          ? { ...a, unitStacks: [{ id: 'p-1', unitTypeId: 'swordsman', count: 60, morale: 90 }, { id: 'p-2', unitTypeId: 'crossbowman', count: 30, morale: 90 }] }
          : a,
      ),
    };
    const session = createGameSession(config, nextToLair);
    expect(objectives(session)['O1']).toBe('completed');
    expect(session.execute({ type: 'StartBattle', armyId: 'army-player', x: 40, y: 24 }).ok).toBe(true);
    fightOut(session);
    expect(state(session).campaign).toMatchObject({ result: 'victory', defeatReason: null, endedOnTurn: 1 });
    expect(objectives(session)['O2']).toBe('completed');

    const move = session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 38, y: 24 });
    expect(move.ok || move.errors[0]?.code).toBe('CAMPAIGN_OVER');
    expect(session.execute({ type: 'CloseBattle' }).ok).toBe(true);
    const turn = session.endTurn();
    expect(turn.ok || turn.errors[0]?.code).toBe('CAMPAIGN_OVER');
  });

  it('30-й хід завершився без шахти й лігва — поразка', () => {
    const session = createGameSession(config, atTurn(30));
    const result = session.endTurn();
    expect(result.ok).toBe(true);
    expect(state(session).turn).toBe(30);
    expect(state(session).campaign).toMatchObject({ result: 'defeat', defeatReason: 'timeUp', endedOnTurn: 30 });
    const after = session.endTurn();
    expect(after.ok || after.errors[0]?.code).toBe('CAMPAIGN_OVER');
  });
});

describe('AI набігу (SCENARIO_01.md §6; MVP_ROADMAP.md Етап 7)', () => {
  it('12-й хід: набіг виходить із лігва й щоходу йде до фортеці в межах свого руху', () => {
    const session = createGameSession(config, heroAt(atTurn(11), { x: 6, y: 30 }));
    endTurnClosingEvents(session);
    expect(pending(session)).toContain('ev_raid');
    expect(objectives(session)['O3']).toBe('active');
    const first = raid(session);
    expect(first?.unitStacks.map((s) => [s.unitTypeId, s.count])).toEqual([
      ['militia', 10],
      ['spearman', 6],
    ]);
    // Уже пішов: дорогою на північ, потім на захід; рух витрачено.
    expect(first?.position).not.toEqual(LAIR);
    expect(first?.movementRemaining).toBe(0);
    const distance = (p: { x: number; y: number }) => Math.max(Math.abs(p.x - FORT.x), Math.abs(p.y - FORT.y));
    expect(distance(first!.position)).toBeLessThan(distance(LAIR));

    // Поки ходить гравець, AI стоїть: жодна дія гравця його не рушить.
    const position = first!.position;
    session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 7, y: 30 });
    expect(raid(session)?.position).toEqual(position);

    endTurnClosingEvents(session);
    const second = raid(session)!;
    expect(distance(second.position)).toBeLessThan(distance(position));
    // Крок за хід — не більше запасу руху (12 по рівнині й дорозі).
    expect(Math.max(Math.abs(second.position.x - position.x), Math.abs(second.position.y - position.y))).toBeLessThanOrEqual(12);
  });

  it('порожня фортеця: набіг входить у неї — поразка, Ярема попереджав про ворота', () => {
    const empty = (s: GameState) => heroAt(s, { x: 6, y: 32 });
    const session = createGameSession(config, atTurn(11, empty));
    for (let i = 0; i < 8 && state(session).campaign.result === 'inProgress'; i++) endTurnClosingEvents(session);
    expect(state(session).campaign).toMatchObject({ result: 'defeat', defeatReason: 'fortressCaptured' });
    expect(raid(session)?.position).toEqual(FORT);
    expect(state(session).campaign.firedEventIds).toContain('ev_empty_gate');
  });

  it('герой у фортеці: набіг атакує, гравець захищається на карті «Фортеця»', () => {
    const session = createGameSession(config, atTurn(11));
    for (let i = 0; i < 8 && !state(session).activeBattle; i++) endTurnClosingEvents(session);
    const view = getBattleView(state(session), config);
    expect(view).toMatchObject({ templateId: 'fortress', playerSide: 'defender' });
    expect(state(session).activeBattle?.sides.attacker.armyIds).toEqual(['army-raid']);
    // Поки триває битва, хід не завершити, а набіг більше не рухається.
    const turn = session.endTurn();
    expect(turn.ok || turn.errors[0]?.code).toBe('BATTLE_IN_PROGRESS');
    expect(gameStateSchema.safeParse(JSON.parse(JSON.stringify(state(session)))).success).toBe(true);
  });

  it('армія гравця на шляху: набіг атакує її, а не обходить', () => {
    const blocker = (s: GameState): GameState => ({
      ...heroAt(s, { x: 30, y: 18 }),
      armies: heroAt(s, { x: 30, y: 18 }).armies.map((a) =>
        a.id === 'army-player' ? { ...a, unitStacks: [{ id: 'p-1', unitTypeId: 'spearman', count: 40, morale: 90 }] } : a,
      ),
    });
    const session = createGameSession(config, atTurn(11, blocker));
    for (let i = 0; i < 4 && !state(session).activeBattle; i++) endTurnClosingEvents(session);
    const battle = state(session).activeBattle;
    expect(battle?.sides).toMatchObject({ attacker: { armyIds: ['army-raid'] }, defender: { armyIds: ['army-player'] } });
    expect(battle?.position).toEqual({ x: 30, y: 18 });

    fightOut(session);
    expect(getBattleView(state(session), config)?.outcome).toBe('victory');
    // Набіг або знищено, або він відступив і лишився з уцілілими.
    if (!raid(session)) {
      expect(objectives(session)['O3']).toBe('completed');
      expect(pending(session)).toContain('ev_raid_repelled');
    }
  });

  it('гарнізон, що відступив, лишається у фортеці з уцілілими (I-27)', () => {
    const base = createInitialGameState(config);
    const garrison = { id: 'fort_ashford-garrison', ownerId: 'player', position: FORT, heroId: null, unitStacks: [{ id: 'g-1', unitTypeId: 'militia', count: 10, morale: 15 }], movementRemaining: 0, stationary: true };
    const raider = { id: 'army-raid', ownerId: 'bandits', position: { x: 7, y: 18 }, heroId: null, unitStacks: [{ id: 'r-1', unitTypeId: 'militia', count: 10, morale: 70 }], movementRemaining: 12, stationary: false };
    const s: GameState = {
      ...heroAt(base, { x: 6, y: 30 }),
      armies: [...heroAt(base, { x: 6, y: 30 }).armies, garrison, raider],
      settlements: base.settlements.map((st) => ({ ...st, garrisonArmyId: 'fort_ashford-garrison' })),
    };
    const finished: BattleState = {
      id: 'battle-x', round: 2, activeSide: 'attacker', activeStackId: null, status: 'finished', winner: 'attacker', endReason: 'broken',
      position: FORT, objectId: null,
      sides: { attacker: { ownerId: 'bandits', armyIds: ['army-raid'] }, defender: { ownerId: 'player', armyIds: ['fort_ashford-garrison'] } },
      map: { templateId: 'fortress', tiles: [] }, stacks: [
        { id: 'g-1', armyId: 'fort_ashford-garrison', side: 'defender', unitTypeId: 'militia', currentHp: 60, initialCount: 10, countAtRoundStart: 6, morale: 15, initialMorale: 15, position: { x: 11, y: 0 }, activated: false, actionPoints: 0, attacked: false, defending: false, tactics: 0 },
        { id: 'r-1', armyId: 'army-raid', side: 'attacker', unitTypeId: 'militia', currentHp: 100, initialCount: 10, countAtRoundStart: 10, morale: 70, initialMorale: 70, position: { x: 0, y: 0 }, activated: false, actionPoints: 0, attacked: false, defending: false, tactics: 0 },
      ],
      log: [],
    } as unknown as BattleState;
    const after = applyBattleResult({ ...s, activeBattle: finished }, finished, config);
    expect(findArmy(after, 'fort_ashford-garrison')).toMatchObject({ position: FORT, unitStacks: [{ count: 6 }] });
    expect(after.settlements[0]?.garrisonArmyId).toBe('fort_ashford-garrison');
    // Набіг до фортеці не входить — наступного ходу атакує знову.
    expect(findArmy(after, 'army-raid')?.position).toEqual({ x: 7, y: 18 });
  });
});

describe('стан і конфігурація кампанії', () => {
  it('збереження до Етапу 7 (без кампанії) завантажується, а цілі доповнюються', () => {
    const old = JSON.parse(JSON.stringify(createInitialGameState(config))) as Record<string, unknown>;
    delete old['campaign'];
    const parsed = gameStateSchema.parse(old);
    expect(parsed.campaign).toEqual(emptyCampaign());
    const session = createGameSession(config, { ...parsed, turn: 3 });
    expect(objectives(session)['O1']).toBe('active');
    expect(pending(session)).toEqual([]);
  });

  it('збереження зі старою будівельною чергою: усе добудовано на старті сесії (I-28)', () => {
    const initial = createInitialGameState(config);
    const fort = initial.settlements[0]!;
    const old = {
      ...initial,
      settlements: [{
        ...fort,
        slots: fort.slots.map((slot) => (slot.id === 'slot-5' ? { ...slot, buildingId: 'bld-1' } : slot)),
        buildings: [...fort.buildings, { id: 'bld-1', definitionId: 'barracks', slotId: 'slot-5', status: 'constructing' as const, turnsRemaining: 2 }],
        constructionQueue: [{ kind: 'build' as const, buildingId: 'bld-1', turnsRemaining: 2 }],
      }],
    };
    const session = createGameSession(config, gameStateSchema.parse(JSON.parse(JSON.stringify(old))));
    const loaded = state(session).settlements[0]!;
    expect(loaded.constructionQueue).toEqual([]);
    expect(loaded.buildings.find((b) => b.id === 'bld-1')?.status).toBe('active');
    expect(loaded.builtThisTurn).toBe(false);
  });

  it('цілі й події перевіряються на биті посилання', () => {
    const broken = {
      ...rawConfig,
      scenario: {
        ...rawConfig.scenario,
        campaign: {
          ...rawConfig.scenario.campaign,
          objectives: [{ id: 'O1', required: true, initiallyActive: true, condition: { type: 'objectOwned', objectId: 'gold_mine' } }],
        },
      },
    };
    const result = validateGameConfig(broken);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.some((e) => e.code === 'CONFIG_BROKEN_REFERENCE' && e.details?.['id'] === 'gold_mine')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { getBattleView } from '../../src/application/queries/battleView';
import { createGameSession } from '../../src/application/session/gameSession';
import { chooseAiAction } from '../../src/domain/battle/battleAi';
import { createInitialGameState, findArmy, gameStateSchema, type GameState } from '../../src/domain/game/gameState';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';

const config = loadGameConfig();

/** Стан, у якому герой стоїть поруч із клітиною (x, y) із заданим військом. */
function heroNextTo(x: number, y: number, stacks: { unitTypeId: string; count: number }[]): GameState {
  const state = createInitialGameState(config);
  return {
    ...state,
    armies: state.armies.map((a) =>
      a.id === 'army-player'
        ? { ...a, position: { x: x - 1, y }, unitStacks: stacks.map((s, i) => ({ id: `p-${i}`, ...s, morale: 70 })) }
        : a,
    ),
  };
}

/** Команда для дії, яку обрав би простий AI за гравця. */
function playerCommand(state: GameState): Record<string, unknown> | null {
  const battle = state.activeBattle;
  if (!battle) return null;
  const action = chooseAiAction(battle, config);
  if (!action) return null;
  switch (action.type) {
    case 'move':
      return { type: 'MoveBattleUnit', stackId: action.stackId, x: action.to.x, y: action.to.y };
    case 'attack':
      return { type: 'AttackBattleUnit', stackId: action.stackId, targetId: action.targetId };
    case 'defend':
      return { type: 'DefendBattleUnit', stackId: action.stackId };
    case 'wait':
      return { type: 'EndBattleUnitActivation', stackId: action.stackId };
  }
}

describe('битви через сесію гри (MVP_ROADMAP.md Етап 6; SCENARIO_01.md §10)', () => {
  it('битва за залізну шахту: перемога, охорону знято, шахта дає залізо з наступного ходу', () => {
    const session = createGameSession(
      config,
      heroNextTo(28, 12, [
        { unitTypeId: 'spearman', count: 20 },
        { unitTypeId: 'archer', count: 12 },
        { unitTypeId: 'militia', count: 15 },
      ]),
    );
    expect(session.execute({ type: 'StartBattle', armyId: 'army-player', x: 28, y: 12 }).ok).toBe(true);
    const started = getBattleView(session.getSnapshot().state, config);
    expect(started).toMatchObject({ templateId: 'hills', playerSide: 'attacker', playerTurn: true, objectId: 'iron_mine' });

    // Поки триває битва, інші дії й кінець ходу недоступні.
    const move = session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 26, y: 12 });
    expect(move.ok || move.errors[0]?.code).toBe('BATTLE_IN_PROGRESS');
    const turn = session.endTurn();
    expect(turn.ok || turn.errors[0]?.code).toBe('BATTLE_IN_PROGRESS');
    // Чужими загонами діяти не можна.
    const enemyStack = started?.stacks.find((s) => !s.own)?.id;
    const foreign = session.execute({ type: 'EndBattleUnitActivation', stackId: enemyStack });
    expect(foreign.ok || foreign.errors[0]?.code).toBe('NOT_OWNER');
    // Стан посеред битви серіалізується й проходить схему (автозбереження).
    expect(gameStateSchema.safeParse(JSON.parse(JSON.stringify(session.getSnapshot().state))).success).toBe(true);

    for (let i = 0; i < 500; i++) {
      const command = playerCommand(session.getSnapshot().state);
      if (!command || session.getSnapshot().state.activeBattle?.status === 'finished') break;
      const result = session.execute(command);
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
    }
    const finished = session.getSnapshot().state;
    expect(getBattleView(finished, config)?.outcome).toBe('victory');
    const again = session.execute({ type: 'EndBattleUnitActivation', stackId: 'p-0' });
    expect(again.ok || again.errors[0]?.code).toBe('BATTLE_FINISHED');

    // Результат уже в кампанії: охорони немає, шахта гравця, герой стоїть на ній.
    expect(findArmy(finished, 'guard-iron_mine')).toBeUndefined();
    expect(finished.world.objects.find((o) => o.id === 'iron_mine')).toMatchObject({ ownerId: 'player', guardArmyId: null });
    // Рух лишається: до шахти веде дорога, крок коштує 1 (I-26).
    expect(findArmy(finished, 'army-player')).toMatchObject({ position: { x: 28, y: 12 }, movementRemaining: 12 - 1 });

    expect(session.execute({ type: 'CloseBattle' }).ok).toBe(true);
    expect(session.getSnapshot().state.activeBattle).toBeNull();
    const next = session.endTurn();
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    const income = next.value.settlements['fort_ashford']?.economy.log.find((e) => e.reason === 'objectIncome' && e.resource === 'iron');
    expect(income?.amount).toBe(2);
  });

  it('поразка: герой повертається у фортецю й 2 ходи не рухається', () => {
    const session = createGameSession(config, heroNextTo(22, 6, [{ unitTypeId: 'militia', count: 2 }]));
    expect(session.execute({ type: 'StartBattle', armyId: 'army-player', x: 22, y: 6 }).ok).toBe(true);
    for (let i = 0; i < 500 && session.getSnapshot().state.activeBattle?.status === 'inProgress'; i++) {
      const command = playerCommand(session.getSnapshot().state);
      if (!command) break;
      expect(session.execute(command).ok).toBe(true);
    }
    expect(getBattleView(session.getSnapshot().state, config)?.outcome).toBe('defeat');
    expect(session.execute({ type: 'CloseBattle' }).ok).toBe(true);

    const hero = () => findArmy(session.getSnapshot().state, 'army-player');
    expect(hero()).toMatchObject({ position: { x: 6, y: 18 }, unitStacks: [] });
    session.endTurn();
    expect(hero()?.movementRemaining).toBe(0);
    session.endTurn();
    expect(hero()?.movementRemaining).toBe(0);
    session.endTurn();
    expect(hero()?.movementRemaining).toBe(12);
    // Без війська герой ходить, але не атакує.
    const attack = session.execute({ type: 'StartBattle', armyId: 'army-player', x: 7, y: 18 });
    expect(attack.ok || attack.errors[0]?.code).toBe('ARMY_HAS_NO_STACKS');
  });
});

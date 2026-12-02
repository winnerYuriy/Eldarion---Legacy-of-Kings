import { describe, expect, it } from 'vitest';
import { createHeroRoutePlanner, getWorldView } from '../../src/application/queries/worldView';
import { createGameSession } from '../../src/application/session/gameSession';
import { createInitialGameState, gameStateSchema } from '../../src/domain/game/gameState';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import { revealAll } from '../fixtures/fog';

const config = loadGameConfig();
const ARMY = 'army-player';

describe('глобальна карта через сесію гри (MVP_ROADMAP.md Етап 4)', () => {
  it('рух → захоплення джерела → дохід і відновлення руху з новим ходом', () => {
    const session = createGameSession(config, revealAll(createInitialGameState(config)));
    const snapshot = () => session.getSnapshot().state;

    expect(session.execute({ type: 'MoveArmy', armyId: ARMY, x: 10, y: 28 }).ok).toBe(true);
    expect(snapshot().world.objects.find((o) => o.id === 'stone_outcrop')?.ownerId).toBe('player');
    expect(snapshot().armies.find((a) => a.id === ARMY)?.movementRemaining).toBe(2);

    const report = session.endTurn();
    expect(report.ok && report.value.settlements['fort_ashford']?.economy.log).toContainEqual({
      resource: 'stone',
      amount: 2,
      reason: 'objectIncome',
      sourceId: 'stone_outcrop',
    });
    expect(snapshot().armies.find((a) => a.id === ARMY)?.movementRemaining).toBe(12);
  });

  it('чужою армією керувати не можна', () => {
    const session = createGameSession(config);
    const result = session.execute({ type: 'MoveArmy', armyId: 'guard-lumber_camp', x: 21, y: 6 });
    expect(!result.ok && result.errors[0].code).toBe('NOT_OWNER');
  });

  it('некоректні координати відхиляються на рівні команди', () => {
    const session = createGameSession(config);
    const result = session.execute({ type: 'MoveArmy', armyId: ARMY, x: -1, y: 2 });
    expect(!result.ok && result.errors[0].code).toBe('INVALID_COMMAND');
  });

  it('нестача їжі знижує мораль армії на 5', () => {
    const base = createInitialGameState(config);
    const hungry = {
      ...base,
      settlements: base.settlements.map((s) => ({
        ...s,
        resources: { ...s.resources, food: 0 },
        population: { civilians: 40, unemployed: 30, assigned: { 'building-3': 5, 'building-4': 5 } },
      })),
    };
    const session = createGameSession(config, hungry);
    session.endTurn();
    expect(session.getSnapshot().state.armies.find((a) => a.id === ARMY)?.unitStacks[0]?.morale).toBe(65);
  });

  it('голод і нестача золота разом теж дають лише −5 моралі (I-23)', () => {
    const base = createInitialGameState(config);
    const broke = {
      ...base,
      settlements: base.settlements.map((s) => ({
        ...s,
        resources: { ...s.resources, food: 0, gold: 0 },
        population: { civilians: 40, unemployed: 30, assigned: { 'building-3': 5, 'building-4': 5 } },
      })),
      // 400 бійців: утримання 100 золота > доходу ратуші.
      armies: base.armies.map((a) =>
        a.id === ARMY ? { ...a, unitStacks: [{ ...a.unitStacks[0]!, count: 400 }] } : a,
      ),
    };
    const session = createGameSession(config, broke);
    const report = session.endTurn();
    expect(report.ok && report.value.settlements['fort_ashford']?.economy).toMatchObject({ foodDeficit: true, goldDeficit: true });
    expect(session.getSnapshot().state.armies.find((a) => a.id === ARMY)?.unitStacks[0]?.morale).toBe(65);
  });

  it('модель карти: склад чужих армій прихований, досяжні клітини є', () => {
    const view = getWorldView(revealAll(createInitialGameState(config)), config);
    expect(view.hero).toMatchObject({ name: 'Северин', movementRemaining: 12, movementAllowance: 12, position: { x: 6, y: 18 } });
    expect(view.armies.find((a) => a.id === 'guard-iron_mine')).toMatchObject({ owner: 'enemy', stacks: null, sizeEstimate: 'medium' });
    // Приблизний розмір охорони (I-23): 6 — невеликий загін, 12 — загін, 26 — велике військо.
    expect(Object.fromEntries(view.objects.map((o) => [o.id, o.guardEstimate]))).toEqual({
      stone_outcrop: null,
      lumber_camp: 'small',
      iron_mine: 'medium',
      bandit_lair: 'large',
    });
    expect(view.armies.find((a) => a.id === ARMY)?.sizeEstimate).toBeNull();
    expect(view.armies.find((a) => a.id === ARMY)?.stacks).toEqual([{ unitTypeId: 'militia', count: 8, morale: 70 }]);
    expect(view.reachable.some((c) => c.x === 10 && c.y === 28)).toBe(true);
    expect(view.reachable.some((c) => c.x === 17 && c.y === 16)).toBe(false);
    // Кожна досяжна клітина знає, звідки до неї прийшли (для показу шляху).
    expect(view.reachable.find((c) => c.x === 7 && c.y === 18)?.from).toEqual({ x: 6, y: 18 });
  });

  it('стан зі світом проходить JSON round-trip і схему', () => {
    const state = createInitialGameState(config, { heroName: 'Олеся' });
    const restored: unknown = JSON.parse(JSON.stringify(state));
    expect(restored).toEqual(state);
    expect(gameStateSchema.safeParse(restored).success).toBe(true);
  });
});

describe('багатоходовий маршрут героя', () => {
  it('план ділиться на ходи; частина цього ходу — звичайна команда руху', () => {
    const session = createGameSession(config, revealAll(createInitialGameState(config)));
    const plan = createHeroRoutePlanner(session.getSnapshot().state, config)({ x: 22, y: 18 });
    expect(plan).toMatchObject({ totalCost: 16, turns: 2, attack: false });
    const today = plan!.steps.filter((s) => s.turn === 1);
    const end = today.at(-1)!;
    expect(session.execute({ type: 'MoveArmy', armyId: ARMY, x: end.x, y: end.y }).ok).toBe(true);
    expect(session.getSnapshot().state.armies.find((a) => a.id === ARMY)?.movementRemaining).toBe(0);

    // Наступного ходу решта маршруту — знову в ході 1.
    session.endTurn();
    const rest = createHeroRoutePlanner(session.getSnapshot().state, config)({ x: 22, y: 18 });
    expect(rest).toMatchObject({ totalCost: 4, turns: 1 });
  });
});

import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { createInitialGameState, findArmy, type GameState } from '../game/gameState';
import { heroNameSchema } from '../hero/hero';
import type { Result } from '../shared/result';
import { moveArmy, reachableForArmy } from './movement';
import { reachableCells } from './pathfinding';
import { enterCost, findObject, neighbors, tileAt } from './world';

const config = testConfig();
const ARMY = 'army-player';
const initial = (): GameState => deepFreeze(createInitialGameState(config));

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function code<T>(result: Result<T>) {
  return result.ok ? undefined : result.errors[0].code;
}

describe('карта «Вигнанець» (SCENARIO_01.md §3)', () => {
  it('24 × 18 клітин, річка з мостом і бродом, дороги', () => {
    const { world } = initial();
    expect(world.tiles).toHaveLength(24 * 18);
    expect(tileAt(world, { x: 8, y: 9 })).toEqual({ terrain: 'bridge', road: true });
    expect(tileAt(world, { x: 8, y: 3 })?.terrain).toBe('ford');
    expect(tileAt(world, { x: 8, y: 5 })?.terrain).toBe('water');
    expect(tileAt(world, { x: 14, y: 7 })).toEqual({ terrain: 'hill', road: true });
    expect(tileAt(world, { x: 20, y: 2 })?.terrain).toBe('mountain');
  });

  it('стартовий стан: герой із 8 ополченцями у фортеці, охорона на об\'єктах', () => {
    const state = initial();
    const army = findArmy(state, ARMY);
    expect(army).toMatchObject({ position: { x: 3, y: 9 }, heroId: 'hero-player', movementRemaining: 6 });
    expect(army?.unitStacks).toEqual([{ id: 'army-player-stack-1', unitTypeId: 'militia', count: 8, morale: 70 }]);
    expect(state.heroes[0]).toMatchObject({ name: 'Северин', skills: ['tactics', 'logistics', 'management'] });
    expect(findArmy(state, 'guard-iron_mine')).toMatchObject({ ownerId: 'bandits', stationary: true, position: { x: 14, y: 6 } });
    expect(findObject(state.world, 'stone_outcrop')).toMatchObject({ ownerId: null, guardArmyId: null });
  });

  it('ім\'я героя з вікна «Нова гра»', () => {
    expect(createInitialGameState(config, { heroName: '  Олеся  ' }).heroes[0]?.name).toBe('Олеся');
    // Некоректне ім'я замінюється іменем за замовчуванням.
    expect(createInitialGameState(config, { heroName: '<script>' }).heroes[0]?.name).toBe('Северин');
  });
});

describe('вартість руху (GAME_BALANCE.md §11)', () => {
  const rules = config.world;
  it.each([
    [{ terrain: 'plain', road: false }, 1],
    [{ terrain: 'forest', road: false }, 2],
    [{ terrain: 'hill', road: false }, 2],
    [{ terrain: 'swamp', road: false }, 3],
    [{ terrain: 'ford', road: false }, 1],
    [{ terrain: 'bridge', road: true }, 1],
    [{ terrain: 'hill', road: true }, 1],
    [{ terrain: 'mountain', road: false }, null],
    [{ terrain: 'water', road: false }, null],
  ] as const)('%j → %s', (tile, cost) => {
    expect(enterCost(tile, rules)).toBe(cost);
  });

  it('8 сусідів у середині карти, 3 у куті', () => {
    const { world } = initial();
    expect(neighbors(world, { x: 5, y: 5 })).toHaveLength(8);
    expect(neighbors(world, { x: 0, y: 0 })).toHaveLength(3);
  });

  it('Дейкстра знаходить найдешевший шлях дорогою через пагорби', () => {
    const { world } = initial();
    // Від (14, 9) до шахти (14, 6) дорогою: 3 кроки по 1.
    const reach = reachableCells(world, { x: 14, y: 9 }, 10, rules);
    expect(reach.get('14,6')?.cost).toBe(3);
  });
});

describe('moveArmy', () => {
  it('рух на досяжну клітину витрачає очки за місцевістю', () => {
    const outcome = value(moveArmy(initial(), ARMY, { x: 7, y: 9 }, config));
    expect(outcome.cost).toBe(4);
    expect(findArmy(outcome.state, ARMY)).toMatchObject({ position: { x: 7, y: 9 }, movementRemaining: 2 });
    expect(outcome.path.at(-1)).toEqual({ x: 7, y: 9 });
  });

  it('через річку — лише мостом або бродом', () => {
    // (9, 9) за мостом: 6 кроків по дорозі = 6 очок — рівно запас.
    const crossed = value(moveArmy(initial(), ARMY, { x: 9, y: 9 }, config));
    expect(crossed.cost).toBe(6);
    expect(code(moveArmy(initial(), ARMY, { x: 8, y: 7 }, config))).toBe('TERRAIN_IMPASSABLE');
  });

  it('не може піти далі за запас руху й після його вичерпання', () => {
    expect(code(moveArmy(initial(), ARMY, { x: 12, y: 9 }, config))).toBe('NOT_ENOUGH_MOVEMENT');
    const tired = value(moveArmy(initial(), ARMY, { x: 9, y: 9 }, config)).state;
    expect(findArmy(tired, ARMY)?.movementRemaining).toBe(0);
    expect(code(moveArmy(tired, ARMY, { x: 10, y: 9 }, config))).toBe('NOT_ENOUGH_MOVEMENT');
  });

  it('гори, межі карти й та сама клітина', () => {
    expect(code(moveArmy(initial(), ARMY, { x: 30, y: 9 }, config))).toBe('OUT_OF_BOUNDS');
    expect(code(moveArmy(initial(), ARMY, { x: 3, y: 9 }, config))).toBe('ALREADY_THERE');
  });

  it('неохоронюване кам\'яне джерело захоплюється, коли армія стає на клітину', () => {
    const outcome = value(moveArmy(initial(), ARMY, { x: 5, y: 14 }, config));
    expect(outcome.capturedObjectId).toBe('stone_outcrop');
    expect(findObject(outcome.state.world, 'stone_outcrop')?.ownerId).toBe('player');
  });

  it('клітина з чужою армією вимагає битви', () => {
    const state = initial();
    const nearMine = {
      ...state,
      armies: state.armies.map((a) => (a.id === ARMY ? { ...a, position: { x: 14, y: 8 } } : a)),
    };
    const result = moveArmy(nearMine, ARMY, { x: 14, y: 6 }, config);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toEqual({ code: 'BATTLE_REQUIRED', details: { armyId: 'guard-iron_mine', objectId: 'iron_mine' } });
    // Шлях повз охорону не проходить крізь її клітину.
    expect(reachableForArmy(nearMine, ARMY, config).has('14,6')).toBe(false);
  });

  it('охорона не рухається', () => {
    expect(code(moveArmy(initial(), 'guard-iron_mine', { x: 14, y: 7 }, config))).toBe('ARMY_STATIONARY');
  });
});

describe('heroNameSchema', () => {
  it.each(['Северин', 'Анна-Марія', "Мар'яна", 'Ivan the Bold'])('приймає «%s»', (name) => {
    expect(heroNameSchema.safeParse(name).success).toBe(true);
  });

  it.each(['', '   ', '1Ярема', '<b>', 'А'.repeat(25)])('відхиляє «%s»', (name) => {
    expect(heroNameSchema.safeParse(name).success).toBe(false);
  });
});

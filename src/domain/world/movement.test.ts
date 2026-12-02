import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { revealAll } from '../../../tests/fixtures/fog';
import { createInitialGameState, findArmy, type GameState } from '../game/gameState';
import { heroNameSchema } from '../hero/hero';
import type { Result } from '../shared/result';
import { isExplored } from './fog';
import { createRoutePlanner, moveArmy, reachableForArmy } from './movement';
import { reachableCells } from './pathfinding';
import { enterCost, findObject, neighbors, tileAt } from './world';

const config = testConfig();
const ARMY = 'army-player';
/** Тести руху — без туману війни; туман перевіряється окремо. */
const initial = (): GameState => deepFreeze(revealAll(createInitialGameState(config)));
const fogged = (): GameState => deepFreeze(createInitialGameState(config));

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function code<T>(result: Result<T>) {
  return result.ok ? undefined : result.errors[0].code;
}

describe('карта «Вигнанець» (SCENARIO_01.md §3)', () => {
  it('48 × 36 клітин, річка з мостом і бродом, дороги', () => {
    const { world } = initial();
    expect(world.tiles).toHaveLength(48 * 36);
    expect(tileAt(world, { x: 16, y: 18 })).toEqual({ terrain: 'bridge', road: true });
    expect(tileAt(world, { x: 16, y: 6 })?.terrain).toBe('ford');
    expect(tileAt(world, { x: 17, y: 10 })?.terrain).toBe('water');
    expect(tileAt(world, { x: 28, y: 13 })).toEqual({ terrain: 'hill', road: true });
    expect(tileAt(world, { x: 40, y: 2 })?.terrain).toBe('mountain');
  });

  it('стартовий стан: герой із 8 ополченцями у фортеці, охорона на об\'єктах', () => {
    const state = initial();
    const army = findArmy(state, ARMY);
    expect(army).toMatchObject({ position: { x: 6, y: 18 }, heroId: 'hero-player', movementRemaining: 12 });
    expect(army?.unitStacks).toEqual([{ id: 'army-player-stack-1', unitTypeId: 'militia', count: 8, morale: 70 }]);
    expect(state.heroes[0]).toMatchObject({ name: 'Северин', skills: ['tactics', 'logistics', 'management'] });
    expect(findArmy(state, 'guard-iron_mine')).toMatchObject({ ownerId: 'bandits', stationary: true, position: { x: 28, y: 12 } });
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

  it('з фортеці досяжні всі обʼєкти карти (без меж руху)', () => {
    const state = initial();
    const reach = reachableCells(state.world, { x: 6, y: 18 }, 10_000, rules);
    for (const object of state.world.objects) {
      expect(reach.has(object.position.x + ',' + object.position.y), object.id).toBe(true);
    }
  });

  it('8 сусідів у середині карти, 3 у куті', () => {
    const { world } = initial();
    expect(neighbors(world, { x: 5, y: 5 })).toHaveLength(8);
    expect(neighbors(world, { x: 0, y: 0 })).toHaveLength(3);
  });

  it('Дейкстра знаходить найдешевший шлях дорогою через пагорби', () => {
    const { world } = initial();
    // Від (28, 18) до шахти (28, 12) дорогою: 6 кроків по 1.
    const reach = reachableCells(world, { x: 28, y: 18 }, 20, rules);
    expect(reach.get('28,12')?.cost).toBe(6);
  });
});

describe('moveArmy', () => {
  it('рух на досяжну клітину витрачає очки за місцевістю', () => {
    const outcome = value(moveArmy(initial(), ARMY, { x: 13, y: 18 }, config));
    expect(outcome.cost).toBe(7);
    expect(findArmy(outcome.state, ARMY)).toMatchObject({ position: { x: 13, y: 18 }, movementRemaining: 5 });
    expect(outcome.path.at(-1)).toEqual({ x: 13, y: 18 });
  });

  it('через річку — лише мостом або бродом', () => {
    // (18, 18) за мостом: 12 кроків дорогою = 12 очок — рівно запас.
    const crossed = value(moveArmy(initial(), ARMY, { x: 18, y: 18 }, config));
    expect(crossed.cost).toBe(12);
    expect(code(moveArmy(initial(), ARMY, { x: 17, y: 16 }, config))).toBe('TERRAIN_IMPASSABLE');
  });

  it('не може піти далі за запас руху й після його вичерпання', () => {
    expect(code(moveArmy(initial(), ARMY, { x: 20, y: 18 }, config))).toBe('NOT_ENOUGH_MOVEMENT');
    const tired = value(moveArmy(initial(), ARMY, { x: 18, y: 18 }, config)).state;
    expect(findArmy(tired, ARMY)?.movementRemaining).toBe(0);
    expect(code(moveArmy(tired, ARMY, { x: 19, y: 18 }, config))).toBe('NOT_ENOUGH_MOVEMENT');
  });

  it('гори, межі карти й та сама клітина', () => {
    expect(code(moveArmy(initial(), ARMY, { x: 60, y: 18 }, config))).toBe('OUT_OF_BOUNDS');
    expect(code(moveArmy(initial(), ARMY, { x: 6, y: 18 }, config))).toBe('ALREADY_THERE');
  });

  it('неохоронюване кам\'яне джерело захоплюється, коли армія стає на клітину', () => {
    const outcome = value(moveArmy(initial(), ARMY, { x: 10, y: 28 }, config));
    expect(outcome.capturedObjectId).toBe('stone_outcrop');
    expect(findObject(outcome.state.world, 'stone_outcrop')?.ownerId).toBe('player');
  });

  it('клітина з чужою армією вимагає битви', () => {
    const state = initial();
    const nearMine = {
      ...state,
      armies: state.armies.map((a) => (a.id === ARMY ? { ...a, position: { x: 28, y: 14 } } : a)),
    };
    const result = moveArmy(nearMine, ARMY, { x: 28, y: 12 }, config);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toEqual({ code: 'BATTLE_REQUIRED', details: { armyId: 'guard-iron_mine', objectId: 'iron_mine' } });
    // Шлях повз охорону не проходить крізь її клітину.
    expect(reachableForArmy(nearMine, ARMY, config).has('28,12')).toBe(false);
  });

  it('охорона не рухається', () => {
    expect(code(moveArmy(initial(), 'guard-iron_mine', { x: 28, y: 13 }, config))).toBe('ARMY_STATIONARY');
  });
});

describe('createRoutePlanner (багатоходові маршрути)', () => {
  const planner = () => createRoutePlanner(initial(), ARMY, config)!;

  it('маршрут у межах ходу — усі кроки в ході 1', () => {
    const plan = planner()({ x: 10, y: 28 });
    expect(plan).toMatchObject({ totalCost: 10, turns: 1, attackArmyId: null });
    expect(plan?.steps.every((s) => s.turn === 1)).toBe(true);
    expect(plan?.steps.at(-1)?.position).toEqual({ x: 10, y: 28 });
  });

  it('далека ціль ділиться на ходи: 12 очок цього ходу, далі по 12', () => {
    const plan = planner()({ x: 20, y: 18 })!;
    expect(plan.totalCost).toBe(14);
    expect(plan.turns).toBe(2);
    expect(plan.steps.filter((s) => s.turn === 1)).toHaveLength(12);
    expect(plan.steps.filter((s) => s.turn === 1).at(-1)?.position).toEqual({ x: 18, y: 18 });
    // Перша частина — звичайний хід, який домен приймає.
    expect(moveArmy(initial(), ARMY, { x: 18, y: 18 }, config).ok).toBe(true);
  });

  it('крок, на який не вистачає залишку, переходить на наступний хід', () => {
    const state = initial();
    const tired = { ...state, armies: state.armies.map((a) => (a.id === ARMY ? { ...a, movementRemaining: 1 } : a)) };
    const plan = createRoutePlanner(tired, ARMY, config)!({ x: 9, y: 18 })!;
    expect(plan.steps.map((s) => s.turn)).toEqual([1, 2, 2]);
  });

  it("до охоронюваного об'єкта — впритул, далі бій", () => {
    const plan = planner()({ x: 28, y: 12 })!;
    expect(plan.attackArmyId).toBe('guard-iron_mine');
    const last = plan.steps.at(-1)!.position;
    expect(Math.max(Math.abs(last.x - 28), Math.abs(last.y - 12))).toBe(1);
    // Охорона поруч — маршрут порожній, одразу бій.
    const state = initial();
    const near = { ...state, armies: state.armies.map((a) => (a.id === ARMY ? { ...a, position: { x: 28, y: 13 } } : a)) };
    expect(createRoutePlanner(near, ARMY, config)!({ x: 28, y: 12 })).toMatchObject({ steps: [], turns: 0, attackArmyId: 'guard-iron_mine' });
  });

  it('непрохідна клітина, межі, власна клітина й нерухома армія', () => {
    expect(planner()({ x: 17, y: 16 })).toBeNull();
    expect(planner()({ x: 40, y: 2 })).toBeNull();
    expect(planner()({ x: 60, y: 2 })).toBeNull();
    expect(planner()({ x: 6, y: 18 })).toBeNull();
    expect(createRoutePlanner(initial(), 'guard-iron_mine', config)).toBeNull();
  });
});

describe('туман війни (I-24)', () => {
  it('на старті розвідано коло 7 навколо фортеці', () => {
    const { explored, world } = fogged();
    expect(isExplored(explored, world, { x: 6, y: 18 })).toBe(true);
    expect(isExplored(explored, world, { x: 13, y: 18 })).toBe(true);
    expect(isExplored(explored, world, { x: 6, y: 25 })).toBe(true);
    expect(isExplored(explored, world, { x: 14, y: 18 })).toBe(false);
    expect(isExplored(explored, world, { x: 10, y: 28 })).toBe(false);
  });

  it('у нерозвідане не можна піти й прокласти маршрут', () => {
    expect(code(moveArmy(fogged(), ARMY, { x: 10, y: 28 }, config))).toBe('UNEXPLORED');
    expect(createRoutePlanner(fogged(), ARMY, config)!({ x: 20, y: 18 })).toBeNull();
    expect(reachableForArmy(fogged(), ARMY, config).has('14,18')).toBe(false);
  });

  it('армія розвідує коло 5 навколо кожної клітини шляху; розвідане не зникає', () => {
    const moved = value(moveArmy(fogged(), ARMY, { x: 6, y: 25 }, config)).state;
    expect(isExplored(moved.explored, moved.world, { x: 10, y: 28 })).toBe(true);
    expect(isExplored(moved.explored, moved.world, { x: 6, y: 30 })).toBe(true);
    expect(isExplored(moved.explored, moved.world, { x: 6, y: 18 })).toBe(true);
    // Тепер до каменю можна піти.
    expect(moveArmy(moved, ARMY, { x: 10, y: 28 }, config).ok).toBe(true);
  });

  it('чужі армії туману не мають', () => {
    expect(code(moveArmy(fogged(), 'guard-iron_mine', { x: 28, y: 13 }, config))).toBe('ARMY_STATIONARY');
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

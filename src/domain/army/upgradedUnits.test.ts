import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { settlementWith, withActiveBuilding } from '../../../tests/fixtures/settlements';
import { findUnitDefinition } from '../config/gameConfig';
import { upgradeBuilding } from '../construction/construction';
import { createInitialGameState, replaceSettlement, type GameState } from '../game/gameState';
import type { Settlement } from '../settlement/settlement';
import type { Result } from '../shared/result';
import type { Tier } from '../shared/schema';
import { garrisonOf, progressOrders } from './garrison';
import { maxRecruitCount, queueRecruitment, recruitableUnits } from './recruitment';
import type { UnitStack } from './unitStack';
import { upgradeStack } from './unitUpgrade';

const config = testConfig();
const FORT = 'fort_ashford';
const BARRACKS = 'test-barracks-slot-5';

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const errorCode = <T>(result: Result<T>) => (result.ok ? undefined : result.errors[0]?.code);

/** Фортеця й казарма рівня `level`, багато золота, спорядження й вільних мешканців. */
function fort(level: 1 | 2 | 3, options: { forge?: boolean; patch?: (s: Settlement) => Settlement } = {}): Settlement {
  let s = withActiveBuilding(settlementWith(config), 'barracks');
  s = {
    ...s,
    tier: level as Tier,
    slots: s.slots.map((slot) => (slot.index === 6 ? { ...slot, unlocked: true } : slot)),
    buildings: s.buildings.map((b) => (b.id === BARRACKS ? { ...b, level } : b)),
    resources: { gold: 1000, wood: 500, stone: 500, iron: 500, food: 200 },
    equipment: { spear: 40, bow: 40, sword: 40, shield: 40, crossbow: 40 },
    population: { ...s.population, civilians: s.population.civilians + 30, unemployed: s.population.unemployed + 30 },
  };
  if (options.forge) s = withActiveBuilding(s, 'forge', 'slot-6');
  return deepFreeze(options.patch ? options.patch(s) : s);
}

const game = (settlement: Settlement): GameState => replaceSettlement(createInitialGameState(config), settlement);

/** Гра з гарнізоном із заданих загонів. */
function withGarrison(settlement: Settlement, stacks: UnitStack[]): GameState {
  const state = game({ ...settlement, garrisonArmyId: 'g' });
  return {
    ...state,
    armies: [
      ...state.armies,
      { id: 'g', ownerId: settlement.ownerId, position: settlement.position, heroId: null, unitStacks: stacks, movementRemaining: 0, stationary: true },
    ],
  };
}
const stack = (id: string, unitTypeId: string, count = 10, morale = 55): UnitStack => ({ id, unitTypeId, count, morale });

describe('покращені воїни (специфікація §7.4)', () => {
  it('характеристики — з таблиці власника; спорядження, їжа й вимоги — як у базового', () => {
    const table = [
      ['militia', 13, 4, 2, 3, 1, 12],
      ['spearman', 18, 6, 3, 3, 1, 26],
      ['archer', 12, 5, 2, 3, 5, 28],
      ['swordsman', 20, 7, 4, 3, 1, 31],
      ['crossbowman', 15, 7, 3, 2, 6, 39],
      ['shieldbearer', 18, 5, 5, 2, 1, 22],
    ] as const;
    for (const [id, hp, attack, armor, movement, range, gold] of table) {
      const base = findUnitDefinition(config, id)!;
      expect(findUnitDefinition(config, `${id}_2`)).toEqual({
        ...base, id: `${id}_2`, upgradeOf: id, hp, attack, armor, movement, range, recruitCost: { gold },
      });
    }
  });

  it('казарма I наймає лише базових, II і III — лише покращених; завжди шість воїнів', () => {
    const ids = (s: Settlement) => recruitableUnits(s, config).map((u) => u.id);
    const base = ['militia', 'spearman', 'archer', 'swordsman', 'crossbowman', 'shieldbearer'];
    expect(ids(settlementWith(config))).toEqual(base);
    expect(ids(fort(1))).toEqual(base);
    expect(ids(fort(2))).toEqual(base.map((id) => `${id}_2`));
    expect(ids(fort(3))).toEqual(base.map((id) => `${id}_2`));
  });

  it('найм не тієї версії відхиляється', () => {
    expect(errorCode(queueRecruitment(fort(1), [], 'militia_2', 5, 'r', config))).toBe('BUILDING_LEVEL_TOO_LOW');
    expect(errorCode(queueRecruitment(fort(2), [], 'militia', 5, 'r', config))).toBe('UNIT_REPLACED_BY_UPGRADE');
  });

  it('покращений коштує своє золото й те саме спорядження; воїни рівня II потребують кузні', () => {
    const s = fort(2);
    const next = value(queueRecruitment(s, [], 'spearman_2', 10, 'r', config));
    expect(next.resources.gold).toBe(1000 - 260);
    expect(next.equipment['spear']).toBe(30);
    expect(errorCode(queueRecruitment(s, [], 'swordsman_2', 5, 'r', config))).toBe('RECRUITMENT_BUILDING_REQUIRED');
    expect(queueRecruitment(fort(2, { forge: true }), [], 'swordsman_2', 5, 'r', config).ok).toBe(true);
  });

  it('базові в черзі приходять базовими, навіть якщо казарму тим часом покращено', () => {
    const ordered = value(queueRecruitment(fort(1, { patch: (s) => ({ ...s, tier: 2 }) }), [], 'militia', 5, 'r', config));
    const upgraded = value(upgradeBuilding(ordered, BARRACKS, config));
    expect(upgraded.buildings.find((b) => b.id === BARRACKS)?.level).toBe(2);
    const { state } = progressOrders(game(upgraded), config);
    expect(garrisonOf(state, state.settlements[0]!)?.unitStacks.map((x) => [x.unitTypeId, x.count])).toEqual([['militia', 5]]);
  });
});

describe('казарма III: більший найм (специфікація §7.4)', () => {
  it('одне замовлення — до 20 у казармі I–II і до 40 у казармі III', () => {
    expect([fort(1), fort(2), fort(3)].map((s) => maxRecruitCount(s, config))).toEqual([20, 20, 40]);
    expect(errorCode(queueRecruitment(fort(2), [], 'militia_2', 21, 'r', config))).toBe('INVALID_RECRUIT_COUNT');
    expect(errorCode(queueRecruitment(fort(3), [], 'militia_2', 41, 'r', config))).toBe('INVALID_RECRUIT_COUNT');
  });

  it('замовлення понад 20 приходить загонами до 20 за один хід', () => {
    const ordered = value(queueRecruitment(fort(3), [], 'militia_2', 36, 'r', config));
    const { state } = progressOrders(game(ordered), config);
    expect(garrisonOf(state, state.settlements[0]!)?.unitStacks.map((x) => [x.unitTypeId, x.count])).toEqual([
      ['militia_2', 20],
      ['militia_2', 16],
    ]);
  });

  it('велике замовлення рахує обидва загони в ліміті гарнізону', () => {
    const five = Array.from({ length: 5 }, (_, i) => stack(`g-${i}`, 'archer', 20));
    expect(errorCode(queueRecruitment(fort(3), five, 'militia_2', 21, 'r', config))).toBe('ARMY_STACK_LIMIT');
    expect(queueRecruitment(fort(3), five, 'militia_2', 20, 'r', config).ok).toBe(true);
  });
});

describe('покращення наявного загону (специфікація §7.4)', () => {
  it('гарнізон: різниця ціни × бійців; ID, чисельність і мораль ті самі; не будівельна дія', () => {
    const state = withGarrison(fort(2), [stack('a', 'spearman'), stack('b', 'spearman_2', 5)]);
    const next = value(upgradeStack(state, FORT, 'a', config));
    const settlement = next.settlements[0]!;
    expect(garrisonOf(next, settlement)?.unitStacks).toEqual([stack('a', 'spearman_2'), stack('b', 'spearman_2', 5)]);
    expect(settlement.resources.gold).toBe(1000 - (26 - 18) * 10);
    expect(settlement.equipment['spear']).toBe(40);
    expect(settlement.builtThisTurn).toBe(false);
  });

  it('армія героя — лише коли герой у фортеці', () => {
    const state = game(fort(2));
    const hero = state.armies.find((a) => a.heroId !== null)!;
    const id = hero.unitStacks[0]!.id;
    const next = value(upgradeStack(state, FORT, id, config));
    expect(next.armies.find((a) => a.id === hero.id)?.unitStacks[0]).toEqual({ ...hero.unitStacks[0], unitTypeId: 'militia_2' });

    const away = { ...state, armies: state.armies.map((a) => (a.id === hero.id ? { ...a, position: { x: 9, y: 18 } } : a)) };
    expect(errorCode(upgradeStack(away, FORT, id, config))).toBe('STACK_NOT_FOUND');
  });

  it('помилки: казарма I, немає кузні, бракує золота, уже покращений', () => {
    expect(errorCode(upgradeStack(withGarrison(fort(1), [stack('a', 'militia')]), FORT, 'a', config))).toBe('BUILDING_LEVEL_TOO_LOW');
    expect(errorCode(upgradeStack(withGarrison(fort(2), [stack('a', 'swordsman')]), FORT, 'a', config))).toBe('RECRUITMENT_BUILDING_REQUIRED');
    const poor = fort(2, { patch: (s) => ({ ...s, resources: { ...s.resources, gold: 39 } }) });
    expect(errorCode(upgradeStack(withGarrison(poor, [stack('a', 'militia')]), FORT, 'a', config))).toBe('INSUFFICIENT_RESOURCES');
    expect(errorCode(upgradeStack(withGarrison(fort(2), [stack('a', 'militia_2')]), FORT, 'a', config))).toBe('UNIT_HAS_NO_UPGRADE');
  });

  it('не створює сьомого загону, коли базові новобранці вже в черзі', () => {
    const stacks = [stack('a', 'militia', 5), ...Array.from({ length: 5 }, (_, i) => stack(`g-${i}`, 'archer', 20))];
    const ordered = value(queueRecruitment(fort(1, { patch: (s) => ({ ...s, tier: 2 }) }), stacks, 'militia', 5, 'r', config));
    const state = withGarrison(value(upgradeBuilding(ordered, BARRACKS, config)), stacks);
    expect(errorCode(upgradeStack(state, FORT, 'a', config))).toBe('ARMY_STACK_LIMIT');
    expect(upgradeStack(state, FORT, 'g-0', config).ok).toBe(true);
  });
});

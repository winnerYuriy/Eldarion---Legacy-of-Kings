import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { logTotals, settlementWith, stockDelta, withActiveBuilding } from '../../../tests/fixtures/settlements';
import type { UnitStack } from '../army/unitStack';
import { housingCapacity, storageCapacity } from '../settlement/capacity';
import { checkSettlementInvariants } from '../settlement/invariants';
import type { Settlement } from '../settlement/settlement';
import { outputForWorkers, settlementProduction } from './production';
import {
  resolveSettlementEconomy,
  type EconomyContext,
  type EconomyOutcome,
} from './settlementEconomy';

const config = testConfig();

const militia = (count: number): UnitStack => ({ id: `militia-${count}`, unitTypeId: 'militia', count, morale: 70 });
const army = (...stacks: UnitStack[]): EconomyContext => ({ armyStacks: stacks, hasManagementSkill: false, objectIncomes: [] });

function resolve(settlement: Settlement, context?: EconomyContext): EconomyOutcome {
  const result = resolveSettlementEconomy(deepFreeze(settlement), config, context);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function withResources(settlement: Settlement, resources: Partial<Settlement['resources']>): Settlement {
  return { ...settlement, resources: { ...settlement.resources, ...resources } };
}

function withWorkers(settlement: Settlement, assigned: Record<string, number>, civilians: number): Settlement {
  const total = Object.values(assigned).reduce((a, b) => a + b, 0);
  return { ...settlement, population: { civilians, unemployed: civilians - total, assigned } };
}

describe('виробництво будівель (GAME_BALANCE.md §5.1)', () => {
  it('залежить від кількості працівників; неповні пари шахтарів нічого не дають', () => {
    expect(outputForWorkers({ resource: 'food', amount: 2, perWorkers: 1 }, 10)).toBe(20);
    expect(outputForWorkers({ resource: 'iron', amount: 1, perWorkers: 2 }, 5)).toBe(2);
    expect(outputForWorkers({ resource: 'iron', amount: 1, perWorkers: 2 }, 1)).toBe(0);
    expect(outputForWorkers({ resource: 'wood', amount: 1, perWorkers: 1 }, 0)).toBe(0);
  });

  it('стартове поселення: ферма 20 їжі, лісопилка 5 деревини, каменоломня 5 каменю', () => {
    const production = settlementProduction(settlementWith(config), config);
    expect(production.map((p) => [p.definitionId, p.resource, p.amount])).toEqual([
      ['farm', 'food', 20],
      ['sawmill', 'wood', 5],
      ['quarry', 'stone', 5],
    ]);
  });

  it('будівля, що будується, не виробляє', () => {
    const settlement = settlementWith(config, (s) => ({
      ...s,
      buildings: s.buildings.map((b) => (b.definitionId === 'farm' ? { ...b, status: 'constructing', turnsRemaining: 1 } : b)),
    }));
    expect(settlementProduction(settlement, config).map((p) => p.definitionId)).not.toContain('farm');
  });
});

describe('місткість складу та житла', () => {
  it('базова місткість і +100 за кожен активний склад', () => {
    const base = settlementWith(config);
    expect(storageCapacity(base, config)).toEqual({ gold: 1000, wood: 100, stone: 100, iron: 75, food: 200 });
    expect(storageCapacity(withActiveBuilding(base, 'warehouse'), config)).toEqual({
      gold: 1100, wood: 200, stone: 200, iron: 175, food: 300,
    });
  });

  it('ратуша дає 50 місць житла', () => {
    expect(housingCapacity(settlementWith(config), config)).toBe(50);
  });
});

describe('економічна фаза: перший хід стартового поселення', () => {
  const { settlement, report } = resolve(settlementWith(config));

  it('нараховує виробництво й дохід, списує їжу, обрізає переповнення', () => {
    // їжа 180 + 20 − 8; деревина 100 + 5 → місткість 100; золото 500 + 25 + 40/2
    expect(settlement.resources).toEqual({ gold: 545, wood: 100, stone: 65, iron: 35, food: 192 });
    expect(report.overflow).toEqual({ wood: 5 });
    expect(report.food).toEqual({ produced: 20, civilianDemand: 8, armyDemand: 0, consumed: 8 });
    expect(report.gold).toEqual({ income: 45, upkeepDue: 0, upkeepPaid: 0 });
    expect(report.foodDeficit).toBe(false);
    expect(report.goldDeficit).toBe(false);
  });

  it('населення зростає на 2 у вільний резерв', () => {
    expect(report.populationGrowth).toBe(2);
    expect(settlement.population.civilians).toBe(42);
    expect(settlement.population.unemployed).toBe(22);
    expect(checkSettlementInvariants(settlement, config)).toEqual([]);
  });

  it('кожна зміна запасу має причину: сума журналу = зміна запасу', () => {
    expect(logTotals(report.log)).toEqual(stockDelta(settlementWith(config).resources, settlement.resources));
    expect(report.log).toContainEqual({ resource: 'wood', amount: 5, reason: 'production', sourceId: 'building-3' });
    expect(report.log).toContainEqual({ resource: 'wood', amount: -5, reason: 'storageOverflow', sourceId: 'building-3' });
    expect(report.log).toContainEqual({ resource: 'gold', amount: 45, reason: 'goldIncome', sourceId: 'building-1' });
    expect(report.log).toContainEqual({ resource: 'food', amount: -8, reason: 'civilianFood' });
  });
});

describe('дефіцит їжі (GAME_BALANCE.md §3.4)', () => {
  const hungry = withResources(
    withWorkers(settlementWith(config), { 'building-2': 2, 'building-3': 5, 'building-4': 5 }, 40),
    { food: 0 },
  );
  const { settlement, report } = resolve(hungry);

  it('фіксується, коли їжі не вистачає; запас їжі стає 0', () => {
    expect(report.foodDeficit).toBe(true);
    expect(report.food).toMatchObject({ produced: 4, civilianDemand: 8, consumed: 4 });
    expect(settlement.resources.food).toBe(0);
  });

  it('ферми виробляють без штрафу, решта будівель — ×0.75 з округленням вниз', () => {
    expect(report.log).toContainEqual({ resource: 'food', amount: 4, reason: 'production', sourceId: 'building-2' });
    expect(report.log).toContainEqual({ resource: 'wood', amount: 3, reason: 'production', sourceId: 'building-3' });
    expect(report.log).toContainEqual({ resource: 'stone', amount: 3, reason: 'production', sourceId: 'building-4' });
  });

  it('дохід ратуші не зменшується (податки)', () => {
    expect(report.gold.income).toBe(45);
  });

  it('приріст населення зупиняється, смертності немає', () => {
    expect(report.populationGrowth).toBe(0);
    expect(settlement.population.civilians).toBe(40);
  });

  it('журнал узгоджений із запасом', () => {
    expect(logTotals(report.log)).toEqual(stockDelta(hungry.resources, settlement.resources));
  });
});

describe('армія: їжа та грошове утримання', () => {
  it('8 ополченців: +4 їжі та 2 золота за хід', () => {
    const { report, settlement } = resolve(settlementWith(config), army(militia(8)));
    expect(report.food).toMatchObject({ civilianDemand: 8, armyDemand: 4, consumed: 12 });
    expect(report.gold).toEqual({ income: 45, upkeepDue: 2, upkeepPaid: 2 });
    expect(settlement.resources.gold).toBe(543);
  });

  it('дробова їжа сумується по всіх загонах і округлюється вгору один раз', () => {
    // 3 × 0.5 + 3 × 0.5 = 3 (а не ceil(1.5) + ceil(1.5) = 4)
    const { report } = resolve(settlementWith(config), army(militia(3), { ...militia(3), id: 'other' }));
    expect(report.food.armyDemand).toBe(3);
  });

  it('нестача золота: списується все наявне, борг не виникає (I-17)', () => {
    const poor = withResources(settlementWith(config), { gold: 0 });
    // 400 бійців: утримання 100 > доходу 45
    const { settlement, report } = resolve(poor, army(militia(400)));
    expect(report.goldDeficit).toBe(true);
    expect(report.gold).toEqual({ income: 45, upkeepDue: 100, upkeepPaid: 45 });
    expect(settlement.resources.gold).toBe(0);
  });

  it('невідомий тип юніта — доменна помилка', () => {
    const result = resolveSettlementEconomy(settlementWith(config), config, army({ ...militia(1), unitTypeId: 'dragon' }));
    expect(!result.ok && result.errors[0].code).toBe('UNIT_DEFINITION_NOT_FOUND');
  });
});

describe('приріст населення та житло (GAME_BALANCE.md §3.2)', () => {
  it('обмежується вільним житлом', () => {
    const almostFull = withWorkers(settlementWith(config), { 'building-2': 10 }, 49);
    expect(resolve(almostFull).report.populationGrowth).toBe(1);

    const full = withWorkers(settlementWith(config), { 'building-2': 10 }, 50);
    const outcome = resolve(full);
    expect(outcome.report.populationGrowth).toBe(0);
    expect(outcome.settlement.population.civilians).toBe(50);
  });

  it('немає приросту, якщо виробництво їжі не перевищує споживання', () => {
    // 4 фермери → 8 їжі; споживання ceil(40/5) = 8
    const balanced = withWorkers(settlementWith(config), { 'building-2': 4 }, 40);
    const { report } = resolve(balanced);
    expect(report.foodDeficit).toBe(false);
    expect(report.populationGrowth).toBe(0);
  });
});

describe('навичка героя «Управління» (GAME_BALANCE.md §13)', () => {
  it('дохід ×1.10 з округленням вниз: 45 → 49', () => {
    const { report } = resolve(settlementWith(config), { armyStacks: [], hasManagementSkill: true, objectIncomes: [] });
    expect(report.gold.income).toBe(49);
  });
});

describe('дохід захоплених обʼєктів (GAME_BALANCE.md §12)', () => {
  it('зараховується з причиною objectIncome, без штрафу дефіциту, у межах складу', () => {
    const hungry = withResources(withWorkers(settlementWith(config), { 'building-3': 5, 'building-4': 5 }, 40), { food: 0 });
    const { report, settlement } = resolve(hungry, {
      armyStacks: [],
      hasManagementSkill: false,
      objectIncomes: [{ objectId: 'iron_mine', resource: 'iron', amount: 2 }],
    });
    expect(report.foodDeficit).toBe(true);
    expect(report.log).toContainEqual({ resource: 'iron', amount: 2, reason: 'objectIncome', sourceId: 'iron_mine' });
    expect(settlement.resources.iron).toBe(37);
  });
});

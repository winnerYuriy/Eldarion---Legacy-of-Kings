import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { settlementWith, withActiveBuilding } from '../../../tests/fixtures/settlements';
import { storageCapacity } from '../settlement/capacity';
import { checkSettlementInvariants } from '../settlement/invariants';
import type { Settlement } from '../settlement/settlement';
import type { Result } from '../shared/result';
import {
  demolishBuilding,
  progressConstruction,
  slotUnlockCost,
  startConstruction,
  unlockSlot,
  upgradeRequirements,
  upgradeSettlement,
} from './construction';

const config = testConfig();
const start = (): Settlement => deepFreeze(settlementWith(config));

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function errorCode<T>(result: Result<T>): string | undefined {
  return result.ok ? undefined : result.errors[0].code;
}

function rich(settlement: Settlement): Settlement {
  return { ...settlement, resources: { gold: 1000, wood: 300, stone: 300, iron: 200, food: 200 } };
}

/** Прокручує чергу n разів. */
function advance(settlement: Settlement, turns: number): Settlement {
  let current = settlement;
  for (let i = 0; i < turns; i++) current = progressConstruction(current, config).settlement;
  return current;
}

describe('startConstruction (GAME_BALANCE.md §5, §5.2)', () => {
  it('ставить казарму в чергу: списує вартість, резервує слот', () => {
    const before = start();
    const after = value(startConstruction(before, 'slot-5', 'barracks', 'bld-1', config));

    expect(after.resources).toEqual({ gold: 360, wood: 50, stone: 50, iron: 35, food: 180 });
    expect(after.slots[4]?.buildingId).toBe('bld-1');
    expect(after.buildings.at(-1)).toEqual({
      id: 'bld-1', definitionId: 'barracks', slotId: 'slot-5', status: 'constructing', turnsRemaining: 3,
    });
    expect(after.constructionQueue).toEqual([{ kind: 'build', buildingId: 'bld-1', turnsRemaining: 3 }]);
    expect(checkSettlementInvariants(after, config)).toEqual([]);
    expect(before.resources.gold).toBe(500);
  });

  it('не починає без ресурсів і нічого не списує', () => {
    const poor = { ...start(), resources: { ...start().resources, wood: 49 } };
    const result = startConstruction(poor, 'slot-5', 'barracks', 'bld-1', config);
    expect(errorCode(result)).toBe('INSUFFICIENT_RESOURCES');
  });

  it('зайнятий, заблокований і невідомий слот недоступні', () => {
    expect(errorCode(startConstruction(start(), 'slot-2', 'barracks', 'bld-1', config))).toBe('SLOT_OCCUPIED');
    expect(errorCode(startConstruction(start(), 'slot-6', 'barracks', 'bld-1', config))).toBe('SLOT_LOCKED');
    expect(errorCode(startConstruction(start(), 'slot-99', 'barracks', 'bld-1', config))).toBe('SLOT_NOT_FOUND');
  });

  it('будівлі рівня II недоступні на рівні I', () => {
    expect(errorCode(startConstruction(rich(start()), 'slot-5', 'forge', 'bld-1', config))).toBe('TIER_TOO_LOW');
  });

  it('другу ратушу збудувати не можна', () => {
    expect(errorCode(startConstruction(rich(start()), 'slot-5', 'town_hall', 'bld-1', config))).toBe(
      'BUILDING_LIMIT_REACHED',
    );
  });

  it('казарма — одна на поселення, навіть якщо перша ще будується (I-22)', () => {
    let s = rich(start());
    s = { ...s, slots: s.slots.map((slot) => ({ ...slot, unlocked: true })) };
    s = value(startConstruction(s, 'slot-5', 'barracks', 'bld-1', config));
    expect(errorCode(startConstruction(s, 'slot-6', 'barracks', 'bld-2', config))).toBe('BUILDING_LIMIT_REACHED');
    // Ферм можна кілька.
    expect(startConstruction(s, 'slot-6', 'farm', 'bld-2', config).ok).toBe(true);
  });

  it('черга вміщує не більше 3 завдань', () => {
    let s = rich(start());
    s = { ...s, slots: s.slots.map((slot) => ({ ...slot, unlocked: true })) };
    s = value(startConstruction(s, 'slot-5', 'warehouse', 'bld-1', config));
    s = value(startConstruction(s, 'slot-6', 'warehouse', 'bld-2', config));
    s = value(startConstruction(s, 'slot-7', 'warehouse', 'bld-3', config));
    expect(errorCode(startConstruction(s, 'slot-8', 'warehouse', 'bld-4', config))).toBe('QUEUE_FULL');
  });
});

describe('progressConstruction', () => {
  it('споруда активується після завершення часу', () => {
    const queued = value(startConstruction(start(), 'slot-5', 'barracks', 'bld-1', config));
    const afterTwo = advance(queued, 2);
    expect(afterTwo.buildings.at(-1)).toMatchObject({ status: 'constructing', turnsRemaining: 1 });
    expect(checkSettlementInvariants(afterTwo, config)).toEqual([]);

    const progress = progressConstruction(afterTwo, config);
    expect(progress.completed).toEqual([{ kind: 'build', buildingId: 'bld-1', turnsRemaining: 0 }]);
    expect(progress.settlement.buildings.at(-1)).toMatchObject({ status: 'active', turnsRemaining: 0 });
    expect(progress.settlement.constructionQueue).toEqual([]);
    expect(checkSettlementInvariants(progress.settlement, config)).toEqual([]);
  });

  it('відлічується лише перше завдання; наступне починається з наступного ходу', () => {
    let s = rich(start());
    s = { ...s, slots: s.slots.map((slot) => ({ ...slot, unlocked: true })) };
    s = value(startConstruction(s, 'slot-5', 'warehouse', 'bld-1', config)); // 1 хід
    s = value(startConstruction(s, 'slot-6', 'farm', 'bld-2', config)); // 2 ходи

    s = advance(s, 1);
    expect(s.buildings.find((b) => b.id === 'bld-1')?.status).toBe('active');
    expect(s.constructionQueue).toEqual([{ kind: 'build', buildingId: 'bld-2', turnsRemaining: 2 }]);

    s = advance(s, 2);
    expect(s.buildings.find((b) => b.id === 'bld-2')?.status).toBe('active');
    expect(checkSettlementInvariants(s, config)).toEqual([]);
  });

  it('порожня черга нічого не змінює', () => {
    const s = start();
    expect(progressConstruction(s, config)).toEqual({ settlement: s, completed: [] });
  });
});

describe('відкриття слотів (GAME_BALANCE.md §4.1)', () => {
  it('вартість зростає: 60/20, 90/30, 135/45', () => {
    const s = start();
    expect(slotUnlockCost(s, config)).toEqual({ gold: 60, wood: 20 });
    expect(slotUnlockCost({ ...s, slotUnlocksThisTier: 1 }, config)).toEqual({ gold: 90, wood: 30 });
    expect(slotUnlockCost({ ...s, slotUnlocksThisTier: 2 }, config)).toEqual({ gold: 135, wood: 45 });
  });

  it('ставить відкриття в чергу, списує вартість, слот відкривається за 1 хід', () => {
    const queued = value(unlockSlot(start(), 'slot-6', config));
    expect(queued.resources).toMatchObject({ gold: 440, wood: 80 });
    expect(queued.slotUnlocksThisTier).toBe(1);
    expect(checkSettlementInvariants(queued, config)).toEqual([]);

    const done = advance(queued, 1);
    expect(done.slots[5]?.unlocked).toBe(true);
    expect(checkSettlementInvariants(done, config)).toEqual([]);
  });

  it('відкритий слот і повторне відкриття того самого слота відхиляються', () => {
    expect(errorCode(unlockSlot(start(), 'slot-5', config))).toBe('SLOT_NOT_LOCKED');
    const queued = value(unlockSlot(start(), 'slot-6', config));
    expect(errorCode(unlockSlot(queued, 'slot-6', config))).toBe('SLOT_UNLOCK_ALREADY_QUEUED');
  });
});

describe('демонтаж (GAME_BALANCE.md §4.2)', () => {
  it('звільняє слот, повертає працівників і 50% вартості з округленням вниз', () => {
    // Каменоломня: 100 золота, 35 деревини → повернення 50 і 17; 5 працівників у резерв.
    const outcome = value(demolishBuilding(start(), 'building-4', config));
    expect(outcome.refund).toEqual({ gold: 50, wood: 17 });
    expect(outcome.settlement.slots[3]?.buildingId).toBeNull();
    expect(outcome.settlement.population.unemployed).toBe(25);
    expect(outcome.settlement.population.assigned['building-4']).toBeUndefined();
    expect(outcome.settlement.resources.gold).toBe(550);
    // Деревина вже на межі складу (100) — повернення втрачається.
    expect(outcome.overflow).toEqual({ wood: 17 });
    expect(checkSettlementInvariants(outcome.settlement, config)).toEqual([]);
  });

  it('після знесення складу місткість рахується без нього', () => {
    const withWarehouse = withActiveBuilding(start(), 'warehouse');
    expect(storageCapacity(withWarehouse, config).wood).toBe(200);
    const outcome = value(demolishBuilding({ ...withWarehouse, resources: { ...withWarehouse.resources, wood: 95 } }, 'test-warehouse-slot-5', config));
    expect(outcome.settlement.resources.wood).toBe(100);
    expect(outcome.overflow).toEqual({ wood: 7 });
  });

  it('ратушу й споруду, що будується, демонтувати не можна', () => {
    expect(errorCode(demolishBuilding(start(), 'building-1', config))).toBe('BUILDING_NOT_DEMOLISHABLE');
    const queued = value(startConstruction(start(), 'slot-5', 'barracks', 'bld-1', config));
    expect(errorCode(demolishBuilding(queued, 'bld-1', config))).toBe('BUILDING_NOT_ACTIVE');
    expect(errorCode(demolishBuilding(start(), 'nope', config))).toBe('BUILDING_NOT_FOUND');
  });
});

describe('підвищення рівня I → II (GAME_BALANCE.md §6)', () => {
  it('без казарми вимоги не виконано', () => {
    const requirements = upgradeRequirements(rich(start()), config);
    expect(requirements).toMatchObject({ targetTier: 2, activeBuildings: 4, minActiveBuildings: 4, missingBuildingIds: ['barracks'] });
    expect(errorCode(upgradeSettlement(rich(start()), config))).toBe('UPGRADE_REQUIREMENTS_NOT_MET');
  });

  it('з казармою: списує вартість, через 4 ходи рівень II, 10 слотів, 7 відкритих', () => {
    const ready = withActiveBuilding(rich(start()), 'barracks');
    const queued = value(upgradeSettlement(ready, config));
    expect(queued.resources).toMatchObject({ gold: 750, wood: 200, stone: 220, iron: 180 });
    expect(errorCode(upgradeSettlement(queued, config))).toBe('UPGRADE_ALREADY_QUEUED');

    const done = advance(queued, 4);
    expect(done.tier).toBe(2);
    expect(done.slots).toHaveLength(10);
    expect(done.slots.filter((s) => s.unlocked)).toHaveLength(7);
    expect(done.slotUnlocksThisTier).toBe(0);
    expect(checkSettlementInvariants(done, config)).toEqual([]);

    // Після рівня II доступна кузня, а рівень III у MVP — ні.
    expect(startConstruction(done, 'slot-6', 'forge', 'bld-9', config).ok).toBe(true);
    expect(errorCode(upgradeSettlement(done, config))).toBe('MAX_TIER_REACHED');
  });

  it('оплачене відкриття слота не «дарується» підвищенням рівня', () => {
    let s = withActiveBuilding(rich(start()), 'barracks');
    s = value(upgradeSettlement(s, config));
    s = value(unlockSlot(s, 'slot-6', config));
    s = advance(s, 4); // рівень II
    // slot-6 оплачено окремо — відкриваються slot-7 і slot-8, а slot-6 чекає свого завдання.
    expect(s.slots.filter((slot) => slot.unlocked).map((slot) => slot.id)).toEqual([
      'slot-1', 'slot-2', 'slot-3', 'slot-4', 'slot-5', 'slot-7', 'slot-8',
    ]);
    expect(checkSettlementInvariants(s, config)).toEqual([]);
    s = advance(s, 1);
    expect(s.slots.find((slot) => slot.id === 'slot-6')?.unlocked).toBe(true);
  });
});

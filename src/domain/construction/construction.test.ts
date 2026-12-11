import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { settlementWith, withActiveBuilding } from '../../../tests/fixtures/settlements';
import { storageCapacity } from '../settlement/capacity';
import { checkSettlementInvariants } from '../settlement/invariants';
import type { Settlement } from '../settlement/settlement';
import type { Result } from '../shared/result';
import {
  constructBuilding,
  demolishBuilding,
  finishQueuedConstruction,
  slotUnlockCost,
  unlockSlot,
  upgradeBuilding,
  upgradeRequirements,
  upgradeSettlement,
} from './construction';
import { assignWorkersToBuilding } from '../settlement/operations';
import { remainingTradeLimit, tradeResource } from '../economy/market';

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

/** Новий хід: будівельна дія знову доступна (скидання робить endPlayerTurn). */
const nextTurn = (settlement: Settlement): Settlement => ({ ...settlement, builtThisTurn: false });

describe('constructBuilding — миттєве будівництво (I-28)', () => {
  it('казарма одразу активна, ресурси списані, хід використано', () => {
    const before = start();
    const after = value(constructBuilding(before, 'slot-5', 'barracks', 'bld-1', config));
    expect(after.resources).toEqual({ gold: 360, wood: 50, stone: 50, iron: 35, food: 180 });
    expect(after.slots[4]?.buildingId).toBe('bld-1');
    expect(after.buildings.at(-1)).toEqual({
      id: 'bld-1', definitionId: 'barracks', slotId: 'slot-5', status: 'active', turnsRemaining: 0, level: 1,
    });
    expect(after.builtThisTurn).toBe(true);
    expect(checkSettlementInvariants(after, config)).toEqual([]);
    expect(before.resources.gold).toBe(500);
  });

  it('друге будівництво цього ходу — ALREADY_BUILT_THIS_TURN; наступного ходу — можна', () => {
    let s = rich(start());
    s = { ...s, slots: s.slots.map((slot) => ({ ...slot, unlocked: true })) };
    const once = value(constructBuilding(s, 'slot-5', 'warehouse', 'bld-1', config));
    expect(errorCode(constructBuilding(once, 'slot-6', 'farm', 'bld-2', config))).toBe('ALREADY_BUILT_THIS_TURN');
    expect(constructBuilding(nextTurn(once), 'slot-6', 'farm', 'bld-2', config).ok).toBe(true);
  });

  it('невдала спроба нічого не списує й не витрачає хід', () => {
    const poor = { ...start(), resources: { ...start().resources, wood: 49 } };
    const result = constructBuilding(poor, 'slot-5', 'barracks', 'bld-1', config);
    expect(errorCode(result)).toBe('INSUFFICIENT_RESOURCES');
    expect(errorCode(constructBuilding(start(), 'slot-2', 'barracks', 'bld-1', config))).toBe('SLOT_OCCUPIED');
    expect(value(constructBuilding(start(), 'slot-5', 'barracks', 'bld-1', config)).builtThisTurn).toBe(true);
  });

  it('зайнятий, заблокований і невідомий слот недоступні', () => {
    expect(errorCode(constructBuilding(start(), 'slot-2', 'barracks', 'bld-1', config))).toBe('SLOT_OCCUPIED');
    expect(errorCode(constructBuilding(start(), 'slot-6', 'barracks', 'bld-1', config))).toBe('SLOT_LOCKED');
    expect(errorCode(constructBuilding(start(), 'slot-99', 'barracks', 'bld-1', config))).toBe('SLOT_NOT_FOUND');
  });

  it('будівлі рівня II недоступні на рівні I', () => {
    expect(errorCode(constructBuilding(rich(start()), 'slot-5', 'forge', 'bld-1', config))).toBe('TIER_TOO_LOW');
  });

  it('ратушу не будують', () => {
    expect(errorCode(constructBuilding(rich(start()), 'slot-5', 'town_hall', 'bld-1', config))).toBe('BUILDING_NOT_BUILDABLE');
  });

  it('казарма — одна на поселення (I-22); ферм можна кілька', () => {
    let s = rich(start());
    s = { ...s, slots: s.slots.map((slot) => ({ ...slot, unlocked: true })) };
    s = nextTurn(value(constructBuilding(s, 'slot-5', 'barracks', 'bld-1', config)));
    expect(errorCode(constructBuilding(s, 'slot-6', 'barracks', 'bld-2', config))).toBe('BUILDING_LIMIT_REACHED');
    expect(constructBuilding(s, 'slot-6', 'farm', 'bld-2', config).ok).toBe(true);
  });

  it('знесення після будівництва дозволене, але нова будівля цього ходу — ні', () => {
    const built = value(constructBuilding(rich(start()), 'slot-5', 'warehouse', 'bld-1', config));
    const freed = value(demolishBuilding(built, 'bld-1', config)).settlement;
    expect(freed.builtThisTurn).toBe(true);
    expect(errorCode(constructBuilding(freed, 'slot-5', 'farm', 'bld-2', config))).toBe('ALREADY_BUILT_THIS_TURN');
  });
});

describe('відкриття слотів (GAME_BALANCE.md §4.1)', () => {
  it('вартість зростає: 60/20, 90/30, 135/45', () => {
    const s = start();
    expect(slotUnlockCost(s, config)).toEqual({ gold: 60, wood: 20 });
    expect(slotUnlockCost({ ...s, slotUnlocksThisTier: 1 }, config)).toEqual({ gold: 90, wood: 30 });
    expect(slotUnlockCost({ ...s, slotUnlocksThisTier: 2 }, config)).toEqual({ gold: 135, wood: 45 });
  });

  it('ділянка одразу відкрита, ціна наступної зростає, хід використано', () => {
    const after = value(unlockSlot(start(), 'slot-6', config));
    expect(after.resources).toMatchObject({ gold: 440, wood: 80 });
    expect(after.slots[5]?.unlocked).toBe(true);
    expect(after.slotUnlocksThisTier).toBe(1);
    expect(after.builtThisTurn).toBe(true);
    expect(errorCode(unlockSlot(rich(after), 'slot-7', config))).toBe('ALREADY_BUILT_THIS_TURN');
    expect(checkSettlementInvariants(after, config)).toEqual([]);
  });

  it('відкритий слот відхиляється й хід не витрачає', () => {
    expect(errorCode(unlockSlot(start(), 'slot-5', config))).toBe('SLOT_NOT_LOCKED');
    expect(errorCode(unlockSlot(start(), 'slot-99', config))).toBe('SLOT_NOT_FOUND');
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

  it('ратушу демонтувати не можна', () => {
    expect(errorCode(demolishBuilding(start(), 'building-1', config))).toBe('BUILDING_NOT_DEMOLISHABLE');
    expect(errorCode(demolishBuilding(start(), 'nope', config))).toBe('BUILDING_NOT_FOUND');
  });
});

describe('підвищення рівня I → II (GAME_BALANCE.md §6)', () => {
  it('без казарми вимоги не виконано', () => {
    const requirements = upgradeRequirements(rich(start()), config);
    expect(requirements).toMatchObject({ targetTier: 2, activeBuildings: 4, minActiveBuildings: 4, missingBuildingIds: ['barracks'] });
    expect(requirements).not.toHaveProperty('time');
    expect(errorCode(upgradeSettlement(rich(start()), config))).toBe('UPGRADE_REQUIREMENTS_NOT_MET');
  });

  it('з казармою: рівень II одразу, 10 слотів, 7 відкритих; розчистка цього ж ходу — ні', () => {
    const ready = withActiveBuilding(rich(start()), 'barracks');
    const done = value(upgradeSettlement(ready, config));
    expect(done.resources).toMatchObject({ gold: 750, wood: 200, stone: 220, iron: 180 });
    expect(done.tier).toBe(2);
    expect(done.slots).toHaveLength(10);
    expect(done.slots.filter((s) => s.unlocked)).toHaveLength(7);
    expect(done.slotUnlocksThisTier).toBe(0);
    expect(done.builtThisTurn).toBe(true);
    expect(errorCode(unlockSlot(done, 'slot-8', config))).toBe('ALREADY_BUILT_THIS_TURN');
    expect(checkSettlementInvariants(done, config)).toEqual([]);

    // Наступного ходу доступна кузня; рівень III вимагає 7 активних будівель і склад (I-28).
    expect(constructBuilding(nextTurn(done), 'slot-6', 'forge', 'bld-9', config).ok).toBe(true);
    expect(errorCode(upgradeSettlement(nextTurn(done), config))).toBe('UPGRADE_REQUIREMENTS_NOT_MET');
  });

  it('розчищена за гроші ділянка зберігається, а мінімум рівня добирається іншими', () => {
    let s = withActiveBuilding(rich(start()), 'barracks');
    s = nextTurn(value(unlockSlot(s, 'slot-6', config)));
    s = value(upgradeSettlement(s, config));
    expect(s.slots.filter((slot) => slot.unlocked).map((slot) => slot.id)).toEqual([
      'slot-1', 'slot-2', 'slot-3', 'slot-4', 'slot-5', 'slot-6', 'slot-7',
    ]);
  });
});

describe('finishQueuedConstruction — стара черга зі збережень (I-28)', () => {
  /** Рівень I з казармою; склад будується в slot-6; у черзі ще розчистка й підвищення. */
  function legacy(queue: Settlement['constructionQueue']): Settlement {
    const base = rich(withActiveBuilding(start(), 'barracks', 'slot-5'));
    return {
      ...base,
      slots: base.slots.map((slot) => (slot.id === 'slot-6' ? { ...slot, unlocked: true, buildingId: 'bld-9' } : slot)),
      buildings: [...base.buildings, { id: 'bld-9', definitionId: 'warehouse', slotId: 'slot-6', status: 'constructing', turnsRemaining: 1, level: 1 }],
      constructionQueue: queue,
    };
  }

  it('будівля, розчистка й підвищення добудовуються по порядку', () => {
    const done = finishQueuedConstruction(legacy([
      { kind: 'build', buildingId: 'bld-9', turnsRemaining: 1 },
      { kind: 'unlockSlot', slotId: 'slot-7', turnsRemaining: 1 },
      { kind: 'upgradeTier', targetTier: 2, turnsRemaining: 4 },
    ]), config);
    expect(done.constructionQueue).toEqual([]);
    expect(done.builtThisTurn).toBe(false);
    expect(done.buildings.find((b) => b.id === 'bld-9')).toMatchObject({ status: 'active', turnsRemaining: 0 });
    expect(done.tier).toBe(2);
    expect(done.slots.find((s) => s.id === 'slot-7')?.unlocked).toBe(true);
    expect(done.slots.filter((s) => s.unlocked)).toHaveLength(7);
    expect(checkSettlementInvariants(done, config)).toEqual([]);
  });

  it('розчистка після підвищення в черзі: підвищення її не «дарує», а потім вона застосовується', () => {
    const done = finishQueuedConstruction(legacy([
      { kind: 'build', buildingId: 'bld-9', turnsRemaining: 1 },
      { kind: 'upgradeTier', targetTier: 2, turnsRemaining: 4 },
      { kind: 'unlockSlot', slotId: 'slot-7', turnsRemaining: 1 },
    ]), config);
    // Підвищення відкриває до 7, пропускаючи оплачену slot-7 (відкриває slot-8), потім розчистка — slot-7.
    expect(done.slots.filter((s) => s.unlocked).map((s) => s.id)).toEqual([
      'slot-1', 'slot-2', 'slot-3', 'slot-4', 'slot-5', 'slot-6', 'slot-7', 'slot-8',
    ]);
    expect(checkSettlementInvariants(done, config)).toEqual([]);
  });

  it('порожня черга нічого не змінює', () => {
    const s = start();
    expect(finishQueuedConstruction(s, config)).toEqual(s);
  });
});

describe('finishQueuedConstruction — будівля «будується» без завдання в черзі (I-28)', () => {
  it('стає активною, щоб не застрягти на ділянці', () => {
    const base = start();
    const stuck: Settlement = {
      ...base,
      slots: base.slots.map((slot) => (slot.id === 'slot-5' ? { ...slot, buildingId: 'bld-7' } : slot)),
      buildings: [...base.buildings, { id: 'bld-7', definitionId: 'farm', slotId: 'slot-5', status: 'constructing', turnsRemaining: 2, level: 1 }],
    };
    const done = finishQueuedConstruction(stuck, config);
    expect(done.buildings.find((b) => b.id === 'bld-7')).toMatchObject({ status: 'active', turnsRemaining: 0 });
    expect(checkSettlementInvariants(done, config)).toEqual([]);
  });
});

describe('upgradeBuilding — рівні будівель (I-28, §7.2)', () => {
  const tier2 = (): Settlement => ({ ...rich(start()), tier: 2 });

  it('ферма на фортеці I — TIER_TOO_LOW, хід не витрачено', () => {
    const s = rich(start());
    expect(errorCode(upgradeBuilding(s, 'building-2', config))).toBe('TIER_TOO_LOW');
    expect(s.builtThisTurn).toBe(false);
  });

  it('ферма на фортеці II: рівень II, ціна списана, хід використано', () => {
    const after = value(upgradeBuilding(tier2(), 'building-2', config));
    expect(after.buildings.find((b) => b.id === 'building-2')?.level).toBe(2);
    expect(after.resources).toMatchObject({ gold: 880, wood: 255, stone: 280 });
    expect(after.builtThisTurn).toBe(true);
    expect(errorCode(upgradeBuilding(after, 'building-3', config))).toBe('ALREADY_BUILT_THIS_TURN');
  });

  it('ферма II з 10 працівниками приймає ще 5, але не 6', () => {
    const upgraded = { ...value(upgradeBuilding(tier2(), 'building-2', config)), population: { ...start().population, civilians: 50, unemployed: 30 } };
    expect(assignWorkersToBuilding(upgraded, 'building-2', 5, config).ok).toBe(true);
    expect(errorCode(assignWorkersToBuilding(upgraded, 'building-2', 6, config))).toBe('WORKER_CAPACITY_EXCEEDED');
  });

  it('ратуша — BUILDING_NOT_UPGRADEABLE; рівень III — MAX_LEVEL_REACHED', () => {
    expect(errorCode(upgradeBuilding(tier2(), 'building-1', config))).toBe('BUILDING_NOT_UPGRADEABLE');
    const top: Settlement = { ...rich(start()), tier: 3, buildings: start().buildings.map((b) => (b.id === 'building-2' ? { ...b, level: 3 } : b)) };
    expect(errorCode(upgradeBuilding(top, 'building-2', config))).toBe('MAX_LEVEL_REACHED');
  });

  it('склад III додає 300 місткості; знесення ферми II повертає половину вкладеного', () => {
    const warehouse = withActiveBuilding(start(), 'warehouse');
    const level3 = { ...warehouse, buildings: warehouse.buildings.map((b) => (b.definitionId === 'warehouse' ? { ...b, level: 3 } : b)) };
    expect(storageCapacity(level3, config).wood).toBe(400);
    const farm2 = value(upgradeBuilding(tier2(), 'building-2', config));
    const outcome = value(demolishBuilding({ ...farm2, resources: { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 } }, 'building-2', config));
    expect(outcome.refund).toEqual({ gold: 100, wood: 37, stone: 10 });
  });

  it('ринок II: ліміт 75 за хід, після продажу 50 лишається 25', () => {
    const withMarket = withActiveBuilding(tier2(), 'market');
    const market2 = { ...withMarket, buildings: withMarket.buildings.map((b) => (b.definitionId === 'market' ? { ...b, level: 2 } : b)) };
    const sold = value(tradeResource({ ...market2, resources: { ...market2.resources, gold: 100 } }, 'food', 'sell', 50, config));
    expect(remainingTradeLimit(sold, 'food', config)).toBe(25);
  });

  it('фортеця II → III: 13 ділянок, 10 відкритих; IV — поза грою', () => {
    let s: Settlement = { ...tier2(), slots: [...start().slots, { id: 'slot-9', index: 9, unlocked: false, buildingId: null }, { id: 'slot-10', index: 10, unlocked: false, buildingId: null }] };
    s = { ...s, slots: s.slots.map((slot) => (slot.index <= 7 ? { ...slot, unlocked: true } : slot)) };
    s = withActiveBuilding(withActiveBuilding(withActiveBuilding(s, 'barracks', 'slot-5'), 'warehouse', 'slot-6'), 'farm', 'slot-7');
    s = { ...s, resources: { gold: 1000, wood: 300, stone: 300, iron: 200, food: 200 } };
    const done = value(upgradeSettlement(s, config));
    expect(done.tier).toBe(3);
    expect(done.slots).toHaveLength(13);
    expect(done.slots.filter((slot) => slot.unlocked)).toHaveLength(10);
    expect(errorCode(upgradeSettlement({ ...done, builtThisTurn: false }, config))).toBe('MAX_TIER_REACHED');
  });
});

describe('знесення складу III — надлишок понад нову місткість пропадає (§5.3)', () => {
  it('запаси обрізаються до місткості без складу', () => {
    const base = withActiveBuilding(start(), 'warehouse');
    const level3: Settlement = {
      ...base,
      buildings: base.buildings.map((b) => (b.definitionId === 'warehouse' ? { ...b, level: 3 } : b)),
      resources: { gold: 900, wood: 400, stone: 400, iron: 375, food: 500 },
    };
    const id = level3.buildings.find((b) => b.definitionId === 'warehouse')!.id;
    const outcome = value(demolishBuilding(level3, id, config));
    expect(outcome.settlement.resources).toEqual({ gold: 1000, wood: 100, stone: 100, iron: 75, food: 200 });
    expect(checkSettlementInvariants(outcome.settlement, config)).toEqual([]);
  });
});

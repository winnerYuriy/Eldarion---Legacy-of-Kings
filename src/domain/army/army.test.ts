import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { settlementWith, withActiveBuilding } from '../../../tests/fixtures/settlements';
import { demolishBuilding } from '../construction/construction';
import { createInitialGameState, replaceSettlement, type GameState } from '../game/gameState';
import { checkSettlementInvariants } from '../settlement/invariants';
import { unassignWorkersFromBuilding } from '../settlement/operations';
import type { Settlement } from '../settlement/settlement';
import type { Result } from '../shared/result';
import { equipmentOrderTurns, progressEquipment, queueEquipmentOrder } from './equipmentProduction';
import { garrisonOf, progressRecruitment, transferStack } from './garrison';
import { queueRecruitment } from './recruitment';
import { mergeUnits } from './stacks';
import type { UnitStack } from './unitStack';

const config = testConfig();

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function errorCode<T>(result: Result<T>): string | undefined {
  return result.ok ? undefined : result.errors[0]?.code;
}

/** Поселення з активною казармою (і, за бажанням, рівнем II та кузнею). */
function withBarracks(patch: (s: Settlement) => Settlement = (s) => s): Settlement {
  return deepFreeze(patch(withActiveBuilding(settlementWith(config), 'barracks')));
}

function withForge(workers = 2): Settlement {
  return withBarracks((s) => {
    const unlocked = { ...s, tier: 2 as const, slots: s.slots.map((slot) => (slot.index === 6 ? { ...slot, unlocked: true } : slot)) };
    const forged = withActiveBuilding(unlocked, 'forge', 'slot-6');
    const forgeId = 'test-forge-slot-6';
    return {
      ...forged,
      population: {
        ...forged.population,
        unemployed: forged.population.unemployed - workers,
        assigned: workers > 0 ? { ...forged.population.assigned, [forgeId]: workers } : forged.population.assigned,
      },
    };
  });
}

const BARRACKS = 'test-barracks-slot-5';
const FORGE = 'test-forge-slot-6';

describe('злиття загонів (GAME_BALANCE.md §8.1, I-25)', () => {
  const ids = () => {
    let n = 0;
    return () => `new-${++n}`;
  };

  it('доповнює загін того самого типу до 20, надлишок — новий загін', () => {
    const stacks: UnitStack[] = [{ id: 'a', unitTypeId: 'militia', count: 18, morale: 70 }];
    const merged = mergeUnits(stacks, 'militia', 7, 70, 20, ids());
    expect(merged).toEqual([
      { id: 'a', unitTypeId: 'militia', count: 20, morale: 70 },
      { id: 'new-1', unitTypeId: 'militia', count: 5, morale: 70 },
    ]);
  });

  it('мораль доповненого загону — зважене середнє з округленням половини вгору', () => {
    const merged = mergeUnits([{ id: 'a', unitTypeId: 'archer', count: 5, morale: 41 }], 'archer', 5, 70, 20, ids());
    expect(merged[0]?.morale).toBe(56); // (5·41 + 5·70) / 10 = 55.5 → 56
  });

  it('інші типи не зачіпає', () => {
    const stacks: UnitStack[] = [{ id: 'a', unitTypeId: 'militia', count: 5, morale: 70 }];
    expect(mergeUnits(stacks, 'archer', 5, 70, 20, ids())).toHaveLength(2);
  });
});

describe('виробництво спорядження (GAME_BALANCE.md §7.1)', () => {
  it('тривалість: recipe.time × ceil(K / workers)', () => {
    expect(equipmentOrderTurns(1, 5, 2)).toBe(3);
    expect(equipmentOrderTurns(2, 4, 4)).toBe(2);
    expect(equipmentOrderTurns(2, 5, 4)).toBe(4);
  });

  it('казарма робить списи як 2 працівники; витрати на всі предмети списуються одразу', () => {
    const settlement = withBarracks();
    const next = value(queueEquipmentOrder(settlement, BARRACKS, 'spear', 5, 'o-1', config));
    expect(next.resources.wood).toBe(settlement.resources.wood - 10);
    expect(next.equipmentQueue).toEqual([{ id: 'o-1', buildingId: BARRACKS, equipmentId: 'spear', quantity: 5, turnsRemaining: 3 }]);
    expect(checkSettlementInvariants(next, config)).toEqual([]);
  });

  it('казарма не робить мечів, кузня без працівників не приймає замовлень', () => {
    expect(errorCode(queueEquipmentOrder(withBarracks(), BARRACKS, 'sword', 1, 'o', config))).toBe('EQUIPMENT_NOT_PRODUCED_HERE');
    expect(errorCode(queueEquipmentOrder(withForge(0), FORGE, 'sword', 1, 'o', config))).toBe('NO_CRAFTING_WORKERS');
  });

  it('нестача ресурсів, неприпустима кількість і повна черга — помилки без змін стану', () => {
    const poor = withBarracks((s) => ({ ...s, resources: { ...s.resources, wood: 3 } }));
    expect(errorCode(queueEquipmentOrder(poor, BARRACKS, 'spear', 2, 'o', config))).toBe('INSUFFICIENT_RESOURCES');
    expect(errorCode(queueEquipmentOrder(withBarracks(), BARRACKS, 'spear', 21, 'o', config))).toBe('INVALID_AMOUNT');
    let full = withBarracks();
    for (let i = 1; i <= 3; i++) full = value(queueEquipmentOrder(full, BARRACKS, 'bow', 1, `o-${i}`, config));
    expect(errorCode(queueEquipmentOrder(full, BARRACKS, 'bow', 1, 'o-4', config))).toBe('QUEUE_FULL');
  });

  it('черга кожної будівлі йде по черзі; готове — на склад спорядження', () => {
    let s = withForge(2);
    s = value(queueEquipmentOrder(s, BARRACKS, 'spear', 2, 'o-1', config)); // 1 хід
    s = value(queueEquipmentOrder(s, BARRACKS, 'bow', 2, 'o-2', config)); // 1 хід, після списів
    s = value(queueEquipmentOrder(s, FORGE, 'shield', 2, 'o-3', config)); // 1 хід, паралельно

    const first = progressEquipment(s, config);
    expect(first.completed.map((o) => o.id)).toEqual(['o-1', 'o-3']);
    expect(first.settlement.equipment).toMatchObject({ spear: 2, shield: 2, bow: 0 });
    expect(first.settlement.equipmentQueue.map((o) => o.id)).toEqual(['o-2']);

    const second = progressEquipment(first.settlement, config);
    expect(second.completed.map((o) => o.id)).toEqual(['o-2']);
    expect(second.settlement.equipment['bow']).toBe(2);
  });

  it('кузня без працівників ставить замовлення на паузу', () => {
    const ordered = value(queueEquipmentOrder(withForge(1), FORGE, 'sword', 1, 'o-1', config));
    const idle = value(unassignWorkersFromBuilding(ordered, FORGE, 1));
    const paused = progressEquipment(idle, config);
    expect(paused.completed).toEqual([]);
    expect(paused.settlement.equipmentQueue[0]?.turnsRemaining).toBe(2);
  });

  it('будівлю з незавершеними замовленнями знести не можна', () => {
    const ordered = value(queueEquipmentOrder(withBarracks(), BARRACKS, 'spear', 1, 'o-1', config));
    expect(errorCode(demolishBuilding(ordered, BARRACKS, config))).toBe('BUILDING_HAS_ORDERS');
  });
});

describe('найм (GAME_BALANCE.md §8.1, критерії Етапу 5)', () => {
  it('найм зменшує цивільне населення й вільних мешканців, списує золото', () => {
    const settlement = withBarracks();
    const next = value(queueRecruitment(settlement, [], 'militia', 10, 'r-1', config));
    expect(next.population.civilians).toBe(settlement.population.civilians - 10);
    expect(next.population.unemployed).toBe(settlement.population.unemployed - 10);
    expect(next.resources.gold).toBe(settlement.resources.gold - 80);
    expect(next.recruitmentQueue).toEqual([{ id: 'r-1', unitTypeId: 'militia', count: 10, turnsRemaining: 1 }]);
    expect(checkSettlementInvariants(next, config)).toEqual([]);
  });

  it('військо не створюється без вільних мешканців', () => {
    const busy = withBarracks((s) => ({ ...s, population: { ...s.population, unemployed: 4 } }));
    expect(errorCode(queueRecruitment(busy, [], 'militia', 5, 'r', config))).toBe('NOT_ENOUGH_FREE_WORKERS');
  });

  it('найм перевіряє золото', () => {
    const poor = withBarracks((s) => ({ ...s, resources: { ...s.resources, gold: 39 } }));
    expect(errorCode(queueRecruitment(poor, [], 'militia', 5, 'r', config))).toBe('INSUFFICIENT_RESOURCES');
  });

  it('найм перевіряє спорядження й списує його', () => {
    const settlement = withBarracks();
    expect(errorCode(queueRecruitment(settlement, [], 'spearman', 5, 'r', config))).toBe('NOT_ENOUGH_EQUIPMENT');
    const armed = deepFreeze({ ...settlement, equipment: { ...settlement.equipment, spear: 7 } });
    expect(value(queueRecruitment(armed, [], 'spearman', 5, 'r', config)).equipment['spear']).toBe(2);
  });

  it('найм вимагає казарми й рівня поселення', () => {
    expect(errorCode(queueRecruitment(settlementWith(config), [], 'militia', 5, 'r', config))).toBe('RECRUITMENT_BUILDING_REQUIRED');
    const swords = withBarracks((s) => ({ ...s, equipment: { ...s.equipment, sword: 5 } }));
    expect(errorCode(queueRecruitment(swords, [], 'swordsman', 5, 'r', config))).toBe('TIER_TOO_LOW');
  });

  it('розмір замовлення — від 5 до 20', () => {
    expect(errorCode(queueRecruitment(withBarracks(), [], 'militia', 4, 'r', config))).toBe('INVALID_RECRUIT_COUNT');
    expect(errorCode(queueRecruitment(withBarracks(), [], 'militia', 21, 'r', config))).toBe('INVALID_RECRUIT_COUNT');
  });

  it('гарнізон не перевищує ліміту загонів, з урахуванням черги', () => {
    const full: UnitStack[] = Array.from({ length: 8 }, (_, i) => ({ id: `g-${i}`, unitTypeId: 'militia', count: 20, morale: 70 }));
    expect(errorCode(queueRecruitment(withBarracks(), full, 'militia', 5, 'r', config))).toBe('ARMY_STACK_LIMIT');
  });
});

describe('гарнізон і передача загонів (I-25)', () => {
  function gameWith(settlement: Settlement): GameState {
    return replaceSettlement(createInitialGameState(config), settlement);
  }

  it('замовлення завершуються в порядку черги й створюють гарнізон', () => {
    let s = withBarracks((x) => ({ ...x, equipment: { ...x.equipment, bow: 5 }, population: { ...x.population, civilians: x.population.civilians + 10, unemployed: x.population.unemployed + 10 } }));
    s = value(queueRecruitment(s, [], 'militia', 12, 'r-1', config));
    s = value(queueRecruitment(s, [], 'archer', 5, 'r-2', config));
    s = value(queueRecruitment(s, [], 'militia', 10, 'r-3', config));
    const progress = progressRecruitment(gameWith(s), config);

    expect(progress.completed[s.id]?.map((o) => o.id)).toEqual(['r-1', 'r-2', 'r-3']);
    const settlement = progress.state.settlements[0]!;
    expect(settlement.recruitmentQueue).toEqual([]);
    const garrison = garrisonOf(progress.state, settlement)!;
    expect(garrison).toMatchObject({ heroId: null, stationary: true, position: settlement.position });
    expect(garrison.unitStacks.map((st) => [st.unitTypeId, st.count, st.morale])).toEqual([
      ['militia', 20, 70],
      ['archer', 5, 70],
      ['militia', 2, 70],
    ]);
  });

  it('загін переходить від героя в гарнізон і назад; порожній гарнізон зникає', () => {
    const state = gameWith(withBarracks());
    const heroStack = state.armies.find((a) => a.heroId !== null)!.unitStacks[0]!;

    const toGarrison = value(transferStack(state, 'fort_ashford', heroStack.id, config));
    const settlement = toGarrison.settlements[0]!;
    expect(garrisonOf(toGarrison, settlement)?.unitStacks).toEqual([heroStack]);
    expect(toGarrison.armies.find((a) => a.heroId !== null)?.unitStacks).toEqual([]);

    const back = value(transferStack(toGarrison, 'fort_ashford', heroStack.id, config));
    expect(back.settlements[0]?.garrisonArmyId).toBeNull();
    expect(back.armies.find((a) => a.heroId !== null)?.unitStacks).toEqual([heroStack]);
  });

  it('передача можлива, лише коли армія героя у фортеці', () => {
    const state = gameWith(withBarracks());
    const away = { ...state, armies: state.armies.map((a) => (a.heroId !== null ? { ...a, position: { x: 9, y: 18 } } : a)) };
    expect(errorCode(transferStack(away, 'fort_ashford', 'army-player-stack-1', config))).toBe('HERO_NOT_IN_SETTLEMENT');
    expect(errorCode(transferStack(state, 'fort_ashford', 'missing', config))).toBe('STACK_NOT_FOUND');
  });
});

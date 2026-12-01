import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { createInitialSettlement } from './initialSettlement';
import { checkSettlementInvariants } from './invariants';
import {
  assignWorkersToBuilding,
  placeBuildingInSlot,
  unassignWorkersFromBuilding,
} from './operations';
import type { BuildingInstance, Settlement } from './settlement';

const config = testConfig();
const initial = (): Settlement => deepFreeze(createInitialSettlement(config));

const barracks = (id = 'building-new'): BuildingInstance => ({
  id,
  definitionId: 'barracks',
  slotId: 'slot-5',
  status: 'constructing',
  turnsRemaining: 3,
});

describe('createInitialSettlement (GAME_BALANCE.md §3.1)', () => {
  it('створює стартове поселення за балансом', () => {
    const settlement = initial();

    expect(settlement.resources).toEqual({ gold: 500, wood: 100, stone: 60, iron: 35, food: 180 });
    expect(settlement.population).toEqual({
      civilians: 40,
      unemployed: 20,
      assigned: { 'building-2': 10, 'building-3': 5, 'building-4': 5 },
    });
    expect(settlement.buildings.map((b) => [b.slotId, b.definitionId, b.status])).toEqual([
      ['slot-1', 'town_hall', 'active'],
      ['slot-2', 'farm', 'active'],
      ['slot-3', 'sawmill', 'active'],
      ['slot-4', 'quarry', 'active'],
    ]);
    expect(settlement.slots.map((s) => [s.unlocked, s.buildingId])).toEqual([
      [true, 'building-1'],
      [true, 'building-2'],
      [true, 'building-3'],
      [true, 'building-4'],
      [true, null],
      [false, null],
      [false, null],
      [false, null],
    ]);
    expect(settlement.equipment).toEqual({
      spear: 0, bow: 0, sword: 0, shield: 0, crossbow: 0, light_armor: 0,
    });
  });

  it('задовольняє всі інваріанти', () => {
    expect(checkSettlementInvariants(initial(), config)).toEqual([]);
  });

  it('детермінований: однакова конфігурація дає однаковий стан', () => {
    expect(createInitialSettlement(config)).toEqual(createInitialSettlement(config));
  });
});

describe('placeBuildingInSlot', () => {
  it('розміщує споруду у вільному відкритому слоті', () => {
    const before = initial();
    const result = placeBuildingInSlot(before, 'slot-5', barracks());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.slots[4]?.buildingId).toBe('building-new');
    expect(result.value.buildings).toHaveLength(5);
    // Споруда, що будується, має бути в черзі — так її ставить startConstruction.
    const queued: Settlement = {
      ...result.value,
      constructionQueue: [{ kind: 'build', buildingId: 'building-new', turnsRemaining: 3 }],
    };
    expect(checkSettlementInvariants(queued, config)).toEqual([]);
    expect(before.slots[4]?.buildingId).toBeNull();
  });

  it('слот не може містити дві споруди', () => {
    const first = placeBuildingInSlot(initial(), 'slot-5', barracks());
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const second = placeBuildingInSlot(first.value, 'slot-5', barracks('building-other'));
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.errors[0].code).toBe('SLOT_OCCUPIED');
  });

  it('стартові слоти зайняті', () => {
    const result = placeBuildingInSlot(initial(), 'slot-2', barracks());
    expect(!result.ok && result.errors[0].code).toBe('SLOT_OCCUPIED');
  });

  it('заблокований слот недоступний', () => {
    const result = placeBuildingInSlot(initial(), 'slot-6', barracks());
    expect(!result.ok && result.errors[0].code).toBe('SLOT_LOCKED');
  });

  it('невідомий слот і дублікат ID споруди відхиляються', () => {
    expect(placeBuildingInSlot(initial(), 'slot-99', barracks()).ok).toBe(false);
    const duplicate = placeBuildingInSlot(initial(), 'slot-5', barracks('building-1'));
    expect(!duplicate.ok && duplicate.errors[0].code).toBe('BUILDING_ALREADY_EXISTS');
  });
});

describe('призначення працівників у поселенні', () => {
  it('призначає на активну будівлю в межах місткості', () => {
    const result = assignWorkersToBuilding(initial(), 'building-3', 3, config);
    expect(result.ok && result.value.population).toEqual({
      civilians: 40,
      unemployed: 17,
      assigned: { 'building-2': 10, 'building-3': 8, 'building-4': 5 },
    });
  });

  it('не призначає понад максимум будівлі', () => {
    const result = assignWorkersToBuilding(initial(), 'building-2', 1, config);
    expect(!result.ok && result.errors[0].code).toBe('WORKER_CAPACITY_EXCEEDED');
  });

  it('не призначає понад кількість вільних мешканців', () => {
    const base = createInitialSettlement(config);
    // Усі 20 мешканців уже працюють: вільних немає, а каменоломня має ще 1 місце.
    const fullyEmployed: Settlement = deepFreeze({
      ...base,
      population: { ...base.population, civilians: 20, unemployed: 0 },
    });
    expect(checkSettlementInvariants(fullyEmployed, config)).toEqual([]);

    const result = assignWorkersToBuilding(fullyEmployed, 'building-4', 1, config);
    expect(!result.ok && result.errors[0].code).toBe('NOT_ENOUGH_FREE_WORKERS');
  });

  it('звільняє працівників у резерв', () => {
    const result = unassignWorkersFromBuilding(initial(), 'building-2', 4);
    expect(result.ok && result.value.population.unemployed).toBe(24);
    expect(result.ok && checkSettlementInvariants(result.value, config)).toEqual([]);
  });

  it('не призначає на будівлю, що будується, ратушу чи неіснуючу будівлю', () => {
    const placed = placeBuildingInSlot(initial(), 'slot-5', barracks());
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;

    const constructing = assignWorkersToBuilding(placed.value, 'building-new', 1, config);
    expect(!constructing.ok && constructing.errors[0].code).toBe('BUILDING_NOT_ACTIVE');

    const townHall = assignWorkersToBuilding(initial(), 'building-1', 1, config);
    expect(!townHall.ok && townHall.errors[0].code).toBe('WORKER_CAPACITY_EXCEEDED');

    const missing = assignWorkersToBuilding(initial(), 'building-404', 1, config);
    expect(!missing.ok && missing.errors[0].code).toBe('BUILDING_NOT_FOUND');
  });
});

describe('checkSettlementInvariants — виявлення порушень', () => {
  const rulesOf = (settlement: Settlement) =>
    checkSettlementInvariants(settlement, config).map((e) => e.details?.['rule']);

  it('дві споруди в одному слоті', () => {
    const base = createInitialSettlement(config);
    const broken: Settlement = {
      ...base,
      buildings: [...base.buildings, { ...barracks(), slotId: 'slot-2' }],
    };
    expect(rulesOf(broken)).toContain('building occupies exactly its own slot');
  });

  it('від\'ємний ресурс', () => {
    const base = createInitialSettlement(config);
    const broken: Settlement = { ...base, resources: { ...base.resources, gold: -1 } };
    expect(rulesOf(broken)).toContain('settlement matches schema');
  });

  it('працівники на неіснуючій будівлі та розбіжність населення', () => {
    const base = createInitialSettlement(config);
    const broken: Settlement = {
      ...base,
      population: { ...base.population, assigned: { ...base.population.assigned, ghost: 1 } },
    };
    expect(rulesOf(broken)).toEqual(
      expect.arrayContaining([
        'civilians = unemployed + assigned',
        'workers are assigned only to active buildings',
      ]),
    );
  });
});

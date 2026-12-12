import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { findBuildingDefinition } from '../config/gameConfig';
import type { Tier } from '../shared/schema';
import type { BuildingDefinition } from './buildingDefinition';
import { housingAt, investedCost, maxWorkersAt, storageBonusAt, upgradeCost } from './buildingLevels';

const config = testConfig();
const def = (id: string): BuildingDefinition => {
  const definition = findBuildingDefinition(config, id);
  if (!definition) throw new Error(id);
  return definition;
};

describe('рівні будівель (I-28, специфікація §7.2)', () => {
  it('робочі місця ферми 10/15/20, лісопилки 8/12/16, кузні 4/6/8', () => {
    expect([1, 2, 3].map((l) => maxWorkersAt(def('farm'), l, config))).toEqual([10, 15, 20]);
    expect([1, 2, 3].map((l) => maxWorkersAt(def('sawmill'), l, config))).toEqual([8, 12, 16]);
    expect([1, 2, 3].map((l) => maxWorkersAt(def('forge'), l, config))).toEqual([4, 6, 8]);
  });

  it('склад +100/+200/+300; житло ратуші 50/75/100/100 за рівнем фортеці', () => {
    expect([1, 2, 3].map((l) => storageBonusAt(def('warehouse'), l, config))).toEqual([100, 200, 300]);
    expect(storageBonusAt(def('farm'), 3, config)).toBe(0);
    expect([1, 2, 3, 4].map((t) => housingAt(def('town_hall'), t as Tier, config))).toEqual([50, 75, 100, 100]);
  });

  it('ціна покращення ферми (80/30): до II — 120/45 + 20 каменю; до III — 200/75 + 40 каменю + 10 заліза', () => {
    expect(upgradeCost(def('farm'), 2, config)).toEqual({ gold: 120, wood: 45, stone: 20 });
    expect(upgradeCost(def('farm'), 3, config)).toEqual({ gold: 200, wood: 75, stone: 40, iron: 10 });
  });

  it('вкладено у ферму: I — 80/30, III — 400/150/60/10', () => {
    expect(investedCost(def('farm'), 1, config)).toEqual({ gold: 80, wood: 30 });
    expect(investedCost(def('farm'), 3, config)).toEqual({ gold: 400, wood: 150, stone: 60, iron: 10 });
  });
});

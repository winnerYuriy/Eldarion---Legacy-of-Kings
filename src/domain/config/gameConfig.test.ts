import { describe, expect, it } from 'vitest';
import { rawConfigCopy, testConfig } from '../../../tests/fixtures/config';
import type { DomainError } from '../shared/errors';
import { findBuildingDefinition, validateGameConfig } from './gameConfig';

function errorsOf(raw: unknown): readonly DomainError[] {
  const result = validateGameConfig(raw);
  return result.ok ? [] : result.errors;
}

describe('validateGameConfig — конфігурація MVP', () => {
  it('проходить валідацію', () => {
    expect(errorsOf(rawConfigCopy())).toEqual([]);
  });

  it('відповідає таблицям GAME_BALANCE.md', () => {
    const config = testConfig();
    expect(config.buildings.map((b) => b.id)).toEqual([
      'town_hall', 'farm', 'sawmill', 'quarry', 'iron_mine', 'warehouse', 'barracks', 'forge', 'market',
    ]);
    expect(config.units.map((u) => u.id)).toEqual([
      'militia', 'spearman', 'archer', 'swordsman', 'crossbowman', 'shieldbearer',
      'militia_2', 'spearman_2', 'archer_2', 'swordsman_2', 'crossbowman_2', 'shieldbearer_2',
    ]);
    expect(findBuildingDefinition(config, 'iron_mine')?.output).toEqual({
      resource: 'iron',
      amount: 1,
      perWorkers: 2,
    });
    expect(findBuildingDefinition(config, 'forge')?.tier).toBe(2);
  });
});

describe('validateGameConfig — виявлення помилок', () => {
  it('структура: від\'ємна вартість', () => {
    const raw = rawConfigCopy();
    raw.buildings[1] = { ...raw.buildings[1]!, cost: { gold: -80 } };
    const [error] = errorsOf(raw);
    expect(error?.code).toBe('CONFIG_SCHEMA_INVALID');
    expect(error?.details?.['issues']).toEqual([
      expect.objectContaining({ path: 'buildings.1.cost.gold' }),
    ]);
  });

  it('структура: недопустима характеристика юніта', () => {
    const raw = rawConfigCopy();
    raw.units[0] = { ...raw.units[0]!, hp: 0 };
    expect(errorsOf(raw)[0]?.code).toBe('CONFIG_SCHEMA_INVALID');
  });

  it('структура: невідомий тип ресурсу', () => {
    const raw = rawConfigCopy() as unknown as { equipment: { cost: Record<string, number> }[] };
    raw.equipment[0]!.cost = { mana: 1 };
    expect(errorsOf(raw)[0]?.code).toBe('CONFIG_SCHEMA_INVALID');
  });

  it('унікальність ID', () => {
    const raw = rawConfigCopy();
    raw.units.push({ ...raw.units[0]! });
    expect(errorsOf(raw)).toEqual([
      { code: 'CONFIG_DUPLICATE_ID', details: { collection: 'units', id: 'militia' } },
    ]);
  });

  it('посилання: спорядження юніта', () => {
    const raw = rawConfigCopy();
    raw.units[1] = { ...raw.units[1]!, equipmentId: 'pike' };
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({
        code: 'CONFIG_BROKEN_REFERENCE',
        details: expect.objectContaining({ field: 'equipmentId', id: 'pike' }),
      }),
    );
  });

  it('посилання: будівля-виробник має вміти виготовляти', () => {
    const raw = rawConfigCopy();
    raw.equipment[0] = { ...raw.equipment[0]!, producedAt: 'farm' };
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({
        code: 'CONFIG_RULE_VIOLATION',
        details: expect.objectContaining({ rule: 'equipment producer has crafting' }),
      }),
    );
  });

  it('правило: їжу виробляють лише будівлі, звільнені від штрафу дефіциту', () => {
    const raw = rawConfigCopy();
    raw.buildings[2] = { ...raw.buildings[2]!, output: { resource: 'food', amount: 1, perWorkers: 1 } };
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({
        details: expect.objectContaining({ rule: 'food producers are deficitExempt', building: 'sawmill' }),
      }),
    );
  });

  it('правило: межі розміру армій зростають', () => {
    const raw = rawConfigCopy();
    raw.world = { ...raw.world, armySizeThresholds: { small: 20, medium: 8 } };
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({ details: expect.objectContaining({ rule: 'army size thresholds: small < medium' }) }),
    );
  });

  it('правило: відсутній тип ресурсу', () => {
    const raw = rawConfigCopy();
    raw.resources = raw.resources.filter((r) => r.id !== 'iron');
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({ details: expect.objectContaining({ resource: 'iron' }) }),
    );
  });

  it('правило: стартових працівників більше за місткість будівлі', () => {
    const raw = rawConfigCopy();
    raw.startingSettlement.buildings[1] = { definitionId: 'farm', workers: 11 };
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({
        details: expect.objectContaining({ rule: 'starting workers <= maxWorkers', building: 'farm' }),
      }),
    );
  });

  it('правило: стартові будівлі не вміщуються у відкриті слоти', () => {
    const raw = rawConfigCopy();
    raw.startingSettlement.buildings.push(
      { definitionId: 'warehouse', workers: 0 },
      { definitionId: 'barracks', workers: 0 },
    );
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({
        details: expect.objectContaining({ rule: 'starting buildings fit into open slots' }),
      }),
    );
  });

  it('правило: населення не перевищує житло', () => {
    const raw = rawConfigCopy();
    raw.startingSettlement.civilians = 51;
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({
        details: expect.objectContaining({ rule: 'starting civilians <= housing' }),
      }),
    );
  });

  it('правило: дві ратуші', () => {
    const raw = rawConfigCopy();
    raw.startingSettlement.buildings.push({ definitionId: 'town_hall', workers: 0 });
    expect(errorsOf(raw)).toContainEqual(
      expect.objectContaining({ details: expect.objectContaining({ rule: 'maxPerSettlement' }) }),
    );
  });

  it('правило: рівні йдуть підряд і відкритих слотів не більше за загальні', () => {
    const raw = rawConfigCopy();
    raw.settlementTiers[0] = { ...raw.settlementTiers[0]!, openSlotsAtStart: 9 };
    raw.settlementTiers = raw.settlementTiers.filter((t) => t.tier !== 3);
    const rules = errorsOf(raw).map((e) => e.details?.['rule']);
    expect(rules).toEqual(
      expect.arrayContaining(['openSlotsAtStart <= totalSlots', 'tiers are consecutive from 1']),
    );
  });
});

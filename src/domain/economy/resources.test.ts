import { describe, expect, it } from 'vitest';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import {
  addResources,
  canAfford,
  emptyStock,
  missingResources,
  resourceStockSchema,
  scaleBundle,
  spendResources,
  type ResourceStock,
} from './resources';

const stock = (): ResourceStock =>
  deepFreeze({ gold: 500, wood: 100, stone: 60, iron: 35, food: 180 });

describe('spendResources', () => {
  it('списує вартість і не змінює вхідний запас', () => {
    const before = stock();
    const result = spendResources(before, { gold: 140, wood: 50, stone: 10 });

    expect(result).toEqual({
      ok: true,
      value: { gold: 360, wood: 50, stone: 50, iron: 35, food: 180 },
    });
    expect(before.gold).toBe(500);
  });

  it('атомарна: за нестачі одного ресурсу нічого не списується', () => {
    const before = stock();
    const result = spendResources(before, { gold: 100, iron: 40 });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual([
        { code: 'INSUFFICIENT_RESOURCES', details: { missing: { iron: 5 } } },
      ]);
    }
    expect(before).toEqual({ gold: 500, wood: 100, stone: 60, iron: 35, food: 180 });
  });

  it('дозволяє витратити ресурс до нуля, але не нижче', () => {
    const result = spendResources(stock(), { iron: 35 });
    expect(result.ok && result.value.iron).toBe(0);
    expect(spendResources(stock(), { iron: 36 }).ok).toBe(false);
  });

  it.each([
    ['від\'ємне', -5],
    ['дробове', 1.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
  ])('відхиляє %s значення вартості', (_label, amount) => {
    const result = spendResources(stock(), { gold: amount });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].code).toBe('INVALID_AMOUNT');
    }
  });

  it('порожня вартість нічого не змінює', () => {
    expect(spendResources(stock(), {})).toEqual({ ok: true, value: stock() });
  });
});

describe('canAfford / missingResources', () => {
  it('рахує нестачу по кожному ресурсу', () => {
    expect(missingResources(stock(), { gold: 600, wood: 100, iron: 50 })).toEqual({
      gold: 100,
      iron: 15,
    });
    expect(canAfford(stock(), { gold: 500, food: 180 })).toBe(true);
    expect(canAfford(stock(), { gold: 501 })).toBe(false);
    expect(canAfford(stock(), { gold: -1 })).toBe(false);
  });
});

describe('addResources', () => {
  const capacity: ResourceStock = { gold: 1000, wood: 100, stone: 100, iron: 75, food: 200 };

  it('без місткості додає все', () => {
    const result = addResources(stock(), { wood: 500 });
    expect(result.ok && result.value.stock.wood).toBe(600);
    expect(result.ok && result.value.overflow).toEqual({});
  });

  it('обрізає надходження за місткістю й повертає надлишок (GAME_BALANCE.md §5.3)', () => {
    const result = addResources(stock(), { food: 30, wood: 5, iron: 10 }, capacity);
    expect(result).toEqual({
      ok: true,
      value: {
        stock: { gold: 500, wood: 100, stone: 60, iron: 45, food: 200 },
        overflow: { food: 10, wood: 5 },
      },
    });
  });

  it('не зменшує запас, що вже перевищує місткість', () => {
    const over = deepFreeze({ ...emptyStock(), wood: 120 });
    const result = addResources(over, { wood: 3 }, capacity);
    expect(result.ok && result.value.stock.wood).toBe(120);
    expect(result.ok && result.value.overflow).toEqual({ wood: 3 });
  });

  it('відхиляє некоректні надходження', () => {
    expect(addResources(stock(), { gold: Number.NaN }).ok).toBe(false);
  });
});

describe('scaleBundle', () => {
  it('множить вартість на кількість предметів', () => {
    expect(scaleBundle({ iron: 2, wood: 1 }, 5)).toEqual({ ok: true, value: { iron: 10, wood: 5 } });
  });

  it('відхиляє некоректний множник', () => {
    expect(scaleBundle({ iron: 2 }, 1.5).ok).toBe(false);
    expect(scaleBundle({ iron: 2 }, -1).ok).toBe(false);
  });
});

describe('resourceStockSchema', () => {
  it('вимагає всі ресурси як цілі невід\'ємні числа', () => {
    expect(resourceStockSchema.safeParse(stock()).success).toBe(true);
    expect(resourceStockSchema.safeParse({ gold: 1 }).success).toBe(false);
    expect(resourceStockSchema.safeParse({ ...stock(), food: -1 }).success).toBe(false);
    expect(resourceStockSchema.safeParse({ ...stock(), food: 0.5 }).success).toBe(false);
  });
});

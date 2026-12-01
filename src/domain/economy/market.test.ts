import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { deepFreeze } from '../../../tests/fixtures/deepFreeze';
import { settlementWith, withActiveBuilding } from '../../../tests/fixtures/settlements';
import type { Settlement } from '../settlement/settlement';
import type { Result } from '../shared/result';
import { remainingTradeLimit, tradeResource } from './market';

const config = testConfig();

/** Поселення рівня II з активним ринком. */
const withMarket = (resources?: Partial<Settlement['resources']>): Settlement =>
  deepFreeze(
    withActiveBuilding(
      settlementWith(config, (s) => ({ ...s, tier: 2, resources: { ...s.resources, ...resources } })),
      'market',
    ),
  );

function code<T>(result: Result<T>) {
  return result.ok ? undefined : result.errors[0].code;
}

describe('ринок (GAME_BALANCE.md §5.4)', () => {
  it('купівля: 10 каменю за 80 золота', () => {
    const result = tradeResource(withMarket(), 'stone', 'buy', 10, config);
    expect(result.ok && result.value.resources).toMatchObject({ gold: 420, stone: 70 });
    expect(result.ok && result.value.marketTradedThisTurn).toEqual({ stone: 10 });
  });

  it('продаж: 20 їжі за 40 золота', () => {
    const result = tradeResource(withMarket(), 'food', 'sell', 20, config);
    expect(result.ok && result.value.resources).toMatchObject({ gold: 540, food: 160 });
  });

  it('без активного ринку торгівля недоступна', () => {
    expect(code(tradeResource(settlementWith(config), 'stone', 'buy', 1, config))).toBe('MARKET_REQUIRED');
  });

  it('золото не торгується', () => {
    expect(code(tradeResource(withMarket(), 'gold', 'sell', 1, config))).toBe('RESOURCE_NOT_TRADABLE');
  });

  it('ліміт 50 одиниць ресурсу за хід — сумарно для купівлі й продажу', () => {
    const bought = tradeResource(withMarket(), 'food', 'sell', 30, config);
    if (!bought.ok) throw new Error('trade failed');
    expect(remainingTradeLimit(bought.value, 'food', config)).toBe(20);
    expect(code(tradeResource(bought.value, 'food', 'buy', 21, config))).toBe('MARKET_LIMIT_EXCEEDED');
    expect(tradeResource(bought.value, 'food', 'buy', 20, config).ok).toBe(true);
    // Інший ресурс має власний ліміт.
    expect(tradeResource(bought.value, 'stone', 'buy', 10, config).ok).toBe(true);
  });

  it('купівля не виконується, якщо куплене не вміститься на складі', () => {
    // Деревина 100 при місткості 100.
    expect(code(tradeResource(withMarket(), 'wood', 'buy', 1, config))).toBe('STORAGE_FULL');
  });

  it('продаж не виконується, якщо золото не вміститься', () => {
    expect(code(tradeResource(withMarket({ gold: 995 }), 'iron', 'sell', 1, config))).toBe('STORAGE_FULL');
  });

  it('нестача золота чи товару', () => {
    expect(code(tradeResource(withMarket({ gold: 10 }), 'iron', 'buy', 1, config))).toBe('INSUFFICIENT_RESOURCES');
    expect(code(tradeResource(withMarket(), 'iron', 'sell', 36, config))).toBe('INSUFFICIENT_RESOURCES');
  });

  it('некоректна кількість', () => {
    expect(code(tradeResource(withMarket(), 'stone', 'buy', 0, config))).toBe('INVALID_AMOUNT');
    expect(code(tradeResource(withMarket(), 'stone', 'buy', 2.5, config))).toBe('INVALID_AMOUNT');
  });
});

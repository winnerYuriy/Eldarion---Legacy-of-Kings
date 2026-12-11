import { findBuildingDefinition, type GameConfig } from '../config/gameConfig';
import { marketLimit } from '../construction/buildingLevels';
import { storageCapacity } from '../settlement/capacity';
import { activeBuildings, type Settlement } from '../settlement/settlement';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { ResourceType } from './resources';

export type TradeDirection = 'buy' | 'sell';

export function hasActiveMarket(settlement: Settlement, config: GameConfig): boolean {
  return activeBuildings(settlement).some((b) => findBuildingDefinition(config, b.definitionId)?.market);
}

/** Скільки одиниць ресурсу ще можна купити або продати в цьому ході. */
export function remainingTradeLimit(settlement: Settlement, resource: ResourceType, config: GameConfig): number {
  return Math.max(marketLimit(settlement, config) - (settlement.marketTradedThisTurn[resource] ?? 0), 0);
}

/**
 * Обмін ресурсу на золото або навпаки (GAME_BALANCE.md §5.4). Миттєвий і атомарний:
 * купівля не виконується, якщо куплене не вміститься на складі; продаж — якщо
 * не вміститься отримане золото.
 */
export function tradeResource(
  settlement: Settlement,
  resource: ResourceType,
  direction: TradeDirection,
  quantity: number,
  config: GameConfig,
): Result<Settlement> {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    return fail(domainError('INVALID_AMOUNT', { quantity }));
  }
  if (!hasActiveMarket(settlement, config)) {
    return fail(domainError('MARKET_REQUIRED'));
  }
  const price = config.market.prices[resource];
  if (!price) {
    return fail(domainError('RESOURCE_NOT_TRADABLE', { resource }));
  }
  const remaining = remainingTradeLimit(settlement, resource, config);
  if (quantity > remaining) {
    return fail(domainError('MARKET_LIMIT_EXCEEDED', { resource, requested: quantity, remaining }));
  }

  const capacity = storageCapacity(settlement, config);
  const stock = { ...settlement.resources };

  if (direction === 'buy') {
    const cost = quantity * price.buy;
    if (stock.gold < cost) {
      return fail(domainError('INSUFFICIENT_RESOURCES', { missing: { gold: cost - stock.gold } }));
    }
    if (stock[resource] + quantity > capacity[resource]) {
      return fail(domainError('STORAGE_FULL', { resource, room: Math.max(capacity[resource] - stock[resource], 0) }));
    }
    stock.gold -= cost;
    stock[resource] += quantity;
  } else {
    if (stock[resource] < quantity) {
      return fail(domainError('INSUFFICIENT_RESOURCES', { missing: { [resource]: quantity - stock[resource] } }));
    }
    const income = quantity * price.sell;
    if (stock.gold + income > capacity.gold) {
      return fail(domainError('STORAGE_FULL', { resource: 'gold', room: Math.max(capacity.gold - stock.gold, 0) }));
    }
    stock[resource] -= quantity;
    stock.gold += income;
  }

  return ok({
    ...settlement,
    resources: stock,
    marketTradedThisTurn: {
      ...settlement.marketTradedThisTurn,
      [resource]: (settlement.marketTradedThisTurn[resource] ?? 0) + quantity,
    },
  });
}

import { z } from 'zod';
import { domainError, type DomainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import { nonNegativeIntSchema } from '../shared/schema';

/** П'ять базових ресурсів MVP (GAME_BALANCE.md §2). */
export const RESOURCE_TYPES = ['gold', 'wood', 'stone', 'iron', 'food'] as const;

export const resourceTypeSchema = z.enum(RESOURCE_TYPES);
export type ResourceType = z.infer<typeof resourceTypeSchema>;

/** Набір ресурсів, де частина типів може бути відсутня: вартість, дохід. */
export const resourceBundleSchema = z.partialRecord(resourceTypeSchema, nonNegativeIntSchema);
export type ResourceBundle = z.infer<typeof resourceBundleSchema>;

/** Повний запас: усі типи присутні. */
export const resourceStockSchema = z.record(resourceTypeSchema, nonNegativeIntSchema);
export type ResourceStock = z.infer<typeof resourceStockSchema>;

export function emptyStock(): ResourceStock {
  return { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 };
}

function isValidAmount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/**
 * Перевіряє, що всі значення набору — цілі невід'ємні скінченні числа
 * (TECHNICAL_DESIGN.md §9: без NaN та Infinity).
 */
export function validateBundle(bundle: ResourceBundle): DomainError[] {
  const errors: DomainError[] = [];
  for (const type of RESOURCE_TYPES) {
    const amount = bundle[type];
    if (amount !== undefined && !isValidAmount(amount)) {
      errors.push(domainError('INVALID_AMOUNT', { resource: type, amount }));
    }
  }
  return errors;
}

/** Нестача ресурсів для оплати вартості; порожній набір — вистачає. */
export function missingResources(stock: ResourceStock, cost: ResourceBundle): ResourceBundle {
  const missing: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const required = cost[type] ?? 0;
    if (required > stock[type]) {
      missing[type] = required - stock[type];
    }
  }
  return missing;
}

export function canAfford(stock: ResourceStock, cost: ResourceBundle): boolean {
  return (
    validateBundle(cost).length === 0 &&
    Object.keys(missingResources(stock, cost)).length === 0
  );
}

/**
 * Списує вартість атомарно: або вся вартість, або нічого
 * (GAME_BALANCE.md §1, TECHNICAL_DESIGN.md §9). Вхідний запас не змінюється.
 */
export function spendResources(stock: ResourceStock, cost: ResourceBundle): Result<ResourceStock> {
  const [invalid, ...moreInvalid] = validateBundle(cost);
  if (invalid) {
    return fail(invalid, ...moreInvalid);
  }
  const missing = missingResources(stock, cost);
  if (Object.keys(missing).length > 0) {
    return fail(domainError('INSUFFICIENT_RESOURCES', { missing }));
  }
  const next = { ...stock };
  for (const type of RESOURCE_TYPES) {
    next[type] -= cost[type] ?? 0;
  }
  return ok(next);
}

export interface AddResourcesOutcome {
  readonly stock: ResourceStock;
  /** Частина надходження, що не вмістилася на складі й втрачена (GAME_BALANCE.md §5.3). */
  readonly overflow: ResourceBundle;
}

/**
 * Додає ресурси з урахуванням місткості складу. Надлишок не зберігається
 * й повертається окремо, щоб інтерфейс міг попередити гравця.
 * Запас, що вже перевищує місткість, не зменшується.
 */
export function addResources(
  stock: ResourceStock,
  gain: ResourceBundle,
  capacity?: ResourceStock,
): Result<AddResourcesOutcome> {
  const [invalid, ...moreInvalid] = validateBundle(gain);
  if (invalid) {
    return fail(invalid, ...moreInvalid);
  }
  const next = { ...stock };
  const overflow: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const amount = gain[type] ?? 0;
    if (amount === 0) continue;
    const room = capacity === undefined ? amount : Math.max(capacity[type] - stock[type], 0);
    const accepted = Math.min(amount, room);
    next[type] += accepted;
    if (accepted < amount) {
      overflow[type] = amount - accepted;
    }
  }
  return ok({ stock: next, overflow });
}

/** Множить набір на ціле число, наприклад вартість K предметів. */
export function scaleBundle(bundle: ResourceBundle, factor: number): Result<ResourceBundle> {
  if (!isValidAmount(factor)) {
    return fail(domainError('INVALID_AMOUNT', { factor }));
  }
  const [invalid, ...moreInvalid] = validateBundle(bundle);
  if (invalid) {
    return fail(invalid, ...moreInvalid);
  }
  const scaled: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const amount = bundle[type];
    if (amount !== undefined) {
      scaled[type] = amount * factor;
    }
  }
  return ok(scaled);
}

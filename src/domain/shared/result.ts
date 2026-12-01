import type { DomainError } from './errors';

/**
 * Результат доменної операції: нове значення або непорожній список помилок.
 * Операції не кидають винятків для очікуваних порушень правил гри.
 */
export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly [DomainError, ...DomainError[]] };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T = never>(error: DomainError, ...rest: DomainError[]): Result<T> {
  return { ok: false, errors: [error, ...rest] };
}

/** Перетворює список помилок на Result: порожній список означає успіх. */
export function fromErrors<T>(value: T, errors: readonly DomainError[]): Result<T> {
  const [first, ...rest] = errors;
  return first === undefined ? ok(value) : fail(first, ...rest);
}

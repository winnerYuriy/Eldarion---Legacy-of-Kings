/**
 * Доменні помилки.
 *
 * Помилка несе лише машинний код і структуровані деталі. Текст для гравця
 * формує Presentation за кодом через словник рядків (TECHNICAL_DESIGN.md §11).
 */
export type DomainErrorCode =
  // Значення та ресурси
  | 'INVALID_AMOUNT'
  | 'INSUFFICIENT_RESOURCES'
  // Населення
  | 'NOT_ENOUGH_FREE_WORKERS'
  | 'WORKER_CAPACITY_EXCEEDED'
  | 'NOT_ENOUGH_ASSIGNED_WORKERS'
  // Поселення та будівлі
  | 'SLOT_NOT_FOUND'
  | 'SLOT_LOCKED'
  | 'SLOT_OCCUPIED'
  | 'BUILDING_NOT_FOUND'
  | 'BUILDING_NOT_ACTIVE'
  | 'BUILDING_DEFINITION_NOT_FOUND'
  | 'BUILDING_ALREADY_EXISTS'
  // Армія
  | 'UNIT_DEFINITION_NOT_FOUND'
  // Стан гри та команди
  | 'INVALID_COMMAND'
  | 'SETTLEMENT_NOT_FOUND'
  | 'NOT_OWNER'
  | 'PHASE_ALREADY_RESOLVED'
  // Конфігурації та стан
  | 'CONFIG_SCHEMA_INVALID'
  | 'CONFIG_DUPLICATE_ID'
  | 'CONFIG_BROKEN_REFERENCE'
  | 'CONFIG_RULE_VIOLATION'
  | 'STATE_INVARIANT_VIOLATION';

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly details?: Readonly<Record<string, unknown>>;
}

export function domainError(
  code: DomainErrorCode,
  details?: Record<string, unknown>,
): DomainError {
  return details === undefined ? { code } : { code, details };
}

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
  // Будівництво
  | 'QUEUE_FULL'
  | 'ALREADY_BUILT_THIS_TURN'
  | 'BUILDING_NOT_BUILDABLE'
  | 'BUILDING_NOT_UPGRADEABLE'
  | 'MAX_LEVEL_REACHED'
  | 'TIER_TOO_LOW'
  | 'BUILDING_LIMIT_REACHED'
  | 'BUILDING_NOT_DEMOLISHABLE'
  | 'SLOT_NOT_LOCKED'
  | 'MAX_TIER_REACHED'
  | 'UPGRADE_REQUIREMENTS_NOT_MET'
  // Ринок і склад
  | 'MARKET_REQUIRED'
  | 'RESOURCE_NOT_TRADABLE'
  | 'MARKET_LIMIT_EXCEEDED'
  | 'STORAGE_FULL'
  // Армія
  | 'UNIT_DEFINITION_NOT_FOUND'
  | 'EQUIPMENT_DEFINITION_NOT_FOUND'
  | 'EQUIPMENT_NOT_PRODUCED_HERE'
  | 'NO_CRAFTING_WORKERS'
  | 'INVALID_RECRUIT_COUNT'
  | 'RECRUITMENT_BUILDING_REQUIRED'
  | 'BUILDING_LEVEL_TOO_LOW'
  | 'UNIT_REPLACED_BY_UPGRADE'
  | 'UNIT_HAS_NO_UPGRADE'
  | 'NOT_ENOUGH_EQUIPMENT'
  | 'ARMY_STACK_LIMIT'
  | 'STACK_NOT_FOUND'
  | 'HERO_NOT_IN_SETTLEMENT'
  | 'HERO_LAST_STACK'
  // Глобальна карта
  | 'ARMY_NOT_FOUND'
  | 'ARMY_STATIONARY'
  | 'OUT_OF_BOUNDS'
  | 'ALREADY_THERE'
  | 'TERRAIN_IMPASSABLE'
  | 'UNEXPLORED'
  | 'NOT_ENOUGH_MOVEMENT'
  | 'BATTLE_REQUIRED'
  // Битва
  | 'ARMY_HAS_NO_STACKS'
  | 'NO_ENEMY_THERE'
  | 'TARGET_NOT_ADJACENT'
  | 'BATTLE_TEMPLATE_NOT_FOUND'
  | 'BATTLE_IN_PROGRESS'
  | 'NO_ACTIVE_BATTLE'
  | 'BATTLE_FINISHED'
  | 'BATTLE_NOT_FINISHED'
  | 'BATTLE_NOT_YOUR_TURN'
  | 'ANOTHER_STACK_ACTIVE'
  | 'NOT_STACK_TURN'
  | 'STACK_ALREADY_ACTIVATED'
  | 'STACK_CANNOT_ACT'
  | 'NO_ACTION_POINTS'
  | 'BATTLE_CELL_UNREACHABLE'
  | 'ALREADY_ATTACKED'
  | 'ALREADY_DEFENDING'
  | 'STACK_SHAKEN'
  | 'INVALID_TARGET'
  | 'TARGET_OUT_OF_RANGE'
  | 'NO_LINE_OF_SIGHT'
  // Кампанія (Етап 7)
  | 'CAMPAIGN_OVER'
  | 'EVENT_PENDING'
  | 'EVENT_NOT_PENDING'
  | 'INVALID_CHOICE'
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

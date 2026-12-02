import { findBuildingDefinition, findEquipmentDefinition, type GameConfig } from '../config/gameConfig';
import { scaleBundle, spendResources } from '../economy/resources';
import { assignedTo } from '../population/population';
import {
  findBuilding,
  type BuildingInstance,
  type EquipmentOrder,
  type Settlement,
  type WorkshopOrder,
} from '../settlement/settlement';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import { ceilSafe } from '../shared/rounding';
import type { Id } from '../shared/schema';

/**
 * Скільки працівників виготовляють спорядження в будівлі (GAME_BALANCE.md §7.1):
 * казарма — ніби 2 працівники, кузня — призначені працівники. 0 — будівля не виробляє.
 */
export function craftingWorkers(settlement: Settlement, building: BuildingInstance, config: GameConfig): number {
  const crafting = findBuildingDefinition(config, building.definitionId)?.crafting;
  if (!crafting) return 0;
  return crafting.fixedWorkers ?? assignedTo(settlement.population, building.id);
}

/** Тривалість замовлення: turns = recipe.time × ceil(K / workers) (GAME_BALANCE.md §7.1). */
export function equipmentOrderTurns(recipeTime: number, quantity: number, workers: number): number {
  return recipeTime * ceilSafe(quantity / workers);
}

/** Черга однієї будівлі (казарма: спорядження й найм разом, I-25) у порядку замовлень. */
export function ordersOf(settlement: Settlement, buildingId: Id): WorkshopOrder[] {
  return settlement.orderQueue.filter((order) => order.buildingId === buildingId);
}

/**
 * Повна тривалість замовлення за поточного стану будівлі (I-25): спорядження — за формулою
 * з нинішньою кількістю працівників, найм — `recruitTime`. null — замовлення стоїть
 * (будівлі немає, вона не активна чи в кузні немає працівників).
 */
export function orderTotalTurns(settlement: Settlement, order: WorkshopOrder, config: GameConfig): number | null {
  const building = findBuilding(settlement, order.buildingId);
  if (!building || building.status !== 'active') return null;
  if (order.kind === 'recruitment') return config.army.recruitTime;
  const recipe = findEquipmentDefinition(config, order.equipmentId);
  const workers = craftingWorkers(settlement, building, config);
  if (!recipe || workers === 0) return null;
  return equipmentOrderTurns(recipe.time, order.quantity, workers);
}

/** Скільки ходів ще потрібно замовленню (не менше 1); null — замовлення стоїть. */
export function orderTurnsLeft(settlement: Settlement, order: WorkshopOrder, config: GameConfig): number | null {
  const total = orderTotalTurns(settlement, order, config);
  return total === null ? null : Math.max(total - order.turnsWorked, 1);
}

/**
 * Ставить замовлення спорядження в чергу будівлі (GAME_BALANCE.md §7.1; I-25): витрати
 * на всі K предметів списуються одразу. Кузня без працівників замовлень не приймає.
 */
export function queueEquipmentOrder(
  settlement: Settlement,
  buildingId: Id,
  equipmentId: Id,
  quantity: number,
  orderId: Id,
  config: GameConfig,
): Result<Settlement> {
  const building = findBuilding(settlement, buildingId);
  if (!building) return fail(domainError('BUILDING_NOT_FOUND', { buildingId }));
  if (building.status !== 'active') {
    return fail(domainError('BUILDING_NOT_ACTIVE', { buildingId, status: building.status }));
  }
  const recipe = findEquipmentDefinition(config, equipmentId);
  if (!recipe) return fail(domainError('EQUIPMENT_DEFINITION_NOT_FOUND', { equipmentId }));
  if (recipe.producedAt !== building.definitionId) {
    return fail(domainError('EQUIPMENT_NOT_PRODUCED_HERE', { equipmentId, buildingId, producedAt: recipe.producedAt }));
  }
  const maxQuantity = config.army.maxEquipmentOrderQuantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > maxQuantity) {
    return fail(domainError('INVALID_AMOUNT', { quantity, min: 1, max: maxQuantity }));
  }
  if (craftingWorkers(settlement, building, config) === 0) return fail(domainError('NO_CRAFTING_WORKERS', { buildingId }));
  const limit = config.army.maxOrdersPerBuilding;
  if (ordersOf(settlement, buildingId).length >= limit) {
    return fail(domainError('QUEUE_FULL', { buildingId, limit }));
  }

  const cost = scaleBundle(recipe.cost, quantity);
  if (!cost.ok) return cost;
  const resources = spendResources(settlement.resources, cost.value);
  if (!resources.ok) return resources;

  const order: EquipmentOrder = { kind: 'equipment', id: orderId, buildingId, equipmentId, quantity, turnsWorked: 0 };
  return ok({ ...settlement, resources: resources.value, orderQueue: [...settlement.orderQueue, order] });
}

/**
 * Скільки ходів лишилося до готовності кожного замовлення з урахуванням черги будівлі:
 * наступне замовлення починає роботу, коли готове попереднє. null — черга стоїть
 * (будівля неактивна або кузня без працівників).
 */
export function orderEtas(settlement: Settlement, config: GameConfig): Map<Id, number | null> {
  const etas = new Map<Id, number | null>();
  const elapsed = new Map<Id, number | null>();
  for (const order of settlement.orderQueue) {
    const before = elapsed.has(order.buildingId) ? (elapsed.get(order.buildingId) ?? null) : 0;
    const left = orderTurnsLeft(settlement, order, config);
    const eta = before === null || left === null ? null : before + left;
    etas.set(order.id, eta);
    elapsed.set(order.buildingId, eta);
  }
  return etas;
}

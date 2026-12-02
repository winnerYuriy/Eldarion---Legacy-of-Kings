import { findBuildingDefinition, findEquipmentDefinition, type GameConfig } from '../config/gameConfig';
import { scaleBundle, spendResources } from '../economy/resources';
import { assignedTo } from '../population/population';
import { findBuilding, type BuildingInstance, type EquipmentOrder, type Settlement } from '../settlement/settlement';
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

/** Замовлення однієї будівлі в порядку черги. */
export function ordersOf(settlement: Settlement, buildingId: Id): EquipmentOrder[] {
  return settlement.equipmentQueue.filter((order) => order.buildingId === buildingId);
}

/**
 * Ставить замовлення спорядження в чергу будівлі (GAME_BALANCE.md §7.1; I-25):
 * витрати на всі K предметів списуються одразу; тривалість фіксується з кількістю
 * працівників у момент замовлення.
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
  const workers = craftingWorkers(settlement, building, config);
  if (workers === 0) return fail(domainError('NO_CRAFTING_WORKERS', { buildingId }));
  const limit = config.army.maxEquipmentOrdersPerBuilding;
  if (ordersOf(settlement, buildingId).length >= limit) {
    return fail(domainError('QUEUE_FULL', { buildingId, limit }));
  }

  const cost = scaleBundle(recipe.cost, quantity);
  if (!cost.ok) return cost;
  const resources = spendResources(settlement.resources, cost.value);
  if (!resources.ok) return resources;

  const order: EquipmentOrder = {
    id: orderId,
    buildingId,
    equipmentId,
    quantity,
    turnsRemaining: equipmentOrderTurns(recipe.time, quantity, workers),
  };
  return ok({ ...settlement, resources: resources.value, equipmentQueue: [...settlement.equipmentQueue, order] });
}

export interface EquipmentProgress {
  readonly settlement: Settlement;
  /** Замовлення, що завершилися в цьому ході, у порядку черги. */
  readonly completed: readonly EquipmentOrder[];
}

/**
 * Фаза черг спорядження (TECHNICAL_DESIGN.md §8, крок 9): у кожній будівлі
 * відлічується лише перше замовлення, і лише якщо будівля має працівників;
 * готові предмети йдуть на склад спорядження (місткість складу на них не поширюється).
 * Наступне замовлення почне відлік з наступного ходу.
 */
export function progressEquipment(settlement: Settlement, config: GameConfig): EquipmentProgress {
  const heads = new Set<Id>();
  const completed: EquipmentOrder[] = [];
  const equipment = { ...settlement.equipment };
  const queue: EquipmentOrder[] = [];

  for (const order of settlement.equipmentQueue) {
    if (heads.has(order.buildingId)) {
      queue.push(order);
      continue;
    }
    heads.add(order.buildingId);
    const building = findBuilding(settlement, order.buildingId);
    if (!building || craftingWorkers(settlement, building, config) === 0) {
      queue.push(order);
      continue;
    }
    const remaining = Math.max(order.turnsRemaining - 1, 0);
    if (remaining > 0) {
      queue.push({ ...order, turnsRemaining: remaining });
      continue;
    }
    equipment[order.equipmentId] = (equipment[order.equipmentId] ?? 0) + order.quantity;
    completed.push({ ...order, turnsRemaining: 0 });
  }

  if (completed.length === 0 && queue.every((order, index) => order === settlement.equipmentQueue[index])) {
    return { settlement, completed };
  }
  return { settlement: { ...settlement, equipment, equipmentQueue: queue }, completed };
}

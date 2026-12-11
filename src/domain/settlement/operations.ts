import { maxWorkersAt } from '../construction/buildingLevels';
import { findBuildingDefinition, type GameConfig } from '../config/gameConfig';
import { assignWorkers, unassignWorkers } from '../population/population';
import { domainError } from '../shared/errors';
import { fail, ok, type Result } from '../shared/result';
import type { Id } from '../shared/schema';
import { findBuilding, findSlot, type BuildingInstance, type Settlement } from './settlement';

/**
 * Розміщує споруду у слоті. Базова операція для будівництва (Етап 3):
 * гарантує, що слот існує, відкритий і вільний, а один слот містить
 * не більше однієї споруди (GAME_BALANCE.md §4).
 */
export function placeBuildingInSlot(
  settlement: Settlement,
  slotId: Id,
  building: BuildingInstance,
): Result<Settlement> {
  const slot = findSlot(settlement, slotId);
  if (!slot) {
    return fail(domainError('SLOT_NOT_FOUND', { slotId }));
  }
  if (!slot.unlocked) {
    return fail(domainError('SLOT_LOCKED', { slotId }));
  }
  if (slot.buildingId !== null) {
    return fail(domainError('SLOT_OCCUPIED', { slotId, buildingId: slot.buildingId }));
  }
  if (findBuilding(settlement, building.id)) {
    return fail(domainError('BUILDING_ALREADY_EXISTS', { buildingId: building.id }));
  }
  const placed: BuildingInstance = { ...building, slotId };
  return ok({
    ...settlement,
    slots: settlement.slots.map((s) => (s.id === slotId ? { ...s, buildingId: placed.id } : s)),
    buildings: [...settlement.buildings, placed],
  });
}

function resolveStaffableBuilding(
  settlement: Settlement,
  buildingId: Id,
  config: GameConfig,
): Result<{ capacity: number }> {
  const building = findBuilding(settlement, buildingId);
  if (!building) {
    return fail(domainError('BUILDING_NOT_FOUND', { buildingId }));
  }
  if (building.status !== 'active') {
    return fail(domainError('BUILDING_NOT_ACTIVE', { buildingId, status: building.status }));
  }
  const definition = findBuildingDefinition(config, building.definitionId);
  if (!definition) {
    return fail(domainError('BUILDING_DEFINITION_NOT_FOUND', { definitionId: building.definitionId }));
  }
  return ok({ capacity: maxWorkersAt(definition, building.level, config) });
}

/**
 * Призначає працівників на активну будівлю в межах її місткості
 * та кількості вільних мешканців.
 */
export function assignWorkersToBuilding(
  settlement: Settlement,
  buildingId: Id,
  count: number,
  config: GameConfig,
): Result<Settlement> {
  const target = resolveStaffableBuilding(settlement, buildingId, config);
  if (!target.ok) return target;
  const population = assignWorkers(settlement.population, buildingId, count, target.value.capacity);
  if (!population.ok) return population;
  return ok({ ...settlement, population: population.value });
}

/** Повертає працівників будівлі у вільний резерв. */
export function unassignWorkersFromBuilding(
  settlement: Settlement,
  buildingId: Id,
  count: number,
): Result<Settlement> {
  if (!findBuilding(settlement, buildingId)) {
    return fail(domainError('BUILDING_NOT_FOUND', { buildingId }));
  }
  const population = unassignWorkers(settlement.population, buildingId, count);
  if (!population.ok) return population;
  return ok({ ...settlement, population: population.value });
}

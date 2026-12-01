import { findBuildingDefinition, findSettlementTier, type GameConfig } from '../config/gameConfig';
import { checkPopulationInvariants } from '../population/population';
import { domainError, type DomainError } from '../shared/errors';
import type { Id } from '../shared/schema';
import { settlementSchema, type Settlement } from './settlement';

function violation(rule: string, details: Record<string, unknown> = {}): DomainError {
  return domainError('STATE_INVARIANT_VIOLATION', { rule, ...details });
}

function checkSlots(settlement: Settlement, config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const tier = findSettlementTier(config, settlement.tier);
  if (!tier) {
    return [violation('settlement tier is defined', { tier: settlement.tier })];
  }
  if (settlement.slots.length !== tier.totalSlots) {
    errors.push(violation('slot count = tier.totalSlots', {
      slots: settlement.slots.length,
      totalSlots: tier.totalSlots,
    }));
  }
  const unlocked = settlement.slots.filter((slot) => slot.unlocked).length;
  if (unlocked < tier.openSlotsAtStart) {
    errors.push(violation('unlocked slots >= tier.openSlotsAtStart', { unlocked }));
  }

  const slotIds = new Set<Id>();
  for (const slot of settlement.slots) {
    if (slotIds.has(slot.id)) {
      errors.push(violation('slot ids are unique', { slotId: slot.id }));
    }
    slotIds.add(slot.id);
    if (!slot.unlocked && slot.buildingId !== null) {
      errors.push(violation('locked slot is empty', { slotId: slot.id }));
    }
  }
  return errors;
}

function checkBuildings(settlement: Settlement, config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const buildingIds = new Set<Id>();
  const perDefinition = new Map<Id, number>();

  for (const building of settlement.buildings) {
    if (buildingIds.has(building.id)) {
      errors.push(violation('building ids are unique', { buildingId: building.id }));
    }
    buildingIds.add(building.id);

    const definition = findBuildingDefinition(config, building.definitionId);
    if (!definition) {
      errors.push(violation('building definition exists', { definitionId: building.definitionId }));
    } else if (definition.tier > settlement.tier) {
      errors.push(violation('building tier <= settlement tier', { buildingId: building.id }));
    }
    perDefinition.set(building.definitionId, (perDefinition.get(building.definitionId) ?? 0) + 1);

    const slotsHolding = settlement.slots.filter((slot) => slot.buildingId === building.id);
    const ownSlot = settlement.slots.find((slot) => slot.id === building.slotId);
    if (slotsHolding.length !== 1 || ownSlot?.buildingId !== building.id) {
      errors.push(violation('building occupies exactly its own slot', {
        buildingId: building.id,
        slotId: building.slotId,
      }));
    }
    if (building.status === 'active' && building.turnsRemaining !== 0) {
      errors.push(violation('active building has no turns remaining', { buildingId: building.id }));
    }
  }

  for (const slot of settlement.slots) {
    if (slot.buildingId !== null && !buildingIds.has(slot.buildingId)) {
      errors.push(violation('slot references an existing building', { slotId: slot.id }));
    }
  }

  for (const [definitionId, count] of perDefinition) {
    const limit = findBuildingDefinition(config, definitionId)?.maxPerSettlement;
    if (limit !== undefined && count > limit) {
      errors.push(violation('maxPerSettlement', { definitionId, count, limit }));
    }
  }
  return errors;
}

function checkWorkersAndHousing(settlement: Settlement, config: GameConfig): DomainError[] {
  const errors: DomainError[] = [...checkPopulationInvariants(settlement.population)];
  let housing = 0;

  for (const building of settlement.buildings) {
    if (building.status === 'active') {
      housing += findBuildingDefinition(config, building.definitionId)?.housing ?? 0;
    }
  }

  for (const [buildingId, count] of Object.entries(settlement.population.assigned)) {
    const building = settlement.buildings.find((b) => b.id === buildingId);
    if (!building || building.status !== 'active') {
      errors.push(violation('workers are assigned only to active buildings', { buildingId }));
      continue;
    }
    const maxWorkers = findBuildingDefinition(config, building.definitionId)?.maxWorkers ?? 0;
    if (count > maxWorkers) {
      errors.push(violation('assigned workers <= maxWorkers', { buildingId, count, maxWorkers }));
    }
  }

  if (settlement.population.civilians > housing) {
    errors.push(violation('civilians <= housing', {
      civilians: settlement.population.civilians,
      housing,
    }));
  }
  return errors;
}

/**
 * Перевіряє структуру й інваріанти поселення. Порожній список — стан коректний.
 * Використовується в тестах і перед/після застосування команд.
 */
export function checkSettlementInvariants(settlement: Settlement, config: GameConfig): DomainError[] {
  const parsed = settlementSchema.safeParse(settlement);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) =>
      violation('settlement matches schema', { path: issue.path.join('.'), message: issue.message }),
    );
  }
  return [
    ...checkSlots(settlement, config),
    ...checkBuildings(settlement, config),
    ...checkWorkersAndHousing(settlement, config),
    ...checkConstructionQueue(settlement, config),
  ];
}

function checkConstructionQueue(settlement: Settlement, config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const queue = settlement.constructionQueue;
  if (queue.length > config.construction.maxQueueLength) {
    errors.push(violation('queue length <= maxQueueLength', { length: queue.length }));
  }
  const queuedBuildings = new Set<Id>();
  for (const task of queue) {
    if (task.kind === 'build') {
      queuedBuildings.add(task.buildingId);
      const building = settlement.buildings.find((b) => b.id === task.buildingId);
      if (!building || building.status !== 'constructing') {
        errors.push(violation('build task references a constructing building', { buildingId: task.buildingId }));
      } else if (building.turnsRemaining !== task.turnsRemaining) {
        errors.push(violation('constructing building turns match its task', { buildingId: task.buildingId }));
      }
    } else if (task.kind === 'unlockSlot') {
      const slot = settlement.slots.find((s) => s.id === task.slotId);
      if (!slot || slot.unlocked) {
        errors.push(violation('unlock task references a locked slot', { slotId: task.slotId }));
      }
    }
  }
  if (queue.filter((t) => t.kind === 'upgradeTier').length > 1) {
    errors.push(violation('at most one upgrade in the queue'));
  }
  for (const building of settlement.buildings) {
    if (building.status === 'constructing' && !queuedBuildings.has(building.id)) {
      errors.push(violation('constructing building is in the queue', { buildingId: building.id }));
    }
  }
  return errors;
}

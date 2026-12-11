import { findSettlementTier, type GameConfig } from '../config/gameConfig';
import type { Population } from '../population/population';
import type { Id } from '../shared/schema';
import type { BuildingInstance, BuildingSlot, Settlement } from './settlement';

/** Детерміновані ID стартового стану: однакова конфігурація — однаковий стан. */
export function slotId(index: number): Id {
  return `slot-${index}`;
}

export function startingBuildingId(index: number): Id {
  return `building-${index}`;
}

/**
 * Створює стартове поселення з валідованої конфігурації
 * (GAME_BALANCE.md §3.1): будівлі займають перші слоти по порядку,
 * відкриті слоти визначає рівень, решта заблоковані.
 */
export function createInitialSettlement(config: GameConfig): Settlement {
  const start = config.startingSettlement;
  const tier = findSettlementTier(config, start.tier);
  if (!tier) {
    // Конфігурація мала пройти validateGameConfig, яка перевіряє рівень.
    throw new Error(`createInitialSettlement: рівень ${start.tier} не визначено в конфігурації`);
  }

  const buildings: BuildingInstance[] = start.buildings.map((entry, i) => ({
    id: startingBuildingId(i + 1),
    definitionId: entry.definitionId,
    slotId: slotId(i + 1),
    status: 'active',
    turnsRemaining: 0,
    level: 1,
  }));

  const slots: BuildingSlot[] = Array.from({ length: tier.totalSlots }, (_, i) => ({
    id: slotId(i + 1),
    index: i + 1,
    unlocked: i < tier.openSlotsAtStart,
    buildingId: buildings[i]?.id ?? null,
  }));

  const assigned: Record<Id, number> = {};
  let assignedTotal = 0;
  start.buildings.forEach((entry, i) => {
    if (entry.workers > 0) {
      assigned[startingBuildingId(i + 1)] = entry.workers;
      assignedTotal += entry.workers;
    }
  });
  const population: Population = {
    civilians: start.civilians,
    unemployed: start.civilians - assignedTotal,
    assigned,
  };

  return {
    id: start.id,
    ownerId: start.ownerId,
    name: start.name,
    position: { ...start.position },
    tier: start.tier,
    population,
    resources: { ...start.resources },
    equipment: Object.fromEntries(config.equipment.map((e) => [e.id, 0])),
    slots,
    buildings,
    slotUnlocksThisTier: 0,
    constructionQueue: [],
    builtThisTurn: false,
    orderQueue: [],
    marketTradedThisTurn: {},
    garrisonArmyId: null,
  };
}

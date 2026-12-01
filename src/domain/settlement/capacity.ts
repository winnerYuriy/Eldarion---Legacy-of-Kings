import { findBuildingDefinition, type GameConfig } from '../config/gameConfig';
import type { ResourceStock } from '../economy/resources';
import { activeBuildings, type Settlement } from './settlement';

/**
 * Місткість складу поселення: базова місткість кожного ресурсу плюс бонус
 * кожної активної будівлі зі `storageBonus` (GAME_BALANCE.md §5.3).
 */
export function storageCapacity(settlement: Settlement, config: GameConfig): ResourceStock {
  const bonus = activeBuildings(settlement).reduce(
    (sum, building) => sum + (findBuildingDefinition(config, building.definitionId)?.storageBonus ?? 0),
    0,
  );
  const capacity = { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 };
  for (const resource of config.resources) {
    capacity[resource.id] = resource.baseCapacity + bonus;
  }
  return capacity;
}

/** Місткість житла: сума `housing` активних будівель (GAME_BALANCE.md §3.2). */
export function housingCapacity(settlement: Settlement, config: GameConfig): number {
  return activeBuildings(settlement).reduce(
    (sum, building) => sum + (findBuildingDefinition(config, building.definitionId)?.housing ?? 0),
    0,
  );
}

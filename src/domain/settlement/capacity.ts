import { findBuildingDefinition, type GameConfig } from '../config/gameConfig';
import { housingAt, storageBonusAt } from '../construction/buildingLevels';
import type { ResourceStock } from '../economy/resources';
import { activeBuildings, type Settlement } from './settlement';

/**
 * Місткість складу поселення: базова місткість кожного ресурсу плюс бонус
 * кожної активної будівлі зі `storageBonus` за її рівнем (GAME_BALANCE.md §5.3, I-28).
 */
export function storageCapacity(settlement: Settlement, config: GameConfig): ResourceStock {
  const bonus = activeBuildings(settlement).reduce(
    (sum, building) => {
      const definition = findBuildingDefinition(config, building.definitionId);
      return sum + (definition ? storageBonusAt(definition, building.level, config) : 0);
    },
    0,
  );
  const capacity = { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 };
  for (const resource of config.resources) {
    capacity[resource.id] = resource.baseCapacity + bonus;
  }
  return capacity;
}

/** Місткість житла: сума `housing` активних будівель за рівнем фортеці (GAME_BALANCE.md §3.2, I-28). */
export function housingCapacity(settlement: Settlement, config: GameConfig): number {
  return activeBuildings(settlement).reduce(
    (sum, building) => {
      const definition = findBuildingDefinition(config, building.definitionId);
      return sum + (definition ? housingAt(definition, settlement.tier, config) : 0);
    },
    0,
  );
}

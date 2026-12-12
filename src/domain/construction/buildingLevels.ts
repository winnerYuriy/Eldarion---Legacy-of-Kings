import { findBuildingDefinition, type GameConfig } from '../config/gameConfig';
import { RESOURCE_TYPES, type ResourceBundle } from '../economy/resources';
import { activeBuildings, type BuildingInstance, type Settlement } from '../settlement/settlement';
import { domainError, type DomainError } from '../shared/errors';
import type { Tier } from '../shared/schema';
import type { BuildingDefinition } from './buildingDefinition';

/*
 * Характеристики будівлі за рівнем (I-28, специфікація §7.2). Решта домену питає
 * ці функції замість полів визначення: визначення — це рівень I.
 */

function factor(factors: readonly number[], level: number): number {
  return factors[Math.min(Math.max(level, 1), factors.length) - 1] ?? 1;
}

/** Робочі місця: ×1 / ×1.5 / ×2 (ферма 10/15/20). */
export function maxWorkersAt(definition: BuildingDefinition, level: number, config: GameConfig): number {
  return Math.floor(definition.maxWorkers * factor(config.buildingLevels.workerFactor, level));
}

/** Бонус місткості складу: +100 / +200 / +300. */
export function storageBonusAt(definition: BuildingDefinition, level: number, config: GameConfig): number {
  return Math.floor((definition.storageBonus ?? 0) * factor(config.buildingLevels.storageFactor, level));
}

/** Житло ратуші росте з рівнем фортеці: 50 / 75 / 100 / 100. */
export function housingAt(definition: BuildingDefinition, settlementTier: Tier, config: GameConfig): number {
  return Math.floor((definition.housing ?? 0) * factor(config.buildingLevels.housingFactorByTier, settlementTier));
}

/** Ліміт обміну на ринку за хід (кожного ресурсу): 50 / 75 / 100 за рівнем ринку. */
export function marketLimit(settlement: Settlement, config: GameConfig): number {
  const level = activeBuildings(settlement).reduce(
    (best, building) => (findBuildingDefinition(config, building.definitionId)?.market ? Math.max(best, building.level) : best),
    1,
  );
  return Math.floor(config.market.limitPerResourcePerTurn * factor(config.buildingLevels.marketLimitFactor, level));
}

/** Ціна покращення до рівня `targetLevel` (2 або 3). */
export function upgradeCost(definition: BuildingDefinition, targetLevel: number, config: GameConfig): ResourceBundle {
  const { upgradeCostFactor, upgradeExtraCost } = config.buildingLevels;
  const multiplier = upgradeCostFactor[targetLevel - 2] ?? 1;
  const extra = upgradeExtraCost[targetLevel - 2] ?? {};
  const cost: ResourceBundle = {};
  for (const type of RESOURCE_TYPES) {
    const amount = Math.ceil((definition.cost[type] ?? 0) * multiplier) + (extra[type] ?? 0);
    if (amount > 0) cost[type] = amount;
  }
  return cost;
}

/** Усе вкладене в будівлю рівня `level`: базова ціна плюс усі покращення. */
export function investedCost(definition: BuildingDefinition, level: number, config: GameConfig): ResourceBundle {
  const total: ResourceBundle = { ...definition.cost };
  for (let target = 2; target <= level; target++) {
    const cost = upgradeCost(definition, target, config);
    for (const type of RESOURCE_TYPES) {
      const amount = (total[type] ?? 0) + (cost[type] ?? 0);
      if (amount > 0) total[type] = amount;
    }
  }
  return total;
}

/**
 * Причини, з яких будівлю не можна покращити (без перевірки ресурсів і дії ходу):
 * ратуша росте з фортецею, рівень уже найвищий, рівень будівлі не вищий за рівень фортеці.
 */
export function upgradeBuildingErrors(
  settlement: Settlement,
  building: BuildingInstance,
  definition: BuildingDefinition,
  config: GameConfig,
): DomainError[] {
  if (!definition.upgradeable) return [domainError('BUILDING_NOT_UPGRADEABLE', { buildingId: building.id })];
  if (building.level >= config.buildingLevels.maxLevel) {
    return [domainError('MAX_LEVEL_REACHED', { buildingId: building.id, level: building.level })];
  }
  if (building.level + 1 > settlement.tier) {
    return [domainError('TIER_TOO_LOW', { required: building.level + 1, current: settlement.tier })];
  }
  return [];
}

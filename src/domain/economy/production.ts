import type { ResourceOutput } from '../construction/buildingDefinition';
import { findBuildingDefinition, type GameConfig } from '../config/gameConfig';
import { assignedTo } from '../population/population';
import { activeBuildings, type Settlement } from '../settlement/settlement';
import type { Id } from '../shared/schema';
import { floorSafe } from '../shared/rounding';
import type { ResourceType } from './resources';

/**
 * Виробництво за кількістю працівників: кожні `perWorkers` працівників дають
 * `amount`; неповна група нічого не дає (GAME_BALANCE.md §5.1).
 */
export function outputForWorkers(output: ResourceOutput, workers: number): number {
  return Math.floor(workers / output.perWorkers) * output.amount;
}

/** Зменшення виробництва під час дефіциту їжі з округленням вниз (GAME_BALANCE.md §3.4). */
export function applyDeficitPenalty(amount: number, multiplier: number): number {
  return floorSafe(amount * multiplier);
}

export interface BuildingProduction {
  readonly buildingId: Id;
  readonly definitionId: Id;
  readonly resource: ResourceType;
  readonly workers: number;
  /** Виробництво без штрафів. */
  readonly amount: number;
  readonly deficitExempt: boolean;
}

/** Виробництво кожної активної будівлі з працівниками за поточний хід. */
export function settlementProduction(settlement: Settlement, config: GameConfig): BuildingProduction[] {
  const result: BuildingProduction[] = [];
  for (const building of activeBuildings(settlement)) {
    const output = findBuildingDefinition(config, building.definitionId)?.output;
    if (!output) continue;
    const workers = assignedTo(settlement.population, building.id);
    const amount = outputForWorkers(output, workers);
    if (amount === 0) continue;
    result.push({
      buildingId: building.id,
      definitionId: building.definitionId,
      resource: output.resource,
      workers,
      amount,
      deficitExempt: output.deficitExempt ?? false,
    });
  }
  return result;
}

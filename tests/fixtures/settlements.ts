import type { GameConfig } from '../../src/domain/config/gameConfig';
import type { ResourceChange } from '../../src/domain/economy/settlementEconomy';
import { RESOURCE_TYPES, type ResourceStock } from '../../src/domain/economy/resources';
import { createInitialSettlement } from '../../src/domain/settlement/initialSettlement';
import { placeBuildingInSlot } from '../../src/domain/settlement/operations';
import type { Settlement } from '../../src/domain/settlement/settlement';

/** Стартове поселення з довільними змінами (повертає новий об'єкт). */
export function settlementWith(config: GameConfig, patch: (s: Settlement) => Settlement = (s) => s): Settlement {
  return patch(createInitialSettlement(config));
}

/** Додає активну будівлю у вільний відкритий слот (для тестів). */
export function withActiveBuilding(settlement: Settlement, definitionId: string, slotId = 'slot-5'): Settlement {
  const result = placeBuildingInSlot(settlement, slotId, {
    id: `test-${definitionId}-${slotId}`,
    definitionId,
    slotId,
    status: 'active',
    turnsRemaining: 0,
    level: 1,
  });
  if (!result.ok) throw new Error(`withActiveBuilding: ${JSON.stringify(result.errors)}`);
  return result.value;
}

/** Сума записів журналу по кожному ресурсу. */
export function logTotals(log: readonly ResourceChange[]): ResourceStock {
  const totals = { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 };
  for (const entry of log) totals[entry.resource] += entry.amount;
  return totals;
}

/** Зміна запасу між двома станами по кожному ресурсу. */
export function stockDelta(before: ResourceStock, after: ResourceStock): ResourceStock {
  const delta = { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 };
  for (const type of RESOURCE_TYPES) delta[type] = after[type] - before[type];
  return delta;
}

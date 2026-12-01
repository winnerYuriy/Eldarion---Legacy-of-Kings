import { z } from 'zod';
import type { GameConfig } from '../../domain/config/gameConfig';
import {
  demolishBuilding,
  startConstruction,
  unlockSlot,
  upgradeSettlement,
} from '../../domain/construction/construction';
import { tradeResource } from '../../domain/economy/market';
import { resourceTypeSchema } from '../../domain/economy/resources';
import {
  allocateId,
  findSettlement,
  replaceSettlement,
  type GameState,
} from '../../domain/game/gameState';
import { assignWorkersToBuilding, unassignWorkersFromBuilding } from '../../domain/settlement/operations';
import type { Settlement } from '../../domain/settlement/settlement';
import { domainError } from '../../domain/shared/errors';
import { fail, ok, type Result } from '../../domain/shared/result';
import { idSchema, positiveIntSchema } from '../../domain/shared/schema';

const settlementCommand = { settlementId: idSchema };

/** Команди гравця (TECHNICAL_DESIGN.md §7). Перелік розширюється поетапно. */
export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('AssignWorker'), ...settlementCommand, buildingId: idSchema, count: positiveIntSchema }),
  z.object({ type: z.literal('UnassignWorker'), ...settlementCommand, buildingId: idSchema, count: positiveIntSchema }),
  z.object({ type: z.literal('StartConstruction'), ...settlementCommand, slotId: idSchema, definitionId: idSchema }),
  z.object({ type: z.literal('UnlockSlot'), ...settlementCommand, slotId: idSchema }),
  z.object({ type: z.literal('DemolishBuilding'), ...settlementCommand, buildingId: idSchema }),
  z.object({ type: z.literal('UpgradeSettlement'), ...settlementCommand }),
  z.object({
    type: z.literal('TradeResource'),
    ...settlementCommand,
    resource: resourceTypeSchema,
    direction: z.enum(['buy', 'sell']),
    quantity: positiveIntSchema,
  }),
]);
export type Command = z.infer<typeof commandSchema>;

/** Префікс ID нових споруд; стартові мають вигляд `building-N`, тож колізій немає. */
const NEW_BUILDING_ID_PREFIX = 'bld';

/** Знаходить поселення активного гравця або повертає помилку. */
function playerSettlement(state: GameState, settlementId: string): Result<Settlement> {
  const settlement = findSettlement(state, settlementId);
  if (!settlement) {
    return fail(domainError('SETTLEMENT_NOT_FOUND', { settlementId }));
  }
  if (settlement.ownerId !== state.activePlayerId) {
    return fail(domainError('NOT_OWNER', { settlementId, playerId: state.activePlayerId }));
  }
  return ok(settlement);
}

function applyToSettlement(state: GameState, command: Command, settlement: Settlement, config: GameConfig): Result<GameState> {
  const withSettlement = (result: Result<Settlement>, base: GameState = state): Result<GameState> =>
    result.ok ? ok(replaceSettlement(base, result.value)) : result;

  switch (command.type) {
    case 'AssignWorker':
      return withSettlement(assignWorkersToBuilding(settlement, command.buildingId, command.count, config));
    case 'UnassignWorker':
      return withSettlement(unassignWorkersFromBuilding(settlement, command.buildingId, command.count));
    case 'StartConstruction': {
      const allocated = allocateId(state, NEW_BUILDING_ID_PREFIX);
      return withSettlement(
        startConstruction(settlement, command.slotId, command.definitionId, allocated.id, config),
        allocated.state,
      );
    }
    case 'UnlockSlot':
      return withSettlement(unlockSlot(settlement, command.slotId, config));
    case 'DemolishBuilding': {
      const outcome = demolishBuilding(settlement, command.buildingId, config);
      return outcome.ok ? ok(replaceSettlement(state, outcome.value.settlement)) : outcome;
    }
    case 'UpgradeSettlement':
      return withSettlement(upgradeSettlement(settlement, config));
    case 'TradeResource':
      return withSettlement(tradeResource(settlement, command.resource, command.direction, command.quantity, config));
  }
}

/**
 * Виконує команду (TECHNICAL_DESIGN.md §7):
 * 1) перевіряє вхідні дані; 2) перевіряє доменні передумови;
 * 3) застосовує зміну атомарно — новий стан або помилки, старий стан не змінюється;
 * 4) повертає типізований результат; 5) не залежить від UI.
 */
export function executeCommand(state: GameState, input: unknown, config: GameConfig): Result<GameState> {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      domainError('INVALID_COMMAND', {
        issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      }),
    );
  }
  const command = parsed.data;

  const target = playerSettlement(state, command.settlementId);
  if (!target.ok) return target;

  return applyToSettlement(state, command, target.value, config);
}

import { z } from 'zod';
import type { GameConfig } from '../../domain/config/gameConfig';
import { findSettlement, replaceSettlement, type GameState } from '../../domain/game/gameState';
import { assignWorkersToBuilding, unassignWorkersFromBuilding } from '../../domain/settlement/operations';
import type { Settlement } from '../../domain/settlement/settlement';
import { domainError } from '../../domain/shared/errors';
import { fail, ok, type Result } from '../../domain/shared/result';
import { idSchema, positiveIntSchema } from '../../domain/shared/schema';

/** Команди гравця (TECHNICAL_DESIGN.md §7). Перелік розширюється поетапно. */
export const commandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('AssignWorker'),
    settlementId: idSchema,
    buildingId: idSchema,
    count: positiveIntSchema,
  }),
  z.object({
    type: z.literal('UnassignWorker'),
    settlementId: idSchema,
    buildingId: idSchema,
    count: positiveIntSchema,
  }),
]);
export type Command = z.infer<typeof commandSchema>;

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

  const updated =
    command.type === 'AssignWorker'
      ? assignWorkersToBuilding(target.value, command.buildingId, command.count, config)
      : unassignWorkersFromBuilding(target.value, command.buildingId, command.count);
  if (!updated.ok) return updated;

  return ok(replaceSettlement(state, updated.value));
}

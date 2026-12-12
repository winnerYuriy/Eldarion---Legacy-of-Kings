import { z } from 'zod';
import { battleActionCommand, closeBattleCommand, startBattleCommand } from '../battle/battleCommands';
import { queueEquipmentOrder } from '../../domain/army/equipmentProduction';
import { garrisonOf, transferStack } from '../../domain/army/garrison';
import { queueRecruitment } from '../../domain/army/recruitment';
import { upgradeStack } from '../../domain/army/unitUpgrade';
import type { GameConfig } from '../../domain/config/gameConfig';
import {
  demolishBuilding,
  constructBuilding,
  unlockSlot,
  upgradeBuilding,
  upgradeSettlement,
} from '../../domain/construction/construction';
import { resolveEvent, updateCampaign } from '../../domain/campaign/campaign';
import { tradeResource } from '../../domain/economy/market';
import { resourceTypeSchema } from '../../domain/economy/resources';
import {
  allocateId,
  findArmy,
  findSettlement,
  replaceSettlement,
  type GameState,
} from '../../domain/game/gameState';
import { moveArmy } from '../../domain/world/movement';
import { assignWorkersToBuilding, unassignWorkersFromBuilding } from '../../domain/settlement/operations';
import type { Settlement } from '../../domain/settlement/settlement';
import { domainError } from '../../domain/shared/errors';
import { fail, ok, type Result } from '../../domain/shared/result';
import { idSchema, nonNegativeIntSchema, positiveIntSchema } from '../../domain/shared/schema';

const settlementCommand = { settlementId: idSchema };

/** Команди поселення: виконуються над конкретним поселенням гравця. */
const settlementCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('AssignWorker'), ...settlementCommand, buildingId: idSchema, count: positiveIntSchema }),
  z.object({ type: z.literal('UnassignWorker'), ...settlementCommand, buildingId: idSchema, count: positiveIntSchema }),
  z.object({ type: z.literal('StartConstruction'), ...settlementCommand, slotId: idSchema, definitionId: idSchema }),
  z.object({ type: z.literal('UnlockSlot'), ...settlementCommand, slotId: idSchema }),
  z.object({ type: z.literal('DemolishBuilding'), ...settlementCommand, buildingId: idSchema }),
  z.object({ type: z.literal('UpgradeBuilding'), ...settlementCommand, buildingId: idSchema }),
  z.object({ type: z.literal('UpgradeSettlement'), ...settlementCommand }),
  z.object({
    type: z.literal('TradeResource'),
    ...settlementCommand,
    resource: resourceTypeSchema,
    direction: z.enum(['buy', 'sell']),
    quantity: positiveIntSchema,
  }),
  z.object({
    type: z.literal('QueueEquipment'),
    ...settlementCommand,
    buildingId: idSchema,
    equipmentId: idSchema,
    quantity: positiveIntSchema,
  }),
  z.object({ type: z.literal('QueueRecruitment'), ...settlementCommand, unitTypeId: idSchema, count: positiveIntSchema }),
  z.object({ type: z.literal('TransferStack'), ...settlementCommand, stackId: idSchema }),
  z.object({ type: z.literal('UpgradeStack'), ...settlementCommand, stackId: idSchema }),
]);
type SettlementCommand = z.infer<typeof settlementCommandSchema>;

/** Команди глобальної карти (TECHNICAL_DESIGN.md §7). */
const moveArmyCommandSchema = z.object({
  type: z.literal('MoveArmy'),
  armyId: idSchema,
  x: nonNegativeIntSchema,
  y: nonNegativeIntSchema,
});

/** Команди битви (TECHNICAL_DESIGN.md §7, §10). */
const battleCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('StartBattle'), armyId: idSchema, x: nonNegativeIntSchema, y: nonNegativeIntSchema }),
  z.object({ type: z.literal('MoveBattleUnit'), stackId: idSchema, x: nonNegativeIntSchema, y: nonNegativeIntSchema }),
  z.object({ type: z.literal('AttackBattleUnit'), stackId: idSchema, targetId: idSchema }),
  z.object({ type: z.literal('DefendBattleUnit'), stackId: idSchema }),
  z.object({ type: z.literal('EndBattleUnitActivation'), stackId: idSchema }),
  z.object({ type: z.literal('CloseBattle') }),
]);
type BattleCommand = z.infer<typeof battleCommandSchema>;

/** Відповідь на подію місії (Етап 7): закрити вікно або обрати варіант. */
const resolveEventCommandSchema = z.object({
  type: z.literal('ResolveEvent'),
  eventId: idSchema,
  choiceId: idSchema.nullable().default(null),
});

/** Команди гравця (TECHNICAL_DESIGN.md §7). Перелік розширюється поетапно. */
export const commandSchema = z.union([settlementCommandSchema, moveArmyCommandSchema, battleCommandSchema, resolveEventCommandSchema]);
export type Command = z.infer<typeof commandSchema>;

/** Префікс ID нових споруд; стартові мають вигляд `building-N`, тож колізій немає. */
const NEW_BUILDING_ID_PREFIX = 'bld';
/** Префікс ID замовлень спорядження й найму. */
const ORDER_ID_PREFIX = 'order';

function applyBattleCommand(state: GameState, command: BattleCommand, config: GameConfig): Result<GameState> {
  switch (command.type) {
    case 'StartBattle':
      return startBattleCommand(state, command.armyId, { x: command.x, y: command.y }, config);
    case 'MoveBattleUnit':
      return battleActionCommand(state, { type: 'move', stackId: command.stackId, to: { x: command.x, y: command.y } }, config);
    case 'AttackBattleUnit':
      return battleActionCommand(state, { type: 'attack', stackId: command.stackId, targetId: command.targetId }, config);
    case 'DefendBattleUnit':
      return battleActionCommand(state, { type: 'defend', stackId: command.stackId }, config);
    case 'EndBattleUnitActivation':
      return battleActionCommand(state, { type: 'wait', stackId: command.stackId }, config);
    case 'CloseBattle':
      return closeBattleCommand(state);
  }
}

const BATTLE_COMMAND_TYPES: ReadonlySet<string> = new Set(battleCommandSchema.options.map((option) => option.shape.type.value));
const isBattleCommand = (command: Command): command is BattleCommand => BATTLE_COMMAND_TYPES.has(command.type);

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

function applyToSettlement(
  state: GameState,
  command: SettlementCommand,
  settlement: Settlement,
  config: GameConfig,
): Result<GameState> {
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
        constructBuilding(settlement, command.slotId, command.definitionId, allocated.id, config),
        allocated.state,
      );
    }
    case 'UnlockSlot':
      return withSettlement(unlockSlot(settlement, command.slotId, config));
    case 'DemolishBuilding': {
      const outcome = demolishBuilding(settlement, command.buildingId, config);
      return outcome.ok ? ok(replaceSettlement(state, outcome.value.settlement)) : outcome;
    }
    case 'UpgradeBuilding':
      return withSettlement(upgradeBuilding(settlement, command.buildingId, config));
    case 'UpgradeSettlement':
      return withSettlement(upgradeSettlement(settlement, config));
    case 'TradeResource':
      return withSettlement(tradeResource(settlement, command.resource, command.direction, command.quantity, config));
    case 'QueueEquipment': {
      const allocated = allocateId(state, ORDER_ID_PREFIX);
      return withSettlement(
        queueEquipmentOrder(settlement, command.buildingId, command.equipmentId, command.quantity, allocated.id, config),
        allocated.state,
      );
    }
    case 'QueueRecruitment': {
      const allocated = allocateId(state, ORDER_ID_PREFIX);
      const garrison = garrisonOf(state, settlement)?.unitStacks ?? [];
      return withSettlement(
        queueRecruitment(settlement, garrison, command.unitTypeId, command.count, allocated.id, config),
        allocated.state,
      );
    }
    case 'TransferStack':
      return transferStack(state, settlement.id, command.stackId, config);
    case 'UpgradeStack':
      return upgradeStack(state, settlement.id, command.stackId, config);
  }
}

/**
 * Виконує команду (TECHNICAL_DESIGN.md §7):
 * 1) перевіряє вхідні дані; 2) перевіряє доменні передумови;
 * 3) застосовує зміну атомарно — новий стан або помилки, старий стан не змінюється;
 * 4) повертає типізований результат; 5) не залежить від UI.
 */
/**
 * Виконує команду гравця й одразу перевіряє сценарій: ціль, виконана дією чи битвою,
 * зараховується негайно, і так само негайно настає перемога (SCENARIO_01.md §5.1).
 */
export function executeCommand(state: GameState, input: unknown, config: GameConfig): Result<GameState> {
  const result = applyCommand(state, input, config);
  return result.ok ? ok(updateCampaign(result.value, config)) : result;
}

function applyCommand(state: GameState, input: unknown, config: GameConfig): Result<GameState> {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      domainError('INVALID_COMMAND', {
        issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      }),
    );
  }
  const command = parsed.data;

  if (command.type === 'ResolveEvent') return resolveEvent(state, command.eventId, command.choiceId, config);
  // Після перемоги чи поразки лишається тільки закрити вікно битви (I-27).
  if (state.campaign.result !== 'inProgress' && command.type !== 'CloseBattle') {
    return fail(domainError('CAMPAIGN_OVER', { result: state.campaign.result }));
  }
  if (isBattleCommand(command)) return applyBattleCommand(state, command, config);
  // Поки триває битва (або відкрито її результат), решта дій недоступна.
  if (state.activeBattle) return fail(domainError('BATTLE_IN_PROGRESS', { battleId: state.activeBattle.id }));

  if (command.type === 'MoveArmy') {
    const army = findArmy(state, command.armyId);
    if (!army) return fail(domainError('ARMY_NOT_FOUND', { armyId: command.armyId }));
    if (army.ownerId !== state.activePlayerId) {
      return fail(domainError('NOT_OWNER', { armyId: army.id, playerId: state.activePlayerId }));
    }
    const moved = moveArmy(state, army.id, { x: command.x, y: command.y }, config);
    return moved.ok ? ok(moved.value.state) : moved;
  }

  const target = playerSettlement(state, command.settlementId);
  if (!target.ok) return target;

  return applyToSettlement(state, command, target.value, config);
}

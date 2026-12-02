import { craftingWorkers, equipmentOrderTurns, orderEtas, ordersOf } from '../../domain/army/equipmentProduction';
import { garrisonOf, heroArmyIn } from '../../domain/army/garrison';
import { pendingRecruits, recruitmentAccessErrors, recruitmentOrders } from '../../domain/army/recruitment';
import { stackCountAfterMerge } from '../../domain/army/stacks';
import type { UnitStack } from '../../domain/army/unitStack';
import { armyFoodDemand, armyGoldUpkeep } from '../../domain/army/upkeep';
import { findBuildingDefinition, type GameConfig } from '../../domain/config/gameConfig';
import {
  buildingAvailabilityErrors,
  demolishRefund,
  slotUnlockCost,
  upgradeRequirements,
} from '../../domain/construction/construction';
import { hasActiveMarket, remainingTradeLimit } from '../../domain/economy/market';
import {
  RESOURCE_TYPES,
  canAfford,
  missingResources,
  type ResourceBundle,
  type ResourceType,
} from '../../domain/economy/resources';
import { findHero, findSettlement, type GameState } from '../../domain/game/gameState';
import { assignedTo } from '../../domain/population/population';
import { housingCapacity, storageCapacity } from '../../domain/settlement/capacity';
import { activeBuildings, type Settlement } from '../../domain/settlement/settlement';
import type { DomainErrorCode } from '../../domain/shared/errors';
import type { Id, Tier } from '../../domain/shared/schema';
import { economyContextFor } from '../turn/economyPhase';

/*
 * Запит GetSettlementQuery (TECHNICAL_DESIGN.md §7): готова до показу модель поселення.
 * Усі розрахунки (місткість, вартості, доступність) робить домен — UI лише відображає.
 */

export interface ResourceView {
  readonly type: ResourceType;
  readonly amount: number;
  readonly capacity: number;
}

export interface SlotBuildingView {
  readonly id: Id;
  readonly definitionId: Id;
  readonly status: 'constructing' | 'active';
  readonly turnsRemaining: number;
  readonly workers: number;
  readonly maxWorkers: number;
  readonly canAddWorker: boolean;
  readonly canRemoveWorker: boolean;
  readonly demolishable: boolean;
  readonly refund: ResourceBundle;
  /** Замовлення в черзі будівлі — знесення їх скасує (I-25). */
  readonly pendingOrders: number;
}

export interface SlotView {
  readonly id: Id;
  readonly index: number;
  readonly state: 'locked' | 'empty' | 'building';
  readonly unlockQueued: boolean;
  readonly building: SlotBuildingView | null;
}

export interface BuildOptionView {
  readonly definitionId: Id;
  readonly tier: Tier;
  readonly cost: ResourceBundle;
  readonly buildTime: number;
  readonly maxWorkers: number;
  /** Можна поставити в чергу просто зараз (у вільний відкритий слот). */
  readonly available: boolean;
  /** Причини, з яких будівля недоступна, крім слота. */
  readonly blockedBy: readonly DomainErrorCode[];
  readonly missing: ResourceBundle;
}

export interface QueueEntryView {
  readonly kind: 'build' | 'unlockSlot' | 'upgradeTier';
  /** ID визначення будівлі, номер слота або цільовий рівень — залежно від `kind`. */
  readonly target: string;
  readonly turnsRemaining: number;
  readonly inProgress: boolean;
}

export interface UpgradeView {
  readonly targetTier: Tier | null;
  readonly maxTierReached: boolean;
  readonly queued: boolean;
  readonly cost: ResourceBundle;
  readonly time: number;
  readonly activeBuildings: number;
  readonly minActiveBuildings: number;
  readonly missingBuildingIds: readonly Id[];
  readonly requiresStoryCondition: boolean;
  readonly affordable: boolean;
  readonly canStart: boolean;
}

export interface MarketOfferView {
  readonly resource: ResourceType;
  readonly sell: number;
  readonly buy: number;
  readonly remaining: number;
}

export interface StackView {
  readonly id: Id;
  readonly unitTypeId: Id;
  readonly count: number;
  readonly morale: number;
}

export interface RecruitOptionView {
  readonly unitTypeId: Id;
  readonly tier: Tier;
  readonly hp: number;
  readonly attack: number;
  readonly armor: number;
  readonly movement: number;
  readonly range: number;
  /** Вартість одного бійця. */
  readonly recruitCost: ResourceBundle;
  readonly equipmentId: Id | null;
  /** Скільки потрібного спорядження на складі. */
  readonly equipmentStock: number;
  /** Найбільше замовлення, яке можна поставити просто зараз (0 — жодного). */
  readonly maxCount: number;
  readonly available: boolean;
  readonly blockedBy: readonly DomainErrorCode[];
  /** Будівлі (ID визначень), яких бракує для найму. */
  readonly missingBuildings: readonly Id[];
}

export interface RecipeView {
  readonly equipmentId: Id;
  /** Витрати на один предмет. */
  readonly cost: ResourceBundle;
  readonly time: number;
  readonly stock: number;
  /** Найбільше замовлення за наявних ресурсів (0 — жодного). */
  readonly maxQuantity: number;
}

/** Замовлення в черзі казарми чи кузні: спорядження або найм (I-25). */
export interface WorkshopOrderView {
  readonly id: Id;
  readonly kind: 'equipment' | 'recruitment';
  /** ID спорядження або типу юніта — залежно від `kind`. */
  readonly itemId: Id;
  readonly amount: number;
  /** Ходів до готовності з урахуванням черги; null — черга стоїть. */
  readonly turnsRemaining: number | null;
  readonly inProgress: boolean;
}

/** Казарма чи кузня: чим займається будівля (GAME_BALANCE.md §7.1, §8.1). */
export interface WorkshopView {
  readonly buildingId: Id;
  readonly definitionId: Id;
  readonly recruits: boolean;
  /** Працівники, що виготовляють спорядження (казарма — завжди 2). */
  readonly workers: number;
  readonly recipes: readonly RecipeView[];
  readonly queue: readonly WorkshopOrderView[];
  readonly queueLimit: number;
  readonly queueFull: boolean;
}

export interface ArmyView {
  readonly garrison: readonly StackView[];
  /** Армія героя: present — чи стоїть у фортеці (лише тоді можна передавати загони). */
  readonly hero: { readonly name: string; readonly present: boolean; readonly stacks: readonly StackView[] } | null;
  readonly stackLimit: number;
  readonly minRecruitCount: number;
  readonly maxStackSize: number;
  readonly maxOrderQuantity: number;
  readonly equipment: readonly { readonly equipmentId: Id; readonly count: number }[];
  readonly recruitmentQueue: readonly {
    readonly id: Id;
    readonly unitTypeId: Id;
    readonly count: number;
    /** Ходів до прибуття; null — черга казарми стоїть. */
    readonly turnsRemaining: number | null;
  }[];
  /** Утримання всіх армій гравця за хід. */
  readonly upkeep: { readonly food: number; readonly gold: number };
  readonly recruitOptions: readonly RecruitOptionView[];
  readonly workshops: readonly WorkshopView[];
}

export interface SettlementView {
  readonly id: Id;
  readonly name: string;
  readonly tier: Tier;
  readonly turn: number;
  readonly resources: readonly ResourceView[];
  readonly population: { readonly civilians: number; readonly unemployed: number; readonly housing: number };
  readonly slots: readonly SlotView[];
  readonly buildOptions: readonly BuildOptionView[];
  readonly unlock: { readonly cost: ResourceBundle; readonly affordable: boolean };
  readonly queue: readonly QueueEntryView[];
  readonly queueLimit: number;
  readonly queueFull: boolean;
  readonly upgrade: UpgradeView;
  readonly market: { readonly active: boolean; readonly limit: number; readonly offers: readonly MarketOfferView[] };
  readonly army: ArmyView;
}

function slotViews(settlement: Settlement, config: GameConfig): SlotView[] {
  return settlement.slots.map((slot) => {
    const unlockQueued = settlement.constructionQueue.some((t) => t.kind === 'unlockSlot' && t.slotId === slot.id);
    const instance = slot.buildingId === null ? undefined : settlement.buildings.find((b) => b.id === slot.buildingId);
    if (!instance) {
      return { id: slot.id, index: slot.index, state: slot.unlocked ? 'empty' : 'locked', unlockQueued, building: null };
    }
    const definition = findBuildingDefinition(config, instance.definitionId);
    const workers = assignedTo(settlement.population, instance.id);
    const maxWorkers = definition?.maxWorkers ?? 0;
    const active = instance.status === 'active';
    return {
      id: slot.id,
      index: slot.index,
      state: 'building',
      unlockQueued,
      building: {
        id: instance.id,
        definitionId: instance.definitionId,
        status: instance.status,
        turnsRemaining: instance.turnsRemaining,
        workers,
        maxWorkers,
        canAddWorker: active && workers < maxWorkers && settlement.population.unemployed > 0,
        canRemoveWorker: workers > 0,
        demolishable: active && (definition?.demolishable ?? false),
        refund: definition ? demolishRefund(definition, config) : {},
        pendingOrders: ordersOf(settlement, instance.id).length,
      },
    };
  });
}

function buildOptions(settlement: Settlement, config: GameConfig, queueFull: boolean): BuildOptionView[] {
  // Будівлі з нульовим часом (ратуша) існують від початку й не будуються.
  return config.buildings
    .filter((definition) => definition.buildTime > 0)
    .map((definition) => {
      const blockedBy: DomainErrorCode[] = buildingAvailabilityErrors(settlement, definition).map((e) => e.code);
      if (queueFull) blockedBy.push('QUEUE_FULL');
      const missing = missingResources(settlement.resources, definition.cost);
      if (Object.keys(missing).length > 0) blockedBy.push('INSUFFICIENT_RESOURCES');
      return {
        definitionId: definition.id,
        tier: definition.tier,
        cost: definition.cost,
        buildTime: definition.buildTime,
        maxWorkers: definition.maxWorkers,
        available: blockedBy.length === 0,
        blockedBy,
        missing,
      };
    });
}

function queueViews(settlement: Settlement): QueueEntryView[] {
  return settlement.constructionQueue.map((task, index) => {
    let target: string;
    switch (task.kind) {
      case 'build':
        target = settlement.buildings.find((b) => b.id === task.buildingId)?.definitionId ?? task.buildingId;
        break;
      case 'unlockSlot':
        target = String(settlement.slots.find((s) => s.id === task.slotId)?.index ?? task.slotId);
        break;
      case 'upgradeTier':
        target = String(task.targetTier);
        break;
    }
    return { kind: task.kind, target, turnsRemaining: task.turnsRemaining, inProgress: index === 0 };
  });
}

function upgradeView(settlement: Settlement, config: GameConfig, queueFull: boolean): UpgradeView {
  const queued = settlement.constructionQueue.some((t) => t.kind === 'upgradeTier');
  const requirements = upgradeRequirements(settlement, config);
  const maxTierReached = !requirements || settlement.tier >= config.construction.maxSettlementTier;
  if (!requirements) {
    return {
      targetTier: null, maxTierReached: true, queued, cost: {}, time: 0, activeBuildings: 0,
      minActiveBuildings: 0, missingBuildingIds: [], requiresStoryCondition: false, affordable: false, canStart: false,
    };
  }
  const affordable = canAfford(settlement.resources, requirements.cost);
  const requirementsMet =
    requirements.activeBuildings >= requirements.minActiveBuildings &&
    requirements.missingBuildingIds.length === 0 &&
    !requirements.requiresStoryCondition;
  return {
    ...requirements,
    maxTierReached,
    queued,
    affordable,
    canStart: !maxTierReached && !queued && !queueFull && affordable && requirementsMet,
  };
}

/** Тривалість замовлення спорядження для показу в інтерфейсі (GAME_BALANCE.md §7.1). */
export function orderTurns(recipeTime: number, quantity: number, workers: number): number {
  return workers > 0 ? equipmentOrderTurns(recipeTime, quantity, workers) : 0;
}

/** Скільки разів вистачить запасу на вартість (Infinity — вартість порожня). */
function affordableTimes(stock: Settlement['resources'], cost: ResourceBundle): number {
  let times = Infinity;
  for (const type of RESOURCE_TYPES) {
    const amount = cost[type];
    if (amount) times = Math.min(times, Math.floor(stock[type] / amount));
  }
  return times;
}

const stackView = ({ id, unitTypeId, count, morale }: UnitStack): StackView => ({ id, unitTypeId, count, morale });

function recruitOptions(settlement: Settlement, garrison: readonly UnitStack[], config: GameConfig): RecruitOptionView[] {
  const rules = config.army;
  const pending = pendingRecruits(settlement);
  const fits = (unitTypeId: Id, count: number) =>
    stackCountAfterMerge(garrison, [...pending, { unitTypeId, count }], rules.maxStackSize) <= rules.maxStacksPerArmy;

  return config.units.map((unit) => {
    const access = recruitmentAccessErrors(settlement, unit);
    const blockedBy: DomainErrorCode[] = access.map((e) => e.code);
    const missingBuildings = access.flatMap((e) =>
      e.code === 'RECRUITMENT_BUILDING_REQUIRED' && typeof e.details?.buildingId === 'string' ? [e.details.buildingId] : [],
    );
    const barracks = activeBuildings(settlement).find((b) => b.definitionId === unit.recruitedAt);
    if (barracks && ordersOf(settlement, barracks.id).length >= rules.maxOrdersPerBuilding) blockedBy.push('QUEUE_FULL');
    const equipmentStock = unit.equipmentId === null ? Infinity : (settlement.equipment[unit.equipmentId] ?? 0);
    const affordable = affordableTimes(settlement.resources, unit.recruitCost);
    if (settlement.population.unemployed < rules.minRecruitCount) blockedBy.push('NOT_ENOUGH_FREE_WORKERS');
    if (equipmentStock < rules.minRecruitCount) blockedBy.push('NOT_ENOUGH_EQUIPMENT');
    if (affordable < rules.minRecruitCount) blockedBy.push('INSUFFICIENT_RESOURCES');
    if (!fits(unit.id, rules.minRecruitCount)) blockedBy.push('ARMY_STACK_LIMIT');

    let maxCount = Math.min(rules.maxStackSize, settlement.population.unemployed, equipmentStock, affordable);
    // Ліміт загонів: найбільше замовлення, що ще вміщується в гарнізон.
    while (maxCount >= rules.minRecruitCount && !fits(unit.id, maxCount)) maxCount -= 1;
    const available = blockedBy.length === 0 && maxCount >= rules.minRecruitCount;
    return {
      unitTypeId: unit.id,
      tier: unit.tier,
      hp: unit.hp,
      attack: unit.attack,
      armor: unit.armor,
      movement: unit.movement,
      range: unit.range,
      recruitCost: unit.recruitCost,
      equipmentId: unit.equipmentId,
      equipmentStock: Number.isFinite(equipmentStock) ? equipmentStock : 0,
      maxCount: available ? maxCount : 0,
      available,
      blockedBy,
      missingBuildings,
    };
  });
}

function workshopViews(settlement: Settlement, config: GameConfig, etas: Map<Id, number | null>): WorkshopView[] {
  const rules = config.army;
  return settlement.buildings.flatMap((building) => {
    const definition = findBuildingDefinition(config, building.definitionId);
    if (building.status !== 'active' || !definition || (!definition.crafting && !definition.recruitment)) return [];
    const queue = ordersOf(settlement, building.id);
    return [
      {
        buildingId: building.id,
        definitionId: building.definitionId,
        recruits: definition.recruitment === true,
        workers: craftingWorkers(settlement, building, config),
        recipes: config.equipment
          .filter((recipe) => recipe.producedAt === building.definitionId)
          .map((recipe) => ({
            equipmentId: recipe.id,
            cost: recipe.cost,
            time: recipe.time,
            stock: settlement.equipment[recipe.id] ?? 0,
            maxQuantity: Math.min(rules.maxEquipmentOrderQuantity, affordableTimes(settlement.resources, recipe.cost)),
          })),
        queue: queue.map((order, index) => ({
          id: order.id,
          kind: order.kind,
          itemId: order.kind === 'equipment' ? order.equipmentId : order.unitTypeId,
          amount: order.kind === 'equipment' ? order.quantity : order.count,
          turnsRemaining: etas.get(order.id) ?? null,
          inProgress: index === 0,
        })),
        queueLimit: rules.maxOrdersPerBuilding,
        queueFull: queue.length >= rules.maxOrdersPerBuilding,
      },
    ];
  });
}

function armyView(state: GameState, settlement: Settlement, config: GameConfig): ArmyView {
  const rules = config.army;
  const garrison = garrisonOf(state, settlement)?.unitStacks ?? [];
  const heroInFort = heroArmyIn(state, settlement);
  const hero = state.heroes.find((h) => h.ownerId === settlement.ownerId);
  const heroArmy = heroInFort ?? (hero?.armyId ? state.armies.find((a) => a.id === hero.armyId) : undefined);
  const heroName = (heroInFort?.heroId ? findHero(state, heroInFort.heroId)?.name : undefined) ?? hero?.name;
  const armyStacks = economyContextFor(state, settlement, config).armyStacks;
  const food = armyFoodDemand(armyStacks, config);
  const etas = orderEtas(settlement, config);

  return {
    garrison: garrison.map(stackView),
    hero: heroName
      ? { name: heroName, present: heroInFort !== undefined, stacks: heroArmy?.unitStacks.map(stackView) ?? [] }
      : null,
    stackLimit: rules.maxStacksPerArmy,
    minRecruitCount: rules.minRecruitCount,
    maxStackSize: rules.maxStackSize,
    maxOrderQuantity: rules.maxEquipmentOrderQuantity,
    equipment: config.equipment.map((e) => ({ equipmentId: e.id, count: settlement.equipment[e.id] ?? 0 })),
    recruitmentQueue: recruitmentOrders(settlement).map(({ id, unitTypeId, count }) => ({
      id,
      unitTypeId,
      count,
      turnsRemaining: etas.get(id) ?? null,
    })),
    upkeep: { food: food.ok ? food.value : 0, gold: armyGoldUpkeep(armyStacks, config) },
    recruitOptions: recruitOptions(settlement, garrison, config),
    workshops: workshopViews(settlement, config, etas),
  };
}

export function getSettlementView(state: GameState, settlementId: Id, config: GameConfig): SettlementView | null {
  const settlement = findSettlement(state, settlementId);
  if (!settlement) return null;

  const capacity = storageCapacity(settlement, config);
  const queueFull = settlement.constructionQueue.length >= config.construction.maxQueueLength;
  const unlockCost = slotUnlockCost(settlement, config);
  const marketActive = hasActiveMarket(settlement, config);

  return {
    id: settlement.id,
    name: settlement.name,
    tier: settlement.tier,
    turn: state.turn,
    resources: RESOURCE_TYPES.map((type) => ({ type, amount: settlement.resources[type], capacity: capacity[type] })),
    population: {
      civilians: settlement.population.civilians,
      unemployed: settlement.population.unemployed,
      housing: housingCapacity(settlement, config),
    },
    slots: slotViews(settlement, config),
    buildOptions: buildOptions(settlement, config, queueFull),
    unlock: { cost: unlockCost, affordable: canAfford(settlement.resources, unlockCost) && !queueFull },
    queue: queueViews(settlement),
    queueLimit: config.construction.maxQueueLength,
    queueFull,
    upgrade: upgradeView(settlement, config, queueFull),
    market: {
      active: marketActive,
      limit: config.market.limitPerResourcePerTurn,
      offers: RESOURCE_TYPES.flatMap((resource) => {
        const price = config.market.prices[resource];
        return price ? [{ resource, ...price, remaining: remainingTradeLimit(settlement, resource, config) }] : [];
      }),
    },
    army: armyView(state, settlement, config),
  };
}

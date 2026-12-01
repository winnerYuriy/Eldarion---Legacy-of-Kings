import { armyFoodDemand, armyGoldUpkeep } from '../army/upkeep';
import type { UnitStack } from '../army/unitStack';
import { findBuildingDefinition, type GameConfig } from '../config/gameConfig';
import { housingCapacity, storageCapacity } from '../settlement/capacity';
import { activeBuildings, type Settlement } from '../settlement/settlement';
import type { Result } from '../shared/result';
import { ok } from '../shared/result';
import { ceilSafe, floorSafe } from '../shared/rounding';
import type { Id } from '../shared/schema';
import { applyDeficitPenalty, settlementProduction } from './production';
import type { ResourceBundle, ResourceStock, ResourceType } from './resources';

/** Причина зміни запасу (TECHNICAL_DESIGN.md §9: кожна зміна має причину). */
export type ResourceChangeReason =
  | 'production'
  | 'objectIncome'
  | 'goldIncome'
  | 'storageOverflow'
  | 'civilianFood'
  | 'armyFood'
  | 'armyUpkeep';

/** Запис журналу змін ресурсів. Сума записів дорівнює зміні запасу за фазу. */
export interface ResourceChange {
  readonly resource: ResourceType;
  /** Додатне — надходження, від'ємне — витрата або втрата. */
  readonly amount: number;
  readonly reason: ResourceChangeReason;
  /** Будівля-джерело, якщо є. */
  readonly sourceId?: Id;
}

export interface EconomyContext {
  /** Усі загони гравця, що утримуються цим поселенням (Етап 5). */
  readonly armyStacks: readonly UnitStack[];
  /** Герой має навичку «Управління» (GAME_BALANCE.md §13). */
  readonly hasManagementSkill: boolean;
  /** Дохід захоплених об'єктів карти, що зараховується в це поселення (§12). */
  readonly objectIncomes: readonly { readonly objectId: Id; readonly resource: ResourceType; readonly amount: number }[];
}

export const NO_ARMY_CONTEXT: EconomyContext = { armyStacks: [], hasManagementSkill: false, objectIncomes: [] };

export interface EconomyReport {
  readonly log: readonly ResourceChange[];
  /** Втрачене через переповнення складу — для попередження гравця. */
  readonly overflow: ResourceBundle;
  readonly food: {
    readonly produced: number;
    readonly civilianDemand: number;
    readonly armyDemand: number;
    readonly consumed: number;
  };
  /** Дефіцит їжі: штраф виробництву, зупинка приросту, мораль −5 (§3.4). */
  readonly foodDeficit: boolean;
  readonly gold: { readonly income: number; readonly upkeepDue: number; readonly upkeepPaid: number };
  /** Нестача золота на утримання: мораль −5 (§3.5, I-17). */
  readonly goldDeficit: boolean;
  readonly populationGrowth: number;
}

export interface EconomyOutcome {
  readonly settlement: Settlement;
  readonly report: EconomyReport;
}

class Ledger {
  readonly log: ResourceChange[] = [];
  readonly overflow: ResourceBundle = {};
  readonly stock: ResourceStock;
  private readonly capacity: ResourceStock;

  constructor(stock: ResourceStock, capacity: ResourceStock) {
    this.stock = { ...stock };
    this.capacity = capacity;
  }

  /** Зараховує надходження в межах місткості; надлишок фіксується як втрата. */
  credit(resource: ResourceType, amount: number, reason: ResourceChangeReason, sourceId?: Id): void {
    if (amount <= 0) return;
    const room = Math.max(this.capacity[resource] - this.stock[resource], 0);
    const accepted = Math.min(amount, room);
    this.stock[resource] += accepted;
    this.record(resource, amount, reason, sourceId);
    const lost = amount - accepted;
    if (lost > 0) {
      this.overflow[resource] = (this.overflow[resource] ?? 0) + lost;
      this.record(resource, -lost, 'storageOverflow', sourceId);
    }
  }

  /** Списує скільки можливо; повертає фактично списане. */
  debit(resource: ResourceType, amount: number, reason: ResourceChangeReason): number {
    const paid = Math.min(amount, this.stock[resource]);
    this.stock[resource] -= paid;
    if (paid > 0) this.record(resource, -paid, reason);
    return paid;
  }

  private record(resource: ResourceType, amount: number, reason: ResourceChangeReason, sourceId?: Id) {
    this.log.push(sourceId === undefined ? { resource, amount, reason } : { resource, amount, reason, sourceId });
  }
}

function townHallIncome(settlement: Settlement, config: GameConfig, context: EconomyContext) {
  const incomes: { buildingId: Id; amount: number }[] = [];
  for (const building of activeBuildings(settlement)) {
    const goldIncome = findBuildingDefinition(config, building.definitionId)?.goldIncome;
    if (!goldIncome) continue;
    const base = goldIncome.base + Math.floor(settlement.population.civilians / goldIncome.perCivilians);
    const amount = context.hasManagementSkill
      ? floorSafe(base * config.economy.managementGoldMultiplier)
      : base;
    incomes.push({ buildingId: building.id, amount });
  }
  return incomes;
}

/**
 * Економічна фаза ходу для одного поселення (GAME_BALANCE.md §3, §5;
 * TECHNICAL_DESIGN.md §8, кроки 5–7 і 11). Чиста функція.
 *
 * Порядок:
 *  1. Виробництво будівель зі звільненням від штрафу (ферми) — у межах місткості.
 *  2. Дефіцит їжі: запас після кроку 1 менший за споживання.
 *     Їжу виробляють лише звільнені будівлі (перевіряє validateGameConfig),
 *     тож дефіцит визначається до решти виробництва без циклічної залежності.
 *  3. Решта виробництва; під час дефіциту — ×0.75 з округленням вниз для кожної будівлі.
 *  3a. Дохід захоплених об'єктів (це не будівлі — штраф дефіциту не діє).
 *  4. Дохід ратуші (податки; штраф дефіциту не застосовується).
 *  5. Споживання їжі: спершу цивільні, потім армія. За нестачі запас стає 0.
 *  6. Грошове утримання армії. За нестачі запас стає 0 (I-17).
 *  7. Приріст населення, якщо немає дефіциту, виробництво їжі перевищило
 *     споживання і є вільне житло.
 */
export function resolveSettlementEconomy(
  settlement: Settlement,
  config: GameConfig,
  context: EconomyContext = NO_ARMY_CONTEXT,
): Result<EconomyOutcome> {
  const armyFood = armyFoodDemand(context.armyStacks, config);
  if (!armyFood.ok) return armyFood;

  const rules = config.economy;
  const civilians = settlement.population.civilians;
  const civilianDemand = ceilSafe(civilians / rules.civiliansPerFood);
  const armyDemand = armyFood.value;
  const totalFoodDemand = civilianDemand + armyDemand;

  const ledger = new Ledger(settlement.resources, storageCapacity(settlement, config));
  const productions = settlementProduction(settlement, config);
  let foodProduced = 0;

  // 1. Звільнені від штрафу будівлі.
  for (const production of productions.filter((p) => p.deficitExempt)) {
    ledger.credit(production.resource, production.amount, 'production', production.buildingId);
    if (production.resource === 'food') foodProduced += production.amount;
  }

  // 2. Дефіцит їжі.
  const foodDeficit = ledger.stock.food < totalFoodDemand;

  // 3. Решта виробництва.
  for (const production of productions.filter((p) => !p.deficitExempt)) {
    const amount = foodDeficit
      ? applyDeficitPenalty(production.amount, rules.foodDeficitProductionMultiplier)
      : production.amount;
    ledger.credit(production.resource, amount, 'production', production.buildingId);
  }

  // 3a. Дохід захоплених об'єктів.
  for (const income of context.objectIncomes) {
    ledger.credit(income.resource, income.amount, 'objectIncome', income.objectId);
  }

  // 4. Дохід ратуші.
  let goldIncome = 0;
  for (const income of townHallIncome(settlement, config, context)) {
    ledger.credit('gold', income.amount, 'goldIncome', income.buildingId);
    goldIncome += income.amount;
  }

  // 5. Споживання їжі.
  const consumed =
    ledger.debit('food', civilianDemand, 'civilianFood') + ledger.debit('food', armyDemand, 'armyFood');

  // 6. Утримання армії.
  const upkeepDue = armyGoldUpkeep(context.armyStacks, config);
  const upkeepPaid = ledger.debit('gold', upkeepDue, 'armyUpkeep');

  // 7. Приріст населення.
  const housing = housingCapacity(settlement, config);
  const populationGrowth =
    !foodDeficit && foodProduced > totalFoodDemand && civilians < housing
      ? Math.min(rules.populationGrowthPerTurn, housing - civilians)
      : 0;

  return ok({
    settlement: {
      ...settlement,
      resources: ledger.stock,
      population: {
        ...settlement.population,
        civilians: civilians + populationGrowth,
        unemployed: settlement.population.unemployed + populationGrowth,
      },
    },
    report: {
      log: ledger.log,
      overflow: ledger.overflow,
      food: { produced: foodProduced, civilianDemand, armyDemand, consumed },
      foodDeficit,
      gold: { income: goldIncome, upkeepDue, upkeepPaid },
      goldDeficit: upkeepPaid < upkeepDue,
      populationGrowth,
    },
  });
}

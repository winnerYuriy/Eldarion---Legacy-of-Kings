import { z } from 'zod';
import { equipmentDefinitionSchema, type EquipmentDefinition } from '../army/equipmentDefinition';
import { unitDefinitionSchema, type UnitDefinition } from '../army/unitDefinition';
import { buildingDefinitionSchema, type BuildingDefinition } from '../construction/buildingDefinition';
import {
  settlementTierSchema,
  slotUnlockSchema,
  type SettlementTier,
} from '../construction/settlementTier';
import { constructionRulesSchema } from '../construction/constructionRules';
import { economyRulesSchema } from '../economy/economyRules';
import { marketRulesSchema } from '../economy/marketRules';
import { resourceDefinitionSchema } from '../economy/resourceDefinition';
import { RESOURCE_TYPES, resourceStockSchema } from '../economy/resources';
import { domainError, type DomainError } from '../shared/errors';
import { fail, fromErrors, type Result } from '../shared/result';
import {
  gridPositionSchema,
  idSchema,
  nonNegativeIntSchema,
  tierSchema,
  type Id,
} from '../shared/schema';

/**
 * Стартове поселення (GAME_BALANCE.md §2, §3.1; SCENARIO_01.md §3.3).
 * Будівлі займають слоти по порядку, починаючи з першого.
 */
export const startingSettlementSchema = z.object({
  id: idSchema,
  ownerId: idSchema,
  name: z.string().min(1),
  position: gridPositionSchema,
  tier: tierSchema,
  resources: resourceStockSchema,
  civilians: nonNegativeIntSchema,
  buildings: z.array(
    z.object({
      definitionId: idSchema,
      workers: nonNegativeIntSchema,
    }),
  ),
});
export type StartingSettlement = z.infer<typeof startingSettlementSchema>;

/** Повна конфігурація гри (TECHNICAL_DESIGN.md §13). */
export const gameConfigSchema = z.object({
  economy: economyRulesSchema,
  construction: constructionRulesSchema,
  market: marketRulesSchema,
  resources: z.array(resourceDefinitionSchema),
  buildings: z.array(buildingDefinitionSchema),
  settlementTiers: z.array(settlementTierSchema),
  slotUnlock: slotUnlockSchema,
  equipment: z.array(equipmentDefinitionSchema),
  units: z.array(unitDefinitionSchema),
  startingSettlement: startingSettlementSchema,
});
export type GameConfig = z.infer<typeof gameConfigSchema>;
/** Сирі дані конфігурації до валідації (для `satisfies` у файлах конфігурацій). */
export type GameConfigInput = z.input<typeof gameConfigSchema>;

export function findBuildingDefinition(config: GameConfig, id: Id): BuildingDefinition | undefined {
  return config.buildings.find((definition) => definition.id === id);
}

export function findSettlementTier(config: GameConfig, tier: number): SettlementTier | undefined {
  return config.settlementTiers.find((entry) => entry.tier === tier);
}

export function findEquipmentDefinition(
  config: GameConfig,
  id: Id,
): EquipmentDefinition | undefined {
  return config.equipment.find((definition) => definition.id === id);
}

export function findUnitDefinition(config: GameConfig, id: Id): UnitDefinition | undefined {
  return config.units.find((definition) => definition.id === id);
}

function duplicateIds(collection: string, ids: readonly (string | number)[]): DomainError[] {
  const seen = new Set<string | number>();
  const reported = new Set<string | number>();
  const errors: DomainError[] = [];
  for (const id of ids) {
    if (seen.has(id) && !reported.has(id)) {
      errors.push(domainError('CONFIG_DUPLICATE_ID', { collection, id }));
      reported.add(id);
    }
    seen.add(id);
  }
  return errors;
}

function brokenReference(from: string, field: string, target: string, id: Id): DomainError {
  return domainError('CONFIG_BROKEN_REFERENCE', { from, field, target, id });
}

function ruleViolation(rule: string, details: Record<string, unknown> = {}): DomainError {
  return domainError('CONFIG_RULE_VIOLATION', { rule, ...details });
}

function checkUniqueness(config: GameConfig): DomainError[] {
  return [
    ...duplicateIds('resources', config.resources.map((r) => r.id)),
    ...duplicateIds('buildings', config.buildings.map((b) => b.id)),
    ...duplicateIds('settlementTiers', config.settlementTiers.map((t) => t.tier)),
    ...duplicateIds('equipment', config.equipment.map((e) => e.id)),
    ...duplicateIds('units', config.units.map((u) => u.id)),
  ];
}

function checkResources(config: GameConfig): DomainError[] {
  const defined = new Set<string>(config.resources.map((r) => r.id));
  return RESOURCE_TYPES.filter((type) => !defined.has(type)).map((type) =>
    ruleViolation('every resource type has a definition', { resource: type }),
  );
}

function checkTiers(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const tiers = [...config.settlementTiers].sort((a, b) => a.tier - b.tier);
  tiers.forEach((entry, index) => {
    if (entry.tier !== index + 1) {
      errors.push(ruleViolation('tiers are consecutive from 1', { tier: entry.tier }));
    }
    if (entry.openSlotsAtStart > entry.totalSlots) {
      errors.push(ruleViolation('openSlotsAtStart <= totalSlots', { tier: entry.tier }));
    }
    if (entry.tier === 1 && entry.upgrade !== undefined) {
      errors.push(ruleViolation('tier 1 has no upgrade'));
    }
    if (entry.tier > 1 && entry.upgrade === undefined) {
      errors.push(ruleViolation('tiers above 1 define an upgrade', { tier: entry.tier }));
    }
    const previous = tiers[index - 1];
    if (previous && entry.totalSlots < previous.totalSlots) {
      errors.push(ruleViolation('totalSlots do not decrease with tier', { tier: entry.tier }));
    }
  });
  return errors;
}

function checkReferences(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const buildingById = new Map(config.buildings.map((b) => [b.id, b]));
  const equipmentIds = new Set(config.equipment.map((e) => e.id));

  for (const entry of config.settlementTiers) {
    for (const id of entry.upgrade?.requiredBuildingIds ?? []) {
      if (!buildingById.has(id)) {
        errors.push(brokenReference(`settlementTiers[${entry.tier}]`, 'upgrade.requiredBuildingIds', 'buildings', id));
      }
    }
  }

  for (const equipment of config.equipment) {
    const producer = buildingById.get(equipment.producedAt);
    if (!producer) {
      errors.push(brokenReference(`equipment.${equipment.id}`, 'producedAt', 'buildings', equipment.producedAt));
    } else if (!producer.crafting) {
      errors.push(ruleViolation('equipment producer has crafting', { equipment: equipment.id, building: producer.id }));
    }
  }

  for (const unit of config.units) {
    if (unit.equipmentId !== null && !equipmentIds.has(unit.equipmentId)) {
      errors.push(brokenReference(`units.${unit.id}`, 'equipmentId', 'equipment', unit.equipmentId));
    }
    const recruiter = buildingById.get(unit.recruitedAt);
    if (!recruiter) {
      errors.push(brokenReference(`units.${unit.id}`, 'recruitedAt', 'buildings', unit.recruitedAt));
    } else if (!recruiter.recruitment) {
      errors.push(ruleViolation('unit recruiter has recruitment', { unit: unit.id, building: recruiter.id }));
    }
  }

  return errors;
}

function checkBuildings(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  for (const building of config.buildings) {
    if (building.output && building.maxWorkers === 0) {
      errors.push(ruleViolation('producing building accepts workers', { building: building.id }));
    }
    // Дефіцит їжі визначається до виробництва нефермерських будівель
    // (settlementEconomy), тож їжу можуть виробляти лише звільнені від штрафу.
    if (building.output?.resource === 'food' && !building.output.deficitExempt) {
      errors.push(ruleViolation('food producers are deficitExempt', { building: building.id }));
    }
    if (building.crafting && building.crafting.fixedWorkers === undefined && building.maxWorkers === 0) {
      errors.push(ruleViolation('crafting building has workers', { building: building.id }));
    }
  }
  return errors;
}

function checkConstructionAndMarket(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  if (!findSettlementTier(config, config.construction.maxSettlementTier)) {
    errors.push(ruleViolation('maxSettlementTier is a defined tier', {
      tier: config.construction.maxSettlementTier,
    }));
  }
  if (config.market.prices.gold !== undefined) {
    errors.push(ruleViolation('gold is not tradable on the market'));
  }
  for (const [resource, price] of Object.entries(config.market.prices)) {
    if (price.buy < price.sell) {
      errors.push(ruleViolation('market buy price >= sell price', { resource }));
    }
  }
  return errors;
}

function checkStartingSettlement(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const start = config.startingSettlement;
  const tier = findSettlementTier(config, start.tier);
  if (!tier) {
    return [brokenReference('startingSettlement', 'tier', 'settlementTiers', String(start.tier))];
  }
  if (start.buildings.length > tier.openSlotsAtStart) {
    errors.push(ruleViolation('starting buildings fit into open slots', {
      buildings: start.buildings.length,
      openSlots: tier.openSlotsAtStart,
    }));
  }

  let workers = 0;
  let housing = 0;
  const counts = new Map<Id, number>();
  start.buildings.forEach((entry, index) => {
    const definition = findBuildingDefinition(config, entry.definitionId);
    if (!definition) {
      errors.push(brokenReference(`startingSettlement.buildings[${index}]`, 'definitionId', 'buildings', entry.definitionId));
      return;
    }
    if (definition.tier > start.tier) {
      errors.push(ruleViolation('starting building tier <= settlement tier', { building: definition.id }));
    }
    if (entry.workers > definition.maxWorkers) {
      errors.push(ruleViolation('starting workers <= maxWorkers', {
        building: definition.id,
        workers: entry.workers,
        maxWorkers: definition.maxWorkers,
      }));
    }
    workers += entry.workers;
    housing += definition.housing ?? 0;
    counts.set(definition.id, (counts.get(definition.id) ?? 0) + 1);
  });

  for (const [id, count] of counts) {
    const limit = findBuildingDefinition(config, id)?.maxPerSettlement;
    if (limit !== undefined && count > limit) {
      errors.push(ruleViolation('maxPerSettlement', { building: id, count, limit }));
    }
  }
  if (workers > start.civilians) {
    errors.push(ruleViolation('starting workers <= civilians', { workers, civilians: start.civilians }));
  }
  if (start.civilians > housing) {
    errors.push(ruleViolation('starting civilians <= housing', { civilians: start.civilians, housing }));
  }
  return errors;
}

/**
 * Перевіряє конфігурацію перед запуском гри (TECHNICAL_DESIGN.md §13):
 * структуру, унікальність ID, посилання, невід'ємність вартостей
 * та допустимість характеристик.
 */
export function validateGameConfig(raw: unknown): Result<GameConfig> {
  const parsed = gameConfigSchema.safeParse(raw);
  if (!parsed.success) {
    return fail(
      domainError('CONFIG_SCHEMA_INVALID', {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      }),
    );
  }
  const config = parsed.data;
  const uniquenessErrors = checkUniqueness(config);
  if (uniquenessErrors.length > 0) {
    // Пошук за ID неоднозначний, тож подальші перевірки не мають сенсу.
    return fromErrors(config, uniquenessErrors);
  }
  return fromErrors(config, [
    ...checkResources(config),
    ...checkTiers(config),
    ...checkReferences(config),
    ...checkBuildings(config),
    ...checkConstructionAndMarket(config),
    ...checkStartingSettlement(config),
  ]);
}

import { z } from 'zod';
import { armyRulesSchema } from '../army/armyRules';
import { BATTLE_TERRAINS, BATTLE_TERRAIN_LEGEND, battleRulesSchema } from '../battle/battleRules';
import { equipmentDefinitionSchema, type EquipmentDefinition } from '../army/equipmentDefinition';
import { unitDefinitionSchema, type UnitDefinition } from '../army/unitDefinition';
import { buildingDefinitionSchema, type BuildingDefinition } from '../construction/buildingDefinition';
import {
  settlementTierSchema,
  slotUnlockSchema,
  type SettlementTier,
} from '../construction/settlementTier';
import { ROAD_SYMBOL, TERRAIN_LEGEND, scenarioSchema } from '../campaign/scenario';
import type { CampaignCondition, CampaignEffect } from '../campaign/campaignDefinition';
import { DIFFICULTIES, difficultyRulesSchema } from '../campaign/difficulty';
import { buildingLevelsSchema } from '../construction/buildingLevelRules';
import { constructionRulesSchema } from '../construction/constructionRules';
import { economyRulesSchema } from '../economy/economyRules';
import { marketRulesSchema } from '../economy/marketRules';
import { resourceDefinitionSchema } from '../economy/resourceDefinition';
import { RESOURCE_TYPES, resourceStockSchema } from '../economy/resources';
import { domainError, type DomainError } from '../shared/errors';
import {
  TERRAIN_TYPES,
  worldObjectDefinitionSchema,
  worldRulesSchema,
  type WorldObjectDefinition,
} from '../world/world';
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
  buildingLevels: buildingLevelsSchema,
  market: marketRulesSchema,
  army: armyRulesSchema,
  battle: battleRulesSchema,
  difficulty: difficultyRulesSchema,
  resources: z.array(resourceDefinitionSchema),
  buildings: z.array(buildingDefinitionSchema),
  settlementTiers: z.array(settlementTierSchema),
  slotUnlock: slotUnlockSchema,
  equipment: z.array(equipmentDefinitionSchema),
  units: z.array(unitDefinitionSchema),
  startingSettlement: startingSettlementSchema,
  world: worldRulesSchema,
  worldObjects: z.array(worldObjectDefinitionSchema),
  scenario: scenarioSchema,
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

export function findWorldObjectDefinition(config: GameConfig, id: Id): WorldObjectDefinition | undefined {
  return config.worldObjects.find((definition) => definition.id === id);
}

export function findUnitDefinition(config: GameConfig, id: Id): UnitDefinition | undefined {
  return config.units.find((definition) => definition.id === id);
}

/** Покращена версія юніта (I-28); undefined — немає або це вже вона. */
export function findUnitUpgrade(config: GameConfig, id: Id): UnitDefinition | undefined {
  return config.units.find((definition) => definition.upgradeOf === id);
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
    ...duplicateIds('worldObjects', config.worldObjects.map((o) => o.id)),
    ...duplicateIds('scenario.objects', config.scenario.objects.map((o) => o.id)),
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
    for (const required of unit.requiredBuildings) {
      if (!buildingById.has(required)) errors.push(brokenReference(`units.${unit.id}`, 'requiredBuildings', 'buildings', required));
    }
    if (unit.upgradeOf !== null) {
      const base = findUnitDefinition(config, unit.upgradeOf);
      if (!base) errors.push(brokenReference(`units.${unit.id}`, 'upgradeOf', 'units', unit.upgradeOf));
      else if (base.upgradeOf !== null) errors.push(ruleViolation('only base units have upgrades', { unit: unit.id }));
      if (findUnitUpgrade(config, unit.upgradeOf) !== unit) errors.push(ruleViolation('one upgrade per unit', { unit: unit.upgradeOf }));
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
  const levels = config.buildingLevels;
  for (const [name, factors] of [
    ['workerFactor', levels.workerFactor],
    ['storageFactor', levels.storageFactor],
    ['marketLimitFactor', levels.marketLimitFactor],
  ] as const) {
    if (factors.length !== levels.maxLevel) {
      errors.push(ruleViolation('building level factors cover every level', { name, length: factors.length }));
    }
  }
  if (levels.upgradeCostFactor.length !== levels.maxLevel - 1 || levels.upgradeExtraCost.length !== levels.maxLevel - 1) {
    errors.push(ruleViolation('upgrade costs cover levels 2..maxLevel'));
  }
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

/** Узгодженість правил війська (GAME_BALANCE.md §8.1; I-25). */
function checkArmy(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const { minRecruitCount, maxStackSize, maxStacksPerArmy, maxRecruitCountByLevel } = config.army;
  if (maxRecruitCountByLevel.length !== config.buildingLevels.maxLevel) errors.push(ruleViolation('recruit limit covers every building level'));
  if (maxRecruitCountByLevel.some((limit) => limit < minRecruitCount)) errors.push(ruleViolation('recruit limit >= minRecruitCount'));
  if (minRecruitCount > maxStackSize) errors.push(ruleViolation('minRecruitCount <= maxStackSize'));
  const armies = [config.scenario.playerArmy.stacks, ...config.scenario.objects.flatMap((o) => (o.guard ? [o.guard.stacks] : []))];
  for (const stacks of armies) {
    if (stacks.length > maxStacksPerArmy) errors.push(ruleViolation('scenario army stacks <= maxStacksPerArmy', { stacks: stacks.length }));
    for (const stack of stacks) {
      if (stack.count > maxStackSize) errors.push(ruleViolation('scenario stack count <= maxStackSize', { count: stack.count }));
    }
  }
  return errors;
}

/** Бойові карти й місцевість (GAME_BALANCE.md §9.8, §10; I-26). */
function checkBattle(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const rules = config.battle;
  for (const terrain of BATTLE_TERRAINS) {
    if (!(terrain in rules.terrain)) errors.push(ruleViolation('battle terrain has rules', { terrain }));
  }
  if (rules.deployColumns * 2 > rules.width) errors.push(ruleViolation('deploy zones do not overlap'));
  const templateIds = new Set(rules.templates.map((t) => t.id));
  for (const id of [...Object.values(rules.templateByTerrain), rules.settlementTemplate]) {
    if (!templateIds.has(id)) errors.push(brokenReference('battle', 'template', 'battle.templates', id));
  }
  const passable = (symbol: string | undefined) => {
    const terrain = symbol === undefined ? undefined : BATTLE_TERRAIN_LEGEND[symbol];
    return terrain !== undefined && rules.terrain[terrain]?.extraMoveCost !== null;
  };
  for (const template of rules.templates) {
    if (template.rows.length !== rules.height || template.rows.some((row) => row.length !== rules.width)) {
      errors.push(ruleViolation('battle template matches map size', { template: template.id }));
      continue;
    }
    template.rows.forEach((row, y) => {
      [...row].forEach((symbol, x) => {
        if (!(symbol in BATTLE_TERRAIN_LEGEND)) errors.push(ruleViolation('known battle terrain symbol', { template: template.id, x, y, symbol }));
        const inZone = x < rules.deployColumns || x >= rules.width - rules.deployColumns;
        if (inZone && !passable(symbol)) errors.push(ruleViolation('deploy zone is passable', { template: template.id, x, y }));
      });
    });
  }
  if (rules.deployColumns * rules.height < config.army.maxStacksPerArmy) {
    errors.push(ruleViolation('deploy zone fits an army'));
  }
  return errors;
}

function checkScenario(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const { map } = config.scenario;
  const rowsOk = (rows: readonly string[]) => rows.length === map.height && rows.every((r) => r.length === map.width);
  if (!rowsOk(map.terrainRows)) errors.push(ruleViolation('terrain rows match map size'));
  if (!rowsOk(map.roadRows)) errors.push(ruleViolation('road rows match map size'));
  const legend = new Set(Object.keys(TERRAIN_LEGEND));
  map.terrainRows.forEach((row, y) => {
    [...row].forEach((symbol, x) => {
      if (!legend.has(symbol)) errors.push(ruleViolation('known terrain symbol', { x, y, symbol }));
    });
  });
  map.roadRows.forEach((row, y) => {
    [...row].forEach((symbol, x) => {
      if (symbol !== ROAD_SYMBOL && symbol !== '.') errors.push(ruleViolation('known road symbol', { x, y, symbol }));
    });
  });
  for (const terrain of TERRAIN_TYPES) {
    if (!(terrain in config.world.terrainCosts)) errors.push(ruleViolation('terrain has movement cost', { terrain }));
  }

  const passable = (x: number, y: number) => {
    const terrain = TERRAIN_LEGEND[map.terrainRows[y]?.[x] ?? ''];
    return terrain !== undefined && config.world.terrainCosts[terrain] !== null;
  };
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height;
  const unitIds = new Set(config.units.map((u) => u.id));
  const occupied = new Set<string>();
  const checkPlace = (what: string, x: number, y: number) => {
    if (!inside(x, y) || !passable(x, y)) errors.push(ruleViolation('placed on a passable cell inside the map', { what, x, y }));
    const key = x + ',' + y;
    if (occupied.has(key)) errors.push(ruleViolation('one object per cell', { what, x, y }));
    occupied.add(key);
  };

  const start = config.startingSettlement.position;
  checkPlace('startingSettlement', start.x, start.y);
  for (const object of config.scenario.objects) {
    checkPlace(object.id, object.position.x, object.position.y);
    const definition = findWorldObjectDefinition(config, object.definitionId);
    if (!definition) errors.push(brokenReference('scenario.objects.' + object.id, 'definitionId', 'worldObjects', object.definitionId));
    for (const stack of object.guard?.stacks ?? []) {
      if (!unitIds.has(stack.unitTypeId)) errors.push(brokenReference('scenario.objects.' + object.id, 'guard.unitTypeId', 'units', stack.unitTypeId));
    }
  }
  for (const stack of config.scenario.playerArmy.stacks) {
    if (!unitIds.has(stack.unitTypeId)) errors.push(brokenReference('scenario.playerArmy', 'unitTypeId', 'units', stack.unitTypeId));
  }
  if (config.world.armySizeThresholds.small >= config.world.armySizeThresholds.medium) {
    errors.push(ruleViolation('army size thresholds: small < medium'));
  }
  if (config.scenario.playerId !== config.startingSettlement.ownerId) {
    errors.push(ruleViolation('scenario player owns the starting settlement'));
  }
  return errors;
}

/** Цілі й події місії посилаються на наявні об'єкти, юніти й цілі (SCENARIO_01.md §5–§7). */
function checkCampaign(config: GameConfig): DomainError[] {
  const errors: DomainError[] = [];
  const campaign = config.scenario.campaign;
  const objects = new Set(config.scenario.objects.map((o) => o.id));
  const objectives = new Set(campaign.objectives.map((o) => o.id));
  const units = new Set(config.units.map((u) => u.id));
  const spawned = new Set(campaign.events.flatMap((e) => [...e.effects, ...e.choices.flatMap((c) => c.effects)]).flatMap((x) => (x.type === 'spawnArmy' ? [x.armyId] : [])));
  errors.push(...duplicateIds('scenario.campaign.objectives', campaign.objectives.map((o) => o.id)));
  errors.push(...duplicateIds('scenario.campaign.events', campaign.events.map((e) => e.id)));
  for (const difficulty of DIFFICULTIES) {
    const { turn } = config.difficulty[difficulty].banditUpgrade;
    if (turn > campaign.maxTurns) errors.push(ruleViolation('bandit upgrade turn <= maxTurns', { difficulty, turn }));
  }
  if (!campaign.objectives.some((o) => o.required)) errors.push(ruleViolation('campaign has a required objective'));

  const checkCondition = (from: string, condition: CampaignCondition) => {
    if ((condition.type === 'objectOwned' || condition.type === 'objectGuarded') && !objects.has(condition.objectId)) {
      errors.push(brokenReference(from, 'objectId', 'scenario.objects', condition.objectId));
    }
    if (condition.type === 'armyDefeated' && !spawned.has(condition.armyId)) {
      errors.push(brokenReference(from, 'armyId', 'spawnArmy', condition.armyId));
    }
    if (condition.type === 'settlementTier' && !findSettlementTier(config, condition.tier)) {
      errors.push(brokenReference(from, 'tier', 'settlementTiers', String(condition.tier)));
    }
  };
  const checkEffect = (from: string, effect: CampaignEffect) => {
    if (effect.type === 'activateObjective' && !objectives.has(effect.objectiveId)) {
      errors.push(brokenReference(from, 'objectiveId', 'objectives', effect.objectiveId));
    }
    if (effect.type === 'spawnArmy') {
      if (!objects.has(effect.objectId)) errors.push(brokenReference(from, 'objectId', 'scenario.objects', effect.objectId));
      for (const stack of effect.stacks) {
        if (!units.has(stack.unitTypeId)) errors.push(brokenReference(from, 'unitTypeId', 'units', stack.unitTypeId));
      }
    }
  };

  for (const objective of campaign.objectives) checkCondition('scenario.campaign.objectives.' + objective.id, objective.condition);
  for (const event of campaign.events) {
    const from = 'scenario.campaign.events.' + event.id;
    event.requires.forEach((condition) => checkCondition(from, condition));
    event.effects.forEach((effect) => checkEffect(from, effect));
    event.choices.forEach((choice) => choice.effects.forEach((effect) => checkEffect(from, effect)));
    const trigger = event.trigger;
    if (trigger.type === 'objectiveCompleted' && !objectives.has(trigger.objectiveId)) {
      errors.push(brokenReference(from, 'trigger.objectiveId', 'objectives', trigger.objectiveId));
    }
    if (trigger.type === 'armyNearUndefended' && !spawned.has(trigger.armyId)) {
      errors.push(brokenReference(from, 'trigger.armyId', 'spawnArmy', trigger.armyId));
    }
    if (trigger.type === 'turn' && trigger.turn > campaign.maxTurns) {
      errors.push(ruleViolation('event turn within the campaign', { event: event.id, turn: trigger.turn }));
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
    ...checkScenario(config),
    ...checkArmy(config),
    ...checkBattle(config),
    ...checkCampaign(config),
    ...checkStartingSettlement(config),
  ]);
}

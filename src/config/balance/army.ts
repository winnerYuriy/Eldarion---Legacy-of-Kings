import type { GameConfigInput } from '../../domain/config/gameConfig';

/** Найм, загони й черги спорядження (GAME_BALANCE.md §7.1, §8.1, §9.6; I-25). */
export const army = {
  minRecruitCount: 5,
  maxStackSize: 20,
  maxRecruitCountByLevel: [20, 20, 40],
  upgradedUnitsLevel: 2,
  recruitTime: 1,
  recruitMorale: 70,
  maxStacksPerArmy: 6,
  maxOrdersPerBuilding: 3,
  maxEquipmentOrderQuantity: 20,
} satisfies GameConfigInput['army'];

/** Рецепти спорядження (GAME_BALANCE.md §7). */
export const equipment = [
  { id: 'spear', producedAt: 'barracks', cost: { wood: 2 }, time: 1 },
  { id: 'bow', producedAt: 'barracks', cost: { wood: 2 }, time: 1 },
  { id: 'sword', producedAt: 'forge', cost: { iron: 2, wood: 1 }, time: 2 },
  { id: 'shield', producedAt: 'forge', cost: { wood: 1, iron: 1 }, time: 1 },
  { id: 'crossbow', producedAt: 'forge', cost: { wood: 2, iron: 1 }, time: 2 },
  // Не потрібен жодному юніту MVP; лишається в конфігурації (GAME_BALANCE.md §7).
  { id: 'light_armor', producedAt: 'forge', cost: { iron: 3 }, time: 2 },
] satisfies GameConfigInput['equipment'];

/** Базові воїни; характеристики на одного бійця (GAME_BALANCE.md §8). Рівень II — казарма + кузня (I-25). */
const baseUnits = [
  {
    id: 'militia' as const,
    tier: 1,
    hp: 10,
    attack: 3,
    armor: 1,
    movement: 3,
    range: 1,
    recruitCost: { gold: 8 },
    foodPerTurn: 0.5,
    equipmentId: null,
    recruitedAt: 'barracks',
  },
  {
    id: 'spearman' as const,
    tier: 1,
    hp: 14,
    attack: 5,
    armor: 2,
    movement: 3,
    range: 1,
    recruitCost: { gold: 18 },
    foodPerTurn: 0.5,
    equipmentId: 'spear',
    recruitedAt: 'barracks',
  },
  {
    id: 'archer' as const,
    tier: 1,
    hp: 10,
    attack: 4,
    armor: 1,
    movement: 3,
    range: 4,
    recruitCost: { gold: 20 },
    foodPerTurn: 0.5,
    equipmentId: 'bow',
    recruitedAt: 'barracks',
  },
  {
    id: 'swordsman' as const,
    tier: 2,
    hp: 16,
    attack: 6,
    armor: 3,
    movement: 3,
    range: 1,
    recruitCost: { gold: 22 },
    foodPerTurn: 0.5,
    equipmentId: 'sword',
    recruitedAt: 'barracks',
    requiredBuildings: ['forge'],
  },
  {
    id: 'crossbowman' as const,
    tier: 2,
    hp: 12,
    attack: 6,
    armor: 2,
    movement: 2,
    range: 5,
    recruitCost: { gold: 28 },
    foodPerTurn: 0.5,
    equipmentId: 'crossbow',
    recruitedAt: 'barracks',
    requiredBuildings: ['forge'],
  },
  {
    id: 'shieldbearer' as const,
    tier: 2,
    hp: 14,
    attack: 4,
    armor: 4,
    movement: 2,
    range: 1,
    recruitCost: { gold: 16 },
    foodPerTurn: 0.5,
    equipmentId: 'shield',
    recruitedAt: 'barracks',
    requiredBuildings: ['forge'],
  },
] satisfies GameConfigInput['units'];

/**
 * Покращені воїни казарми II+ (GAME_BALANCE.md §8.2; I-28). Спорядження, їжа, рівень
 * і потрібні будівлі — як у базового; змінюються лише ці числа.
 */
const upgrades = {
  militia: { hp: 13, attack: 4, armor: 2, range: 1, recruitCost: { gold: 12 } },
  spearman: { hp: 18, attack: 6, armor: 3, range: 1, recruitCost: { gold: 26 } },
  archer: { hp: 12, attack: 5, armor: 2, range: 5, recruitCost: { gold: 28 } },
  swordsman: { hp: 20, attack: 7, armor: 4, range: 1, recruitCost: { gold: 31 } },
  crossbowman: { hp: 15, attack: 7, armor: 3, range: 6, recruitCost: { gold: 39 } },
  shieldbearer: { hp: 18, attack: 5, armor: 5, range: 1, recruitCost: { gold: 22 } },
} as const;

/** Усі військові юніти: базові й покращені (ID — `<базовий>_2`). */
export const units: GameConfigInput['units'] = [
  ...baseUnits,
  ...baseUnits.map((unit) => ({ ...unit, ...upgrades[unit.id], id: `${unit.id}_2`, upgradeOf: unit.id })),
];

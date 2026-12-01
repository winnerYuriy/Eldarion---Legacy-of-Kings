import type { GameConfigInput } from '../../domain/config/gameConfig';

/**
 * Рівні поселення та слоти (GAME_BALANCE.md §4, §6).
 * У MVP реалізується лише перехід I → II; рівні III–IV — тільки конфігурація (B-03).
 */
export const settlementTiers = [
  { tier: 1, totalSlots: 8, openSlotsAtStart: 5 },
  {
    tier: 2,
    totalSlots: 10,
    openSlotsAtStart: 7,
    upgrade: {
      cost: { gold: 250, wood: 100, stone: 80, iron: 20 },
      time: 4,
      minActiveBuildings: 4,
      requiredBuildingIds: ['town_hall', 'barracks'],
      requiresStoryCondition: false,
    },
  },
  {
    tier: 3,
    totalSlots: 13,
    openSlotsAtStart: 10,
    upgrade: {
      cost: { gold: 500, wood: 150, stone: 180, iron: 60 },
      time: 6,
      minActiveBuildings: 7,
      requiredBuildingIds: ['warehouse'],
      requiresStoryCondition: false,
    },
  },
  {
    tier: 4,
    totalSlots: 16,
    openSlotsAtStart: 13,
    upgrade: {
      cost: { gold: 1000, wood: 250, stone: 300, iron: 120 },
      time: 8,
      minActiveBuildings: 10,
      requiredBuildingIds: [],
      requiresStoryCondition: true,
    },
  },
] satisfies GameConfigInput['settlementTiers'];

/** Відкриття заблокованих слотів (GAME_BALANCE.md §4.1): 60/20, 90/30, 135/45… */
export const slotUnlock = {
  baseCost: { gold: 60, wood: 20 },
  time: 1,
  growthFactor: 1.5,
} satisfies GameConfigInput['slotUnlock'];

/** Будівельна черга, межа рівня в MVP і повернення при демонтажі (GAME_BALANCE.md §4.2, §5.2, B-03). */
export const construction = {
  maxQueueLength: 3,
  maxSettlementTier: 2,
  demolishRefundRate: 0.5,
} satisfies GameConfigInput['construction'];

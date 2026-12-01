import type { GameConfigInput } from '../../domain/config/gameConfig';

/** Економічні параметри (GAME_BALANCE.md §3.2–§3.5, §13). */
export const economy = {
  civiliansPerFood: 5,
  soldiersPerGold: 4,
  populationGrowthPerTurn: 2,
  foodDeficitProductionMultiplier: 0.75,
  managementGoldMultiplier: 1.1,
} satisfies GameConfigInput['economy'];

/** Ресурси та базова місткість складу (GAME_BALANCE.md §2, §5.3). */
export const resources = [
  { id: 'gold', baseCapacity: 1000 },
  { id: 'wood', baseCapacity: 100 },
  { id: 'stone', baseCapacity: 100 },
  { id: 'iron', baseCapacity: 75 },
  { id: 'food', baseCapacity: 200 },
] satisfies GameConfigInput['resources'];

/** Ринок (GAME_BALANCE.md §5.4): купівля вдвічі дорожча за продаж; золото не торгується. */
export const market = {
  limitPerResourcePerTurn: 50,
  prices: {
    wood: { sell: 4, buy: 8 },
    stone: { sell: 4, buy: 8 },
    iron: { sell: 10, buy: 20 },
    food: { sell: 2, buy: 4 },
  },
} satisfies GameConfigInput['market'];

import type { GameConfigInput } from '../../domain/config/gameConfig';

/** Ресурси та базова місткість складу (GAME_BALANCE.md §2, §5.3). */
export const resources = [
  { id: 'gold', baseCapacity: 1000 },
  { id: 'wood', baseCapacity: 100 },
  { id: 'stone', baseCapacity: 100 },
  { id: 'iron', baseCapacity: 75 },
  { id: 'food', baseCapacity: 200 },
] satisfies GameConfigInput['resources'];

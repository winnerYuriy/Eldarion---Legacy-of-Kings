import type { GameConfigInput } from '../../domain/config/gameConfig';

/**
 * Стартове поселення: ресурси (GAME_BALANCE.md §2), населення та будівлі
 * (§3.1, B-06), назва й позиція фортеці (SCENARIO_01.md §3.3).
 * Вільні мешканці = 40 − (10 + 5 + 5) = 20.
 */
export const startingSettlement = {
  id: 'fort_ashford',
  ownerId: 'player',
  name: 'Ешфорд',
  position: { x: 6, y: 18 },
  tier: 1,
  resources: { gold: 500, wood: 100, stone: 60, iron: 35, food: 180 },
  civilians: 40,
  buildings: [
    { definitionId: 'town_hall', workers: 0 },
    { definitionId: 'farm', workers: 10 },
    { definitionId: 'sawmill', workers: 5 },
    { definitionId: 'quarry', workers: 5 },
  ],
} satisfies GameConfigInput['startingSettlement'];

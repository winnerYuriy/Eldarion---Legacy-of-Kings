import type { GameConfigInput } from '../../domain/config/gameConfig';

/**
 * Місія 1 «Вигнанець» (SCENARIO_01.md §3–§4).
 *
 * Легенда: `.` рівнина, `f` ліс, `h` пагорби, `s` болото, `m` гори, `w` річка,
 * `d` брід, `b` міст. Дороги — окремий шар: `=` дорога.
 * Фортеця Ешфорд (3, 9) задається в `startingSettlement`.
 */
export const scenario01 = {
  id: 'scenario_01_exile',
  playerId: 'player',
  map: {
    width: 24,
    height: 18,
    //            x: 0         1         2
    //               012345678901234567890123
    terrainRows: [
      'ffffffffwfffffffffmmmmmm', // 0
      'ffffffffwfffffffffmmmmmm', // 1
      'ffffffffwfffffffffmmmmmm', // 2
      'ffffffffdfffhhhhhhmmmmmm', // 3  брід (8, 3)
      'ffffffffwfffhhhhhhmmmmmm', // 4
      'ffffffffwfffhhhhhhmmmmmm', // 5
      '........w...hhhhhhmmmmmm', // 6
      '........w...hhhhhh......', // 7
      '........w...............', // 8
      '........b...............', // 9  міст (8, 9)
      '........w........hhhhhhh', // 10
      '........w........hhhhhhh', // 11
      '........w........hhhhhhh', // 12
      '........w....ssssshhhhhh', // 13
      '........w.ff.ssssshhhhhh', // 14
      '.ff.....w.ff.ssssshhhhhh', // 15
      '.ff.....w.ff.sssss......', // 16
      '........w....sssss......', // 17
    ],
    roadRows: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '..............=.........', // дорога до шахти
      '..............=.........',
      '..............=.........',
      '...====================.', // головний шлях на схід через міст
      '....................=...', // дорога до лігва
      '....................=...',
      '....................=...',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
  },
  hero: {
    id: 'hero-player',
    skills: ['tactics', 'logistics', 'management'],
    defaultName: 'Северин',
  },
  playerArmy: {
    id: 'army-player',
    stacks: [{ unitTypeId: 'militia', count: 8 }],
  },
  startingMorale: 70,
  objects: [
    {
      id: 'stone_outcrop',
      definitionId: 'site_stone',
      position: { x: 5, y: 14 },
      ownerId: null,
      guard: null,
    },
    {
      id: 'lumber_camp',
      definitionId: 'site_wood',
      position: { x: 11, y: 3 },
      ownerId: 'bandits',
      guard: { ownerId: 'bandits', stacks: [{ unitTypeId: 'militia', count: 6 }] },
    },
    {
      id: 'iron_mine',
      definitionId: 'site_iron',
      position: { x: 14, y: 6 },
      ownerId: 'bandits',
      guard: {
        ownerId: 'bandits',
        stacks: [
          { unitTypeId: 'militia', count: 8 },
          { unitTypeId: 'archer', count: 4 },
        ],
      },
    },
    {
      id: 'bandit_lair',
      definitionId: 'bandit_camp',
      position: { x: 20, y: 12 },
      ownerId: 'bandits',
      guard: {
        ownerId: 'bandits',
        stacks: [
          { unitTypeId: 'militia', count: 12 },
          { unitTypeId: 'spearman', count: 8 },
          { unitTypeId: 'archer', count: 6 },
        ],
      },
    },
  ],
} satisfies GameConfigInput['scenario'];

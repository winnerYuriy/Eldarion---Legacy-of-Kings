import type { GameConfigInput } from '../../domain/config/gameConfig';

/**
 * Місія 1 «Вигнанець» (SCENARIO_01.md §3–§4).
 *
 * Легенда: `.` рівнина, `f` ліс, `h` пагорби, `s` болото, `m` гори, `w` річка,
 * `d` брід, `b` міст. Дороги — окремий шар: `=` дорога.
 * Фортеця Ешфорд (6, 18) задається в `startingSettlement`.
 */
export const scenario01 = {
  id: 'scenario_01_exile',
  playerId: 'player',
  map: {
    width: 48,
    height: 36,
    // Згенеровано: node tools/generate-scenario01-map.mjs (зони — SCENARIO_01.md §3).
    //               x: 0         1         2         3         4
    //                  012345678901234567890123456789012345678901234567
    terrainRows: [
      'ff.....ffffffffffwf.....ffff........mm.mmmmmmmmm', // 0
      'fffffffffffffffffwfff..ffffff.......mmmmmmmmmmmm', // 1
      'ffffffff..ffff..fwffffffffff........mmmmmmmmm...', // 2
      'fffffff....fff..fwfffffffff.........mmmmmmmmmm.m', // 3
      'fffffff....fffffwwffffffffff........m.mmmmmmmm.m', // 4
      'fff..ff....ffffww....fffffff...........mmmm.mmmm', // 5
      'fffff...fffffffdd.....ffffff.....hhhh...mm...mmm', // 6
      'fffff..ffffffff.wf....fffffhhhhhhhhhh..mmm...mmm', // 7
      'ffffffffffffffffwwf...fffhhhhhhhhhhhmmmmmmmmmmmm', // 8
      'fffffffffffffffffwf...fffhhhhhhhhh.hhmmmmmmm...m', // 9
      'fff.ffffffffff..fw....ffhhfhhhhhh..hmmmmmmmm..mm', // 10
      '.....ffffffff....w.........hhhhhhhhhm.mmmmmmmmmm', // 11
      '........f.......ww......hh.hhhhhhhhhmmmmmmmmmmmm', // 12
      '................w.......hhhhhhhhhhhh...mmm......', // 13
      '................ww......hhhh..hhhhhhh...........', // 14
      '.................w..............hh.h............', // 15
      '.................w..............................', // 16
      '................ww..............................', // 17
      '................b...............................', // 18
      '...............ww...............................', // 19
      '...............ww....................h.hh.......', // 20
      '................ww.................hhhhhhhhhhhhh', // 21
      '.................w.....ww..........hhhhhhhhhhhhh', // 22
      '.................ww....www.........hhhhhhhhhhhhh', // 23
      '.................ww....www.........hhhhhhhhhhhhh', // 24
      '.................w.................hhhhhhhhhhhhh', // 25
      '................ww.................hhhhhhhhhhhhh', // 26
      '................w..f......ssssss...hhhhhhhhhhh.h', // 27
      '................w.ffff....ssssssss..hhhhhh.....h', // 28
      '....ww..........w..f......ssssssss..hhhh.h....hh', // 29
      '....wwww........w.ffffff...sssssss.hhhhh...hh.hh', // 30
      '...wwwww.......ww..fffff...sssssssshhhhhh.hhhhhh', // 31
      '...wwwww.......w..ffffff...sssssssshh.....ffffff', // 32
      '.....ww........w..ffffff..ssssssssss......ffffff', // 33
      '...............w...f.....sss....sss.......ffffff', // 34
      '...............ww.........ss....ssss......ffffff', // 35
    ],
    roadRows: [
      '................................................', // 0
      '................................................', // 1
      '................................................', // 2
      '................................................', // 3
      '................................................', // 4
      '................................................', // 5
      '................................................', // 6
      '................................................', // 7
      '................................................', // 8
      '................................................', // 9
      '................................................', // 10
      '................................................', // 11
      '............................=...................', // 12
      '............................=...................', // 13
      '............................=...................', // 14
      '............................=...................', // 15
      '............................=...................', // 16
      '............................=...................', // 17
      '......========================================..', // 18
      '........................................=.......', // 19
      '........................................=.......', // 20
      '........................................=.......', // 21
      '........................................=.......', // 22
      '........................................=.......', // 23
      '........................................=.......', // 24
      '................................................', // 25
      '................................................', // 26
      '................................................', // 27
      '................................................', // 28
      '................................................', // 29
      '................................................', // 30
      '................................................', // 31
      '................................................', // 32
      '................................................', // 33
      '................................................', // 34
      '................................................', // 35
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
      position: { x: 10, y: 28 },
      ownerId: null,
      guard: null,
    },
    {
      id: 'lumber_camp',
      definitionId: 'site_wood',
      position: { x: 22, y: 6 },
      ownerId: 'bandits',
      guard: { ownerId: 'bandits', stacks: [{ unitTypeId: 'militia', count: 6 }] },
    },
    {
      id: 'iron_mine',
      definitionId: 'site_iron',
      position: { x: 28, y: 12 },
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
      position: { x: 40, y: 24 },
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
  // Цілі й події (SCENARIO_01.md §5–§7). Тексти — strings.uk.ts → campaign.
  campaign: {
    maxTurns: 30,
    objectives: [
      { id: 'O1', required: true, initiallyActive: true, condition: { type: 'objectOwned', objectId: 'iron_mine' } },
      { id: 'O2', required: true, initiallyActive: true, condition: { type: 'objectOwned', objectId: 'bandit_lair' } },
      // З'являється разом із набігом; якщо лігво знищено раніше — так і лишається прихованою.
      { id: 'O3', required: false, initiallyActive: false, condition: { type: 'armyDefeated', armyId: 'army-raid' } },
      // З'являється після шахти (SCENARIO_01_STORY.md, акт III).
      { id: 'O4', required: false, initiallyActive: false, condition: { type: 'settlementTier', tier: 2 } },
    ],
    events: [
      { id: 'ev_intro', trigger: { type: 'turn', turn: 1 } },
      { id: 'ev_refugees', trigger: { type: 'turn', turn: 5 }, effects: [{ type: 'addCivilians', amount: 6 }] },
      {
        id: 'ev_deserter',
        trigger: { type: 'turn', turn: 7 },
        choices: [
          {
            id: 'accept',
            effects: [
              { type: 'addCivilians', amount: 1 },
              // Перебіжчик розповідає склад охорони шахти й лігва.
              { type: 'setFlag', flag: 'intel:iron_mine' },
              { type: 'setFlag', flag: 'intel:bandit_lair' },
            ],
          },
          { id: 'reject', effects: [] },
        ],
      },
      {
        id: 'ev_warning',
        trigger: { type: 'turn', turn: 9 },
        requires: [{ type: 'objectGuarded', objectId: 'bandit_lair' }],
      },
      {
        id: 'ev_raid',
        trigger: { type: 'turn', turn: 12 },
        requires: [{ type: 'objectGuarded', objectId: 'bandit_lair' }],
        effects: [
          {
            type: 'spawnArmy',
            armyId: 'army-raid',
            ownerId: 'bandits',
            objectId: 'bandit_lair',
            stacks: [
              { unitTypeId: 'militia', count: 10 },
              { unitTypeId: 'spearman', count: 6 },
            ],
          },
          { type: 'activateObjective', objectiveId: 'O3' },
        ],
      },
      // Одноразове посилення; хід і сила — за складністю (GAME_BALANCE.md §11.2).
      { id: 'ev_bandits_hardened', trigger: { type: 'banditUpgrade' }, effects: [{ type: 'hardenArmies', ownerId: 'bandits' }] },
      // Підказка Яреми: армія набігу на підході, а у фортеці жодного загону.
      { id: 'ev_empty_gate', trigger: { type: 'armyNearUndefended', armyId: 'army-raid', distance: 12 } },
      {
        id: 'ev_mine_taken',
        trigger: { type: 'objectiveCompleted', objectiveId: 'O1' },
        effects: [{ type: 'activateObjective', objectiveId: 'O4' }],
      },
      { id: 'ev_raid_repelled', trigger: { type: 'objectiveCompleted', objectiveId: 'O3' } },
      { id: 'ev_walls', trigger: { type: 'objectiveCompleted', objectiveId: 'O4' } },
    ],
  },
} satisfies GameConfigInput['scenario'];

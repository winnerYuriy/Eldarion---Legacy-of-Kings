import type { GameConfigInput } from '../../domain/config/gameConfig';

/**
 * Бойова система (GAME_BALANCE.md §9, §10, §13; I-26). Шаблони карт 12 × 8 з кількома перешкодами
 * (скелі, бурелом, вежі), за якими можна сховатися від стрільців:
 * `.` рівнина, `f` ліс, `h` пагорб, `s` болото, `r` кам'янисто, `#` укріплення, `X` непрохідно.
 * Зони розстановки (стовпці 0–1 і 10–11) мають бути прохідними.
 */
export const battle = {
  width: 12,
  height: 8,
  deployColumns: 2,
  actionPoints: 2,
  maxRounds: 30,
  armorFactor: 0.5,
  defendArmorMultiplier: 1.5,
  flankMultiplier: 1.25,
  heightMultiplier: 1.15,
  tacticsMultiplier: 1.1,
  shakenMultiplier: 0.75,
  retaliationMultiplier: 0.5,
  rangedMeleeMultiplier: 0.5,
  morale: {
    shakenThreshold: 20,
    roundLossFraction: 0.25,
    roundLossPenalty: 10,
    allyDestroyedPenalty: 8,
    victoryBonus: 5,
  },
  heroRecoveryTurns: 2,
  terrain: {
    plain: { defenseBonus: 0, extraMoveCost: 0 },
    forest: { defenseBonus: 0.2, extraMoveCost: 1 },
    hill: { defenseBonus: 0.1, extraMoveCost: 0 },
    swamp: { defenseBonus: 0.1, extraMoveCost: 2 },
    rocky: { defenseBonus: 0.05, extraMoveCost: 1 },
    fortification: { defenseBonus: 0.3, extraMoveCost: 0 },
    impassable: { defenseBonus: 0, extraMoveCost: null },
  },
  templates: [
    {
      id: 'plain',
      rows: [
        '............',
        '.....r......',
        '.......X....',
        '....r...r...',
        '....X.......',
        '......r.....',
        '...r....X...',
        '............',
      ],
    },
    {
      id: 'forest',
      rows: [
        '..ff....ff..',
        '..ff.ff..f..',
        '...X.ff.....',
        '..f......ff.',
        '..ff..f.Xff.',
        '......ff....',
        '..f..fX..f..',
        '..ff....ff..',
      ],
    },
    {
      id: 'hills',
      rows: [
        '...hh...hh..',
        '..hXh..hhh..',
        '....h...h...',
        '..h...hX....',
        '.....Xh...h.',
        '...hh...hh..',
        '..hhh..hXh..',
        '...h....h...',
      ],
    },
    {
      id: 'swamp',
      rows: [
        '..ssss.sss..',
        '..sXss.sss..',
        '............',
        '..sss.ssXs..',
        '..sss.ssss..',
        '............',
        '..ssXs.sss..',
        '..ssss.sss..',
      ],
    },
    {
      id: 'fortress',
      rows: [
        '.........X..',
        '.........#..',
        '....r....#..',
        '.........X..',
        '.........#..',
        '....r....#..',
        '.........#..',
        '.........X..',
      ],
    },
  ],
  templateByTerrain: {
    plain: 'plain',
    ford: 'plain',
    bridge: 'plain',
    forest: 'forest',
    hill: 'hills',
    swamp: 'swamp',
    // Армії не стоять у горах і на воді; шаблон — на всяк випадок.
    mountain: 'plain',
    water: 'plain',
  },
  settlementTemplate: 'fortress',
} satisfies GameConfigInput['battle'];

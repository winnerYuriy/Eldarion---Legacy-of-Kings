import type { GameConfigInput } from '../../domain/config/gameConfig';

/** Посилення розбійників за складністю (GAME_BALANCE.md §11.2; I-28). */
export const difficulty = {
  easy: { banditUpgrade: { turn: 20, hpPercent: 10, attack: 0, armor: 0 } },
  normal: { banditUpgrade: { turn: 15, hpPercent: 10, attack: 1, armor: 0 } },
  hard: { banditUpgrade: { turn: 10, hpPercent: 20, attack: 1, armor: 1 } },
} satisfies GameConfigInput['difficulty'];

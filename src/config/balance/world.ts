import type { GameConfigInput } from '../../domain/config/gameConfig';

/** Рух глобальною картою (GAME_BALANCE.md §11, §13). */
export const world = {
  // Карта 48 × 36 — удвічі більша за початкову, тож і рух подвоєно: темп місії той самий.
  baseMovement: 10,
  roadCost: 1,
  logisticsBonus: 2,
  // Приблизний розмір чужих армій (I-23): лісовий табір (6) — невеликий загін,
  // шахта (12) — загін, лігво (26) — велике військо.
  armySizeThresholds: { small: 8, medium: 20 },
  // Туман війни (I-24), як у «Богатирях»: на старті видно коло 7 навколо фортеці,
  // герой на кожному кроці відкриває коло 5.
  visionRadius: 5,
  startVisionRadius: 7,
  terrainCosts: {
    plain: 1,
    forest: 2,
    hill: 2,
    swamp: 3,
    ford: 1,
    bridge: 1,
    mountain: null,
    water: null,
  },
} satisfies GameConfigInput['world'];

/** Типи об'єктів карти (GAME_BALANCE.md §12): джерела дають 2 одиниці ресурсу за хід. */
export const worldObjects = [
  { id: 'site_stone', kind: 'resourceSite', income: { resource: 'stone', amount: 2 } },
  { id: 'site_wood', kind: 'resourceSite', income: { resource: 'wood', amount: 2 } },
  { id: 'site_iron', kind: 'resourceSite', income: { resource: 'iron', amount: 2 } },
  { id: 'bandit_camp', kind: 'banditCamp' },
] satisfies GameConfigInput['worldObjects'];

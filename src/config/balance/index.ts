import type { GameConfigInput } from '../../domain/config/gameConfig';
import { army, equipment, units } from './army';
import { battle } from './battle';
import { buildingLevels } from './buildingLevels';
import { buildings } from './buildings';
import { difficulty } from './difficulty';
import { economy, market, resources } from './economy';
import { construction, settlementTiers, slotUnlock } from './settlementTiers';
import { startingSettlement } from './startingSettlement';
import { world, worldObjects } from './world';
import { scenario01 } from '../content/scenario01';

/**
 * Сирі балансні дані MVP. Перед використанням обов'язково проходять
 * validateGameConfig (див. infrastructure/config/loadGameConfig).
 */
export const gameConfigInput = {
  economy,
  construction,
  buildingLevels,
  market,
  army,
  battle,
  difficulty,
  resources,
  buildings,
  settlementTiers,
  slotUnlock,
  equipment,
  units,
  startingSettlement,
  world,
  worldObjects,
  scenario: scenario01,
} satisfies GameConfigInput;

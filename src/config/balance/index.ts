import type { GameConfigInput } from '../../domain/config/gameConfig';
import { equipment, units } from './army';
import { buildings } from './buildings';
import { economy, resources } from './economy';
import { settlementTiers, slotUnlock } from './settlementTiers';
import { startingSettlement } from './startingSettlement';

/**
 * Сирі балансні дані MVP. Перед використанням обов'язково проходять
 * validateGameConfig (див. infrastructure/config/loadGameConfig).
 */
export const gameConfigInput = {
  economy,
  resources,
  buildings,
  settlementTiers,
  slotUnlock,
  equipment,
  units,
  startingSettlement,
} satisfies GameConfigInput;

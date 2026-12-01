import { gameConfigInput } from '../../src/config/balance';
import type { GameConfig, GameConfigInput } from '../../src/domain/config/gameConfig';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import { deepFreeze } from './deepFreeze';

/** Валідована конфігурація MVP, заморожена від випадкових змін у тестах. */
export function testConfig(): GameConfig {
  return deepFreeze(loadGameConfig());
}

/** Змінювана копія сирих даних конфігурації для тестів валідації. */
export function rawConfigCopy(): GameConfigInput {
  return structuredClone(gameConfigInput) as GameConfigInput;
}

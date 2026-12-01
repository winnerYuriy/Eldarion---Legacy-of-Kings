import { gameConfigInput } from '../../config/balance';
import { validateGameConfig, type GameConfig } from '../../domain/config/gameConfig';
import type { DomainError } from '../../domain/shared/errors';

export class GameConfigError extends Error {
  readonly errors: readonly DomainError[];

  constructor(errors: readonly DomainError[]) {
    super(`Конфігурація гри некоректна:\n${JSON.stringify(errors, null, 2)}`);
    this.name = 'GameConfigError';
    this.errors = errors;
  }
}

/**
 * Завантажує й перевіряє конфігурацію перед запуском гри (TECHNICAL_DESIGN.md §13).
 * Некоректна конфігурація — помилка збірки контенту, тому тут кидається виняток,
 * а не повертається Result.
 */
export function loadGameConfig(raw: unknown = gameConfigInput): GameConfig {
  const result = validateGameConfig(raw);
  if (!result.ok) {
    throw new GameConfigError(result.errors);
  }
  return result.value;
}

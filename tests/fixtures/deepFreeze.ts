/**
 * Рекурсивно заморожує об'єкт. Тести передають заморожені дані в доменні
 * функції: будь-яка спроба мутувати вхідний стан кине TypeError у strict mode.
 */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

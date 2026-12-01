/**
 * Єдина утиліта округлення домену (GAME_BALANCE.md §1, OPEN_QUESTIONS.md P-06).
 *
 * «Округлення» без уточнення — половина вгору: 2.5 → 3, 2.4 → 2.
 * Правило визначене для невід'ємних значень, тому від'ємні відхиляються.
 */

/**
 * Допуск на похибку чисел з рухомою комою: 0.1 × 3 × 10 = 2.9999999999999996,
 * що математично дорівнює 3. Значно менший за крок будь-якого ігрового значення.
 */
const EPSILON = 1e-9;

function assertFiniteNonNegative(value: number, fn: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${fn}: очікується скінченне невід'ємне число, отримано ${value}`);
  }
}

export function roundHalfUp(value: number): number {
  assertFiniteNonNegative(value, 'roundHalfUp');
  return Math.floor(value + 0.5 + EPSILON);
}

export function floorSafe(value: number): number {
  assertFiniteNonNegative(value, 'floorSafe');
  return Math.floor(value + EPSILON);
}

export function ceilSafe(value: number): number {
  assertFiniteNonNegative(value, 'ceilSafe');
  // Math.ceil(0 − ε) дає −0; нормалізуємо до 0, щоб стан не містив від'ємного нуля.
  return Math.ceil(value - EPSILON) || 0;
}

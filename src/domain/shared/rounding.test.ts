import { describe, expect, it } from 'vitest';
import { ceilSafe, floorSafe, roundHalfUp } from './rounding';

describe('roundHalfUp (GAME_BALANCE.md §1, P-06)', () => {
  it.each([
    [2.5, 3],
    [2.4, 2],
    [2.6, 3],
    [0.5, 1],
    [0, 0],
    [7, 7],
  ])('%d → %d', (input, expected) => {
    expect(roundHalfUp(input)).toBe(expected);
  });

  it('компенсує похибку чисел з рухомою комою', () => {
    // 1.005 × 100 = 100.49999999999999 через двійкове представлення 1.005;
    // математично 100.5 → 101.
    expect(1.005 * 100).toBeLessThan(100.5);
    expect(roundHalfUp(1.005 * 100)).toBe(101);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])('відхиляє %d', (value) => {
    expect(() => roundHalfUp(value)).toThrow(RangeError);
  });
});

describe('floorSafe / ceilSafe', () => {
  it('округлюють явно вниз і вгору', () => {
    expect(floorSafe(2.9)).toBe(2);
    expect(ceilSafe(2.1)).toBe(3);
    expect(ceilSafe(4)).toBe(4);
  });

  it('не зсувають цілі значення через похибку', () => {
    // 0.1 × 3 × 10 = 3.0000000000000004
    expect(0.1 * 3 * 10).toBeGreaterThan(3);
    expect(ceilSafe(0.1 * 3 * 10)).toBe(3);
    // 4.35 × 100 = 434.99999999999994
    expect(4.35 * 100).toBeLessThan(435);
    expect(floorSafe(4.35 * 100)).toBe(435);
  });

  it('не повертають від\'ємний нуль', () => {
    expect(Object.is(ceilSafe(0), 0)).toBe(true);
    expect(Object.is(floorSafe(0), 0)).toBe(true);
    expect(Object.is(roundHalfUp(0), 0)).toBe(true);
  });

  it('відхиляють некоректні значення', () => {
    expect(() => floorSafe(Number.NaN)).toThrow(RangeError);
    expect(() => ceilSafe(-0.5)).toThrow(RangeError);
  });
});

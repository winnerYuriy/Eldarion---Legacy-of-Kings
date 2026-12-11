import { describe, expect, it } from 'vitest';
import { VILLAGE_PLOTS, plotPosition } from './villageLayout';

describe('розмітка мальованого села (специфікація §8)', () => {
  it('16 ділянок, кожна один раз, у межах картини', () => {
    expect(VILLAGE_PLOTS.map((p) => p.slotIndex).sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    for (const p of VILLAGE_PLOTS) {
      expect(p.x).toBeGreaterThanOrEqual(0.08);
      expect(p.x).toBeLessThanOrEqual(0.92);
      expect(p.y).toBeGreaterThanOrEqual(0.1);
      expect(p.y).toBeLessThanOrEqual(0.9);
    }
  });

  it('ділянки не накладаються: відстань між центрами ≥ 0.1 ширини (з поправкою на 16:9)', () => {
    for (const a of VILLAGE_PLOTS) {
      for (const b of VILLAGE_PLOTS) {
        if (a.slotIndex < b.slotIndex) {
          expect(Math.hypot(a.x - b.x, ((a.y - b.y) * 9) / 16), `${a.slotIndex}–${b.slotIndex}`).toBeGreaterThanOrEqual(0.1);
        }
      }
    }
  });

  it('ратуша (ділянка 1) — у центрі; невідома ділянка — undefined', () => {
    expect(plotPosition(1)).toMatchObject({ x: 0.5 });
    expect(plotPosition(17)).toBeUndefined();
  });
});

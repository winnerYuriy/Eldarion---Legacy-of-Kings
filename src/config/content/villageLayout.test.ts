import { describe, expect, it } from 'vitest';
import { PLOT_WIDTH, VILLAGE_PLOTS, plotPosition } from './villageLayout';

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

  it('ромби землі не накладаються (тло 16:9, ромб удвічі ширший за висоту)', () => {
    for (const a of VILLAGE_PLOTS) {
      for (const b of VILLAGE_PLOTS) {
        if (a.slotIndex >= b.slotIndex) continue;
        const reach = (PLOT_WIDTH * (a.scale ?? 1) + PLOT_WIDTH * (b.scale ?? 1)) / 2;
        const distance = Math.abs(a.x - b.x) + (Math.abs(a.y - b.y) * 9 * 2) / 16;
        expect(distance, `${a.slotIndex}–${b.slotIndex}`).toBeGreaterThanOrEqual(reach);
      }
    }
  });

  it('ратуша (ділянка 1) — у центрі; невідома ділянка — undefined', () => {
    expect(plotPosition(1)).toMatchObject({ x: 0.491 });
    expect(plotPosition(17)).toBeUndefined();
  });
});

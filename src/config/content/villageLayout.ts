/**
 * Розмітка мальованого села (специфікація §8): центр кожної з 16 ділянок у частках
 * ширини й висоти тла 16:9. Ділянка 1 — ратуша на площі в центрі. Композиція тла —
 * `docs/ART_PROMPTS.md` §6.7; коли з'явиться справжня картина, числа підганяються тут.
 */
export interface PlotPosition {
  readonly slotIndex: number;
  readonly x: number;
  readonly y: number;
}

export const VILLAGE_PLOTS: readonly PlotPosition[] = [
  { slotIndex: 1, x: 0.5, y: 0.42 },
  { slotIndex: 2, x: 0.3, y: 0.62 },
  { slotIndex: 3, x: 0.22, y: 0.4 },
  { slotIndex: 4, x: 0.33, y: 0.22 },
  { slotIndex: 5, x: 0.67, y: 0.24 },
  { slotIndex: 6, x: 0.74, y: 0.44 },
  { slotIndex: 7, x: 0.66, y: 0.64 },
  { slotIndex: 8, x: 0.4, y: 0.68 },
  { slotIndex: 9, x: 0.14, y: 0.58 },
  { slotIndex: 10, x: 0.84, y: 0.3 },
  { slotIndex: 11, x: 0.2, y: 0.2 },
  { slotIndex: 12, x: 0.86, y: 0.56 },
  { slotIndex: 13, x: 0.5, y: 0.14 },
  { slotIndex: 14, x: 0.24, y: 0.8 },
  { slotIndex: 15, x: 0.62, y: 0.82 },
  { slotIndex: 16, x: 0.8, y: 0.76 },
];

export function plotPosition(slotIndex: number): PlotPosition | undefined {
  return VILLAGE_PLOTS.find((plot) => plot.slotIndex === slotIndex);
}

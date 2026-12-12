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
  { slotIndex: 2, x: 0.32, y: 0.66 },
  { slotIndex: 3, x: 0.25, y: 0.42 },
  { slotIndex: 4, x: 0.31, y: 0.17 },
  { slotIndex: 5, x: 0.69, y: 0.17 },
  { slotIndex: 6, x: 0.75, y: 0.42 },
  { slotIndex: 7, x: 0.68, y: 0.66 },
  { slotIndex: 8, x: 0.42, y: 0.84 },
  { slotIndex: 9, x: 0.1, y: 0.5 },
  { slotIndex: 10, x: 0.86, y: 0.22 },
  { slotIndex: 11, x: 0.14, y: 0.22 },
  { slotIndex: 12, x: 0.9, y: 0.5 },
  { slotIndex: 13, x: 0.5, y: 0.12 },
  { slotIndex: 14, x: 0.17, y: 0.76 },
  { slotIndex: 15, x: 0.58, y: 0.84 },
  { slotIndex: 16, x: 0.83, y: 0.76 },
];

export function plotPosition(slotIndex: number): PlotPosition | undefined {
  return VILLAGE_PLOTS.find((plot) => plot.slotIndex === slotIndex);
}

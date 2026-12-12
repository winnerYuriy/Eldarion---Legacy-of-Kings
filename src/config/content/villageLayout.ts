/**
 * Розмітка мальованого села (специфікація §8): центр ромба землі кожної з 16 ділянок
 * у частках ширини й висоти тла `village_bg` (16:9). Ділянка 1 — ратуша на площі;
 * решта — на галявинах усередині частоколу. Якщо тло зміниться, числа підганяються тут.
 */
export interface PlotPosition {
  readonly slotIndex: number;
  readonly x: number;
  readonly y: number;
  /** У скільки разів ділянка більша за звичайну. */
  readonly scale?: number;
}

/** Ширина звичайної ділянки в частках ширини тла; ромб удвічі ширший за висоту. */
export const PLOT_WIDTH = 0.11;

export const VILLAGE_PLOTS: readonly PlotPosition[] = [
  { slotIndex: 1, x: 0.491, y: 0.376, scale: 1.35 },
  { slotIndex: 2, x: 0.7, y: 0.52 },
  { slotIndex: 3, x: 0.259, y: 0.509 },
  { slotIndex: 4, x: 0.231, y: 0.314 },
  { slotIndex: 5, x: 0.65, y: 0.376 },
  { slotIndex: 6, x: 0.325, y: 0.387 },
  { slotIndex: 7, x: 0.581, y: 0.526 },
  { slotIndex: 8, x: 0.619, y: 0.239 },
  { slotIndex: 9, x: 0.359, y: 0.239 },
  { slotIndex: 10, x: 0.77, y: 0.42 },
  { slotIndex: 11, x: 0.362, y: 0.581 },
  { slotIndex: 12, x: 0.734, y: 0.283 },
  { slotIndex: 13, x: 0.644, y: 0.65 },
  { slotIndex: 14, x: 0.156, y: 0.428 },
  { slotIndex: 15, x: 0.841, y: 0.537 },
  { slotIndex: 16, x: 0.853, y: 0.342 },
];

export function plotPosition(slotIndex: number): PlotPosition | undefined {
  return VILLAGE_PLOTS.find((plot) => plot.slotIndex === slotIndex);
}

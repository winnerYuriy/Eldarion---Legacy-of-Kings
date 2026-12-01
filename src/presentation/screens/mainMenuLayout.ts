import type { MenuWindow } from '../state/uiStore';

/** Розмір зображення головного меню в пікселях (public/assets/images/main-menu.jpg). */
export const MAIN_MENU_IMAGE = { width: 1344, height: 768 } as const;

export interface MenuHotspot {
  readonly id: MenuWindow;
  /** Прямокутник напису в пікселях зображення. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Клікабельні зони над написами, намальованими на зображенні меню.
 * Координати — у пікселях вихідного зображення, тож зони масштабуються разом із ним.
 * Щоб побачити зони, відкрийте гру з параметром `?hotspots`.
 */
export const MENU_HOTSPOTS: readonly MenuHotspot[] = [
  { id: 'newGame', x: 48, y: 236, width: 162, height: 32 },
  { id: 'continue', x: 48, y: 272, width: 162, height: 32 },
  { id: 'settings', x: 48, y: 308, width: 162, height: 32 },
  { id: 'extras', x: 48, y: 344, width: 162, height: 32 },
  { id: 'exit', x: 48, y: 381, width: 162, height: 32 },
];

/** Переводить піксельний прямокутник у відсотки від розміру зображення. */
export function hotspotStyle(spot: MenuHotspot): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  const pct = (value: number, total: number) => `${((value / total) * 100).toFixed(4)}%`;
  return {
    left: pct(spot.x, MAIN_MENU_IMAGE.width),
    top: pct(spot.y, MAIN_MENU_IMAGE.height),
    width: pct(spot.width, MAIN_MENU_IMAGE.width),
    height: pct(spot.height, MAIN_MENU_IMAGE.height),
  };
}

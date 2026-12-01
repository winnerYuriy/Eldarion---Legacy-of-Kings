import type { MenuWindow } from '../state/uiStore';

/** Розмір зображення головного меню в пікселях (public/assets/images/main-menu.jpg). */
export const MAIN_MENU_IMAGE = { width: 1344, height: 768 } as const;

export interface MenuHotspot {
  readonly id: MenuWindow;
  /** Прямокутник кнопки в пікселях зображення. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Кнопки меню з українськими назвами поверх англійських написів, намальованих
 * на зображенні. Кожна кнопка повністю накриває свій напис і розділову лінію під ним
 * (англійський текст займає приблизно x 60–200). Ширина з запасом для довших
 * українських слів («Налаштування»).
 * Координати — у пікселях вихідного зображення, тож кнопки масштабуються разом із ним.
 * Щоб побачити межі, відкрийте гру з параметром `?hotspots`.
 */
export const MENU_HOTSPOTS: readonly MenuHotspot[] = [
  { id: 'newGame', x: 44, y: 236, width: 196, height: 31 },
  { id: 'continue', x: 44, y: 272, width: 196, height: 31 },
  { id: 'settings', x: 44, y: 308, width: 196, height: 31 },
  { id: 'extras', x: 44, y: 344, width: 196, height: 31 },
  { id: 'exit', x: 44, y: 381, width: 196, height: 31 },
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

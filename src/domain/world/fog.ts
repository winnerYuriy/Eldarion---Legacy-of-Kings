import { z } from 'zod';
import type { GridPosition } from '../shared/schema';
import { inBounds, type WorldState } from './world';

/*
 * Туман війни (I-24): розвідані гравцем клітини. Розвідане лишається відкритим назавжди
 * (як у «Богатирях»); чужі об'єкти й армії видно лише на розвіданих клітинах.
 * Формат — рядок із «0» і «1», index = y * width + x: компактно й легко серіалізується.
 */

export const exploredSchema = z.string().regex(/^[01]*$/);

type Grid = Pick<WorldState, 'width' | 'height'>;

/** Уся карта під туманом. */
export function unexplored(world: Grid): string {
  return '0'.repeat(world.width * world.height);
}

export function isExplored(explored: string, world: Grid, position: GridPosition): boolean {
  return inBounds(world, position) && explored[position.y * world.width + position.x] === '1';
}

/**
 * Відкриває коло радіуса `radius` навколо кожної з клітин (x² + y² ≤ r² + r — трохи
 * округліше за точне коло, як у «Богатирях»). Повертає новий рядок; вхідний не змінюється.
 */
export function revealAround(explored: string, world: Grid, centers: readonly GridPosition[], radius: number): string {
  const cells = explored.length === world.width * world.height ? explored.split('') : unexplored(world).split('');
  const limit = radius * radius + radius;
  for (const center of centers) {
    for (let y = Math.max(0, center.y - radius); y <= Math.min(world.height - 1, center.y + radius); y++) {
      for (let x = Math.max(0, center.x - radius); x <= Math.min(world.width - 1, center.x + radius); x++) {
        if ((x - center.x) ** 2 + (y - center.y) ** 2 <= limit) cells[y * world.width + x] = '1';
      }
    }
  }
  return cells.join('');
}

/** Ключі `x,y` усіх нерозвіданих клітин — для пошуку шляху (туди не ходять). */
export function unexploredKeys(explored: string, world: Grid): Set<string> {
  const keys = new Set<string>();
  for (let i = 0; i < world.width * world.height; i++) {
    if (explored[i] !== '1') keys.add(`${i % world.width},${Math.floor(i / world.width)}`);
  }
  return keys;
}

import type { GridPosition } from '../shared/schema';
import { enterCost, neighbors, positionKey, tileAt, type WorldRules, type WorldState } from './world';

export interface ReachableCell {
  readonly position: GridPosition;
  /** Мінімальна сумарна вартість руху до клітини. */
  readonly cost: number;
  /** Попередня клітина найдешевшого шляху; null для старту. */
  readonly previous: string | null;
}

/** Клітини, досяжні з `start` за бюджет руху (алгоритм Дейкстри). Ключ — `x,y`. */
export function reachableCells(
  world: WorldState,
  start: GridPosition,
  budget: number,
  rules: WorldRules,
  /** Клітини, куди заходити не можна (наприклад, із чужою армією). */
  blocked: ReadonlySet<string> = new Set(),
): Map<string, ReachableCell> {
  const result = new Map<string, ReachableCell>();
  const startKey = positionKey(start);
  result.set(startKey, { position: start, cost: 0, previous: null });
  const frontier: ReachableCell[] = [{ position: start, cost: 0, previous: null }];

  while (frontier.length > 0) {
    // Карта невелика (48 × 36 = 1728 клітин), тож проста черга з сортуванням достатня.
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift();
    if (!current) break;
    const currentKey = positionKey(current.position);
    if ((result.get(currentKey)?.cost ?? Infinity) < current.cost) continue;

    for (const next of neighbors(world, current.position)) {
      const key = positionKey(next);
      if (blocked.has(key)) continue;
      const tile = tileAt(world, next);
      const step = tile ? enterCost(tile, rules) : null;
      if (step === null) continue;
      const cost = current.cost + step;
      if (cost > budget) continue;
      const known = result.get(key);
      if (known && known.cost <= cost) continue;
      const cell = { position: next, cost, previous: currentKey };
      result.set(key, cell);
      frontier.push(cell);
    }
  }
  return result;
}

/** Відновлює шлях від старту до цілі (без стартової клітини). */
export function pathTo(reachable: ReadonlyMap<string, ReachableCell>, target: GridPosition): GridPosition[] {
  const path: GridPosition[] = [];
  let cell = reachable.get(positionKey(target));
  while (cell && cell.previous !== null) {
    path.unshift(cell.position);
    cell = reachable.get(cell.previous);
  }
  return path;
}

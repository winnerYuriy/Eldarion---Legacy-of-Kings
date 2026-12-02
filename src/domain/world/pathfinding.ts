import type { GridPosition } from '../shared/schema';
import { enterCost, neighbors, positionKey, tileAt, type WorldRules, type WorldState } from './world';

export interface ReachableCell {
  readonly position: GridPosition;
  /** Мінімальна сумарна вартість руху до клітини. */
  readonly cost: number;
  /** Попередня клітина найдешевшого шляху; null для старту. */
  readonly previous: string | null;
  /** Другорядна ціна за однакової вартості: кроки поза дорогою й діагоналі (щоб шлях тримався дороги). */
  readonly detour: number;
}

const better = (a: { cost: number; detour: number }, b: { cost: number; detour: number }) =>
  a.cost < b.cost || (a.cost === b.cost && a.detour < b.detour);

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
  result.set(startKey, { position: start, cost: 0, previous: null, detour: 0 });
  const frontier: ReachableCell[] = [{ position: start, cost: 0, previous: null, detour: 0 }];

  while (frontier.length > 0) {
    // Карта невелика (48 × 36 = 1728 клітин), тож проста черга з сортуванням достатня.
    frontier.sort((a, b) => a.cost - b.cost || a.detour - b.detour);
    const current = frontier.shift();
    if (!current) break;
    const currentKey = positionKey(current.position);
    const settled = result.get(currentKey);
    if (settled && better(settled, current)) continue;

    for (const next of neighbors(world, current.position)) {
      const key = positionKey(next);
      if (blocked.has(key)) continue;
      const tile = tileAt(world, next);
      const step = tile ? enterCost(tile, rules) : null;
      if (step === null) continue;
      const cost = current.cost + step;
      if (cost > budget) continue;
      const diagonal = next.x !== current.position.x && next.y !== current.position.y;
      const detour = current.detour + (tile?.road ? 0 : 2) + (diagonal ? 1 : 0);
      const known = result.get(key);
      if (known && !better({ cost, detour }, known)) continue;
      const cell = { position: next, cost, previous: currentKey, detour };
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

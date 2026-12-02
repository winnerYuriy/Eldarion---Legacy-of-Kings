import type { UnitDefinition } from '../army/unitDefinition';
import type { GridPosition } from '../shared/schema';
import { battleTileAt, chebyshev, isAlive, type BattleMap, type BattleStack, type BattleState } from './battle';
import type { BattleRules } from './battleRules';

const key = (p: GridPosition) => `${p.x},${p.y}`;

const OFFSETS: readonly GridPosition[] = [
  { x: -1, y: -1 }, { x: 0, y: -1 }, { x: 1, y: -1 },
  { x: -1, y: 0 }, { x: 1, y: 0 },
  { x: -1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 1 },
];

/** Вартість входу на клітину бойової карти (§9.2, §10): 1 + надбавка; null — непрохідна. */
export function battleEnterCost(map: BattleMap, position: GridPosition, rules: BattleRules): number | null {
  const terrain = battleTileAt(map, position);
  if (terrain === undefined) return null;
  const extra = rules.terrain[terrain]?.extraMoveCost;
  return extra === null || extra === undefined ? null : 1 + extra;
}

export interface BattleReach {
  readonly position: GridPosition;
  readonly cost: number;
}

/**
 * Клітини, куди загін дійде однією дією «Рух» (§9.2): найдешевші шляхи в межах `Рух`
 * очок руху; 8 сусідів, діагональ як прямий крок. Крізь загони (свої й чужі) не пройти (I-26).
 */
export function reachableBattleCells(battle: BattleState, stack: BattleStack, unit: UnitDefinition, rules: BattleRules): BattleReach[] {
  const occupied = new Set(battle.stacks.filter((s) => isAlive(s) && s.id !== stack.id).map((s) => key(s.position)));
  const best = new Map<string, BattleReach>([[key(stack.position), { position: stack.position, cost: 0 }]]);
  const frontier: BattleReach[] = [{ position: stack.position, cost: 0 }];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift();
    if (!current) break;
    if ((best.get(key(current.position))?.cost ?? Infinity) < current.cost) continue;
    for (const offset of OFFSETS) {
      const next = { x: current.position.x + offset.x, y: current.position.y + offset.y };
      const step = battleEnterCost(battle.map, next, rules);
      if (step === null || occupied.has(key(next))) continue;
      const cost = current.cost + step;
      if (cost > unit.movement) continue;
      if (cost < (best.get(key(next))?.cost ?? Infinity)) {
        best.set(key(next), { position: next, cost });
        frontier.push({ position: next, cost });
      }
    }
  }
  best.delete(key(stack.position));
  return [...best.values()];
}

/**
 * Пряма видимість (§9.7): лінія Брезенхема між центрами клітин не проходить
 * крізь непрохідні клітини. Загони видимість не блокують.
 */
export function hasLineOfSight(map: BattleMap, from: GridPosition, to: GridPosition): boolean {
  let { x, y } = from;
  const dx = Math.abs(to.x - x);
  const dy = -Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1;
  const sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  while (x !== to.x || y !== to.y) {
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
    if ((x !== to.x || y !== to.y) && battleTileAt(map, { x, y }) === 'impassable') return false;
  }
  return true;
}

export type AttackKind = 'melee' | 'ranged';

/**
 * Як загін може атакувати ціль із клітини `from` (§9.7; I-26): на сусідній клітині —
 * ближня атака (для будь-якого загону), далі — дальня, якщо ціль у межах дальності
 * й видима. null — атакувати не можна.
 */
export function attackKind(map: BattleMap, from: GridPosition, target: GridPosition, unit: UnitDefinition): AttackKind | null {
  const distance = chebyshev(from, target);
  if (distance === 1) return 'melee';
  if (unit.range > 1 && distance > 1 && distance <= unit.range && hasLineOfSight(map, from, target)) return 'ranged';
  return null;
}

/** Фланг (§9.4): біля цілі стоїть ще хоча б один загін сторони атакувальника. */
export function isFlanked(battle: BattleState, attacker: BattleStack, target: BattleStack): boolean {
  return battle.stacks.some(
    (s) => isAlive(s) && s.side === attacker.side && s.id !== attacker.id && chebyshev(s.position, target.position) === 1,
  );
}

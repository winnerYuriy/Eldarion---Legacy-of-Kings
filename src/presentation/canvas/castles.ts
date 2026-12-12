import type { Allegiance, WorldView } from '../../application/queries/worldView';
import type { GridPosition } from '../../domain/shared/schema';
import type { MapSpriteId } from '../assets';

/*
 * Замки на карті: поселення й лігво розбійників. Вони займають одну клітину за правилами,
 * але намальовані втричі більшими за звичайні об'єкти (рішення власника 2026-12-12), тож
 * картинка накриває сусідні клітини. Тут — лише геометрія, без малювання.
 */

export const CASTLE_SCALE = 3;
/** Ширина замку в клітинах. */
const CASTLE_TILES = 1.9 * CASTLE_SCALE;
/** Нижній край картинки відносно верху клітини. */
export const CASTLE_BOTTOM = 1.02;

export interface CastleView {
  readonly sprite: MapSpriteId;
  readonly position: GridPosition;
  readonly owner: Allegiance;
}

export interface SpriteSize {
  readonly width: number;
  readonly height: number;
}

export function castlesOf(view: Pick<WorldView, 'settlements' | 'objects'>): CastleView[] {
  return [
    ...view.settlements.map((s) => ({ sprite: 'settlement_player' as const, position: s.position, owner: s.owner })),
    ...view.objects
      .filter((o) => o.kind === 'banditCamp')
      .map((o) => ({ sprite: o.definitionId as MapSpriteId, position: o.position, owner: o.owner })),
  ];
}

/** Прямокутник картинки замку на карті, у пікселях світу. */
export function castleRect(position: GridPosition, T: number, size: SpriteSize) {
  const width = CASTLE_TILES * T;
  const height = (size.height / size.width) * width;
  return { left: (position.x + 0.5) * T - width / 2, top: (position.y + CASTLE_BOTTOM) * T - height, width, height };
}

/**
 * Замок під точкою карти (пікселі світу); ближчий до глядача — перший.
 * `opaque` каже, чи непрозора картинка в точці (u, v) від 0 до 1.
 */
export function castleAtPoint(
  castles: readonly CastleView[],
  point: { readonly x: number; readonly y: number },
  T: number,
  sizeOf: (sprite: MapSpriteId) => SpriteSize | null,
  opaque: (sprite: MapSpriteId, u: number, v: number) => boolean,
): CastleView | null {
  const nearestFirst = [...castles].sort((a, b) => b.position.y - a.position.y);
  for (const castle of nearestFirst) {
    const size = sizeOf(castle.sprite);
    if (!size) continue;
    const rect = castleRect(castle.position, T, size);
    const u = (point.x - rect.left) / rect.width;
    const v = (point.y - rect.top) / rect.height;
    if (u >= 0 && u < 1 && v >= 0 && v < 1 && opaque(castle.sprite, u, v)) return castle;
  }
  return null;
}

/** Чи ховає замок за собою хоч одну з клітин (вершник посеред кроку має дробову клітину). */
export function hidesAny(castle: CastleView, size: SpriteSize, cells: readonly GridPosition[]): boolean {
  const rect = castleRect(castle.position, 1, size);
  return cells.some(
    ({ x, y }) => y < castle.position.y && y + 0.5 > rect.top && x + 0.5 > rect.left && x + 0.5 < rect.left + rect.width,
  );
}

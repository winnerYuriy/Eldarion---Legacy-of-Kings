import { MAP_SPRITE_IDS, mapSpriteUrl, type MapSpriteId } from '../assets';

export type DrawableImage = HTMLImageElement | HTMLCanvasElement;

/** Спрайт і його тоновані варіанти (індекс 0 — оригінал) для різноманіття лісів і гір. */
export type SpriteSheet = ReadonlyMap<MapSpriteId, readonly DrawableImage[]>;

const TREE_FILTERS = ['brightness(0.84) saturate(1.12) hue-rotate(10deg)', 'brightness(1.08) saturate(1.08) hue-rotate(8deg)'];
const ROCK_FILTERS = ['brightness(0.9) saturate(0.95)', 'brightness(1.06) saturate(0.9) hue-rotate(-8deg)'];

function variantsOf(id: MapSpriteId, image: HTMLImageElement): DrawableImage[] {
  const filters = id.startsWith('pine') || id.startsWith('oak') ? TREE_FILTERS : id.startsWith('mountain') ? ROCK_FILTERS : [];
  const out: DrawableImage[] = [image];
  for (const filter of filters) {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || !('filter' in ctx)) break;
    ctx.filter = filter;
    ctx.drawImage(image, 0, 0);
    out.push(canvas);
  }
  return out;
}

let cache: Map<MapSpriteId, readonly DrawableImage[]> | null = null;
let pending: Promise<SpriteSheet> | null = null;

/**
 * Завантажує всі спрайти карти один раз. Помилка окремого спрайта не ламає карту:
 * для нього рендерер малює заміну кодом. Повертає готовий набір після завантаження всіх.
 */
export function loadMapSprites(): Promise<SpriteSheet> {
  if (cache) return Promise.resolve(cache);
  if (pending) return pending;
  const sheet = new Map<MapSpriteId, readonly DrawableImage[]>();
  pending = Promise.all(
    MAP_SPRITE_IDS.map(
      (id) =>
        new Promise<void>((resolve) => {
          const image = new Image();
          image.onload = () => {
            sheet.set(id, variantsOf(id, image));
            resolve();
          };
          image.onerror = () => resolve();
          image.src = mapSpriteUrl(id);
        }),
    ),
  ).then(() => {
    cache = sheet;
    return sheet;
  });
  return pending;
}

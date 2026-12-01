import { MAP_SPRITE_IDS, mapSpriteUrl, type MapSpriteId } from '../assets';

export type SpriteSheet = ReadonlyMap<MapSpriteId, HTMLImageElement>;

let cache: Map<MapSpriteId, HTMLImageElement> | null = null;

/**
 * Завантажує спрайти карти один раз і викликає `onUpdate` після кожного готового —
 * карта перемальовується поступово. Помилка одного спрайта не ламає карту:
 * для нього рендерер малює просту заміну.
 */
export function loadMapSprites(onUpdate: (sprites: SpriteSheet) => void): void {
  if (cache) {
    onUpdate(cache);
    return;
  }
  const sheet = new Map<MapSpriteId, HTMLImageElement>();
  cache = sheet;
  for (const id of MAP_SPRITE_IDS) {
    const image = new Image();
    image.onload = () => {
      sheet.set(id, image);
      onUpdate(new Map(sheet));
    };
    image.src = mapSpriteUrl(id);
  }
}

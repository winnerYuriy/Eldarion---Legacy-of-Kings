const base = import.meta.env.BASE_URL;

/** Зображення інтерфейсу (public/assets/images, TECHNICAL_DESIGN.md §4). */
export const IMAGES = {
  mainMenu: `${base}assets/images/main-menu.jpg`,
  loadingScreen: `${base}assets/images/loading-screen.jpg`,
  /** Портрет наставника Яреми у вікнах подій (ART_INVENTORY.md §3.1). */
  yarema: `${base}assets/images/heroes/yarema.webp`,
} as const;

export type ImageId = keyof typeof IMAGES;

/**
 * Спрайти глобальної карти (docs/ART_INVENTORY.md §3.1). Ключі об'єктів збігаються
 * з ID визначень у конфігурації; завантажуються, коли гравець відкриває кампанію.
 */
export const MAP_SPRITE_IDS = [
  'settlement_player',
  'bandit_camp',
  'site_iron',
  'site_stone',
  'site_wood',
  'pine_1',
  'pine_2',
  'oak_1',
  'oak_2',
  'bush',
  'hill',
  'mountain_big',
  'mountain_small',
  'mountain_twin',
  'reeds',
] as const;
export type MapSpriteId = (typeof MAP_SPRITE_IDS)[number];

export function mapSpriteUrl(id: MapSpriteId): string {
  return `${base}assets/images/map/${id}.png`;
}

/** Вступний ролик (H.264 + AAC, ~6.6 с). Стрімиться під час показу, а не завантажується заздалегідь. */
export const INTRO_VIDEO = `${base}assets/video/intro.mp4`;

/** Ресурси, які мають бути завантажені до показу головного меню. */
export const STARTUP_ASSETS: readonly string[] = [IMAGES.loadingScreen, IMAGES.mainMenu];

/**
 * Скільки чекати на decode(). У вкладці, яку браузер не малює (фонова вкладка,
 * прихована панель), decode() може не завершитися взагалі — тоді не блокуємо гру.
 */
const DECODE_TIMEOUT_MS = 300;

function preloadImage(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      // decode() прибирає ривок під час першого показу, але він — лише бонус.
      const timeout = new Promise<void>((done) => window.setTimeout(done, DECODE_TIMEOUT_MS));
      Promise.race([image.decode().catch(() => undefined), timeout]).then(() => resolve());
    };
    image.onerror = () => reject(new Error(`Не вдалося завантажити ${url}`));
    image.src = url;
  });
}

/** Завантажує всі ресурси паралельно, повідомляючи частку виконаного (0…1). */
export async function preloadAssets(
  urls: readonly string[],
  onProgress: (fraction: number) => void,
): Promise<void> {
  let loaded = 0;
  onProgress(0);
  await Promise.all(
    urls.map((url) =>
      preloadImage(url).then(() => {
        loaded += 1;
        onProgress(loaded / urls.length);
      }),
    ),
  );
}

/**
 * Зображення юнітів (docs/ART_INVENTORY.md §2): `public/assets/images/units/<id>.webp`.
 * Для армій інших власників — свій набір із префіксом (розбійники — `bandit_`).
 * Юніт без зображення показується значком.
 */
export const UNIT_ART: ReadonlySet<string> = new Set([
  'militia',
  'spearman',
  'archer',
  'swordsman',
  'crossbowman',
  'shieldbearer',
  'spearman_2',
  'archer_2',
  'swordsman_2',
  'bandit_militia',
  'bandit_spearman',
  'bandit_archer',
]);
const OWNER_ART_PREFIX: Readonly<Record<string, string>> = { bandits: 'bandit_' };

/** Покращений воїн — `<базовий>_2` (I-28). */
export function baseUnitId(unitTypeId: string): string {
  return unitTypeId.replace(/_2$/, '');
}

/**
 * Зображення юніта. Покращений воїн без власного показується базовим, і тоді `starred` —
 * на ньому малюють зірку.
 */
export function unitArt(unitTypeId: string, ownerId?: string, available: ReadonlySet<string> = UNIT_ART): { url: string; starred: boolean } | null {
  const prefix = (ownerId && OWNER_ART_PREFIX[ownerId]) ?? '';
  const id = [unitTypeId, baseUnitId(unitTypeId)].map((unit) => prefix + unit).find((key) => available.has(key));
  return id === undefined ? null : { url: `${base}assets/images/units/${id}.webp`, starred: id !== prefix + unitTypeId };
}

/**
 * Картинки мальованого села (специфікація §8, `docs/ART_PROMPTS.md` §6.7):
 * `public/assets/images/settlement/<ключ>.webp`. Ключі: `village_bg`, `plot_empty`,
 * `<buildingId>_<рівень>` (ратуша — рівень фортеці). Ключ, якого тут
 * немає, показується заглушкою — без запиту до сервера.
 */
export const SETTLEMENT_ART: ReadonlySet<string> = new Set([
  'village_bg',
  'plot_empty',
  'town_hall_1',
  'farm_1',
  'sawmill_1',
  'quarry_1',
  'barracks_1',
  'iron_mine_1',
  'warehouse_1',
  'forge_1',
  'market_1',
]);

export function settlementArtUrl(key: string, available: ReadonlySet<string> = SETTLEMENT_ART): string | null {
  return available.has(key) ? `${base}assets/images/settlement/${key}.webp` : null;
}

/** Картинка будівлі: свого рівня, а поки її немає — найближчого нижчого. */
export function buildingArtUrl(definitionId: string, level: number, available: ReadonlySet<string> = SETTLEMENT_ART): string | null {
  for (let candidate = level; candidate >= 1; candidate--) {
    const url = settlementArtUrl(`${definitionId}_${candidate}`, available);
    if (url) return url;
  }
  return null;
}

/** Завантажує картинки села наперед, щоб вкладка «Поселення» не блимала під час відкриття. */
export function warmSettlementArt(): void {
  for (const key of SETTLEMENT_ART) {
    const url = settlementArtUrl(key);
    if (url) new Image().src = url;
  }
}

const base = import.meta.env.BASE_URL;

/** Зображення інтерфейсу (public/assets/images, TECHNICAL_DESIGN.md §4). */
export const IMAGES = {
  mainMenu: `${base}assets/images/main-menu.jpg`,
  loadingScreen: `${base}assets/images/loading-screen.jpg`,
} as const;

export type ImageId = keyof typeof IMAGES;

/** Ресурси, які мають бути завантажені до показу головного меню. */
export const STARTUP_ASSETS: readonly string[] = [IMAGES.loadingScreen, IMAGES.mainMenu];

function preloadImage(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      // decode() гарантує, що зображення готове до малювання без ривка.
      image.decode().then(resolve, () => resolve());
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

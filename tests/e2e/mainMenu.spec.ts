import { expect, test, type Page } from '@playwright/test';
import { continueButton, enterMenu, mainMenu, menuItem, openMainMenu, skipButton, trackErrors, closeMissionEvents } from './helpers';

const MENU_ITEMS = [
  { id: 'newGame', label: 'Нова гра' },
  { id: 'continue', label: 'Продовжити' },
  { id: 'settings', label: 'Налаштування' },
  { id: 'extras', label: 'Додатково' },
  { id: 'exit', label: 'Вихід' },
] as const;

test.describe('запуск і головне меню', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('завантаження переходить у головне меню з п\'ятьма пунктами', async ({ page }) => {
    await openMainMenu(page);
    await expect(page).toHaveTitle('Ельдаріон: Спадок Королів');
    for (const item of MENU_ITEMS) {
      await expect(menuItem(page, item.label)).toBeVisible();
    }
  });

  for (const item of MENU_ITEMS) {
    test(`«${item.label}» відкриває вікно з такою ж назвою й закривається`, async ({ page }) => {
      await openMainMenu(page);

      // Клік мишею за координатами зони — так само, як гравець клікає по напису.
      const box = await menuItem(page, item.label).boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);

      const dialog = page.getByRole('dialog', { name: item.label });
      await expect(dialog).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      // Фокус повертається на пункт меню, з якого відкрили вікно.
      await expect(menuItem(page, item.label)).toBeFocused();
    });
  }

  test('вікно закривається кнопкою ✕ і кліком поза ним', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Налаштування').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Закрити' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    await menuItem(page, 'Додатково').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('нова гра → екран кампанії → назад у меню', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Нова гра').click();
    await page.getByRole('button', { name: 'Почати кампанію' }).click();
    await closeMissionEvents(page);
    await expect(page.getByRole('heading', { name: 'Кампанія «Вигнанець»' })).toBeVisible();
    await page.getByRole('button', { name: 'Головне меню' }).click();
    await expect(page.getByRole('navigation', { name: 'Головне меню' })).toBeVisible();
  });

  test('«Повернутися у гру» є лише після виходу з гри й відкриває той самий вигляд', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const back = menuItem(page, 'Повернутися у гру');
    const map = page.getByRole('img', { name: /Глобальна карта/ });
    const toMenu = () => page.getByRole('button', { name: 'Головне меню' }).click();

    await openMainMenu(page);
    await expect(back).toHaveCount(0);
    await menuItem(page, 'Нова гра').click();
    await page.getByRole('button', { name: 'Почати кампанію' }).click();
    await closeMissionEvents(page);
    await page.getByRole('button', { name: 'Завершити хід' }).click();

    // З міста — назад у місто, на той самий хід.
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await toMenu();
    await expect(back).toHaveText('Повернутися у гру');
    await back.click();
    await expect(page.getByRole('tab', { name: /Поселення/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.village')).toBeVisible();
    await expect(page.locator('[data-turn]')).toHaveAttribute('data-turn', '2');

    // З карти — назад на карту: те саме місце огляду й той самий маршрут.
    await page.getByRole('tab', { name: /Карта/ }).click();
    await expect(map).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
    const [T, x, y] = await Promise.all(['data-tile', 'data-cam-x', 'data-cam-y'].map(async (k) => Number(await map.getAttribute(k))));
    await map.click({ position: { x: 10.5 * T! - x!, y: 18.5 * T! - y! } });
    await expect(map).toHaveAttribute('data-route', '10,18');
    await map.hover();
    await page.mouse.wheel(0, 300);
    await expect(map).not.toHaveAttribute('data-cam-y', String(y));
    const camera = await map.getAttribute('data-cam-y');
    await toMenu();
    await back.click();
    await expect(map).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
    await expect(map).toHaveAttribute('data-cam-y', camera!);
    await expect(map).toHaveAttribute('data-route', '10,18');

    // Нова гра починається з чистого вигляду.
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await toMenu();
    await menuItem(page, 'Нова гра').click();
    await page.getByRole('button', { name: 'Почати кампанію' }).click();
    await closeMissionEvents(page);
    await expect(page.locator('[data-turn]')).toHaveAttribute('data-turn', '1');
    await expect(map).toHaveAttribute('data-route', '');
  });

  test('з «Повернутися у гру» меню керується стрілками, а кнопки не накладаються', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Нова гра').click();
    await page.getByRole('button', { name: 'Почати кампанію' }).click();
    await closeMissionEvents(page);
    await page.getByRole('button', { name: 'Головне меню' }).click();

    const boxes = await page.locator('.menu-hotspot').evaluateAll((items) =>
      items.map((item) => ({ top: item.getBoundingClientRect().top, bottom: item.getBoundingClientRect().bottom, fits: item.scrollWidth <= item.clientWidth })),
    );
    expect(boxes).toHaveLength(6);
    boxes.forEach((box, i) => {
      expect(box.fits).toBe(true);
      if (i > 0) expect(box.top).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom);
    });
    await page.keyboard.press('ArrowDown');
    await expect(menuItem(page, 'Повернутися у гру')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(menuItem(page, 'Вихід')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Кампанія «Вигнанець»' })).toBeVisible();
  });

  test('вихід у вкладці з історією: скасування лишає в меню, підтвердження показує прощання', async ({ page }) => {
    // Попередня сторінка в історії — браузер не дозволить закрити вкладку.
    await page.goto('/?previous-page');
    await openMainMenu(page);
    await menuItem(page, 'Вихід').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Скасувати' }).click();
    await expect(page.getByRole('navigation', { name: 'Головне меню' })).toBeVisible();

    await menuItem(page, 'Вихід').click();
    await page.getByRole('button', { name: 'Вийти', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Дякуємо за гру!' })).toBeVisible();
    await page.getByRole('button', { name: 'Повернутися до гри' }).click();
    await expect(page.getByRole('navigation', { name: 'Головне меню' })).toBeVisible();
  });

  test('вихід закриває вкладку, відкриту за посиланням у новій вкладці', async ({ page, context }) => {
    await page.goto('/');
    const [gameTab] = await Promise.all([
      context.waitForEvent('page'),
      page.evaluate(() => window.open('/', '_blank')),
    ]);
    await expect(gameTab.getByRole('progressbar')).toBeVisible();
    await enterMenu(gameTab);

    await menuItem(gameTab, 'Вихід').click();
    await Promise.all([
      gameTab.waitForEvent('close', { timeout: 5_000 }),
      gameTab.getByRole('button', { name: 'Вийти', exact: true }).click(),
    ]);
    expect(gameTab.isClosed()).toBe(true);
  });

  test('кнопки меню показують українські назви поверх англійських написів', async ({ page }) => {
    await openMainMenu(page);
    for (const item of MENU_ITEMS) {
      await expect(menuItem(page, item.label)).toHaveText(item.label);
    }
  });

  test('налаштування гучності зберігаються після перезавантаження', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Налаштування').click();
    const music = page.getByRole('slider', { name: 'Музика' });
    await music.fill('25');
    await expect(page.getByRole('dialog').getByText('25%')).toBeVisible();

    await page.reload();
    await enterMenu(page);
    await menuItem(page, 'Налаштування').click();
    await expect(page.getByRole('slider', { name: 'Музика' })).toHaveValue('25');

    await page.getByRole('button', { name: 'Скинути' }).click();
    await expect(page.getByRole('slider', { name: 'Музика' })).toHaveValue('70');
  });

  test('пошкоджені налаштування в сховищі не ламають гру', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('eldarion.settings', '{not json'));
    await openMainMenu(page);
    await menuItem(page, 'Налаштування').click();
    await expect(page.getByRole('slider', { name: 'Музика' })).toHaveValue('70');
  });

  test('меню керується з клавіатури', async ({ page }) => {
    await openMainMenu(page);
    await page.keyboard.press('ArrowDown');
    await expect(menuItem(page, 'Нова гра')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(menuItem(page, 'Налаштування')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(menuItem(page, 'Продовжити')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Продовжити' })).toBeVisible();
  });

  test('вкладки «Додатково» перемикаються', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Додатково').click();
    await page.getByRole('tab', { name: 'Галерея' }).click();
    await expect(page.getByRole('img', { name: 'Варта на скелі' })).toBeVisible();
    await page.getByRole('tab', { name: 'Керування' }).click();
    await expect(page.getByText('Закрити вікно')).toBeVisible();
  });
});

test('зони меню масштабуються разом із зображенням на різних розмірах вікна', async ({ page }) => {
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1280, height: 1024 },
    { width: 900, height: 500 },
  ]) {
    await page.setViewportSize(viewport);
    await openMainMenu(page);
    const stage = (await page.locator('.menu-stage').boundingBox())!;
    const exit = (await menuItem(page, 'Вихід').boundingBox())!;
    // Зона «Вихід» лежить у межах сцени на тій самій відносній позиції (y ≈ 381/768).
    expect(exit.y - stage.y).toBeCloseTo((381 / 768) * stage.height, 0);
    expect(stage.width / stage.height).toBeCloseTo(1344 / 768, 2);
  }
});

test.describe('вступний ролик', () => {
  let pageErrors: string[];

  test.beforeEach(({ page }) => {
    pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
  });

  test.afterEach(() => {
    expect(pageErrors).toEqual([]);
  });

  /** Ролик «вантажиться» безкінечно — екран лишається, доки гравець не пропустить. */
  async function holdIntroVideo(page: Page) {
    await page.route('**/assets/video/intro.mp4', () => undefined);
  }

  test('після натискання показується ролик; «Пропустити» веде в меню', async ({ page }) => {
    await holdIntroVideo(page);
    await page.goto('/');
    await continueButton(page).click({ timeout: 10_000 });

    // Той самий клік не повинен одразу пропустити ролик.
    await expect(page.locator('[data-screen=intro] video')).toBeVisible();
    await expect(skipButton(page)).toBeVisible();
    await expect(mainMenu(page)).toBeHidden();

    await skipButton(page).click();
    await expect(mainMenu(page)).toBeVisible();
  });

  test('Esc пропускає ролик', async ({ page }) => {
    await holdIntroVideo(page);
    await page.goto('/');
    await continueButton(page).click({ timeout: 10_000 });
    await expect(skipButton(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(mainMenu(page)).toBeVisible();
  });

  test('продовжити можна й клавішею', async ({ page }) => {
    await holdIntroVideo(page);
    await page.goto('/');
    await expect(continueButton(page)).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Enter');
    await expect(skipButton(page)).toBeVisible();
  });

  test('якщо ролик не завантажився, гра сама переходить у меню', async ({ page }) => {
    await page.route('**/assets/video/intro.mp4', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto('/');
    await continueButton(page).click({ timeout: 10_000 });
    await expect(mainMenu(page)).toBeVisible({ timeout: 5_000 });
  });

  test('вимкнений у налаштуваннях вступ не показується й не завантажується', async ({ page }) => {
    const videoRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/assets/video/')) videoRequests.push(request.url());
    });
    await holdIntroVideo(page);
    await openMainMenu(page);

    await menuItem(page, 'Налаштування').click();
    const toggle = page.getByRole('checkbox', { name: 'Показувати вступний ролик' });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await page.keyboard.press('Escape');

    await page.reload();
    videoRequests.length = 0;
    await continueButton(page).click({ timeout: 10_000 });
    await expect(mainMenu(page)).toBeVisible();
    expect(videoRequests).toEqual([]);

    await menuItem(page, 'Налаштування').click();
    await expect(page.getByRole('checkbox', { name: 'Показувати вступний ролик' })).not.toBeChecked();
  });
});

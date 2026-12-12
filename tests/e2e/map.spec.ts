import { expect, test, type Page } from '@playwright/test';
import { menuItem, openMainMenu, trackErrors, closeMissionEvents } from './helpers';

const MAP_W = 48;
const MAP_H = 36;

async function startCampaign(page: Page, heroName?: string) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  if (heroName !== undefined) {
    await page.getByLabel("Ім'я героя").fill(heroName);
  }
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await closeMissionEvents(page);
  await expect(page.getByRole('heading', { name: 'Кампанія «Вигнанець»' })).toBeVisible();
  await expect(canvas(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
}

const canvas = (page: Page) => page.getByRole('img', { name: /Глобальна карта/ });
const minimap = (page: Page) => page.locator('canvas.minimap');

async function camera(page: Page) {
  const element = canvas(page);
  const [tile, camX, camY] = await Promise.all([
    element.getAttribute('data-tile'),
    element.getAttribute('data-cam-x'),
    element.getAttribute('data-cam-y'),
  ]);
  return { T: Number(tile), x: Number(camX), y: Number(camY) };
}

/** Центрує камеру на клітині кліком по мінімапі (як гравець). */
async function centerOn(page: Page, x: number, y: number) {
  const box = (await minimap(page).boundingBox())!;
  await minimap(page).click({ position: { x: ((x + 0.5) / MAP_W) * box.width, y: ((y + 0.5) / MAP_H) * box.height } });
}

/** Точка клітини на полотні; якщо клітина поза видимою областю — спершу наводимо камеру. */
async function cellPoint(page: Page, x: number, y: number) {
  const box = (await canvas(page).boundingBox())!;
  let cam = await camera(page);
  let point = { x: x * cam.T + cam.T / 2 - cam.x, y: y * cam.T + cam.T / 2 - cam.y };
  const inside = (p: { x: number; y: number }) => p.x > 8 && p.y > 8 && p.x < box.width - 8 && p.y < box.height - 8;
  if (!inside(point)) {
    await centerOn(page, x, y);
    cam = await camera(page);
    point = { x: x * cam.T + cam.T / 2 - cam.x, y: y * cam.T + cam.T / 2 - cam.y };
  }
  return point;
}

async function clickCell(page: Page, x: number, y: number) {
  await canvas(page).click({ position: await cellPoint(page, x, y) });
}

async function hoverCell(page: Page, x: number, y: number) {
  await canvas(page).hover({ position: await cellPoint(page, x, y) });
}

/** Як у «Богатирях»: перший клік прокладає маршрут, другий — герой іде; чекаємо кінця анімації. */
async function walkTo(page: Page, x: number, y: number) {
  await clickCell(page, x, y);
  await expect(canvas(page)).toHaveAttribute('data-route', `${x},${y}`);
  await clickCell(page, x, y);
  await expect(canvas(page)).toHaveAttribute('data-walking', 'true');
  await expect(canvas(page)).toHaveAttribute('data-walking', 'false', { timeout: 10_000 });
}

const heroPanel = (page: Page) => page.locator('[data-panel=hero]');
const cellPanel = (page: Page) => page.locator('[data-panel=cell]');

test.describe('глобальна карта 48 × 36 (Етап 4)', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('ім\'я героя з вікна «Нова гра» показується в кампанії', async ({ page }) => {
    await startCampaign(page, 'Олеся');
    await expect(heroPanel(page)).toContainText('Олеся');
    await expect(page.locator('.settlement-bar__title')).toContainText('Олеся');
  });

  test('некоректне ім\'я не дає почати кампанію', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Нова гра').click();
    await page.getByLabel("Ім'я героя").fill('   ');
    await expect(page.getByRole('button', { name: 'Почати кампанію' })).toBeDisabled();
    await page.getByLabel("Ім'я героя").fill('Ярослава');
    await expect(page.getByRole('button', { name: 'Почати кампанію' })).toBeEnabled();
  });

  test('карта відкривається першою з центром на герої; рух 12', async ({ page }) => {
    await startCampaign(page);
    await expect(page.getByRole('tab', { name: /Карта/ })).toHaveAttribute('aria-selected', 'true');
    await expect(heroPanel(page)).toContainText('Северин');
    await expect(heroPanel(page)).toContainText('12/12');
    await expect(heroPanel(page)).toContainText('Ополченці: 8');
    // Герой (6, 18) — у видимій частині карти.
    const cam = await camera(page);
    const box = (await canvas(page).boundingBox())!;
    const heroX = 6 * cam.T + cam.T / 2 - cam.x;
    const heroY = 18 * cam.T + cam.T / 2 - cam.y;
    expect(heroX).toBeGreaterThan(0);
    expect(heroX).toBeLessThan(box.width);
    expect(heroY).toBeGreaterThan(0);
    expect(heroY).toBeLessThan(box.height);
  });

  test('рух до кам\'яного джерела захоплює його; новий хід відновлює рух', async ({ page }) => {
    await startCampaign(page);
    // Джерело під туманом війни — спершу розвідати.
    await hoverCell(page, 10, 28);
    await expect(cellPanel(page)).toContainText('Невідомі землі');
    await walkTo(page, 6, 25);
    await expect(heroPanel(page)).toContainText('5/12');

    await hoverCell(page, 10, 28);
    await expect(cellPanel(page)).toContainText("Кам'яне джерело · нічий");
    await expect(cellPanel(page)).toContainText('Клацніть, щоб прокласти шлях (4)');

    // Перший клік лише прокладає маршрут — герой стоїть.
    await clickCell(page, 10, 28);
    await expect(canvas(page)).toHaveAttribute('data-route', '10,28');
    await expect(heroPanel(page)).toContainText('5/12');
    await hoverCell(page, 10, 28);
    await expect(cellPanel(page)).toContainText('Клацніть ще раз — герой рушить');

    await clickCell(page, 10, 28);
    await expect(canvas(page)).toHaveAttribute('data-walking', 'false', { timeout: 10_000 });
    await expect(heroPanel(page)).toContainText('1/12');
    await expect(canvas(page)).toHaveAttribute('data-route', '');
    await hoverCell(page, 10, 28);
    await expect(cellPanel(page)).toContainText("Кам'яне джерело · ваш");

    await page.getByRole('button', { name: 'Завершити хід' }).click();
    await expect(heroPanel(page)).toContainText('12/12');
    await expect(page.locator('[data-panel=turn-report]')).toContainText('🪨 +7');
  });

  test('туман війни й вода: маршрут не прокладається', async ({ page }) => {
    await startCampaign(page);
    await hoverCell(page, 17, 16);
    await expect(cellPanel(page)).toContainText('Невідомі землі');
    await clickCell(page, 17, 16);
    await expect(page.getByRole('alert')).toContainText('Невідомі землі');
    await expect(canvas(page)).toHaveAttribute('data-route', '');

    // Після розвідки півдня видно озеро — воно непрохідне.
    await walkTo(page, 6, 25);
    await hoverCell(page, 5, 30);
    await expect(cellPanel(page)).toContainText('Сюди не пройти');
    await clickCell(page, 5, 30);
    await expect(page.getByRole('alert')).toContainText('Сюди не пройти');
    await expect(heroPanel(page)).toContainText('5/12');
  });

  test('багатоходовий маршрут: герой іде, скільки вистачить, решту — наступного ходу', async ({ page }) => {
    await startCampaign(page);
    await walkTo(page, 6, 25);
    await expect(heroPanel(page)).toContainText('5/12');
    await hoverCell(page, 13, 18);
    await expect(cellPanel(page)).toContainText('Клацніть, щоб прокласти шлях (7 · 2 ходи)');

    await walkTo(page, 13, 18);
    await expect(heroPanel(page)).toContainText('0/12');
    await expect(page.getByRole('alert')).toContainText('Решту шляху пройде наступного ходу');
    // Маршрут лишається до наступного ходу.
    await expect(canvas(page)).toHaveAttribute('data-route', '13,18');

    await page.getByRole('button', { name: 'Завершити хід' }).click();
    await expect(heroPanel(page)).toContainText('12/12');
    // Маршрут уже прокладено — один клік, і герой іде далі.
    await clickCell(page, 13, 18);
    await expect(canvas(page)).toHaveAttribute('data-walking', 'false', { timeout: 10_000 });
    await expect(heroPanel(page)).toContainText('10/12');
    await expect(canvas(page)).toHaveAttribute('data-route', '');
  });

  test('ворожі об\'єкти сховані туманом війни', async ({ page }) => {
    await startCampaign(page);
    await hoverCell(page, 28, 12);
    await expect(cellPanel(page)).toContainText('Невідомі землі');
    await expect(cellPanel(page)).not.toContainText('Залізна шахта');
    await hoverCell(page, 40, 24);
    await expect(cellPanel(page)).toContainText('Невідомі землі');
  });

  test('камера: перетягування не рухає героя, мінімапа й «До героя» переводять огляд', async ({ page }) => {
    await startCampaign(page);
    const before = await camera(page);
    const box = (await canvas(page).boundingBox())!;
    await page.mouse.move(box.x + 300, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + 150, { steps: 6 });
    await page.mouse.up();
    const dragged = await camera(page);
    expect(dragged.x).toBeGreaterThan(before.x);
    expect(dragged.y).toBeGreaterThan(before.y);
    await expect(heroPanel(page)).toContainText('12/12');

    await centerOn(page, 44, 4);
    const far = await camera(page);
    expect(far.x).toBeGreaterThan(dragged.x);

    await page.getByRole('button', { name: /До героя/ }).click();
    const back = await camera(page);
    expect(Math.abs(back.x - before.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.y - before.y)).toBeLessThanOrEqual(1);
  });

  test('вкладки перемикаються між картою й поселенням', async ({ page }) => {
    await startCampaign(page);
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await expect(page.locator('[data-slot=slot-1]')).toHaveAccessibleName('Ділянка 1: Ратуша, рівень I');
    await page.getByRole('tab', { name: /Карта/ }).click();
    await expect(canvas(page)).toBeVisible();
  });
});

test.describe('замок на карті: вибір і вхід', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('перший клік вибирає замок, другий — відкриває поселення', async ({ page }) => {
    await startCampaign(page);
    await clickCell(page, 6, 18);
    await expect(canvas(page)).toHaveAttribute('data-selected', 'fort_ashford');
    await expect(page.locator('[data-panel=castle]')).toContainText('Ешфорд');
    await expect(page.getByRole('tab', { name: /Карта/ })).toHaveAttribute('aria-selected', 'true');

    await clickCell(page, 6, 18);
    await expect(page.getByRole('tab', { name: /Поселення/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-slot=slot-1]')).toHaveAccessibleName('Ділянка 1: Ратуша, рівень I');
  });

  test('великий замок натискається по всій картинці, а герой перед ним — окремо', async ({ page }) => {
    await startCampaign(page);
    // Вежі на три клітини вище за клітину замку.
    await clickCell(page, 6, 15);
    await expect(canvas(page)).toHaveAttribute('data-selected', 'fort_ashford');
    await page.keyboard.press('Escape');
    await walkTo(page, 9, 18);
    await walkTo(page, 7, 19);
    await clickCell(page, 7, 19);
    await expect(canvas(page)).toHaveAttribute('data-hero-selected', 'true');
    await clickCell(page, 6, 15);
    await expect(canvas(page)).toHaveAttribute('data-hero', '6,18', { timeout: 10_000 });
  });

  test('клік деінде знімає вибір; герой поза замком повертається кнопкою «Вести героя сюди»', async ({ page }) => {
    await startCampaign(page);
    await walkTo(page, 9, 18);
    await clickCell(page, 6, 18);
    await expect(canvas(page)).toHaveAttribute('data-selected', 'fort_ashford');
    await expect(canvas(page)).toHaveAttribute('data-route', '6,18');

    await page.locator('[data-panel=castle]').getByRole('button', { name: 'Вести героя сюди' }).click();
    await expect(canvas(page)).toHaveAttribute('data-hero', '6,18', { timeout: 10_000 });

    await clickCell(page, 7, 20);
    await expect(canvas(page)).toHaveAttribute('data-selected', '');
    await expect(page.locator('[data-panel=castle]')).toHaveCount(0);
  });

  test('клік по герою, потім по замку — герой одразу йде в замок', async ({ page }) => {
    await startCampaign(page);
    await walkTo(page, 9, 18);

    // Повторний клік по герою знімає вибір.
    await clickCell(page, 9, 18);
    await expect(canvas(page)).toHaveAttribute('data-hero-selected', 'true');
    await expect(page.locator('[data-hero-hint]')).toBeVisible();
    await clickCell(page, 9, 18);
    await expect(canvas(page)).toHaveAttribute('data-hero-selected', 'false');

    await clickCell(page, 9, 18);
    await clickCell(page, 6, 18);
    await expect(canvas(page)).toHaveAttribute('data-hero', '6,18', { timeout: 10_000 });
    await expect(canvas(page)).toHaveAttribute('data-hero-selected', 'false');
    await expect(canvas(page)).toHaveAttribute('data-route', '');
    // Замок не вибирається і поселення не відкривається — герой просто стоїть у ньому.
    await expect(canvas(page)).toHaveAttribute('data-selected', '');
    await expect(page.getByRole('tab', { name: /Карта/ })).toHaveAttribute('aria-selected', 'true');
  });
});

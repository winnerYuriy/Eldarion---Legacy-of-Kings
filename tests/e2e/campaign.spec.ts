import { expect, test, type Page } from '@playwright/test';
import { closeMissionEvents, enterMenu, menuItem, openMainMenu, trackErrors } from './helpers';

const canvas = (page: Page) => page.getByRole('img', { name: /Глобальна карта/ });
const eventWindow = (page: Page, id: string) => page.locator(`[data-window="event-${id}"]`);

async function newCampaign(page: Page) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  await page.getByRole('textbox').fill('Остап');
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await expect(canvas(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
}

/** Правка автозбереження (I-24) й повторне завантаження гри з нього. */
async function reloadWith(page: Page, change: (state: Record<string, unknown>) => void) {
  await expect
    .poll(() => page.evaluate(async () => navigator.storage.getDirectory().then((r) => r.getFileHandle('avtosave')).then(() => true, () => false)))
    .toBe(true);
  await page.evaluate(`(async () => {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle('avtosave');
    const record = JSON.parse(await (await handle.getFile()).text());
    (${change.toString()})(record.state);
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(record));
    await writable.close();
  })()`);
  await page.reload();
  await enterMenu(page);
  await menuItem(page, 'Продовжити').click();
  await page.getByRole('dialog', { name: 'Продовжити' }).locator('[data-slot=auto]').getByRole('button', { name: 'Завантажити' }).click();
  await expect(canvas(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
}

test.describe('місія «Вигнанець» (Етап 7)', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('вступ Яреми звертається до героя на ім\'я; цілі й ліміт ходів на карті', async ({ page }) => {
    await newCampaign(page);
    const intro = eventWindow(page, 'ev_intro');
    await expect(intro).toContainText('Ну от, Остап, ми й удома');
    await expect(intro.getByRole('img', { name: 'Портрет Яреми' }).first()).toBeVisible();
    await intro.getByRole('button', { name: 'Далі' }).click();
    await expect(intro).toHaveCount(0);

    const objectives = page.locator('[data-panel=objectives]');
    await expect(objectives).toContainText('Хід 1 з 30');
    await expect(objectives.locator('[data-objective]')).toHaveCount(2);
    await expect(objectives.locator('[data-objective=O1]')).toContainText('Повернути залізну шахту');
    await expect(objectives.locator('[data-objective=O2]')).toHaveAttribute('data-status', 'active');
  });

  test('перебіжчик: вибір обов\'язковий, «прийняти» показує розповідь і склад охорони шахти', async ({ page }) => {
    await newCampaign(page);
    await closeMissionEvents(page);
    await page.getByRole('button', { name: 'Завершити хід' }).click();
    await reloadWith(page, (state) => {
      (state as { turn: number }).turn = 6;
      (state as { explored: string }).explored = '1'.repeat((state as { explored: string }).explored.length);
      // Герой поруч із шахтою — камера стоїть на ній.
      for (const army of (state as { armies: { id: string; position: { x: number; y: number } }[] }).armies) {
        if (army.id === 'army-player') army.position = { x: 26, y: 12 };
      }
    });

    await page.getByRole('button', { name: 'Завершити хід' }).click();
    const deserter = eventWindow(page, 'ev_deserter');
    await expect(deserter).toContainText('Перебіжчик');
    // Без відповіді не закрити: кнопки ✕ немає, Esc не діє.
    await expect(deserter.getByRole('button', { name: 'Закрити' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(deserter).toBeVisible();

    await deserter.getByRole('button', { name: 'Прийняти й вислухати' }).click();
    const response = page.locator('[data-window="event-response"]');
    await expect(response).toContainText('восьмеро з сокирами');
    await response.getByRole('button', { name: 'Далі' }).click();
    await expect(response).toHaveCount(0);

    // Наведення на шахту: склад охорони тепер відомий.
    const element = canvas(page);
    const [tile, camX, camY] = await Promise.all(['data-tile', 'data-cam-x', 'data-cam-y'].map((a) => element.getAttribute(a)));
    const T = Number(tile);
    await element.hover({ position: { x: 28 * T + T / 2 - Number(camX), y: 12 * T + T / 2 - Number(camY) } });
    await expect(page.locator('[data-guard-intel=iron_mine]')).toContainText('Ополченці 8, Лучники 4');
  });

  test('кінець 30-го ходу без шахти й лігва — поразка з підсумками; «Нова кампанія» відкриває вікно нової гри', async ({ page }) => {
    await newCampaign(page);
    await closeMissionEvents(page);
    await page.getByRole('button', { name: 'Завершити хід' }).click();
    await reloadWith(page, (state) => {
      (state as { turn: number }).turn = 30;
    });

    await page.getByRole('button', { name: 'Завершити хід' }).click();
    const end = page.locator('[data-window=campaign-end]');
    await expect(end.locator('[data-campaign-result]')).toHaveAttribute('data-defeat-reason', 'timeUp');
    await expect(end).toContainText('Поразка');
    await expect(end).toContainText('Зима на порозі');
    await expect(end).toContainText('30 / 30');
    await expect(page.getByRole('button', { name: 'Завершити хід' })).toBeDisabled();

    await end.getByRole('button', { name: 'Нова кампанія' }).click();
    await expect(page.getByRole('button', { name: 'Почати кампанію' })).toBeVisible();
  });
});

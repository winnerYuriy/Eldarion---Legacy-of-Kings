import { expect, test, type Page } from '@playwright/test';
import { closeMissionEvents, menuItem, openMainMenu, reloadWithAutosave, trackErrors } from './helpers';

const canvas = (page: Page) => page.getByRole('img', { name: /Глобальна карта/ });
const eventWindow = (page: Page, id: string) => page.locator(`[data-window="event-${id}"]`);

async function newCampaign(page: Page) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  await page.getByRole('textbox').fill('Остап');
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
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

  test('текст повідомлень: на великому екрані 24 px, на телефоні 16 px; заголовок не змінюється', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Нова гра').click();
    await page.getByRole('button', { name: 'Почати кампанію' }).click();
    const intro = page.locator('[data-window="event-ev_intro"]');
    await expect(intro).toBeVisible({ timeout: 15_000 });
    const size = (selector: string) => intro.locator(selector).first().evaluate((element) => getComputedStyle(element).fontSize);
    for (const [width, height, text] of [[1920, 1080, '24px'], [1366, 768, '24px'], [390, 844, '16px']] as const) {
      await page.setViewportSize({ width, height });
      expect(await size('.mission-line')).toBe(text);
      expect(await size('.window__title')).toBe('21.6px');
      await expect(intro.getByRole('button', { name: 'Далі' })).toBeInViewport();
    }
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
    await reloadWithAutosave(page, (state) => {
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
    await reloadWithAutosave(page, (state) => {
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

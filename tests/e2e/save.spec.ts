import { expect, test, type Page } from '@playwright/test';
import { enterMenu, menuItem, openMainMenu, trackErrors } from './helpers';

const canvas = (page: Page) => page.getByRole('img', { name: /Глобальна карта/ });
const continueWindow = (page: Page) => page.getByRole('dialog', { name: 'Продовжити' });

async function startCampaign(page: Page) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await expect(canvas(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
}

/** Клітина у видимій частині карти (поруч із фортецею). */
async function clickCell(page: Page, x: number, y: number) {
  const element = canvas(page);
  const [tile, camX, camY] = await Promise.all(['data-tile', 'data-cam-x', 'data-cam-y'].map((a) => element.getAttribute(a)));
  const T = Number(tile);
  await element.click({ position: { x: x * T + T / 2 - Number(camX), y: y * T + T / 2 - Number(camY) } });
}

test.describe('автозбереження (I-24)', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('після «Завершити хід» гра зберігається й продовжується після перезавантаження', async ({ page }) => {
    await startCampaign(page);
    await expect(page.locator('[data-autosave]')).toHaveCount(0);

    // Герой іде на 3 клітини дорогою, далі — кінець ходу.
    await clickCell(page, 9, 18);
    await clickCell(page, 9, 18);
    await expect(canvas(page)).toHaveAttribute('data-hero', '9,18', { timeout: 10_000 });
    await page.getByRole('button', { name: 'Завершити хід' }).click();
    await expect(page.locator('[data-autosave]')).toHaveAttribute('data-autosave', '2');
    await expect(page.locator('[data-autosave]')).toContainText('Збережено');

    await page.reload();
    await enterMenu(page);
    await menuItem(page, 'Продовжити').click();
    const slot = continueWindow(page).locator('[data-slot=auto]');
    await expect(slot).toContainText('Северин · хід 2');
    await slot.getByRole('button', { name: 'Завантажити' }).click();

    await expect(page.getByRole('heading', { name: 'Кампанія «Вигнанець»' })).toBeVisible();
    await expect(page.locator('[data-turn]')).toHaveAttribute('data-turn', '2');
    await expect(canvas(page)).toHaveAttribute('data-hero', '9,18');
    await expect(page.locator('[data-panel=hero]')).toContainText('12/12');
  });

  test('без збережень і з пошкодженим збереженням нічого не завантажується', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Продовжити').click();
    await expect(continueWindow(page)).toContainText('Збережених ігор ще немає');
    await expect(continueWindow(page).locator('[data-slot=auto]')).toHaveCount(0);

    await page.evaluate(() => localStorage.setItem('eldarion.save.auto', '{"formatVersion":1,"state":{}}'));
    await page.reload();
    await enterMenu(page);
    await menuItem(page, 'Продовжити').click();
    await expect(continueWindow(page).getByRole('alert')).toContainText('пошкоджене');
    await expect(continueWindow(page).locator('[data-slot=auto]')).toHaveCount(0);
  });
});

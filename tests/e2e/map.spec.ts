import { expect, test, type Page } from '@playwright/test';
import { menuItem, openMainMenu, trackErrors } from './helpers';

async function startCampaign(page: Page, heroName?: string) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  if (heroName !== undefined) {
    await page.getByLabel("Ім'я героя").fill(heroName);
  }
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await expect(page.getByRole('heading', { name: 'Кампанія «Вигнанець»' })).toBeVisible();
}

const canvas = (page: Page) => page.getByRole('img', { name: /Глобальна карта/ });

/** Точка в центрі клітини карти (координати рендерер віддає через data-атрибути). */
async function cellPoint(page: Page, x: number, y: number) {
  const element = canvas(page);
  await expect(element).toHaveAttribute('data-cell', /\d+/);
  const [cell, ox, oy] = await Promise.all([
    element.getAttribute('data-cell'),
    element.getAttribute('data-offset-x'),
    element.getAttribute('data-offset-y'),
  ]);
  return { x: Number(ox) + (x + 0.5) * Number(cell), y: Number(oy) + (y + 0.5) * Number(cell) };
}

async function clickCell(page: Page, x: number, y: number) {
  await canvas(page).click({ position: await cellPoint(page, x, y) });
}

async function hoverCell(page: Page, x: number, y: number) {
  await canvas(page).hover({ position: await cellPoint(page, x, y) });
}

const heroPanel = (page: Page) => page.locator('[data-panel=hero]');
const cellPanel = (page: Page) => page.locator('[data-panel=cell]');

test.describe('глобальна карта (Етап 4)', () => {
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

  test('карта відкривається першою; герой із запасом руху 6', async ({ page }) => {
    await startCampaign(page);
    await expect(page.getByRole('tab', { name: /Карта/ })).toHaveAttribute('aria-selected', 'true');
    await expect(canvas(page)).toBeVisible();
    await expect(heroPanel(page)).toContainText('Северин');
    await expect(heroPanel(page)).toContainText('6/6');
    await expect(heroPanel(page)).toContainText('Ополченці: 8');
  });

  test('рух до кам\'яного джерела захоплює його; новий хід відновлює рух', async ({ page }) => {
    await startCampaign(page);
    await hoverCell(page, 5, 14);
    await expect(cellPanel(page)).toContainText("Кам'яне джерело · нічий");
    await expect(cellPanel(page)).toContainText('Клацніть, щоб піти сюди (5)');

    await clickCell(page, 5, 14);
    await expect(heroPanel(page)).toContainText('1/6');
    await hoverCell(page, 5, 14);
    await expect(cellPanel(page)).toContainText("Кам'яне джерело · ваш");

    await page.getByRole('button', { name: 'Завершити хід' }).click();
    await expect(heroPanel(page)).toContainText('6/6');
    await expect(page.locator('[data-panel=turn-report]')).toContainText('🪨 +7');
  });

  test('далека клітина недосяжна, річка непрохідна', async ({ page }) => {
    await startCampaign(page);
    await hoverCell(page, 12, 9);
    await expect(cellPanel(page)).toContainText('Не вистачає очок руху цього ходу');
    await clickCell(page, 8, 6);
    await expect(page.getByRole('alert')).toContainText('Сюди не пройти');
    await expect(heroPanel(page)).toContainText('6/6');
  });

  test('ворожа охорона показує лише приблизний розмір', async ({ page }) => {
    await startCampaign(page);
    await hoverCell(page, 14, 6);
    await expect(cellPanel(page)).toContainText('Залізна шахта · розбійники');
    await expect(cellPanel(page)).toContainText('Охорона: загін');
    await hoverCell(page, 20, 12);
    await expect(cellPanel(page)).toContainText('Охорона: велике військо');
  });

  test('вкладки перемикаються між картою й поселенням', async ({ page }) => {
    await startCampaign(page);
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await expect(page.locator('[data-slot=slot-1]')).toHaveAccessibleName('Слот 1: Ратуша');
    await page.getByRole('tab', { name: /Карта/ }).click();
    await expect(canvas(page)).toBeVisible();
  });
});

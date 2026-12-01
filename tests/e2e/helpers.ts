import { expect, type Page } from '@playwright/test';

/** Збирає помилки консолі та сторінки, щоб тести падали на будь-якому JS-збої. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

export const continueButton = (page: Page) => page.getByRole('button', { name: 'Натисніть, щоб продовжити' });
export const skipButton = (page: Page) => page.getByRole('button', { name: /Пропустити/ });
export const mainMenu = (page: Page) => page.getByRole('navigation', { name: 'Головне меню' });

/**
 * Від екрана завантаження до головного меню. Ролик пропускається, якщо він показався
 * (у Chromium без H.264 він може одразу завершитися помилкою — тоді гра сама йде в меню).
 */
export async function enterMenu(page: Page) {
  await continueButton(page).click({ timeout: 10_000 });
  await expect(mainMenu(page).or(skipButton(page))).toBeVisible({ timeout: 10_000 });
  if (await skipButton(page).isVisible()) {
    await skipButton(page).click({ timeout: 2_000 }).catch(() => undefined);
  }
  await expect(mainMenu(page)).toBeVisible({ timeout: 12_000 });
}

export async function openMainMenu(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('progressbar')).toBeVisible();
  await enterMenu(page);
}

export const menuItem = (page: Page, label: string) =>
  page.getByRole('navigation', { name: 'Головне меню' }).getByRole('button', { name: label });

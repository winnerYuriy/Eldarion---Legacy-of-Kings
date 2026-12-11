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

/** Закриває вікна подій місії («Далі»), що відкрилися на початку кампанії (вступ Яреми, Етап 7). */
export async function closeMissionEvents(page: Page) {
  const dialog = page.locator('[data-window^="event-"]');
  await expect(dialog.first()).toBeVisible({ timeout: 15_000 });
  while ((await dialog.count()) > 0) {
    await dialog.first().getByRole('button', { name: 'Далі' }).click();
  }
}

/**
 * «Завершити хід» і закрити вікна подій нового ходу, як зробив би гравець
 * (біженці на 5-му, перебіжчик на 7-му — його проганяють).
 */
export async function endTurnClosingEvents(page: Page) {
  const turn = page.locator('[data-turn]').first();
  const before = Number(await turn.getAttribute('data-turn'));
  await page.getByRole('button', { name: 'Завершити хід' }).click();
  await expect(turn).toHaveAttribute('data-turn', String(before + 1));
  const dialog = page.locator('[data-window^="event-"]');
  while ((await dialog.count()) > 0) {
    const next = dialog.first().getByRole('button', { name: 'Далі' });
    if ((await next.count()) > 0) await next.click();
    else await dialog.first().locator('[data-choice=reject]').click();
  }
}

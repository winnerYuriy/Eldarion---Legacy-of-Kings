import { expect, test, type Page } from '@playwright/test';
import { closeMissionEvents, continueButton, enterMenu, menuItem, trackErrors } from './helpers';

/** Рахує запущені джерела звуку: чути тест не може, але може побачити, що гра їх справді вмикає. */
async function countSources(page: Page) {
  await page.addInitScript(() => {
    const counter = window as unknown as { soundSources: number };
    counter.soundSources = 0;
    const start = AudioScheduledSourceNode.prototype.start;
    const buffered = AudioBufferSourceNode.prototype.start;
    AudioScheduledSourceNode.prototype.start = function (...args) {
      counter.soundSources += 1;
      return start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.start = function (...args) {
      counter.soundSources += 1;
      return buffered.apply(this, args);
    };
  });
}

const sources = (page: Page) => page.evaluate(() => (window as unknown as { soundSources: number }).soundSources);
const music = (page: Page) => page.locator('html');

test('звук: музика меню й кампанії, ефекти, повзунок «Музика» на нулі вимикає мелодію', async ({ page }) => {
  const errors = trackErrors(page);
  await countSources(page);
  await page.goto('/');
  await expect(continueButton(page)).toBeVisible({ timeout: 10_000 });
  expect(await sources(page)).toBe(0);
  await enterMenu(page);
  await expect(music(page)).toHaveAttribute('data-music', 'menu');
  expect(await sources(page)).toBeGreaterThan(0);

  await menuItem(page, 'Налаштування').click();
  await page.locator('input[name=musicVolume]').fill('0');
  await expect(music(page)).toHaveAttribute('data-music', 'none');
  // Без музики лишаються самі ефекти: клацання кнопки.
  const quiet = await sources(page);
  await page.waitForTimeout(700);
  expect(await sources(page)).toBe(quiet);
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect.poll(() => sources(page)).toBeGreaterThan(quiet);

  await menuItem(page, 'Налаштування').click();
  await page.locator('input[name=effectsVolume]').fill('0');
  const silent = await sources(page);
  await page.getByRole('button', { name: 'Готово' }).click();
  await page.waitForTimeout(200);
  expect(await sources(page)).toBe(silent);

  await menuItem(page, 'Налаштування').click();
  await page.locator('input[name=musicVolume]').fill('70');
  await expect(music(page)).toHaveAttribute('data-music', 'menu');
  await page.getByRole('button', { name: 'Готово' }).click();
  await menuItem(page, 'Нова гра').click();
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await closeMissionEvents(page);
  await expect(music(page)).toHaveAttribute('data-music', 'campaign');
  await page.getByRole('button', { name: 'Головне меню' }).click();
  await expect(music(page)).toHaveAttribute('data-music', 'menu');
  expect(errors).toEqual([]);
});

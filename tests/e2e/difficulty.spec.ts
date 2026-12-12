import { expect, test, type Page } from '@playwright/test';
import { closeMissionEvents, menuItem, openMainMenu, reloadWithAutosave, trackErrors } from './helpers';

const canvas = (page: Page) => page.getByRole('img', { name: /Глобальна карта/ });
const dialog = (page: Page) => page.getByRole('dialog');

async function cellPoint(page: Page, x: number, y: number) {
  const [tile, camX, camY] = await Promise.all(['data-tile', 'data-cam-x', 'data-cam-y'].map((a) => canvas(page).getAttribute(a)));
  const T = Number(tile);
  return { x: x * T + T / 2 - Number(camX), y: y * T + T / 2 - Number(camY) };
}

test.describe('складність (I-28)', () => {
  let errors: string[];
  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.setViewportSize({ width: 1366, height: 768 });
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test('вибір у новій грі: Звичайна за замовчуванням, опис змінюється, працює з клавіатури', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Нова гра').click();
    const effect = dialog(page).locator('[data-difficulty-effect]');
    await expect(dialog(page).getByRole('radio', { name: 'Звичайна' })).toBeChecked();
    await expect(effect).toHaveText('Розбійники один раз посиляться на 15-му ході: здоров’я +10 %, атака +1.');
    await dialog(page).getByRole('radio', { name: 'Легка' }).click();
    await expect(effect).toHaveText('Розбійники один раз посиляться на 20-му ході: здоров’я +10 %.');
    await page.keyboard.press('ArrowLeft');
    await expect(dialog(page).getByRole('radio', { name: 'Важка' })).toBeChecked();
    await expect(effect).toHaveText('Розбійники один раз посиляться на 10-му ході: здоров’я +20 %, атака +1, броня +1.');
  });

  test('Важка: посилення на 10-му ході — подія, підказка на карті, вікно битви, «Продовжити»', async ({ page }) => {
    await openMainMenu(page);
    await menuItem(page, 'Нова гра').click();
    await dialog(page).getByRole('radio', { name: 'Важка' }).click();
    await page.getByRole('button', { name: 'Почати кампанію' }).click();
    await closeMissionEvents(page);
    await page.getByRole('button', { name: 'Завершити хід' }).click();
    // Герой стоїть біля лісового табору (22, 6) наприкінці 9-го ходу.
    await reloadWithAutosave(page, (raw) => {
      const state = raw as { turn: number; difficulty: string; explored: string; armies: Record<string, unknown>[] };
      if (state.difficulty !== 'hard') throw new Error(state.difficulty);
      state.turn = 9;
      state.explored = '1'.repeat(state.explored.length);
      const army = state.armies.find((a) => a['id'] === 'army-player')!;
      army['position'] = { x: 21, y: 6 };
      army['unitStacks'] = [{ id: 'e2e-0', unitTypeId: 'spearman', count: 20, morale: 70 }];
    });
    // «Попередження» 9-го ходу.
    await closeMissionEvents(page);

    await page.getByRole('button', { name: 'Завершити хід' }).click();
    const event = page.locator('[data-window="event-ev_bandits_hardened"]');
    await expect(event).toContainText('здоров’я +20 %, атака +1, броня +1');
    await event.getByRole('button', { name: 'Далі' }).click();

    await canvas(page).hover({ position: await cellPoint(page, 22, 6) });
    await expect(page.locator('[data-hardened]')).toHaveText('Загартовані: здоров’я +20 %, атака +1, броня +1');
    await canvas(page).click({ position: await cellPoint(page, 22, 6) });
    await canvas(page).click({ position: await cellPoint(page, 22, 6) });
    const battle = page.locator('[data-panel=battle]');
    await expect(battle.locator('[data-hardened]')).toHaveText('Розбійники загартовані: здоров’я +20 %, атака +1, броня +1');
    await expect(battle.getByRole('button', { name: /Ворог: Ополченці 6 \(загартовані\)|Атакувати: Ополченці 6 \(загартовані\)/ })).toBeVisible();

    await page.getByRole('button', { name: 'Головне меню' }).click();
    await menuItem(page, 'Продовжити').click();
    await expect(dialog(page).locator('[data-slot=auto]')).toContainText('Важка');
  });
});

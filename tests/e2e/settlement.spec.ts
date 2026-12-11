import { expect, test, type Page } from '@playwright/test';
import { menuItem, openMainMenu, trackErrors, closeMissionEvents, endTurnClosingEvents, reloadWithAutosave } from './helpers';

/** Нова кампанія → екран поселення. */
async function startCampaign(page: Page) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await closeMissionEvents(page);
  await expect(page.getByRole('heading', { name: 'Кампанія «Вигнанець»' })).toBeVisible();
  await page.getByRole('tab', { name: /Поселення/ }).click();
}

const slot = (page: Page, id: string) => page.locator(`[data-slot=${id}]`);
const resource = (page: Page, type: string) => page.locator(`[data-resource=${type}] .resource__amount`);
const endTurn = (page: Page) => endTurnClosingEvents(page);

test.describe('екран поселення (Етап 3)', () => {
  let errors: string[];

  test.beforeEach(({ page }) => {
    errors = trackErrors(page);
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('стартовий стан: ресурси, населення й слоти за балансом', async ({ page }) => {
    await startCampaign(page);
    await expect(resource(page, 'gold')).toHaveText('500');
    await expect(resource(page, 'wood')).toHaveText('100');
    await expect(resource(page, 'population')).toHaveText('40');
    await expect(slot(page, 'slot-1')).toHaveAccessibleName('Слот 1: Ратуша');
    await expect(slot(page, 'slot-5')).toHaveAccessibleName('Слот 5: Вільна ділянка');
    await expect(slot(page, 'slot-6')).toHaveAccessibleName('Слот 6: Заблокована ділянка');
  });

  test('покращення ферми на фортеці II: рівень II і 15 робочих місць (I-28)', async ({ page }) => {
    await startCampaign(page);
    await expect(page.getByRole('button', { name: 'Покращити: Ферма' })).toHaveAttribute('title', /рівень фортеці/);
    await endTurn(page);
    await reloadWithAutosave(page, (state) => {
      const fort = (state as { settlements: { tier: number; resources: Record<string, number> }[] }).settlements[0]!;
      fort.tier = 2;
      fort.resources = { gold: 900, wood: 200, stone: 200, iron: 50, food: 200 };
    });
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await page.getByRole('button', { name: 'Покращити: Ферма' }).click();
    await expect(slot(page, 'slot-2')).toHaveAttribute('data-level', '2');
    await expect(slot(page, 'slot-2')).toContainText('/15');
    await expect(page.getByRole('button', { name: 'Покращити: Лісопилка' })).toHaveAttribute('title', /Цього ходу вже будували/);
  });

  test('казарма з\'являється одразу; друга споруда цього ходу недоступна (I-28)', async ({ page }) => {
    await startCampaign(page);
    await expect(page.locator('[data-construction]')).toHaveAttribute('data-construction', 'ready');
    await slot(page, 'slot-5').getByRole('button', { name: 'Будувати' }).click();

    const buildWindow = page.getByRole('dialog', { name: /Будівництво/ });
    await expect(buildWindow.getByRole('button', { name: 'Будувати: Кузня' })).toBeDisabled();
    await buildWindow.getByRole('button', { name: 'Будувати: Казарма' }).click();
    await expect(buildWindow).toBeHidden();

    await expect(resource(page, 'gold')).toHaveText('360');
    await expect(slot(page, 'slot-5')).toHaveAccessibleName('Слот 5: Казарма');
    await expect(slot(page, 'slot-5').getByRole('button', { name: /Відкрити/ })).toBeVisible();
    await expect(page.locator('[data-construction]')).toHaveAttribute('data-construction', 'used');
    // Розчистити ділянку цього ходу вже не можна.
    await expect(slot(page, 'slot-6').getByRole('button', { name: /Розчистити/ })).toBeDisabled();
    // Причина видна поруч із вимкненими кнопками.
    await expect(slot(page, 'slot-6').getByRole('button', { name: /Розчистити/ })).toHaveAttribute('title', /Цього ходу вже будували/);
    await expect(page.getByRole('region', { name: /Рівень фортеці/ })).toContainText('Цього ходу вже будували');

    await endTurn(page);
    await expect(page.locator('[data-construction]')).toHaveAttribute('data-construction', 'ready');
    await expect(slot(page, 'slot-6').getByRole('button', { name: /Розчистити/ })).toBeEnabled();
  });

  test('працівники: додати й зняти', async ({ page }) => {
    await startCampaign(page);
    const sawmill = slot(page, 'slot-3');
    await expect(sawmill).toContainText('5/8');
    await sawmill.getByRole('button', { name: 'Додати працівника: Лісопилка' }).click();
    await expect(sawmill).toContainText('6/8');
    await expect(page.locator('[data-resource=population]')).toContainText('19 вільних');
    await sawmill.getByRole('button', { name: 'Зняти працівника: Лісопилка' }).click();
    await expect(sawmill).toContainText('5/8');
    // Ферма заповнена — додати не можна.
    await expect(slot(page, 'slot-2').getByRole('button', { name: 'Додати працівника: Ферма' })).toBeDisabled();
  });

  test('розчистка заблокованої ділянки за 60 золота й 20 деревини', async ({ page }) => {
    await startCampaign(page);
    await slot(page, 'slot-6').getByRole('button', { name: /Розчистити/ }).click();
    await expect(resource(page, 'gold')).toHaveText('440');
    // Ділянка відкривається одразу (I-28); наступна розчистка дорожча.
    await expect(slot(page, 'slot-6')).toHaveAccessibleName('Слот 6: Вільна ділянка');
    await expect(slot(page, 'slot-7').getByRole('button', { name: /Розчистити/ })).toContainText('90');
  });

  test('знесення каменоломні з підтвердженням', async ({ page }) => {
    await startCampaign(page);
    await slot(page, 'slot-4').getByRole('button', { name: 'Знести: Каменоломня' }).click();
    const dialog = page.getByRole('dialog', { name: 'Знести будівлю?' });
    await expect(dialog).toContainText('🪙 50 · 🪵 17');
    await dialog.getByRole('button', { name: 'Знести' }).click();
    await expect(slot(page, 'slot-4')).toHaveAccessibleName('Слот 4: Вільна ділянка');
    await expect(resource(page, 'gold')).toHaveText('550');
    await expect(page.locator('[data-resource=population]')).toContainText('25 вільних');
  });

  test('підвищення рівня недоступне без казарми', async ({ page }) => {
    await startCampaign(page);
    await expect(page.getByRole('button', { name: /Підвищити до рівня 2/ })).toBeDisabled();
    await expect(page.getByText('Потрібно: Казарма')).toBeVisible();
  });

  test('на малому екрані вікно будівництва вміщується й прокручується до ринку', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 480 });
    await startCampaign(page);
    await slot(page, 'slot-5').getByRole('button', { name: 'Будувати' }).click();

    const dialog = page.getByRole('dialog', { name: /Будівництво/ });
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(480);

    const market = dialog.getByRole('button', { name: 'Будувати: Ринок' });
    await market.scrollIntoViewIfNeeded();
    await expect(market).toBeInViewport();
  });

  test('«Нова гра» починає кампанію заново', async ({ page }) => {
    await startCampaign(page);
    await endTurn(page);
    await expect(page.getByText('Хід 2')).toBeVisible();
    await page.getByRole('button', { name: 'Головне меню' }).click();
    await menuItem(page, 'Нова гра').click();
    await page.getByRole('button', { name: 'Почати кампанію' }).click();
    await closeMissionEvents(page);
    await expect(page.locator('[data-turn]').first()).toHaveAttribute('data-turn', '1');
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await expect(resource(page, 'gold')).toHaveText('500');
  });
});

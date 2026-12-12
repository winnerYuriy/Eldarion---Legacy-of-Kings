import { expect, test, type Page } from '@playwright/test';
import { menuItem, openMainMenu, trackErrors, closeMissionEvents, endTurnClosingEvents, openPlot, reloadWithAutosave } from './helpers';

const slot = (page: Page, id: string) => page.locator(`[data-slot=${id}]`);
const resource = (page: Page, type: string) => page.locator(`[data-resource=${type}] .resource__amount`);
const endTurn = (page: Page) => endTurnClosingEvents(page);
const armyPanel = (page: Page) => page.locator('[data-panel=army]');
const barracksWindow = (page: Page) => page.getByRole('dialog', { name: /Казарма/ });

/** Нова кампанія → поселення → казарма (одразу); три ходи — запас ресурсів для найму. */
async function campaignWithBarracks(page: Page) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await closeMissionEvents(page);
  await expect(page.getByRole('heading', { name: 'Кампанія «Вигнанець»' })).toBeVisible();
  await page.getByRole('tab', { name: /Поселення/ }).click();
  await openPlot(page, 'slot-5');
  await page.getByRole('dialog', { name: /Будівництво/ }).getByRole('button', { name: 'Будувати: Казарма' }).click();
  for (let i = 0; i < 3; i++) await endTurn(page);
  await expect(slot(page, 'slot-5')).toHaveAccessibleName('Ділянка 5: Казарма, рівень I');
}

test.describe('військо й найм (Етап 5)', () => {
  let errors: string[];

  test.beforeEach(({ page }) => {
    errors = trackErrors(page);
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('найм ополченців: мешканці й золото списуються, наступного ходу — гарнізон, далі герою', async ({ page }) => {
    await campaignWithBarracks(page);
    await expect(armyPanel(page)).toContainText('Гарнізон порожній');
    const gold = Number(await resource(page, 'gold').textContent());
    const population = Number(await resource(page, 'population').textContent());

    await openPlot(page, 'slot-5');
    await page.getByRole('button', { name: 'Відкрити: Казарма' }).click();
    const militia = barracksWindow(page).locator('[data-unit=militia]');
    await militia.getByRole('button', { name: 'Більше: Ополченці' }).click();
    await militia.getByRole('button', { name: 'Найняти: Ополченці' }).click();
    // Списоносцям потрібні списи — без них найм недоступний.
    await expect(barracksWindow(page).getByRole('button', { name: 'Найняти: Списоносці' })).toBeDisabled();
    await expect(barracksWindow(page).locator('[data-unit=spearman]')).toContainText('Не вистачає спорядження');
    // Мечникам (рівень II) потрібні ще й рівень фортеці та кузня.
    await expect(barracksWindow(page).locator('[data-unit=swordsman]')).toContainText('Потрібен рівень 2');
    // Найм стоїть у спільній черзі казарми.
    await expect(barracksWindow(page).locator('[data-order=recruitment]')).toContainText('Ополченці × 6');
    await barracksWindow(page).getByRole('button', { name: 'Закрити' }).click();

    await expect(resource(page, 'gold')).toHaveText(String(gold - 6 * 8));
    await expect(resource(page, 'population')).toHaveText(String(population - 6));
    await expect(armyPanel(page)).toContainText('У черзі казарми: Ополченці 6 (⏳ 1)');

    await endTurn(page);
    await expect(page.locator('[data-panel=turn-report]')).toContainText('Прибули в гарнізон: Ополченці 6');
    const garrison = armyPanel(page).locator('[data-army=garrison]');
    await expect(garrison).toContainText('Ополченці: 6');

    await garrison.getByRole('button', { name: 'До героя: Ополченці 6' }).click();
    await expect(armyPanel(page)).toContainText('Гарнізон порожній');
    const hero = armyPanel(page).locator('[data-army=hero]');
    await expect(hero).toContainText('Ополченці: 14');
    // Останній загін героя лишається з ним (I-25).
    await expect(hero.getByRole('button', { name: 'У гарнізон: Ополченці 14' })).toBeDisabled();
  });

  test('найм чекає в черзі казарми після списів; знесення попереджає про замовлення', async ({ page }) => {
    await campaignWithBarracks(page);
    await openPlot(page, 'slot-5');
    await page.getByRole('button', { name: 'Відкрити: Казарма' }).click();
    const spear = barracksWindow(page).locator('[data-recipe=spear]');
    await spear.getByRole('spinbutton').fill('4');
    await spear.getByRole('button', { name: "Замовити: Дерев'яний спис" }).click();
    await barracksWindow(page).locator('[data-unit=militia]').getByRole('button', { name: 'Найняти: Ополченці' }).click();
    const orders = barracksWindow(page).locator('[data-panel=orders]');
    await expect(orders.locator('[data-order=equipment]')).toContainText('⏳ 2');
    await expect(orders.locator('[data-order=recruitment]')).toContainText('⏳ 3');
    await barracksWindow(page).getByRole('button', { name: 'Закрити' }).click();
    await expect(armyPanel(page)).toContainText('У черзі казарми: Ополченці 5 (⏳ 3)');

    await openPlot(page, 'slot-5');
    await page.getByRole('button', { name: 'Знести: Казарма' }).click();
    const demolish = page.getByRole('dialog', { name: 'Знести будівлю?' });
    await expect(demolish.locator('[data-warning=orders]')).toContainText('Замовлень у черзі: 2');
    await demolish.getByRole('button', { name: 'Скасувати' }).click();
  });

  test('казарма II перевчає загін і наймає покращених; казарма III — до 40 за раз', async ({ page }) => {
    await campaignWithBarracks(page);
    await reloadWithAutosave(page, (state) => {
      const fort = (state['settlements'] as Record<string, unknown>[])[0]!;
      fort['tier'] = 3;
      fort['builtThisTurn'] = false;
      fort['resources'] = { gold: 1000, wood: 100, stone: 100, iron: 75, food: 200 };
      const people = fort['population'] as Record<string, number>;
      people['civilians'] = (people['civilians'] ?? 0) + 30;
      people['unemployed'] = (people['unemployed'] ?? 0) + 30;
    });
    await page.getByRole('tab', { name: /Поселення/ }).click();

    // Рівень II — справжнім покращенням у вікні будівлі.
    await openPlot(page, 'slot-5');
    const building = page.getByRole('dialog', { name: /Казарма/ });
    await expect(building).toContainText('Наймає покращених воїнів');
    await building.getByRole('button', { name: 'Покращити: Казарма' }).click();
    await expect(building).toContainText('Бійців в одному замовленні: 20 → 40');
    await building.getByRole('button', { name: 'Відкрити: Казарма' }).click();

    const gold = Number(await resource(page, 'gold').textContent());
    const upgrades = barracksWindow(page).locator('[data-panel=stack-upgrades]');
    await expect(upgrades).toContainText('Ополченці 8 → Дружинники');
    await upgrades.getByRole('button', { name: 'Покращити: Ополченці 8' }).click();
    await expect(resource(page, 'gold')).toHaveText(String(gold - 32));
    await expect(upgrades).toContainText('Усі загони у фортеці вже покращено');
    await expect(barracksWindow(page).locator('[data-unit=militia]')).toHaveCount(0);
    await expect(barracksWindow(page).locator('[data-unit=militia_2] .unit-art__star')).toBeVisible();
    await expect(barracksWindow(page).getByRole('spinbutton', { name: /Дружинники/ })).toHaveAttribute('max', '20');
    await barracksWindow(page).getByRole('button', { name: 'Закрити' }).click();
    await expect(armyPanel(page).locator('[data-army=hero]')).toContainText('Дружинники: 8');

    await endTurn(page);
    await reloadWithAutosave(page, (state) => {
      const fort = (state['settlements'] as Record<string, unknown>[])[0]!;
      fort['resources'] = { gold: 1000, wood: 100, stone: 100, iron: 75, food: 200 };
      for (const b of fort['buildings'] as Record<string, unknown>[]) if (b['definitionId'] === 'barracks') b['level'] = 3;
    });
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await openPlot(page, 'slot-5');
    await page.getByRole('button', { name: 'Відкрити: Казарма' }).click();
    const guard = barracksWindow(page).locator('[data-unit=militia_2]');
    await guard.getByRole('button', { name: 'Максимум: Дружинники' }).click();
    await expect(guard.getByRole('spinbutton')).toHaveValue('40');
    await guard.getByRole('button', { name: 'Найняти: Дружинники' }).click();
    await barracksWindow(page).getByRole('button', { name: 'Закрити' }).click();
    await endTurn(page);
    await expect(armyPanel(page).locator('[data-army=garrison] .stack-list__item')).toHaveCount(2);
  });

  test('списи в казармі: замовлення, черга й готові предмети на складі', async ({ page }) => {
    await campaignWithBarracks(page);
    await openPlot(page, 'slot-5');
    await page.getByRole('button', { name: 'Відкрити: Казарма' }).click();
    const spear = barracksWindow(page).locator('[data-recipe=spear]');
    await spear.getByRole('spinbutton').fill('4');
    await expect(spear.getByRole('button', { name: "Замовити: Дерев'яний спис" })).toContainText('⏳ 2');
    await spear.getByRole('button', { name: "Замовити: Дерев'яний спис" }).click();
    await expect(barracksWindow(page).locator('[data-panel=orders]')).toContainText("Дерев'яний спис × 4");
    await barracksWindow(page).getByRole('button', { name: 'Закрити' }).click();

    await endTurn(page);
    await endTurn(page);
    await expect(page.locator('[data-panel=turn-report]')).toContainText("Готове спорядження: Дерев'яний спис × 4");
    await expect(armyPanel(page).locator('[data-army=equipment]')).toContainText('4');
  });
});

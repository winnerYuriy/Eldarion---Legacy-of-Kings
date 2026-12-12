import { expect, test, type Page } from '@playwright/test';
import { enterMenu, menuItem, openMainMenu, trackErrors, closeMissionEvents } from './helpers';

const canvas = (page: Page) => page.getByRole('img', { name: /Глобальна карта/ });
const battle = (page: Page) => page.locator('[data-panel=battle]');
const resultWindow = (page: Page) => page.locator('[data-outcome]');

interface Stack {
  unitTypeId: string;
  count: number;
}

/**
 * Нова кампанія, потім автозбереження правиться так, ніби герой уже дійшов до лісового
 * табору (22, 6) із заданим військом, і гра завантажується з нього (I-24).
 */
async function campaignNextToCamp(page: Page, stacks: Stack[]) {
  await openMainMenu(page);
  await menuItem(page, 'Нова гра').click();
  await page.getByRole('button', { name: 'Почати кампанію' }).click();
  await closeMissionEvents(page);
  await expect(canvas(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  // Будь-яка дія записує автозбереження.
  await page.getByRole('button', { name: 'Завершити хід' }).click();
  await expect
    .poll(() => page.evaluate(async () => navigator.storage.getDirectory().then((r) => r.getFileHandle('avtosave')).then(() => true, () => false)))
    .toBe(true);

  await page.evaluate(async (army: Stack[]) => {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle('avtosave');
    const record = JSON.parse(await (await handle.getFile()).text());
    const state = record.state;
    state.explored = '1'.repeat(state.explored.length);
    for (const a of state.armies) {
      if (a.id === 'army-player') {
        a.position = { x: 21, y: 6 };
        a.unitStacks = army.map((s, i) => ({ id: `e2e-${i}`, unitTypeId: s.unitTypeId, count: s.count, morale: 70 }));
      }
    }
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(record));
    await writable.close();
  }, stacks);

  await page.reload();
  await enterMenu(page);
  await menuItem(page, 'Продовжити').click();
  await page.getByRole('dialog', { name: 'Продовжити' }).locator('[data-slot=auto]').getByRole('button', { name: 'Завантажити' }).click();
  await expect(canvas(page)).toHaveAttribute('data-hero', '21,6', { timeout: 15_000 });
  // Камера стає на героя, лише коли карта готова; раніше координати кліку хибні.
  await expect(canvas(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
}

async function clickCell(page: Page, x: number, y: number) {
  const element = canvas(page);
  const [tile, camX, camY] = await Promise.all(['data-tile', 'data-cam-x', 'data-cam-y'].map((a) => element.getAttribute(a)));
  const T = Number(tile);
  await element.click({ position: { x: x * T + T / 2 - Number(camX), y: y * T + T / 2 - Number(camY) } });
}

/** Атакує ворога, щойно він у досяжності; інакше завершує дію загону й чекає, поки ворог підійде. */
async function fightUntilEnd(page: Page) {
  for (let i = 0; i < 80; i++) {
    if (await resultWindow(page).isVisible()) return;
    const target = battle(page).getByRole('button', { name: /^Атакувати:/ }).first();
    if (await target.isVisible()) await target.click();
    else await battle(page).getByRole('button', { name: /Завершити дію/ }).click();
  }
}

test.describe('покрокові битви (Етап 6)', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = trackErrors(page);
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('вихід у меню посеред битви: «Повернутися у гру» відкриває ту саму битву', async ({ page }) => {
    await campaignNextToCamp(page, [{ unitTypeId: 'spearman', count: 20 }]);
    await clickCell(page, 22, 6);
    await clickCell(page, 22, 6);
    await expect(battle(page)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-music', 'battle');
    await battle(page).getByRole('button', { name: /Завершити дію/ }).click();
    const tokens = () => battle(page).locator('[data-stack]').evaluateAll((all) => all.map((x) => `${x.getAttribute('data-stack')}:${x.parentElement?.getAttribute('aria-label')}`));
    const before = await tokens();
    expect(before.length).toBeGreaterThan(1);
    await page.getByRole('button', { name: 'Головне меню' }).click();
    await menuItem(page, 'Повернутися у гру').click();
    await expect(battle(page)).toBeVisible();
    expect(await tokens()).toEqual(before);
  });

  test('атака табору з карти: бойова карта, почергові дії, перемога й результат на карті', async ({ page }) => {
    await campaignNextToCamp(page, [
      { unitTypeId: 'spearman', count: 20 },
      { unitTypeId: 'archer', count: 10 },
    ]);
    // Перший клік позначає ворога, другий — атака.
    await clickCell(page, 22, 6);
    await expect(canvas(page)).toHaveAttribute('data-route', '22,6');
    await clickCell(page, 22, 6);

    await expect(battle(page)).toContainText('Битва · Ліс');
    await expect(battle(page)).toContainText('Раунд 1/30');
    await expect(battle(page)).toContainText('Ваш хід');
    // Під час битви кінець ходу й вкладки недоступні.
    await expect(page.getByRole('button', { name: 'Завершити хід' })).toBeDisabled();
    await expect(page.getByRole('tab', { name: /Поселення/ })).toBeDisabled();

    // Розстановка: нападник ліворуч, захисник праворуч.
    await expect(battle(page).locator('[data-cell="0,0"] [data-stack]')).toHaveAttribute('data-side', 'attacker');
    await expect(battle(page).locator('[data-cell="11,0"] [data-stack]')).toHaveAttribute('data-side', 'defender');
    // Зображення: військо героя — своє, розбійники — свій набір, віддзеркалений до нападника.
    await expect(battle(page).locator('[data-cell="0,0"] [data-unit-art]')).toHaveAttribute('src', /units\/spearman\.webp$/);
    const enemyArt = battle(page).locator('[data-cell="11,0"] [data-unit-art]');
    await expect(enemyArt).toHaveAttribute('src', /units\/bandit_militia\.webp$/);
    await expect(enemyArt).toHaveClass(/unit-art--mirrored/);
    await expect.poll(() => enemyArt.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

    // Рух: 1 очко дії з 2; ворог ходить сам, коли настає його черга.
    await battle(page).getByRole('button', { name: 'Рух сюди: 3, 1' }).click();
    await expect(page.locator('[data-panel=battle-unit] [data-ap]')).toHaveAttribute('data-ap', '1');
    await battle(page).getByRole('button', { name: /Завершити дію/ }).click();
    await expect(page.locator('[data-panel=battle-log]')).toContainText('Ворог: Ополченці');

    await fightUntilEnd(page);
    await expect(resultWindow(page)).toHaveAttribute('data-outcome', 'victory');
    await expect(page.getByRole('dialog', { name: 'Перемога!' })).toContainText("об'єкт ваш");
    await page.getByRole('button', { name: 'На карту' }).click();

    // Результат на карті: герой стоїть на захопленому таборі, бій не продовжити.
    await expect(battle(page)).toHaveCount(0);
    await expect(canvas(page)).toHaveAttribute('data-hero', '22,6');
    // Рух лишається: крок на лісову клітину табору коштує 2 (I-26).
    await expect(page.locator('[data-panel=hero]')).toContainText('10/12');
    await expect(page.getByRole('button', { name: 'Завершити хід' })).toBeEnabled();
  });
});

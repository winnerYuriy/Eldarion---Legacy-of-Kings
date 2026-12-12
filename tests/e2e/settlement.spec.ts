import { expect, test, type Page } from '@playwright/test';
import { menuItem, openMainMenu, trackErrors, closeMissionEvents, endTurnClosingEvents, openPlot, reloadWithAutosave } from './helpers';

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
const plotWindow = (page: Page, name: RegExp) => page.getByRole('dialog', { name });

test.describe('екран поселення (Етап 3)', () => {
  let errors: string[];

  test.beforeEach(({ page }) => {
    errors = trackErrors(page);
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('стартовий стан: ресурси, населення й ділянки села за балансом', async ({ page }) => {
    await startCampaign(page);
    await expect(resource(page, 'gold')).toHaveText('500');
    await expect(resource(page, 'wood')).toHaveText('100');
    await expect(resource(page, 'population')).toHaveText('40');
    await expect(slot(page, 'slot-1')).toHaveAccessibleName('Ділянка 1: Ратуша, рівень I');
    await expect(slot(page, 'slot-2')).toHaveAccessibleName('Ділянка 2: Ферма, рівень I, працівники 10/10');
    await expect(slot(page, 'slot-5')).toHaveAccessibleName('Ділянка 5: Вільна ділянка');
    await expect(slot(page, 'slot-6')).toHaveAccessibleName('Ділянка 6: Заблокована ділянка');
    // Тло й картинки ділянок справді завантажились.
    await expect(page.locator('.village')).toHaveCSS('background-image', /settlement\/village_bg\.webp/);
    const backgroundWidth = await page.locator('.village').evaluate(async (village) => {
      const image = new Image();
      image.src = getComputedStyle(village).backgroundImage.slice(5, -2);
      await image.decode();
      return image.naturalWidth;
    });
    expect(backgroundWidth).toBe(1792);
    // Чотири будівлі й вільна ділянка; на закритих місцях — лише трава.
    await expect(page.locator('.plot__art')).toHaveCount(5);
    await expect(page.locator('.plot--locked .plot__art, .plot--locked .plot__sign')).toHaveCount(0);
    await expect
      .poll(() => page.locator('.plot__art').evaluateAll((all) => all.every((image) => (image as HTMLImageElement).naturalWidth > 0)))
      .toBe(true);
  });

  test('підписи з\'являються лише при наведенні або з клавіатури', async ({ page }) => {
    await startCampaign(page);
    await page.mouse.move(2, 2);
    const caption = (id: string) => slot(page, id).locator('.plot__caption');
    for (const id of ['slot-1', 'slot-2', 'slot-5', 'slot-6']) await expect(caption(id)).toBeHidden();
    await expect(slot(page, 'slot-6').locator('.plot__outline')).toBeHidden();

    await slot(page, 'slot-2').hover();
    await expect(caption('slot-2')).toBeVisible();
    await expect(caption('slot-2')).toHaveText('ФермаРівень I · 👷 10/10');
    await expect(caption('slot-1')).toBeHidden();

    // Порожнє закрите місце видно, щойно на нього навести.
    await slot(page, 'slot-6').hover();
    await expect(slot(page, 'slot-6').locator('.plot__outline')).toBeVisible();
    await expect(caption('slot-6')).toHaveText('Нерозчищене місце');
    await expect(caption('slot-2')).toBeHidden();

    await page.mouse.move(2, 2);
    await slot(page, 'slot-2').focus();
    await page.keyboard.press('Tab');
    await expect(caption('slot-3')).toBeVisible();
  });

  test('гра має власний курсор: звичайний, для кнопок і для недоступного', async ({ page }) => {
    await startCampaign(page);
    const cursor = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).cursor);
    const normal = await cursor('body');
    const button = await cursor('[data-slot=slot-2]');
    const blocked = await cursor('.button:disabled');
    for (const value of [normal, button, blocked]) expect(value).toMatch(/url\(/);
    expect(new Set([normal, button, blocked]).size).toBe(3);
  });

  test('ділянка з клавіатури: Enter відкриває вікно, Esc закриває й повертає фокус', async ({ page }) => {
    await startCampaign(page);
    await slot(page, 'slot-2').focus();
    await page.keyboard.press('Enter');
    await expect(plotWindow(page, /Ферма/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(plotWindow(page, /Ферма/)).toBeHidden();
    await expect(slot(page, 'slot-2')).toBeFocused();
  });

  test('покращення ферми на фортеці II: рівень II і 15 робочих місць (I-28)', async ({ page }) => {
    await startCampaign(page);
    await openPlot(page, 'slot-2');
    await expect(page.getByRole('button', { name: 'Покращити: Ферма' })).toBeDisabled();
    await expect(plotWindow(page, /Ферма/)).toContainText('Потрібен вищий рівень фортеці');
    await page.keyboard.press('Escape');
    await endTurn(page);
    await reloadWithAutosave(page, (state) => {
      const fort = (state as { settlements: { tier: number; resources: Record<string, number> }[] }).settlements[0]!;
      fort.tier = 2;
      fort.resources = { gold: 900, wood: 200, stone: 200, iron: 50, food: 200 };
    });
    await page.getByRole('tab', { name: /Поселення/ }).click();
    await openPlot(page, 'slot-2');
    await page.getByRole('button', { name: 'Покращити: Ферма' }).click();
    await expect(plotWindow(page, /Ферма/)).toContainText('Рівень II');
    await expect(slot(page, 'slot-2')).toHaveAttribute('data-level', '2');
    await expect(slot(page, 'slot-2')).toContainText('/15');
    await expect(slot(page, 'slot-2').locator('.plot__caption')).toContainText('II');
    await page.keyboard.press('Escape');
    await openPlot(page, 'slot-3');
    await expect(plotWindow(page, /Лісопилка/)).toContainText('Цього ходу вже будували');
  });

  test('казарма з\'являється одразу; друга споруда цього ходу недоступна (I-28)', async ({ page }) => {
    await startCampaign(page);
    await expect(page.locator('[data-construction]')).toHaveAttribute('data-construction', 'ready');
    await openPlot(page, 'slot-5');

    const buildWindow = page.getByRole('dialog', { name: /Будівництво/ });
    await expect(buildWindow.getByRole('button', { name: 'Будувати: Кузня' })).toBeDisabled();
    await buildWindow.getByRole('button', { name: 'Будувати: Казарма' }).click();
    await expect(buildWindow).toBeHidden();

    await expect(resource(page, 'gold')).toHaveText('360');
    await expect(slot(page, 'slot-5')).toHaveAccessibleName('Ділянка 5: Казарма, рівень I');
    await openPlot(page, 'slot-5');
    await expect(page.getByRole('button', { name: 'Відкрити: Казарма' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-construction]')).toHaveAttribute('data-construction', 'used');
    // Розчистити ділянку цього ходу вже не можна — і видно чому.
    await openPlot(page, 'slot-6');
    await expect(page.getByRole('button', { name: /Розчистити/ })).toBeDisabled();
    await expect(plotWindow(page, /Розчистити ділянку/)).toContainText('Цього ходу вже будували');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('region', { name: /Рівень фортеці/ })).toContainText('Цього ходу вже будували');

    await endTurn(page);
    await expect(page.locator('[data-construction]')).toHaveAttribute('data-construction', 'ready');
    await openPlot(page, 'slot-6');
    await expect(page.getByRole('button', { name: /Розчистити/ })).toBeEnabled();
  });

  test('працівники: додати й зняти; вікно й підпис ділянки оновлюються одразу', async ({ page }) => {
    await startCampaign(page);
    await expect(slot(page, 'slot-3')).toContainText('5/8');
    await openPlot(page, 'slot-3');
    const sawmill = plotWindow(page, /Лісопилка/);
    await sawmill.getByRole('button', { name: 'Додати працівника: Лісопилка' }).click();
    await expect(sawmill).toContainText('6/8');
    await expect(slot(page, 'slot-3')).toContainText('6/8');
    await expect(page.locator('[data-resource=population]')).toContainText('19 вільних');
    await sawmill.getByRole('button', { name: 'Зняти працівника: Лісопилка' }).click();
    await expect(sawmill).toContainText('5/8');
    await page.keyboard.press('Escape');
    // Ферма заповнена — додати не можна.
    await openPlot(page, 'slot-2');
    await expect(page.getByRole('button', { name: 'Додати працівника: Ферма' })).toBeDisabled();
  });

  test('розчистка заблокованої ділянки за 60 золота й 20 деревини', async ({ page }) => {
    await startCampaign(page);
    await openPlot(page, 'slot-6');
    await page.getByRole('button', { name: /Розчистити/ }).click();
    await expect(resource(page, 'gold')).toHaveText('440');
    // Ділянка відкривається одразу (I-28); наступна розчистка дорожча.
    await expect(slot(page, 'slot-6')).toHaveAccessibleName('Ділянка 6: Вільна ділянка');
    await openPlot(page, 'slot-7');
    await expect(page.getByRole('button', { name: /Розчистити/ })).toContainText('90');
  });

  test('знесення каменоломні з підтвердженням', async ({ page }) => {
    await startCampaign(page);
    await openPlot(page, 'slot-4');
    await page.getByRole('button', { name: 'Знести: Каменоломня' }).click();
    const dialog = page.getByRole('dialog', { name: 'Знести будівлю?' });
    await expect(dialog).toContainText('🪙 50 · 🪵 17');
    await dialog.getByRole('button', { name: 'Знести' }).click();
    await expect(slot(page, 'slot-4')).toHaveAccessibleName('Ділянка 4: Вільна ділянка');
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
    await openPlot(page, 'slot-5');

    const dialog = page.getByRole('dialog', { name: /Будівництво/ });
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(480);

    const market = dialog.getByRole('button', { name: 'Будувати: Ринок' });
    await market.scrollIntoViewIfNeeded();
    await expect(market).toBeInViewport();
  });

  test('на телефоні (390 × 844) ділянки видно, клік відкриває вікно будівництва', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await startCampaign(page);
    await slot(page, 'slot-5').scrollIntoViewIfNeeded();
    await expect(slot(page, 'slot-5')).toBeInViewport();
    await openPlot(page, 'slot-5');
    const dialog = page.getByRole('dialog', { name: /Будівництво/ });
    const market = dialog.getByRole('button', { name: 'Будувати: Ринок' });
    await market.scrollIntoViewIfNeeded();
    await expect(market).toBeInViewport();
  });

  test('на телефоні бічні панелі вміщуються, вбік гортається лише село', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await startCampaign(page);
    const widths = await page.evaluate(() => {
      const size = (selector: string) => {
        const element = document.querySelector(selector)!;
        return { scroll: element.scrollWidth, client: element.clientWidth };
      };
      return {
        layout: size('.settlement-layout'),
        village: size('.village-scroll'),
        panelsRight: document.querySelector('.side-panels')!.getBoundingClientRect().right,
      };
    });
    expect(widths.layout.scroll).toBeLessThanOrEqual(widths.layout.client);
    expect(widths.panelsRight).toBeLessThanOrEqual(390);
    expect(widths.village.scroll).toBeGreaterThan(widths.village.client);
  });

  // Найдовша назва (заглушка) і найвища картинка.
  for (const [viewport, building] of [
    [{ width: 390, height: 844 }, 'iron_mine'],
    [{ width: 1280, height: 720 }, 'iron_mine'],
    [{ width: 390, height: 844 }, 'barracks'],
    [{ width: 1280, height: 720 }, 'barracks'],
  ] as const) {
    test(`16 ділянок (${building}) не накривають одна одну й натискаються (${viewport.width} px)`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await startCampaign(page);
      await endTurn(page);
      const change = (state: Record<string, unknown>) => {
        const fort = (state as { settlements: Record<string, unknown>[] }).settlements[0]!;
        const ids = Array.from({ length: 16 }, (_, i) => i + 1);
        fort.tier = 4;
        fort.slots = ids.map((i) => ({ id: 'slot-' + i, index: i, unlocked: true, buildingId: 'b-' + i }));
        fort.buildings = ids.map((i) => ({
          id: 'b-' + i, definitionId: 'iron_mine', slotId: 'slot-' + i, status: 'active', turnsRemaining: 0, level: 3,
        }));
        const population = fort.population as { assigned: Record<string, number>; unemployed: number; civilians: number };
        population.assigned = {};
        population.unemployed = population.civilians;
      };
      // Зміна виконується в сторінці з тексту функції, тож будівлю підставляємо прямо в текст.
      const source = change.toString().replace('iron_mine', building);
      await reloadWithAutosave(page, { toString: () => source } as unknown as typeof change);
      await page.getByRole('tab', { name: /Поселення/ }).click();
      await expect(page.locator('.plot')).toHaveCount(16);
      const overlaps = await page.evaluate(() => {
        const village = document.querySelector('.village')!.getBoundingClientRect();
        const parts = [...document.querySelectorAll('.plot')].flatMap((plot) =>
          ['.plot__sign', '.plot__caption'].flatMap((selector) => {
            const element = plot.querySelector(selector);
            return element ? [{ slot: plot.getAttribute('data-slot'), selector, rect: element.getBoundingClientRect() }] : [];
          }),
        );
        const found: string[] = [];
        for (const a of parts) {
          if (a.rect.left < village.left || a.rect.right > village.right || a.rect.top < village.top || a.rect.bottom > village.bottom) {
            found.push(`${a.slot} за краєм`);
          }
          for (const b of parts) {
            // Підпис видно лише один — під курсором, тож між собою порівнюємо самі будівлі.
            if (a.slot! >= b.slot! || a.selector !== '.plot__sign' || b.selector !== '.plot__sign') continue;
            const x = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
            const y = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
            if (x > 0 && y > 0) found.push(`${a.slot}–${b.slot}`);
          }
        }
        return found;
      });
      expect(overlaps).toEqual([]);
      // Клік у середину ділянки влучає саме в неї, а не в сусідню високу будівлю.
      for (const plot of await page.locator('.plot').all()) {
        await plot.scrollIntoViewIfNeeded();
        await plot.click({ trial: true, timeout: 2_000 });
      }
    });
  }

  test('подвійний Enter на ділянці нічого не знімає й не витрачає', async ({ page }) => {
    await startCampaign(page);
    for (const [id, name] of [['slot-2', /Ферма/], ['slot-6', /Розчистити ділянку/], ['slot-5', /Будівництво/]] as const) {
      await slot(page, id).focus();
      await page.keyboard.press('Enter');
      await expect(plotWindow(page, name)).toBeVisible();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      await expect(plotWindow(page, name)).toBeHidden();
    }
    await expect(slot(page, 'slot-2')).toContainText('10/10');
    await expect(resource(page, 'gold')).toHaveText('500');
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

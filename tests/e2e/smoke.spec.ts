import { expect, test } from '@playwright/test';

test('головна сторінка показує назву гри', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Ельдаріон: Спадок Королів');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ельдаріон: Спадок Королів');
});

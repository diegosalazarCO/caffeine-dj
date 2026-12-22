import { expect, test } from '@playwright/test';

test('loads from the GitHub Pages sub-path without errors', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));

  await page.goto('/caffeine-dj/');

  await expect(page.getByRole('heading', { name: 'caffeine-dj' })).toBeVisible();
  expect(problems).toEqual([]);
});

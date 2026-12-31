import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

test('loads from the GitHub Pages sub-path without errors', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));

  await page.goto('/caffeine-dj/');

  await expect(page.getByRole('heading', { name: 'caffeine-dj' })).toBeVisible();
  // With the loops that are really there.
  await expect(page.getByRole('radio', { name: 'Remixer' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Start Set' })).toBeEnabled();
  expect(problems).toEqual([]);
});

test('plays by itself once a part of the sound that did not arrive can be had', async ({
  page,
  baseURL,
}) => {
  let down = true;
  // Playwright's own routes never see what a worklet downloads.
  const flaky = createServer(async ({ url = '' }, res) => {
    // The songs alone: without its loops the demo has one DJ.
    if (url.includes('/demo-pads/')) return res.writeHead(404).end();
    if (down && url.includes('signalsmith-stretch')) return res.writeHead(503).end();
    const { status, headers, body } = await fetch(baseURL + url);
    res.writeHead(status, { 'content-type': headers.get('content-type') ?? '' });
    for await (const chunk of body ?? []) res.write(chunk);
    res.end();
  });
  await new Promise<void>((resolve) => flaky.listen(0, '127.0.0.1', resolve));
  const { port } = flaky.address() as AddressInfo;
  try {
    await page.goto(`http://127.0.0.1:${port}/caffeine-dj/`);
    const first = await page.getByText(/^First up: /).innerText();
    await page.getByRole('button', { name: 'Start Set' }).click();
    await expect(page.getByText('Lost the connection')).toBeVisible();
    down = false;
    const playing = page.getByRole('region', { name: 'Now and next' }).getByRole('heading').first();
    await expect(playing).toBeVisible({ timeout: 15_000 });
    expect(first).toContain(await playing.innerText());
  } finally {
    flaky.closeAllConnections();
    flaky.close();
  }
});

test('says so when the browser is the reason that nothing will play', async ({ page }) => {
  await page.addInitScript('delete window.AudioContext');
  await page.goto('/caffeine-dj/');
  await expect(page.locator('body')).toContainText('Try an up-to-date Chrome or Safari');
});

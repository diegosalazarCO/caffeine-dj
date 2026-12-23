// The Mac bridge against a real browser that is visiting a hostile website.
import { cpSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { expect, test } from '@playwright/test';
import { FakeMac, track, type RunningCommand } from '../../local-bridge/testing/fake-mac.ts';
import { browserOptions } from './browser.ts';

test.use({
  launchOptions: { ...browserOptions, args: ['--host-resolver-rules=MAP *.test 127.0.0.1'] },
});

let mac: FakeMac;
let bridge: RunningCommand;
let evil: Server;
let studio: string;
let evilPort: number;

test.beforeAll(async () => {
  mac = new FakeMac();
  mac.playlist({ title: 'x', tracks: [track('1')] });
  studio = `http://localhost:${mac.port}`;
  bridge = mac.start('server.ts');
  await expect(async () => expect((await fetch(studio)).ok).toBe(true)).toPass({ timeout: 10_000 });
  evil = createServer((_req, res) => res.setHeader('content-type', 'text/html').end('<h1>evil'));
  await new Promise<void>((resolve) => evil.listen(0, '127.0.0.1', resolve));
  evilPort = (evil.address() as { port: number }).port;
});
test.afterAll(async () => {
  evil.close();
  bridge.kill('SIGTERM');
  await bridge.finished;
  mac.destroy();
});

const BODY = JSON.stringify({ url: 'https://youtu.be/x', crate: 'Stolen' });

test('another website can neither start a download nor read the library', async ({ page }) => {
  await page.goto(`http://evil.test:${evilPort}/`);
  const outcome = await page.evaluate(
    async ([target, body]) => {
      const attempt = async (path: string, init?: RequestInit) => {
        try {
          const response = await fetch(`${target}${path}`, init);
          return response.type === 'opaque' ? 'sent blind' : await response.text();
        } catch {
          return 'blocked';
        }
      };
      const json = { 'content-type': 'application/json' };
      return {
        blind: await attempt('/api/sync', { method: 'POST', mode: 'no-cors', body }),
        json: await attempt('/api/sync', { method: 'POST', headers: json, body }),
        read: await attempt('/api/crates'),
      };
    },
    [studio, BODY] as const,
  );
  expect(outcome.json).toBe('blocked');
  expect(outcome.read).toBe('blocked');

  await page.setContent(
    `<form method="post" enctype="text/plain" action="${studio}/api/sync">
       <input name='{"url":"https://youtu.be/x","crate":"Stolen","x":"' value='"}'><button>Win a prize</button></form>`,
  );
  await page.getByRole('button').click();
  await expect(page.locator('body')).toContainText('Another site may not call this');

  expect(mac.ytDlpLog()).toEqual([]);
});

test('a hostile name that points at the Mac gets nothing', async ({ page }) => {
  const response = await page.goto(`http://rebind.test:${mac.port}/api/crates`);
  expect(response!.status()).toBe(421);
});

test('another website cannot show the studio inside itself', async ({ page }) => {
  const refused = page.waitForEvent('console', (message) =>
    message.text().includes('frame-ancestors'),
  );
  await page.goto(`http://evil.test:${evilPort}/`);
  await page.setContent(`<iframe src="${studio}/"></iframe>`);
  await refused;
});

test('its own page is the studio, with the songs on the Mac and none of the demo', async ({
  page,
}) => {
  cpSync(mac.tone, `${mac.library}/Party/Song from the Mac [owned].webm`);
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await page.goto(studio);
  await expect(page.locator('body')).toContainText(/Start Set\s*1 song/);
  expect(asked).toContain('/api/crates');
  expect(asked.filter((path) => path.startsWith('/demo-tracks'))).toEqual([]);
});

test('its own page can start a download', async ({ page }) => {
  await page.goto(studio);
  const status = await page.evaluate(
    async (body) =>
      (
        await fetch('api/sync', {
          ...{ method: 'POST', body, headers: { 'content-type': 'application/json' } },
        })
      ).status,
    BODY,
  );
  expect(status).toBe(202);
  await expect.poll(() => mac.downloads()).toBe(1);
});

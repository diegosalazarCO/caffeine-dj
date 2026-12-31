// The two waits of the launcher that a test may shorten, when they are told something that is no time.
import { afterEach, expect, it, vi } from 'vitest';
import type { FakeMac } from './testing/fake-mac.ts';
import { prepareLauncher } from './testing/launcher.ts';

const macs: FakeMac[] = [];
vi.setConfig({ testTimeout: 30_000 });
afterEach(() => macs.forEach((mac) => mac.destroy()));

it('waits as long as the owner is used to when it is told a word, a unit or less than nothing', async () => {
  // Each on a Mac of its own, at the same time: a launch with the usual waits takes two seconds.
  const texts = ['soon', '2s', '-1', '1.2.3', '.'].map(async (word) => {
    const { mac, launch } = prepareLauncher();
    macs.push(mac);
    Object.assign(mac.settings, { STUDIO_ANSWER_S: word, STUDIO_SERVE_S: word });
    const studio = launch();
    // Without an answer in time it would give up here, and say that the server did not answer.
    await studio.sees(/Leave this window open|start-studio: /);
    studio.ctrlC();
    return (await studio.finished).text;
  });
  for (const text of await Promise.all(texts)) {
    expect(text).toContain('iPhone:   https://studio.tail1.ts.net/');
    expect(text).toContain('Leave this window open');
    expect(text).not.toMatch(/start-studio: |sleep|curl|usage/i);
  }
});

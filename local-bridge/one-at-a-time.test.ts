import { setTimeout as sleep } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { oneAtATime } from './one-at-a-time.ts';

it('never overlaps, and starts once more for everybody who called meanwhile', async () => {
  const log: string[] = [];
  let runs = 0;
  const step = oneAtATime(async () => {
    const run = ++runs;
    log.push(`start ${run}`);
    await sleep(5);
    log.push(`end ${run}`);
  });
  const first = step();
  await sleep(1);
  await Promise.all([first, step(), step(), step()]);
  expect(log).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
});

it('tells who called about a failure, and works again after it', async () => {
  let fails = true;
  const step = oneAtATime(async () => {
    if (fails) throw new Error('full');
  });
  await expect(step()).rejects.toThrow('full');
  fails = false;
  await step();
});

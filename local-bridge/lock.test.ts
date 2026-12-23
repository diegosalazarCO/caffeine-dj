import { connect } from 'node:net';
import { expect, it, vi } from 'vitest';
import { acquireLock, withLock } from './lock.ts';

const port = 31_000 + Math.floor(Math.random() * 1500);

it('lets one of two that start together through, and the next one after the release', async () => {
  const both = await Promise.all([acquireLock(port), acquireLock(port)]);
  const won = both.filter((release) => release !== null);
  expect(won).toHaveLength(1);
  await won[0]!();
  const next = await acquireLock(port);
  expect(next).not.toBeNull();
  await next!();
});

it('keeps the same locks when the studio moves to another port', async () => {
  vi.stubEnv('PORT', '9000');
  vi.resetModules();
  const { CACHE_LOCK, SYNC_LOCK } = await import('./lock.ts');
  expect([CACHE_LOCK, SYNC_LOCK]).toEqual([8763, 8764]);
  vi.unstubAllEnvs();
});

it('releases even when something connected to the port', async () => {
  const release = await acquireLock(port);
  const visitor = connect(port, '127.0.0.1').on('error', () => {});
  await new Promise((resolve) => visitor.once('connect', resolve));
  await release!();
  visitor.destroy();
});

it('runs steps one at a time, and frees the lock when one fails', async () => {
  let inside = 0;
  let most = 0;
  const step = async () => {
    most = Math.max(most, ++inside);
    await new Promise((resolve) => setTimeout(resolve, 5));
    inside--;
  };
  const failing = withLock(port, () => Promise.reject(new Error('broken')));
  await expect(failing).rejects.toThrow('broken');
  await Promise.all([withLock(port, step), withLock(port, step), withLock(port, step)]);
  expect(most).toBe(1);
});

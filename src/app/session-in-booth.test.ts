// Without a pack nobody may notice that there is a Booth: all tests of Session run with one in its place.
import { vi } from 'vitest';

vi.mock('./session.ts', async (original) => {
  const real = await original<typeof import('./session.ts')>();
  const { throughBooth } = await import('./fake-studio.ts');
  return { ...real, Session: throughBooth(real.Session) };
});
await import('./session.test.ts');

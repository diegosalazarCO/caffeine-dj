// The same for a library that grows, and a listener who picks moods.
import { vi } from 'vitest';

vi.mock('./session.ts', async (original) => {
  const real = await original<typeof import('./session.ts')>();
  const { throughBooth } = await import('./fake-studio.ts');
  return { ...real, Session: throughBooth(real.Session) };
});
await import('./wish.test.ts');

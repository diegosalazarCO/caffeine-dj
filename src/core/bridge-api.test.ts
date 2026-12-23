import { expect, it } from 'vitest';
import { parseSyncRequest } from './bridge-api.ts';

it('accepts a sync request and drops anything else in it', () => {
  const body = { url: 'https://youtu.be/x', crate: 'House', dir: '/etc' };
  expect(parseSyncRequest(body)).toEqual({ url: 'https://youtu.be/x', crate: 'House' });
  expect(parseSyncRequest({ url: 'https://youtu.be/x' })).toEqual({ url: 'https://youtu.be/x' });
});

it.each([null, undefined, 'text', 4, [], {}, { crate: 'x' }, { url: 'x', crate: 3 }])(
  'refuses %j',
  (body) => expect(parseSyncRequest(body)).toBeNull(),
);

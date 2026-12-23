import { describe, expect, it } from 'vitest';
import type { Outcome } from './account.ts';
import { LIMIT_BYTES } from './config.ts';
import { owned } from './testing/owned.ts';
import { describePlan, describeReport, describeRoom, nothingWorked } from './words.ts';

const GB = 1e9;
const room = (usedBytes: number, leftBytes = LIMIT_BYTES - usedBytes) => ({
  ...{ usedBytes, limitBytes: LIMIT_BYTES, leftBytes },
});

it('warns when nine tenths are full, and when the disk is smaller than the limit', () => {
  expect(describeRoom(room(35.9 * GB))).toBe('Your library holds 35.9 GB of 40.0 GB.');
  expect(describeRoom(room(36.1 * GB))).toMatch(/nearly full/);
  expect(describeRoom(room(5 * GB, 2 * GB))).toMatch(/own disk has only 2\.0 GB free/);
});

it('plans only what is new and short enough', () => {
  const entries = [
    ...[{ id: '1', durationS: 300 }, { id: '1' }, { id: '2', title: 'Mix', durationS: 3600 }],
    ...[{ id: '3' }, { id: '4', durationS: 120 }],
  ];
  const plan = describePlan({ title: 'House', entries }, room(20 * GB), owned({ here: ['4'] }));
  expect(plan.newTracks).toBe(2);
  expect(plan.text).toContain('House: 4 tracks\n1 already there\n2 to download: about 9 MB');
  expect(plan.text).toContain('1 left out, 10 minutes or longer:\n  Mix');
});

it('says plainly whether thousands of songs fit, on the disk too', () => {
  const entries = Array.from({ length: 5000 }, (_, i) => ({ id: String(i), durationS: 240 }));
  const plan = (left?: number) =>
    describePlan({ title: 'All', entries }, room(2 * GB, left), owned()).text;
  expect(plan()).toContain('All: 5,000 tracks\n5,000 to download: about 20.0 GB and 21 h 32 min');
  expect(plan()).toMatch(/This playlist fits\.$/);
  expect(plan(12 * GB)).toMatch(
    /disk has only 12\.0 GB free\.\nIt does not all fit\. It will stop after about 2,900 of these songs\.$/,
  );
  expect(plan(0.1 * GB)).toMatch(/It does not fit\. There is no room for more\.$/);
  const had = owned({ here: entries.map(({ id }) => id) });
  expect(describePlan({ title: 'All', entries }, room(39.9 * GB), had).text).not.toContain('fit');
});

it('leaves out what another crate has, and what the owner removed', () => {
  const entries = ['1', '2', '3', '4'].map((id) => ({ id }));
  const had = owned({ here: ['1'], elsewhere: ['2'], removed: ['3'] });
  const plan = describePlan({ title: 'House', entries }, room(0), had);
  expect(plan.newTracks).toBe(1);
  expect(plan.text).toContain(
    '1 already there\n1 already in another crate\n1 removed by you, and left out\n1 to download',
  );
});

it('says how a song comes back that the owner deleted', () => {
  const tracks = [{ title: 'The Song', outcome: 'removed by you' } as const];
  expect(describeReport({ crate: 'House', tracks, stopped: null, room: room(GB) })).toContain(
    'Each stays away until you run npm run sync with its own link:\n  The Song',
  );
});

it('says that a Mix shows other songs each time', () => {
  const plan = (isMix: boolean) =>
    describePlan({ title: 'Mix', entries: [{ id: '1' }], isMix }, room(0), owned()).text;
  expect(plan(true)).toContain('Mix: 1 track\nA Mix shows other songs each time.');
  expect(plan(false)).not.toContain('A Mix');
});

describe('nothingWorked', () => {
  const outcomes = (counts: Partial<Record<Outcome, number>>) =>
    Object.entries(counts).flatMap(([outcome, n]) =>
      Array.from({ length: n }, () => ({ title: 'Song', outcome: outcome as Outcome })),
    );

  it.each<Partial<Record<Outcome, number>>>([
    ...[{ failed: 1 }, { failed: 6, 'in another crate': 1 }, { failed: 45, 'already there': 5 }],
    ...[
      { failed: 2, 'removed by you': 1 },
      { failed: 1, 'too long': 9 },
    ],
  ])('blames yt-dlp for %o', (counts) => expect(nothingWorked(outcomes(counts))).toBe(true));

  it.each<Partial<Record<Outcome, number>>>([
    ...[
      { failed: 1, 'already there': 1 },
      { failed: 1, 'in another crate': 3 },
    ],
    ...[{ failed: 1, 'removed by you': 1 }, { failed: 40, added: 1 }, { 'too long': 2 }, {}],
  ])('does not for %o', (counts) => expect(nothingWorked(outcomes(counts))).toBe(false));

  it('comes with what to paste', () => {
    const report = { crate: 'House', stopped: null, room: room(GB) };
    const advice = 'brew upgrade yt-dlp';
    expect(describeReport({ ...report, tracks: outcomes({ failed: 1 }) })).toContain(advice);
    const known = outcomes({ failed: 1, 'in another crate': 3 });
    expect(describeReport({ ...report, tracks: known })).not.toContain(advice);
  });
});

import { expect, it } from 'vitest';
import { LIMIT_BYTES } from './config.ts';
import { describePlan, describeReport, describeRoom } from './words.ts';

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
  const plan = describePlan({ title: 'House', entries }, room(20 * GB), { have: new Set(['4']) });
  expect(plan.newTracks).toBe(2);
  expect(plan.text).toContain('House: 4 tracks\n1 already there\n2 to download: about 10 MB');
  expect(plan.text).toContain('1 left out, 10 minutes or longer:\n  Mix');
});

it('says plainly whether thousands of songs fit, on the disk too', () => {
  const entries = Array.from({ length: 5000 }, (_, i) => ({ id: String(i), durationS: 240 }));
  const plan = (left?: number) => describePlan({ title: 'All', entries }, room(2 * GB, left)).text;
  expect(plan()).toContain('All: 5,000 tracks\n5,000 to download: about 24.0 GB and 20 h 50 min');
  expect(plan()).toMatch(/This playlist fits\.$/);
  expect(plan(12 * GB)).toMatch(
    /disk has only 12\.0 GB free\.\nIt does not all fit\. It will stop after about 2,400 of these songs\.$/,
  );
  expect(plan(0.1 * GB)).toMatch(/It does not fit\. There is no room for more\.$/);
  const nothingNew = describePlan({ title: 'All', entries: [{ id: '1' }] }, room(39.9 * GB), {
    have: new Set('1'),
  });
  expect(nothingNew.text).not.toContain('fit');
});

it('leaves out what another crate has', () => {
  const entries = [{ id: '1' }, { id: '2' }, { id: '3' }];
  const owned = { have: new Set(['1']), elsewhere: new Set(['1', '2']) };
  const plan = describePlan({ title: 'House', entries }, room(0), owned);
  expect(plan.newTracks).toBe(1);
  expect(plan.text).toContain('1 already there\n1 already in another crate\n1 to download');
});

it('does not blame yt-dlp when one lasting failure is all that is left', () => {
  const report = { crate: 'House', unmeasured: [], stopped: null, room: room(GB) };
  const failed = { title: 'Gone', outcome: 'failed', reason: 'it is private' } as const;
  const there = { title: 'Fine', outcome: 'already there' } as const;
  expect(describeReport({ ...report, tracks: [there, failed] })).not.toContain('brew upgrade');
  expect(describeReport({ ...report, tracks: [failed] })).toContain('brew upgrade yt-dlp');
});

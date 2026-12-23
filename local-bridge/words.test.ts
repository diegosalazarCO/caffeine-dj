import { expect, it } from 'vitest';
import { describePlan, describeReport, describeRoom } from './words.ts';

const GB = 1e9;
const room = (usedBytes: number, leftBytes = 20 * GB - usedBytes) => ({
  ...{ usedBytes, limitBytes: 20 * GB, leftBytes },
});

it('warns from 18 GB, and when the disk is smaller than the limit', () => {
  expect(describeRoom(room(17.9 * GB))).toBe('Your library holds 17.9 GB of 20.0 GB.');
  expect(describeRoom(room(18.1 * GB))).toMatch(/nearly full/);
  expect(describeRoom(room(5 * GB, 2 * GB))).toMatch(/own disk has only 2\.0 GB free/);
});

it('plans only what is new and short enough, and says when it will not all fit', () => {
  const entries = [
    ...[{ id: '1', durationS: 300 }, { id: '1' }, { id: '2', title: 'Mix', durationS: 3600 }],
    ...[{ id: '3' }, { id: '4', durationS: 120 }],
  ];
  const plan = describePlan({ title: 'House', entries }, room(19.999 * GB), {
    have: new Set(['4']),
  });
  expect(plan.newTracks).toBe(2);
  expect(plan.text).toContain('House: 4 tracks\n1 already there\n2 to download: about 10 MB');
  expect(plan.text).toContain('1 left out, 10 minutes or longer:\n  Mix');
  expect(plan.text).toContain('Only about 1 MB more fits');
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

import { expect, it } from 'vitest';
import { accountFor, summarise, type Evidence } from './account.ts';
import { owned } from './testing/owned.ts';
import type { Entry, SyncLine } from './yt-dlp.ts';

const entry = (id: string, more: Partial<Entry> = {}): Entry => ({ id, title: id, ...more });
const opened = (id: string, more?: Partial<Entry>): SyncLine => ({
  kind: 'opened',
  entry: entry(id, more),
});
const saved = (id: string): SyncLine => ({ kind: 'saved', entry: entry(id), file: `/${id}.webm` });
const error = (reason: string, id?: string): SyncLine => ({
  kind: 'error',
  reason,
  ...(id && { id }),
});

function outcomes(evidence: Partial<Evidence>): Record<string, string> {
  const none = {
    ...{ listed: [], lines: [], complete: true },
    owned: owned(),
  };
  const tracks = accountFor({ ...none, ...evidence });
  return Object.fromEntries(
    tracks.map(({ title, outcome, reason }) => [title, reason ? `${outcome}: ${reason}` : outcome]),
  );
}

it('accounts for every track, also the ones yt-dlp says nothing about', () => {
  const listed = [
    ...[entry('new'), entry('old'), entry('deleted'), entry('private'), entry('forbidden')],
    ...[entry('mix', { durationS: 3725 }), entry('hidden mix'), entry('live'), entry('huge')],
  ];
  const lines = [
    ...[opened('new'), saved('new'), error('it is private', 'private')],
    ...[opened('forbidden'), error('403')],
    ...[opened('hidden mix', { durationS: 600 }), opened('live', { isLive: true }), opened('huge')],
  ];
  const had = owned({ here: ['old'], removed: ['deleted'] });
  expect(outcomes({ listed, lines, owned: had })).toEqual({
    new: 'added',
    old: 'already there',
    deleted: 'removed by you',
    private: 'failed: it is private',
    forbidden: 'failed: 403',
    mix: 'too long: 62:05',
    'hidden mix': 'too long: 10:00',
    live: 'failed: it is a live stream',
    huge: 'failed: it is larger than 200 MB',
  });
});

it('says when another crate has a track, also when this one had it first', () => {
  const listed = [entry('there'), entry('both')];
  const had = owned({ here: ['both'], elsewhere: ['there', 'both'] });
  expect(outcomes({ listed, owned: had })).toEqual({
    there: 'in another crate',
    both: 'already there',
  });
});

it('says when a track came as something the app cannot play', () => {
  const lines = [opened('1'), { ...saved('1'), file: '/1.ogg' } as SyncLine];
  expect(outcomes({ listed: [entry('1')], lines })).toEqual({
    1: 'failed: it came as a .ogg file, which the app cannot play',
  });
});

it('calls a track not reached, and not failed, when the run was cut short', () => {
  const listed = [entry('done'), entry('half'), entry('later'), entry('mix', { durationS: 900 })];
  const lines = [opened('done'), saved('done'), opened('half')];
  expect(outcomes({ listed, lines, complete: false })).toEqual({
    done: 'added',
    half: 'not reached',
    later: 'not reached',
    mix: 'too long: 15:00',
  });
});

it('matches errors that name a track by its address with the unexplained ones, in order', () => {
  const listed = [entry('1'), entry('2'), entry('3')];
  const lines = [
    ...[opened('1'), saved('1'), error('it is private', 'someone/two')],
    error('it is blocked', 'someone/three'),
  ];
  expect(outcomes({ listed, lines })).toEqual({
    1: 'added',
    2: 'failed: it is private',
    3: 'failed: it is blocked',
  });
});

it('gives one general error as the reason for every track', () => {
  const lines = [error('the internet connection failed')];
  expect(outcomes({ listed: [entry('1'), entry('2')], lines })).toEqual({
    1: 'failed: the internet connection failed',
    2: 'failed: the internet connection failed',
  });
});

it('counts a track listed twice once, and one the list did not have', () => {
  const lines = [opened('a'), saved('a'), opened('b'), saved('b')];
  const tracks = accountFor({
    ...{ listed: [entry('a'), entry('a')], lines, complete: true },
    owned: owned(),
  });
  expect(summarise(tracks)).toBe('2 added, 1 already there');
});

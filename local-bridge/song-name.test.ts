import { describe, expect, it } from 'vitest';
import { cleanSongName, Musicians } from './song-name.ts';

const clean = (title: string, artist?: string) => {
  const name = cleanSongName({ title, ...(artist && { artist }) });
  return [name.title, ...(name.artist ? [name.artist] : [])];
};

it.each([
  ['The Band - The Song (Official Video)', 'Some Records'],
  ['The Band - The Song [Download Link]', 'Some Channel'],
  ['The Band - The Song (Lyrics)', 'lyricsfan99'],
  ['The Band - The Song (Remastered 2009)', 'The Band'],
  ['The Band - The Song - 2009 Remaster', 'The Band'],
  ['The Band - The Song | The Album', 'Some Records'],
  ['The Band – The Song (Official Music Video) [4K Remaster]', 'TheBandVEVO'],
  ['The Band - The Song (Official M/V) | Some Album | HD', 'Some Records'],
  ['The Band - The Song Official Lyric Video HD', 'Some Records'],
  ['The Band - The Song (Video Oficial)', undefined],
  ['The Band - The Song', 'Some Records'],
  ['The Song - The Band', 'The Band'],
  ['The Song | The Band', 'The Band'],
  ['The Song', 'The Band - Topic'],
])('makes %j by %j "The Song" by "The Band"', (title, artist) =>
  expect(clean(title, artist)).toEqual(['The Song', 'The Band']),
);

it.each([
  ['The Band - The Song (Live at the Hall) [HD]', 'Some Records', 'The Song (Live at the Hall)'],
  ['The Band - The Song (Somebody Remix)', 'The Band', 'The Song (Somebody Remix)'],
  ['The Band - The Song (Acoustic) (Official Audio)', 'The Band', 'The Song (Acoustic)'],
  ['The Band - The Song (Official Live Video)', 'The Band', 'The Song (Official Live Video)'],
  ['The Band - The Song (Other Band Cover)', 'The Band', 'The Song (Other Band Cover)'],
  ['The Band - The Song | Live in Session', 'Some Radio', 'The Song | Live in Session'],
  ['The Band - The Song (feat. Guest)', 'Some Records', 'The Song (feat. Guest)'],
  ['The Band - Live Forever', 'The Band', 'Live Forever'],
  ['The Band - Video', 'The Band', 'Video'],
  ['The Band - Lyrics', 'Some Records', 'Lyrics'],
  ['The Band - The Song - Live', 'Some Records', 'The Song - Live'],
  ['The Band - Far from Home', 'Some Records', 'Far from Home'],
])('keeps what matters in %j', (title, artist, expected) =>
  expect(clean(title, artist)).toEqual([expected, 'The Band']),
);

it('keeps the names of several musicians', () => {
  expect(clean('The Song', 'The Band, Guest')).toEqual(['The Song', 'The Band, Guest']);
  expect(clean('The Band - The Song', 'The Band, Guest')).toEqual(['The Song', 'The Band, Guest']);
  expect(clean('Intro - The Song', 'The Band, Guest')).toEqual([
    'Intro - The Song',
    'The Band, Guest',
  ]);
});

it.each([
  ['The Song - Live at the Hall', 'The Band'],
  ['The Song - Radio Edit', 'The Band'],
  ['The Song - From the Film', 'The Band'],
  ['The Song (1999)', 'The Band'],
  ['The Song (In the Music)', 'The Band'],
  ['Twenty-One', 'The Band'],
  ['Video', 'The Band'],
  ['(Official Video)', 'The Band'],
  ['The Band | The Song', 'Some Records'],
  ['The Band "The Song"', 'Some Records'],
])('leaves %j by %j alone', (title, artist) =>
  expect(clean(title, artist)).toEqual([title, artist]),
);

it('takes a track number for no artist', () =>
  expect(clean('03 - The Song')).toEqual(['03 - The Song']));

describe('a song by somebody else than the uploader', () => {
  const known = new Musicians(['The Band', 'Guest, Beyoncé', 'SomeoneVEVO', undefined]);
  const cleanKnowing = (title: string, artist?: string) =>
    cleanSongName({ title, ...(artist && { artist }) }, known);

  it.each([
    ['The Song - The Band', 'The Song', 'The Band'],
    ['The Song - The Band (Official Video)', 'The Song', 'The Band'],
    ['The Song - The Band (Live at the Hall)', 'The Song (Live at the Hall)', 'The Band'],
    ['The Song - The Band | Live in Session', 'The Song | Live in Session', 'The Band'],
    ['The Song - The Band & Stranger', 'The Song', 'The Band & Stranger'],
    ['The Song - The Band y Stranger', 'The Song', 'The Band y Stranger'],
    ['The Song - The Band ft. Stranger', 'The Song', 'The Band ft. Stranger'],
    ['The Song - Beyonce', 'The Song', 'Beyonce'],
    ['The Song - Some One', 'The Song', 'Some One'],
    // YouTube has titles with a mark that nobody sees in front of the dash.
    [
      'The Song - The Band \u200e- The Film (Original Motion Picture Soundtrack)',
      'The Song',
      'The Band',
    ],
  ])('%j names a musician who is known, so that one comes last', (title, song, artist) =>
    expect(cleanKnowing(title, 'Some Records')).toEqual({ title: song, artist }),
  );

  it.each([
    ['The Band - The Song', 'The Song', 'The Band'],
    ['The Band - Guest', 'Guest', 'The Band'],
    ['Stranger - The Song', 'The Song', 'Stranger'],
    ['Stranger - The Song ft. The Band', 'The Song ft. The Band', 'Stranger'],
    ['Some Soundtrack - The Band - The Song', 'The Band - The Song', 'Some Soundtrack'],
  ])('%j stays in the usual order', (title, song, artist) =>
    expect(cleanKnowing(title, 'Some Records')).toEqual({ title: song, artist }),
  );

  it('takes a track number for no song', () =>
    expect(cleanKnowing('03 - The Band')).toEqual({ title: '03 - The Band' }));
});

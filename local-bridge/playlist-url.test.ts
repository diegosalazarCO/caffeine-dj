import { expect, it } from 'vitest';
import { checkPlaylistUrl, isMix, isSamePlaylist, namesList } from './playlist-url.ts';

it.each([
  'https://music.youtube.com/playlist?list=PL1&si=x',
  'https://www.youtube.com/watch?v=a&list=b',
  'https://youtu.be/a?list=b',
  'https://soundcloud.com/someone/sets/night',
  'https://some-band.bandcamp.com/album/x',
])('accepts %s', (url) => expect(checkPlaylistUrl(` ${url}\n`)).toBe(url));

it.each([
  ['https://youtube.com/playlist?list=RDabcdefghijk&playnext=1', true],
  ['https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk', true],
  ['https://music.youtube.com/playlist?list=RDCLAK5uy_x', false],
  ['https://www.youtube.com/playlist?list=PLRD', false],
  ['https://soundcloud.com/a/sets/b?list=RDx', false],
])('tells whether %s is a Mix: %s', (url, expected) => expect(isMix(url)).toBe(expected));

it.each([
  ['https://www.youtube.com/watch?v=a&list=b', true],
  ['https://music.youtube.com/playlist?list=PL1', true],
  ['https://youtu.be/a?si=x', false],
  ['https://soundcloud.com/someone/song?in=someone/sets/night', false],
])('tells whether %s names a list: %s', (url, expected) => expect(namesList(url)).toBe(expected));

it.each([
  ['https://open.spotify.com/playlist/1', /^Spotify playlists cannot be downloaded/],
  ['https://music.apple.com/es/playlist/1', /^Apple Music/],
  ['https://listen.tidal.com/playlist/1', /^Tidal/],
  ['https://www.deezer.com/playlist/1', /^Deezer/],
  ['https://on.soundcloud.com/x', /Short links/],
  ['https://vimeo.com/1', /vimeo\.com are not supported/],
  ['https://192.168.1.1/admin', /not supported/],
  ['https://youtube.com.evil.test/', /not supported/],
  ['https://a.b.bandcamp.com/', /not supported/],
  ['http://www.youtube.com/playlist?list=x', /https/],
  ['https://user:secret@www.youtube.com/', /password/],
  ['https://www.youtube.com:8443/', /port/],
  ['file:///etc/passwd', /not supported/],
  ['--exec=touch x', /not a web address/],
  ['', /not a web address/],
])('refuses %s in plain words', (url, message) =>
  expect(() => checkPlaylistUrl(url)).toThrow(message),
);

it('knows one playlist by all of its addresses', () => {
  const same = [
    'https://music.youtube.com/playlist?list=PL1&si=x',
    'https://www.youtube.com/playlist?list=PL1',
    'https://m.youtube.com/watch?v=a&list=PL1&index=4',
    'https://youtu.be/a?list=PL1',
  ];
  for (const url of same) expect(isSamePlaylist(url, same[0]!)).toBe(true);
  const set = 'https://soundcloud.com/someone/sets/night';
  expect(isSamePlaylist(set, 'https://m.soundcloud.com/someone/sets/night/?si=x')).toBe(true);

  expect(isSamePlaylist(same[0]!, 'https://www.youtube.com/playlist?list=PL2')).toBe(false);
  expect(isSamePlaylist(set, 'https://soundcloud.com/other/sets/night')).toBe(false);
  const album = (band: string) => `https://${band}.bandcamp.com/album/x`;
  expect(isSamePlaylist(album('a'), album('b'))).toBe(false);
});

import { Problem } from './problem.ts';

const HOSTS = new Set([
  ...['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'],
  ...['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'],
]);
const BANDCAMP = /^[a-z0-9-]+\.bandcamp\.com$/;
const SHORT_LINKS = new Set(['on.soundcloud.com', 'soundcloud.app.goo.gl']);
/** Their music is encrypted. */
const LOCKED: readonly [RegExp, string][] = [
  [/(^|\.)spotify\.(com|link)$/, 'Spotify'],
  [/(^|\.)music\.apple\.com$|(^|\.)itunes\.apple\.com$/, 'Apple Music'],
  [/(^|\.)tidal\.com$/, 'Tidal'],
  [/(^|\.)deezer\.(com|page\.link)$/, 'Deezer'],
];
const SUPPORTED = 'Use a playlist link from YouTube, YouTube Music, SoundCloud or Bandcamp.';

export const isYouTube = (url: string): boolean =>
  /(^|\.)youtube\.com$|^youtu\.be$/.test(new URL(url).hostname);

/**
 * A list YouTube makes up from one song. It has no end, and other tracks each time it is opened.
 * The RDCLAK ones are ordinary playlists by YouTube Music.
 */
export const isMix = (url: string): boolean =>
  isYouTube(url) && /^RD(?!CLAK)/.test(new URL(url).searchParams.get('list') ?? '');

/** Whether an address on YouTube names a list, also when it opens on one of its videos. */
export const namesList = (url: string): boolean =>
  isYouTube(url) && new URL(url).searchParams.has('list');

/** Returns the address to download, or throws a Problem that says what to use instead. */
export function checkPlaylistUrl(raw: string): string {
  const url = URL.parse(raw.trim());
  if (!url) throw new Problem(`That is not a web address. ${SUPPORTED}`);
  const locked = LOCKED.find(([host]) => host.test(url.hostname));
  if (locked)
    throw new Problem(
      `${locked[1]} playlists cannot be downloaded. Copy it to YouTube Music and use that link.`,
    );
  if (SHORT_LINKS.has(url.hostname))
    throw new Problem(
      'Short links do not work. Open it in the browser and copy the full address from there.',
    );
  if (!HOSTS.has(url.hostname) && !BANDCAMP.test(url.hostname))
    throw new Problem(`Downloads from ${url.hostname || 'there'} are not supported. ${SUPPORTED}`);
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw new Problem('The address must start with https:// and hold no password or port number.');
  return url.href;
}

/**
 * Whether two checked addresses lead to the same playlist. Sites have several host names, and add to a
 * shared link who shared it.
 */
export const isSamePlaylist = (a: string, b: string): boolean => playlistKey(a) === playlistKey(b);

function playlistKey(address: string): string {
  const { hostname, pathname, searchParams } = new URL(address);
  // On YouTube a video can be opened inside its playlist, and then the whole playlist is downloaded.
  if (/(^|\.)youtu(be\.com|\.be)$/.test(hostname))
    return searchParams.get('list') ?? searchParams.get('v') ?? pathname;
  return hostname.replace(/^(www|m)\.(?=soundcloud)/, '') + pathname.replace(/\/$/, '');
}

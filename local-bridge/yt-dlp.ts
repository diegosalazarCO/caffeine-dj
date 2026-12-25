// The only file that knows how yt-dlp is called and what it prints.
import path from 'node:path';
import { isMix, namesList } from './playlist-url.ts';
import { Problem, printable } from './problem.ts';
import { runProgram } from './programs.ts';

/** The browser holds a whole track in memory, so longer ones are left out. */
export const LONGEST_TRACK_S = 600;
export const LARGEST_DOWNLOAD_MB = 200;
/** How much to take of a YouTube Mix, which has no end. */
export const MIX_TRACKS = 50;

// Nothing from the owner's own yt-dlp settings, and no fetching of arbitrary web pages.
const SAFE = ['--ignore-config', '--use-extractors', 'default,-generic', '--yes-playlist'];

/**
 * SoundCloud's Opus has 64 kbit/s, and its AAC and MP3 are better. A lower limit is not enough: among files that it calls
 * equally good, yt-dlp takes Opus first, so what comes after has to say that it is not Opus. Weak Opus is taken only when
 * there is nothing else.
 */
const FORMAT = [
  'bestaudio[acodec=opus][abr>?80]',
  'bestaudio[acodec!=opus]',
  ...['bestaudio', 'best'],
].join('/');

/**
 * `dir` must be absolute, or `home:` and `temp:` disagree about where it is. yt-dlp skips what is in the
 * crate's archive, unless `evenArchived`.
 */
export const syncArgs = (dir: string, urls: readonly string[], evenArchived = false): string[] => [
  ...SAFE,
  // Good Opus as it is, whatever file it comes in, otherwise the best audio there is. Nothing is re-encoded.
  ...['-f', FORMAT, '-x', '--audio-format', 'best'],
  ...['--remux-video', 'opus>webm/ogg>webm'],
  ...['--embed-metadata', '--write-thumbnail', '--convert-thumbnails', 'jpg'],
  // Otherwise the playlist's own picture lands in the crate beside the tracks.
  '--no-write-playlist-metafiles',
  // A title that starts with a dot would become a hidden file.
  ...['--replace-in-metadata', 'title', String.raw`^[.\s]+`, ''],
  ...['--match-filters', `!is_live & duration<?${LONGEST_TRACK_S}`],
  ...['--max-filesize', `${LARGEST_DOWNLOAD_MB}M`],
  ...(evenArchived ? [] : ['--download-archive', archivePath(dir)]),
  ...['--no-overwrites', '--no-mtime'],
  ...['-P', `home:${dir}`, '-P', `temp:${incomingPath(dir)}`],
  ...['-o', '%(title).150B [%(id)s].%(ext)s'],
  // Slow enough not to be blocked.
  ...['--sleep-requests', '0.75', '--sleep-interval', '5', '--max-sleep-interval', '10'],
  ...['--progress', '--newline', '--progress-delta', '1'],
  ...['--progress-template', 'download:P|%(info.id)s|%(progress._percent_str)s'],
  // Printed before the length filter, so a track that is then left out still says how long it is.
  ...['--print', 'pre_process:S|%(.{id,title,duration,is_live})j'],
  ...['--print', 'after_move:D|%(.{id,title,duration,filepath})j'],
  ...['--', ...urls],
];

export const listArgs = (url: string): string[] => [
  ...[...SAFE, '--flat-playlist', '-J'],
  ...(isMix(url) ? ['--playlist-items', `1:${MIX_TRACKS}`] : []),
  ...['--', url],
];

export const youTubeLink = (id: string): string => `https://www.youtube.com/watch?v=${id}`;

/** Ids already fetched, so that a second run downloads nothing. */
export const archivePath = (dir: string): string => path.join(dir, '.download-archive.txt');
/** Unfinished downloads. */
export const incomingPath = (dir: string): string => path.join(dir, '.incoming');

export interface Entry {
  id: string;
  /** SoundCloud and Bandcamp lists leave out many titles and every length. */
  title?: string;
  durationS?: number;
  isLive?: boolean;
}

export interface Playlist {
  title: string;
  entries: Entry[];
  /** Whether it shows other tracks each time it is opened. */
  isMix?: boolean;
  /** Whether the address is that of one track, and names no list. */
  isTrack?: boolean;
}

export type SyncLine =
  | { kind: 'progress'; id: string; percent: number }
  | { kind: 'opened'; entry: Entry }
  | { kind: 'saved'; entry: Entry; file: string }
  | { kind: 'error'; id?: string; reason: string }
  /** yt-dlp itself broke. It ends with 1, as it does when one track fails. */
  | { kind: 'crash' };

/** Reads one line of what a sync prints. Null for anything that is not ours. */
export function readSyncLine(line: string): SyncLine | null {
  const [, kind, rest = ''] = /^([PSD])\|(.*)$/.exec(line) ?? [];
  if (kind === 'P') {
    const [id = '', percent = ''] = rest.split('|');
    return { kind: 'progress', id, percent: parseFloat(percent) || 0 };
  }
  if (kind) {
    const json = parseItem(rest);
    const entry = json && readEntry(json);
    if (!entry) return null;
    if (kind === 'S') return { kind: 'opened', entry };
    return json.filepath ? { kind: 'saved', entry, file: json.filepath } : null;
  }
  if (line.startsWith('Traceback (most recent call last)')) return { kind: 'crash' };
  const error = /^ERROR:\s+(?:\[[^\]]+\] (?:(\S+): )?)?(.+)$/.exec(line);
  if (!error || error[2] === 'Interrupted by user') return null;
  return { kind: 'error', ...(error[1] && { id: error[1] }), reason: plainReason(error[2]!) };
}

/** One track or list in yt-dlp's JSON. A field is null or missing where the site gave no answer. */
interface RawItem {
  id?: string | number | null;
  title?: string | null;
  duration?: number | null;
  is_live?: boolean | null;
  ie_key?: string;
  filepath?: string | null;
  entries?: (RawItem | null)[];
}

/** Null for anything but an object, such as half a line from a yt-dlp that was killed. */
function parseItem(text: string): RawItem | null {
  try {
    const json = JSON.parse(text);
    return typeof json === 'object' ? json : null;
  } catch {
    return null;
  }
}

function readEntry({ id, title, duration, is_live }: RawItem): Entry | null {
  if (id === undefined || id === null) return null;
  return {
    id: String(id),
    ...(title && { title: printable(title) }),
    ...(duration && { durationS: duration }),
    ...(is_live && { isLive: true }),
  };
}

/** Every further request makes it worse, so the sync ends when this comes several times in a row. */
export const WANTS_PAUSE = 'the site wants a pause. Wait an hour, then try again';
const UPDATE = 'yt-dlp is probably out of date. Paste: brew upgrade yt-dlp';
const REASONS: readonly [RegExp, string][] = [
  [/private/i, 'it is private'],
  [/confirm your age|age.restricted/i, 'the site only plays it to signed-in adults'],
  // YouTube calls a video unavailable when it means that somebody asks too often.
  [/not a bot|\b429\b|rate.limit|try again later/i, WANTS_PAUSE],
  [/in your country|blocked it/i, 'it is blocked in your country'],
  [
    /\b404\b|unavailable|no longer available|removed|terminated|does not exist/i,
    'the site no longer has it',
  ],
  [/\b403\b|unable to extract|signature|format is not available/i, UPDATE],
  [
    /name resolution|resolve host|network|timed out|connection|giving up after/i,
    'the internet connection failed',
  ],
];

export function plainReason(message: string): string {
  const known = REASONS.find(([pattern]) => pattern.test(message));
  return known?.[1] ?? printable(message.replace(/;? ?please report this issue.*$/is, ''));
}

/** Asks for a playlist's title and tracks in one request, without downloading anything. */
export async function listPlaylist(url: string, signal: AbortSignal): Promise<Playlist> {
  const { code, stdout, stderr } = await runProgram('yt-dlp', listArgs(url), signal);
  signal.throwIfAborted();
  if (code !== 0) {
    const error = stderr
      .split('\n')
      .map(readSyncLine)
      .find((line) => line?.kind === 'error');
    const reason = error?.kind === 'error' ? error.reason : `yt-dlp stopped with code ${code}`;
    throw new Problem(
      `Could not open that playlist: ${reason}.\nIf it is private, set it to "Unlisted" on the site. If it plays in your browser, paste: brew upgrade yt-dlp`,
    );
  }
  const json = parseItem(stdout);
  if (!json) throw new Problem('yt-dlp gave no answer. Paste: brew upgrade yt-dlp');
  // yt-dlp also answers with one track when YouTube does not show it the list.
  const isTrack = !json.entries && !namesList(url);
  return { ...readPlaylist(json), isMix: isMix(url), isTrack };
}

export function readPlaylist(json: RawItem): Playlist {
  // The address of a single track answers with that track instead of a list.
  const list = (json.entries ?? [json]).filter((item) => item !== null);
  if (list.some(({ entries, ie_key = '' }) => entries || /(Album|Tab|Set|User)$/.test(ie_key)))
    throw new Problem(
      'That address holds several playlists. Open the one you want and use its own address.',
    );
  const entries = list.map(readEntry).filter((entry) => entry !== null);
  if (!entries.length) throw new Problem('That playlist has no tracks in it.');
  return { title: printable(json.title ?? '') || 'Playlist', entries };
}

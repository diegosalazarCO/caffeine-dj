// The sentences the owner reads in the terminal.
import { isNearlyFull } from '../src/core/bridge-api.ts';
import { isTooLong, summarise, type Outcome, type TrackOutcome } from './account.ts';
import type { Unreadable } from './measure.ts';
import { isOwned, type Owned } from './owned.ts';
import { printable } from './problem.ts';
import { usableBytes, type Room } from './quota.ts';
import type { SyncReport } from './sync.ts';
import { MIX_TRACKS, type Playlist } from './yt-dlp.ts';

// Measured on the owner's Mac with 558 songs from YouTube.
const MB_PER_MINUTE = 1;
const TYPICAL_MINUTES = 4.4;
const SECONDS_PER_TRACK = 15.5; // most of it is the pause that keeps the site from blocking us
const LISTED = 10;

const count = (n: number) => n.toLocaleString('en');
export const plural = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? '' : 's'}`;

export function size(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

function duration(minutes: number): string {
  const whole = Math.max(1, Math.round(minutes));
  return whole < 60 ? `${whole} min` : `${Math.floor(whole / 60)} h ${whole % 60} min`;
}

function list(titles: readonly string[]): string[] {
  const shown = titles.slice(0, LISTED).map((title) => `  ${title}`);
  return titles.length > LISTED ? [...shown, `  and ${titles.length - LISTED} more`] : shown;
}

export function describeRoom({ usedBytes, limitBytes, leftBytes }: Room): string {
  const used = `Your library holds ${size(usedBytes)} of ${size(limitBytes)}.`;
  if (leftBytes < limitBytes - usedBytes)
    return `${used} The Mac's own disk has only ${size(leftBytes)} free.`;
  return isNearlyFull({ usedBytes, limitBytes }) ? `${used} It is nearly full.` : used;
}

/** "35.2 GB more, about 7,300 songs". */
export function describeSpace(bytes: number): string {
  return `${size(bytes)} more, about ${roughly(bytes / (TYPICAL_MINUTES * MB_PER_MINUTE * 1e6))} songs`;
}

/** An estimate, rounded down so that it does not look like more. */
function roughly(n: number): string {
  const step = n > 200 ? 100 : n > 20 ? 10 : 1;
  return count(Math.floor(n / step) * step);
}

export interface Plan {
  /** What there is to say before downloading. */
  text: string;
  newTracks: number;
}

/** What a playlist holds and what downloading it would do. */
export function describePlan(playlist: Playlist, room: Room, owned: Owned): Plan {
  const entries = [...new Map(playlist.entries.map((entry) => [entry.id, entry])).values()];
  const tooLong = entries.filter(isTooLong);
  const fresh = entries.filter((entry) => !isOwned(entry, owned) && !isTooLong(entry));
  const minutes = fresh.reduce(
    (sum, { durationS }) => sum + (durationS ? durationS / 60 : TYPICAL_MINUTES),
    0,
  );
  const bytes = minutes * MB_PER_MINUTE * 1e6;
  const known = (ids: ReadonlySet<string>, what: string) => {
    const n = entries.filter(({ id }) => ids.has(id)).length;
    return n ? [`${count(n)} ${what}`] : [];
  };
  const lines = [
    `${playlist.title}: ${plural(entries.length, 'track')}`,
    ...(playlist.isMix
      ? ['A Mix shows other songs each time. These are the ones it shows now.']
      : []),
    ...known(owned.here, 'already there'),
    ...known(owned.elsewhere, 'already in another crate'),
    ...known(owned.removed, 'removed by you, and left out'),
    fresh.length
      ? `${count(fresh.length)} to download: about ${size(bytes)} and ${duration((fresh.length * SECONDS_PER_TRACK) / 60)}`
      : 'Nothing new to download.',
    ...(tooLong.length
      ? [`${tooLong.length} left out, 10 minutes or longer:`, ...list(tooLong.map(nameOf))]
      : []),
    describeRoom(room),
  ];
  const usable = usableBytes(room);
  if (fresh.length && bytes <= usable) lines.push('This playlist fits.');
  if (bytes > usable)
    lines.push(
      usable
        ? `It does not all fit. It will stop after about ${roughly((fresh.length * usable) / bytes)} of these songs.`
        : 'It does not fit. There is no room for more.',
    );
  return { text: lines.join('\n'), newTracks: fresh.length };
}

const nameOf = ({ title, id }: { title?: string; id: string }) => title ?? id;

const DETAILS: readonly [Outcome, string][] = [
  ['too long', 'Left out, because they last 10 minutes or more:'],
  ['failed', 'Failed:'],
  [
    'removed by you',
    'You deleted these earlier. Each stays away until you run npm run sync with its own link:',
  ],
];

export const STOPPED = {
  interrupted:
    'Stopped. Everything finished so far is safe; the same command carries on from here.',
  full: "Stopped, because there is no room for more. If your Mac's disk is full, free some space on it and empty the Trash. If the library is at its limit, delete music you no longer want. Then run it again.",
  blocked:
    'Stopped, because the site wants a pause. Everything finished so far is safe. Start it again in an hour or two, and it carries on from here.',
  'yt-dlp':
    'yt-dlp stopped unexpectedly. Paste this, then run it again:\n\n  brew upgrade yt-dlp\n',
} as const;

export function describeReport(report: SyncReport): string {
  const { crate, tracks, stopped, room } = report;
  const details = DETAILS.flatMap(([outcome, heading]) => {
    const some = tracks.filter((track) => track.outcome === outcome);
    return some.length ? ['', heading, ...list(some.map(withReason))] : [];
  });
  return [
    ...(stopped ? [STOPPED[stopped]] : []),
    `${crate}: ${summarise(tracks)}`,
    ...details,
    ...(nothingWorked(tracks) && !stopped
      ? [
          '',
          'Nothing could be downloaded. yt-dlp breaks when a site changes. Paste: brew upgrade yt-dlp',
        ]
      : []),
    '',
    describeRoom(room),
  ].join('\n');
}

export const MORE_FROM_MIX = `Want more? A Mix shows other songs each time: run the same link again for up to ${MIX_TRACKS} new ones.`;

/** Empty when every song could be measured. */
export function describeUnmeasured(songs: readonly Unreadable[]): string {
  if (!songs.length) return '';
  const heading =
    'Your Mac could not read these, so they are left out. If it is only a few, their files are damaged and you can delete them:';
  return [heading, ...list(songs.map(({ file }) => printable(file)))].join('\n');
}

export const describeUnsaved = ({ message }: Error): string =>
  `The songs are here, but their beats could not be stored. The studio looks for them again. ${printable(message)}`;

const withReason = ({ title, reason }: TrackOutcome) => (reason ? `${title}: ${reason}` : title);

/** Nothing came and most of what there was to do failed, which is rarely the fault of the tracks. */
export function nothingWorked(tracks: readonly TrackOutcome[]): boolean {
  const n = (...some: Outcome[]) => tracks.filter(({ outcome }) => some.includes(outcome)).length;
  return !n('added') && n('failed') > n('already there', 'in another crate', 'removed by you');
}

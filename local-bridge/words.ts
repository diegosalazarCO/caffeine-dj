// The sentences the owner reads in the terminal.
import { isTooLong, summarise, type Outcome, type TrackOutcome } from './account.ts';
import { printable } from './problem.ts';
import type { Room } from './quota.ts';
import type { SyncReport } from './sync.ts';
import type { Playlist } from './yt-dlp.ts';

const MB_PER_MINUTE = 1.2;
const TYPICAL_MINUTES = 4;
const SECONDS_PER_TRACK = 15; // most of it is the pause that keeps the site from blocking us
const LISTED = 10;
const WARN_BYTES = 18_000_000_000;

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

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
  return usedBytes > WARN_BYTES ? `${used} It is nearly full.` : used;
}

export interface Plan {
  /** What there is to say before downloading. */
  text: string;
  newTracks: number;
}

export interface Owned {
  /** Ids already in the crate. */
  have?: ReadonlySet<string>;
  /** Ids in the other crates. */
  elsewhere?: ReadonlySet<string>;
}

/** What a playlist holds and what downloading it would do. */
export function describePlan(playlist: Playlist, room: Room, owned: Owned = {}): Plan {
  const { have = new Set(), elsewhere = new Set() } = owned;
  const entries = [...new Map(playlist.entries.map((entry) => [entry.id, entry])).values()];
  const tooLong = entries.filter(isTooLong);
  const fresh = entries.filter(
    (entry) => !have.has(entry.id) && !elsewhere.has(entry.id) && !isTooLong(entry),
  );
  const minutes = fresh.reduce(
    (sum, { durationS }) => sum + (durationS ? durationS / 60 : TYPICAL_MINUTES),
    0,
  );
  const bytes = minutes * MB_PER_MINUTE * 1e6;
  const already = entries.filter((entry) => have.has(entry.id)).length;
  const inOthers = entries.filter(({ id }) => !have.has(id) && elsewhere.has(id)).length;
  const lines = [
    `${playlist.title}: ${plural(entries.length, 'track')}`,
    ...(already ? [`${already} already there`] : []),
    ...(inOthers ? [`${inOthers} already in another crate`] : []),
    fresh.length
      ? `${fresh.length} to download: about ${size(bytes)} and ${duration((fresh.length * SECONDS_PER_TRACK) / 60)}`
      : 'Nothing new to download.',
    ...(tooLong.length
      ? [`${tooLong.length} left out, 10 minutes or longer:`, ...list(tooLong.map(nameOf))]
      : []),
    describeRoom(room),
  ];
  if (bytes > room.leftBytes)
    lines.push(`Only about ${size(room.leftBytes)} more fits, so this will stop part way.`);
  return { text: lines.join('\n'), newTracks: fresh.length };
}

const nameOf = ({ title, id }: { title?: string; id: string }) => title ?? id;

const DETAILS: readonly [Outcome, string][] = [
  ['too long', 'Left out, because they last 10 minutes or more:'],
  ['failed', 'Failed:'],
  ['removed by you', 'You deleted these earlier, so they were not downloaded again:'],
];

export const STOPPED = {
  interrupted:
    'Stopped. Everything finished so far is safe; the same command carries on from here.',
  full: 'Stopped, because there is no room for more. Delete music you no longer want from the library folder, then run it again.',
  'yt-dlp':
    'yt-dlp stopped unexpectedly. Paste this, then run it again:\n\n  brew upgrade yt-dlp\n',
} as const;

export function describeReport(report: SyncReport): string {
  const { crate, tracks, unmeasured, unsaved, stopped, room } = report;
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
    ...(unmeasured.length
      ? ['', 'Could not be measured, so they mix with a plain fade. The next sync tries again:']
      : []),
    ...list(unmeasured.map(printable)),
    ...(unsaved
      ? ['', `New tracks mix with a plain fade until the next sync. ${printable(unsaved)}`]
      : []),
    '',
    describeRoom(room),
  ].join('\n');
}

const withReason = ({ title, reason }: TrackOutcome) => (reason ? `${title}: ${reason}` : title);

/** Not one track of the playlist is here, which is rarely the fault of the tracks. */
export const nothingWorked = (tracks: readonly TrackOutcome[]): boolean =>
  tracks.some(({ outcome }) => outcome === 'failed') &&
  !tracks.some(({ outcome }) => outcome === 'added' || outcome === 'already there');

// Works out what became of every track in a playlist. yt-dlp says nothing at all about the ones it
// skips, so this compares what the playlist listed with what yt-dlp did report.
import path from 'node:path';
import { AUDIO_TYPES } from './audio-files.ts';
import type { Owned } from './owned.ts';
import type { Entry, SyncLine } from './yt-dlp.ts';
import { LARGEST_DOWNLOAD_MB, LONGEST_TRACK_S } from './yt-dlp.ts';

export type Outcome =
  | 'added'
  | 'already there'
  | 'in another crate'
  | 'removed by you'
  | 'too long'
  | 'failed'
  | 'not reached';

export interface TrackOutcome {
  title: string;
  outcome: Outcome;
  /** For the owner, for `failed` and `too long`. */
  reason?: string;
}

export interface Evidence {
  listed: readonly Entry[];
  /** What the library had before. */
  owned: Owned;
  lines: readonly SyncLine[];
  /** False when the run was cut short, so silence about a track means nothing. */
  complete: boolean;
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const isTooLong = ({ durationS = 0 }: Entry): boolean => durationS >= LONGEST_TRACK_S;

/** Which tracks yt-dlp could not download, and why. `unnamed` are reasons without a listed track. */
export function readFailures(lines: readonly SyncLine[], ids: ReadonlySet<string>) {
  const failed = new Map<string, string>();
  const unnamed: string[] = [];
  const saved = new Set<string>();
  let current: string | undefined;
  for (const line of lines) {
    if (line.kind === 'opened') current = line.entry.id;
    if (line.kind === 'saved') saved.add(line.entry.id);
    if (line.kind !== 'error') continue;
    // A failed download or conversion does not say which track it was. It is the open one. Some
    // sites name a failed track by its address instead of the listed id: that one stays unnamed.
    const id = line.id ?? current;
    if (id && ids.has(id) && !saved.has(id) && !failed.has(id)) failed.set(id, line.reason);
    else unnamed.push(line.reason);
  }
  return { failed, unnamed };
}

export function accountFor({ listed, owned, lines, complete }: Evidence): TrackOutcome[] {
  const ids = new Set(listed.map((entry) => entry.id));
  const { failed, unnamed } = readFailures(lines, ids);
  const opened = new Map<string, Entry>();
  const saved = new Map<string, Entry & { type: string }>();
  for (const line of lines) {
    if (line.kind === 'opened') opened.set(line.entry.id, line.entry);
    if (line.kind === 'saved')
      saved.set(line.entry.id, { ...line.entry, type: path.extname(line.file) });
  }

  const seen = new Set<string>();
  // A playlist can name one track twice, and yt-dlp can find one the list did not have.
  const extra = [...saved.values()].filter((entry) => !ids.has(entry.id));
  return [...listed, ...extra].map((entry): TrackOutcome => {
    const { id } = entry;
    const known = { ...entry, ...opened.get(id), ...saved.get(id) };
    const track = (outcome: Outcome, reason?: string): TrackOutcome => ({
      title: known.title || id,
      outcome,
      ...(reason && { reason }),
    });
    const repeated = seen.has(id);
    seen.add(id);
    const type = saved.get(id)?.type;
    if (type && !AUDIO_TYPES[type])
      return track('failed', `it came as a ${type} file, which the app cannot play`);
    if (type) return track(repeated ? 'already there' : 'added');
    if (owned.here.has(id)) return track('already there');
    if (owned.elsewhere.has(id)) return track('in another crate');
    if (owned.removed.has(id)) return track('removed by you');
    if (isTooLong(known)) return track('too long', clock(known.durationS!));
    if (known.isLive) return track('failed', 'it is a live stream');
    if (failed.has(id)) return track('failed', failed.get(id));
    if (!complete) return track('not reached');
    if (opened.has(id)) return track('failed', `it is larger than ${LARGEST_DOWNLOAD_MB} MB`);
    // In playlist order, like the errors. A single error, such as no internet, holds for all.
    const reason = unnamed.length > 1 ? unnamed.shift() : unnamed[0];
    return track('failed', reason ?? 'yt-dlp did not say why');
  });
}

const count = (tracks: readonly TrackOutcome[], outcome: Outcome) =>
  tracks.filter((track) => track.outcome === outcome).length;

const ORDER: readonly Outcome[] = [
  ...(['added', 'already there', 'in another crate', 'removed by you'] as const),
  ...(['too long', 'failed', 'not reached'] as const),
];

/** "38 added, 4 already there, 1 failed". */
export function summarise(tracks: readonly TrackOutcome[]): string {
  return ORDER.map((outcome) => [count(tracks, outcome), outcome] as const)
    .filter(([n, outcome]) => n > 0 || outcome === 'added')
    .map(([n, outcome]) => `${n} ${outcome}`)
    .join(', ');
}

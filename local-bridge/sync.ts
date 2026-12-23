import { rm } from 'node:fs/promises';
import path from 'node:path';
import { accountFor, isTooLong, type TrackOutcome } from './account.ts';
import { AUDIO_TYPES, listCrateFiles, listTrackIds, readName } from './audio-files.ts';
import { openCrate } from './crate.ts';
import type { Measurer } from './measure.ts';
import { oneAtATime } from './one-at-a-time.ts';
import { isYouTube } from './playlist-url.ts';
import { eachLine, startProgram } from './programs.ts';
import { hasRoom, measureRoom, type Room } from './quota.ts';
import { readArchive, savePlaylistUrl } from './saved-playlist.ts';
import {
  incomingPath,
  readSyncLine,
  syncArgs,
  youTubeLink,
  type Playlist,
  type SyncLine,
  WANTS_PAUSE,
} from './yt-dlp.ts';

/** What arrives between two checks fits in the room that `hasRoom` keeps free. */
const ROOM_CHECK_MS = 10_000;
/** Refusals in a row, after which a site is left alone. */
const MOST_REFUSALS = 3;

export interface SyncJob {
  /** Real path of the library. */
  library: string;
  /** Checked by `checkPlaylistUrl`. */
  url: string;
  /** What `listPlaylist` found there. */
  playlist: Playlist;
  crate: string;
  /** Gets every track as soon as it is there. The sync does not wait for the results. */
  measurer: Measurer;
  /** Stops the sync. What is already finished stays, and the next run carries on. */
  signal: AbortSignal;
  limitBytes?: number;
  onProgress?(progress: SyncProgress): void;
}

export interface SyncProgress {
  done: number;
  total: number;
  title: string;
  percent: number;
}

export interface SyncReport {
  crate: string;
  tracks: TrackOutcome[];
  /** Why it ended early, if it did. */
  stopped: 'interrupted' | 'full' | 'blocked' | 'yt-dlp' | null;
  room: Room;
}

/**
 * Ids of the tracks that other crates hold, so that no track is downloaded twice. Only YouTube:
 * the other sites are asked for a whole list, not for some of its tracks.
 */
export async function readElsewhere(
  library: string,
  url: string,
  crate?: string,
): Promise<Set<string>> {
  return isYouTube(url) ? listTrackIds(library, crate) : new Set();
}

/** Downloads what is new in a playlist. The caller holds SYNC_LOCK. */
export async function syncPlaylist(job: SyncJob): Promise<SyncReport> {
  const { library, url, playlist, measurer, signal } = job;
  const crate = await openCrate(library, job.crate);
  const titles = new Map(playlist.entries.map((entry) => [entry.id, entry.title]));
  // A disk that is full or gone is the download's to report.
  await savePlaylistUrl(crate.dir, url).catch(() => {});
  const archived = await readArchive(crate.dir);
  const elsewhere = await readElsewhere(library, url, crate.name);
  const wanted = playlist.entries.filter(
    (entry) => !archived.has(entry.id) && !elsewhere.has(entry.id) && !isTooLong(entry),
  );
  // The listed tracks themselves, because a Mix has others by the time it is opened again.
  const urls = isYouTube(url) ? [...new Set(wanted.map(youTubeLink))] : [url];

  let stopped = (signal.aborted ? 'interrupted' : null) as SyncReport['stopped'];
  const stopping = new AbortController();
  const stop = (reason: 'interrupted' | 'full' | 'blocked') => {
    stopped ??= reason;
    stopping.abort();
  };
  signal.addEventListener('abort', () => stop('interrupted'), { once: true });

  // Counting thousands of files can take longer than the time between two checks.
  const checkRoom = oneAtATime(async () => {
    if (!hasRoom(await measureRoom(library, job.limitBytes))) stop('full');
  });
  // During the download a disk that went away is yt-dlp's to report.
  const watchRoom = () => void checkRoom().catch(() => {});

  const lines: SyncLine[] = [];
  const total = titles.size;
  let done = [...titles.keys()].filter((id) => archived.has(id) || elsewhere.has(id)).length;
  const report = (id: string, percent: number) =>
    job.onProgress?.({ done, total, title: titles.get(id) || id, percent });
  job.onProgress?.({ done, total, title: playlist.title, percent: 0 });

  let crashed = false;
  let refusals = 0;
  const onLine = (text: string) => {
    const line = readSyncLine(text);
    if (!line) return;
    crashed = line.kind === 'crash'; // unless it went on afterwards
    if (line.kind === 'progress') return report(line.id, line.percent);
    if (line.kind === 'error' && stopped) return; // the noise of being stopped
    if (line.kind !== 'saved') lines.push(line);
    if (line.kind === 'error' && line.reason === WANTS_PAUSE && ++refusals === MOST_REFUSALS)
      stop('blocked');
    if (line.kind === 'opened') {
      if (line.entry.title) titles.set(line.entry.id, line.entry.title);
      report(line.entry.id, 0);
    }
    if (line.kind === 'saved') onSaved(line);
  };

  const onSaved = (line: SyncLine & { kind: 'saved' }) => {
    const { id } = line.entry;
    refusals = 0;
    done++;
    report(id, 100);
    watchRoom();
    const type = path.extname(line.file);
    if (!AUDIO_TYPES[type]) {
      const reason = `it came as a ${type} file, which the app cannot play`;
      lines.push({ kind: 'error', id, reason });
      return;
    }
    lines.push(line);
    measurer.add(crate.name, path.basename(line.file));
  };

  if (wanted.length) await checkRoom();
  if (wanted.length && !stopped) {
    const watch = setInterval(watchRoom, ROOM_CHECK_MS);
    try {
      const { child, exited } = startProgram('yt-dlp', syncArgs(crate.dir, urls), stopping.signal);
      eachLine(child.stdout, onLine);
      eachLine(child.stderr, onLine);
      const code = await exited;
      // 1 only says that at least one track failed.
      if (crashed || (code !== 0 && code !== 1)) stopped ??= 'yt-dlp';
    } finally {
      clearInterval(watch);
    }
  }
  // Nothing is left to stop, so a check of the room that is still under way no longer counts.
  let endedBy = stopped;
  // Pieces of the tracks that failed. After an early stop they are what the next run resumes.
  if (!endedBy) await rm(incomingPath(crate.dir), { recursive: true, force: true });

  const files = (await listCrateFiles(library, crate.name)).tracks;
  const tracks = accountFor({
    listed: playlist.entries,
    archived,
    onDisk: new Set(files.flatMap((file) => readName(file).id ?? [])),
    elsewhere,
    lines,
    complete: !endedBy,
  });
  // The last track may take the last of the room. Then nothing was cut short.
  if (endedBy === 'full' && !tracks.some(({ outcome }) => outcome === 'not reached'))
    endedBy = null;
  const room = await measureRoom(library, job.limitBytes);
  return { crate: crate.name, tracks, stopped: endedBy, room };
}

import { rm } from 'node:fs/promises';
import path from 'node:path';
import { accountFor, isTooLong, readFailures, type TrackOutcome } from './account.ts';
import { AUDIO_TYPES } from './audio-files.ts';
import { openCrate } from './crate.ts';
import type { Measurer } from './measure.ts';
import { oneAtATime } from './one-at-a-time.ts';
import { isOwned, readOwned } from './owned.ts';
import { isYouTube } from './playlist-url.ts';
import { eachLine, startProgram } from './programs.ts';
import { hasRoom, measureRoom, type Room } from './quota.ts';
import { readArchive, readPlaylistUrl, savePlaylistUrl } from './saved-playlist.ts';
import {
  incomingPath,
  readSyncLine,
  syncArgs,
  type Entry,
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

/** Downloads what is new in a playlist. The caller holds SYNC_LOCK. */
export async function syncPlaylist(job: SyncJob): Promise<SyncReport> {
  const { library, url, playlist, measurer, signal } = job;
  const crate = await openCrate(library, job.crate);
  const titles = new Map(playlist.entries.map((entry) => [entry.id, entry.title]));
  const archived = await readArchive(crate.dir);
  const isNew = !archived.size && !(await readPlaylistUrl(crate.dir));
  // A single track does not take the place of the playlist that fills a crate. A disk that is full or
  // gone is the download's to report.
  if (!playlist.isTrack || isNew) await savePlaylistUrl(crate.dir, url).catch(() => {});
  const owned = await readOwned(library, url, crate.name, playlist);
  const wanted = playlist.entries.filter((entry) => !isOwned(entry, owned) && !isTooLong(entry));
  // Only a track the owner threw away and now wants back is in the archive and still wanted.
  const evenArchived = wanted.some(({ id }) => archived.has(id));
  // The listed tracks themselves, because a Mix has others by the time it is opened again.
  const linksTo = (entries: readonly Entry[]) =>
    isYouTube(url) ? [...new Set(entries.map(({ id }) => youTubeLink(id)))] : [url];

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

  let lines: SyncLine[] = [];
  const total = titles.size;
  let done = [...titles.keys()].filter((id) => isOwned({ id }, owned)).length;
  const report = (id: string, percent: number) =>
    job.onProgress?.({ done, total, title: titles.get(id) || id, percent });
  job.onProgress?.({ done, total, title: playlist.title, percent: 0 });

  let crashed = false;
  let refusals = 0;
  const onLine = (text: string) => {
    const line = readSyncLine(text);
    if (!line) return;
    if (line.kind === 'crash') crashed = true;
    // It went on afterwards. An opened track proves nothing: the two outputs can arrive out of step.
    if (line.kind === 'saved' || line.kind === 'error') crashed = false;
    if (line.kind === 'progress') return report(line.id, line.percent);
    if (line.kind === 'error' && stopped) return; // the noise of being stopped
    lines.push(line);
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
    if (AUDIO_TYPES[path.extname(line.file)]) measurer.add(crate.name, path.basename(line.file));
  };

  const download = async (links: readonly string[]) => {
    const watch = setInterval(watchRoom, ROOM_CHECK_MS);
    try {
      const args = syncArgs(crate.dir, links, evenArchived);
      const { child, exited } = startProgram('yt-dlp', args, stopping.signal);
      eachLine(child.stdout, onLine);
      eachLine(child.stderr, onLine);
      const code = await exited;
      // 1 only says that at least one track failed.
      if (crashed || (code !== 0 && code !== 1)) stopped ??= 'yt-dlp';
    } finally {
      clearInterval(watch);
    }
  };

  if (wanted.length) await checkRoom();
  if (wanted.length && !stopped) await download(linksTo(wanted));
  const { failed } = readFailures(lines, new Set(titles.keys()));
  const opened = new Set(lines.flatMap((line) => (line.kind === 'opened' ? line.entry.id : [])));
  const again = wanted.filter(({ id }) => failed.has(id) || !opened.has(id));
  if (again.length && !stopped) {
    // Most of what fails works a little later. What went wrong the first time no longer counts.
    lines = lines.filter(({ kind }) => kind !== 'error');
    await download(linksTo(again));
  }
  // Nothing is left to stop, so a check of the room that is still under way no longer counts.
  let endedBy = stopped;
  // Pieces of the tracks that failed. After an early stop they are what the next run resumes.
  if (!endedBy) await rm(incomingPath(crate.dir), { recursive: true, force: true });

  const tracks = accountFor({ listed: playlist.entries, owned, lines, complete: !endedBy });
  // The last track may take the last of the room. Then nothing was cut short.
  if (endedBy === 'full' && !tracks.some(({ outcome }) => outcome === 'not reached'))
    endedBy = null;
  const room = await measureRoom(library, job.limitBytes);
  return { crate: crate.name, tracks, stopped: endedBy, room };
}

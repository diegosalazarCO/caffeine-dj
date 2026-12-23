import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { accountFor, isTooLong, type TrackOutcome } from './account.ts';
import { AUDIO_TYPES, listCrateFiles, listTrackIds } from './audio-files.ts';
import { openCrate } from './crate.ts';
import { measureTrack, measureUnknown } from './measure.ts';
import { isYouTube } from './playlist-url.ts';
import { eachLine, requireDownloadTools, startProgram } from './programs.ts';
import { measureRoom, type Room } from './quota.ts';
import {
  archivePath,
  incomingPath,
  LARGEST_DOWNLOAD_MB,
  listPlaylist,
  readSyncLine,
  syncArgs,
  youTubeLink,
  type Playlist,
  type SyncLine,
} from './yt-dlp.ts';

const ROOM_CHECK_MS = 3_000;

export interface SyncJob {
  /** Real path of the library. */
  library: string;
  /** Checked by `checkPlaylistUrl`. */
  url: string;
  crate: string;
  /** Stops the sync. What is already finished stays, and the next run carries on. */
  signal: AbortSignal;
  /** The playlist, when the caller has just listed it. */
  playlist?: Playlist;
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
  /** Files in the crate that could not be measured. The next sync tries them again. */
  unmeasured: string[];
  /** Why the measurements could not be stored, if they could not. */
  unsaved?: string;
  /** Why it ended early, if it did. */
  stopped: 'interrupted' | 'full' | 'yt-dlp' | null;
  room: Room;
}

export const hasRoom = (room: Room): boolean => room.leftBytes > LARGEST_DOWNLOAD_MB * 1024 * 1024;

/**
 * Ids of the tracks yt-dlp has finished in a crate. It will not fetch them again, even if the
 * owner has deleted the file since.
 */
export async function readArchive(dir: string): Promise<Set<string>> {
  const text = await readFile(archivePath(dir), 'utf8').catch(() => '');
  return new Set(text.split('\n').flatMap((line) => line.split(' ')[1] ?? []));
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

/** Downloads what is new in a playlist and measures it. The caller holds SYNC_LOCK. */
export async function syncPlaylist(job: SyncJob): Promise<SyncReport> {
  const { library, url, signal } = job;
  await requireDownloadTools();
  const playlist = job.playlist ?? (await listPlaylist(url, signal));
  const crate = await openCrate(library, job.crate);
  const archived = await readArchive(crate.dir);
  const elsewhere = await readElsewhere(library, url, crate.name);
  const wanted = playlist.entries.filter(
    (entry) => !archived.has(entry.id) && !elsewhere.has(entry.id) && !isTooLong(entry),
  );
  // The listed tracks themselves, because a Mix has others by the time it is opened again.
  const urls = isYouTube(url) ? [...new Set(wanted.map(youTubeLink))] : [url];

  let stopped = (signal.aborted ? 'interrupted' : null) as SyncReport['stopped'];
  const stopping = new AbortController();
  const stop = (reason: 'interrupted' | 'full') => {
    stopped ??= reason;
    stopping.abort();
  };
  signal.addEventListener('abort', () => stop('interrupted'), { once: true });

  const checkRoom = async () => {
    if (!hasRoom(await measureRoom(library, job.limitBytes))) stop('full');
  };
  // During the download a disk that went away is yt-dlp's to report.
  const watchRoom = () => void checkRoom().catch(() => {});

  const lines: SyncLine[] = [];
  let measuring: Promise<unknown> = Promise.resolve();
  const titles = new Map(playlist.entries.map((entry) => [entry.id, entry.title]));
  const total = titles.size;
  let done = [...titles.keys()].filter((id) => archived.has(id) || elsewhere.has(id)).length;
  const report = (id: string, percent: number) =>
    job.onProgress?.({ done, total, title: titles.get(id) || id, percent });

  let crashed = false;
  const onLine = (text: string) => {
    const line = readSyncLine(text);
    if (!line) return;
    crashed = line.kind === 'crash'; // unless it went on afterwards
    if (line.kind === 'progress') return report(line.id, line.percent);
    if (line.kind === 'error' && stopped) return; // the noise of being stopped
    if (line.kind !== 'saved') lines.push(line);
    if (line.kind === 'opened') {
      if (line.entry.title) titles.set(line.entry.id, line.entry.title);
      report(line.entry.id, 0);
    }
    if (line.kind === 'saved') onSaved(line);
  };

  const onSaved = (line: SyncLine & { kind: 'saved' }) => {
    const { id } = line.entry;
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
    // One at a time, while the next track downloads.
    measuring = measuring.then(async () => {
      if (signal.aborted) return;
      // A failure is left to the repair pass below.
      await measureTrack(library, crate.name, path.basename(line.file)).catch(() => {});
    });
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
  await measuring;
  // Pieces of the tracks that failed. After an early stop they are what the next run resumes.
  if (!stopped) await rm(incomingPath(crate.dir), { recursive: true, force: true });
  let unsaved: string | undefined;
  const unmeasured = await measureUnknown(library, signal, [crate.name]).catch((error: Error) => {
    unsaved = error.message;
    return [];
  });

  const files = (await listCrateFiles(library, crate.name)).tracks;
  const tracks = accountFor({
    listed: playlist.entries,
    archived,
    onDisk: new Set([...archived].filter((id) => files.some((file) => file.includes(`[${id}].`)))),
    elsewhere,
    lines,
    complete: !stopped,
  });
  // The last track may take the last of the room. Then nothing was cut short.
  if (stopped === 'full' && !tracks.some(({ outcome }) => outcome === 'not reached'))
    stopped = null;
  return {
    ...{ crate: crate.name, tracks, unmeasured, unsaved, stopped },
    room: await measureRoom(library, job.limitBytes),
  };
}

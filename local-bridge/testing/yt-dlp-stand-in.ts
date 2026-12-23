// Plays the part of yt-dlp in the tests: same arguments, same lines, same files, no network.
//   node yt-dlp-stand-in.ts <scenario.json> <yt-dlp arguments…>
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export interface FakeTrack {
  id: string;
  title: string;
  durationS: number;
  /** Audio file to hand over. */
  audio?: string;
  /** SoundCloud and Bandcamp lists come without lengths. */
  hideLength?: boolean;
  /** `private` fails when it is opened, `broken` during the download, `huge` is skipped silently. */
  fate?: 'private' | 'broken' | 'huge' | 'unnamed';
  /** How long its download takes. */
  downloadMs?: number;
}

export interface Scenario {
  title: string;
  tracks: FakeTrack[];
  /** How long each download takes, unless the track says otherwise. */
  downloadMs?: number;
  /** Makes the list itself fail with this message. */
  listError?: string;
  /** Ends the download run with this code before the first track. */
  crash?: number;
}

const [scenarioFile, ...args] = process.argv.slice(2);
const scenario: Scenario = JSON.parse(readFileSync(scenarioFile!, 'utf8'));
const log = (event: string, detail: unknown) =>
  appendFileSync(`${scenarioFile}.log`, `${JSON.stringify([event, detail])}\n`);
const fail = (message: string) => process.stderr.write(`ERROR: ${message}\n`);
/** yt-dlp waits longer than this between requests, which keeps its two outputs in step. */
const pause = () => sleep(100);

process.on('SIGINT', () => {
  log('interrupted', process.pid);
  process.stderr.write('\nERROR: Interrupted by user\n');
  setTimeout(() => process.exit(1), 200); // cleaning up, when a second interrupt would do harm
});
log('run', { pid: process.pid, args, env: Object.keys(process.env).sort() });

/** Every value given to an option, in order. */
const values = (option: string) => args.flatMap((arg, i) => (arg === option ? [args[i + 1]!] : []));

const { tracks, title } = scenario;
if (args.includes('-J')) list();
else process.exitCode = await download();

function list(): void {
  if (scenario.listError) {
    fail(scenario.listError);
    process.exitCode = 1;
    return;
  }
  const entries = tracks.map((track) => ({
    ...{ _type: 'url', ie_key: 'Youtube', id: track.id, title: track.title },
    duration: track.hideLength ? null : track.durationS,
  }));
  console.log(JSON.stringify({ _type: 'playlist', title, entries }));
}

async function download(): Promise<number> {
  if (scenario.crash) return scenario.crash;
  const folder = (type: string) =>
    values('-P')
      .find((value) => value.startsWith(`${type}:`))!
      .slice(type.length + 1);
  const [home, temp] = [folder('home'), folder('temp')];
  const archive = values('--download-archive')[0]!;
  const longest = Number(/duration<\?(\d+)/.exec(values('--match-filters')[0]!)![1]);
  mkdirSync(temp, { recursive: true });

  let code = 0;
  for (const track of tracks) {
    const { id, durationS, fate } = track;
    const done = existsSync(archive) ? readFileSync(archive, 'utf8') : '';
    if (done.includes(`youtube ${id}\n`)) continue;
    if (!track.hideLength && durationS >= longest) continue;
    if (fate === 'private' || fate === 'unnamed') {
      const name = fate === 'private' ? id : 'someone/some-song';
      await pause();
      fail(`[youtube] ${name}: Private video. Sign in if you've been granted access`);
      await pause();
      code = 1;
      continue;
    }
    const facts = { id, title: track.title, duration: durationS, is_live: false };
    console.log(`S|${JSON.stringify(facts)}`);
    if (durationS >= longest || fate === 'huge') continue;

    const name = fileName(track.title, id);
    const part = path.join(temp, `${name}.webm.part`);
    writeFileSync(part, 'half a song');
    console.log(`P|${id}|  50.0%`);
    await sleep(track.downloadMs ?? scenario.downloadMs ?? 0);
    if (fate === 'broken') {
      await pause();
      fail('unable to download video data: HTTP Error 403: Forbidden');
      await pause();
      code = 1;
      continue;
    }
    copyFileSync(track.audio!, part);
    console.log(`P|${id}| 100.0%`);
    const filepath = path.join(home, `${name}${path.extname(track.audio!)}`);
    renameSync(part, filepath);
    writeFileSync(path.join(home, `${name}.jpg`), 'a picture');
    console.log(`D|${JSON.stringify({ ...facts, filepath })}`);
    appendFileSync(archive, `youtube ${id}\n`);
  }
  return code;
}

/** `%(title).150B [%(id)s]`, with the title's leading dots and slashes dealt with. */
function fileName(rawTitle: string, id: string): string {
  let short = rawTitle.replace(/^[.\s]+|\p{Cc}/gu, '').replaceAll('/', '⧸');
  while (Buffer.byteLength(short) > 150) short = short.slice(0, -1);
  return `${short} [${id}]`;
}

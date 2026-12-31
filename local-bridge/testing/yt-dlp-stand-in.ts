// Plays the part of yt-dlp in the tests: same arguments, same lines, same files, no network. It prints
// and skips only what its arguments ask for, so that a missing argument fails a test.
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
  isLive?: boolean;
  /**
   * `private` and `refused` fail when they are opened, `broken` and `dropped` during the download.
   * `huge` is skipped silently. `shaky` is broken the first time only.
   */
  fate?: 'private' | 'unnamed' | 'refused' | 'broken' | 'dropped' | 'huge' | 'shaky';
  /** How long its download takes. */
  downloadMs?: number;
  /** A file that its download waits for, so that a test decides when it is through. */
  waitsFor?: string;
}

export interface Scenario {
  title: string;
  tracks: FakeTrack[];
  /** How long each download takes, unless the track says otherwise. */
  downloadMs?: number;
  /** Answers the address of a list with its first track, as when YouTube's page shows no list. */
  onlyFirst?: boolean;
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

/** What `--print <stage>:S|%(.{id,title})j` asks for. */
function print(stage: string, facts: Record<string, unknown>): void {
  for (const value of values('--print')) {
    const [, when, prefix, fields = ''] = /^(\w+):(.*)%\(\.\{(.+)\}\)j$/.exec(value)!;
    const asked = fields.split(',').map((name) => [name, facts[name]]);
    if (when === stage) console.log(prefix + JSON.stringify(Object.fromEntries(asked)));
  }
}

function printProgress(id: string, percent: string): void {
  const template = values('--progress-template')[0]!.replace('download:', '');
  console.log(
    template.replace('%(info.id)s', id).replace('%(progress._percent_str)s', ` ${percent}`),
  );
}

const { title } = scenario;
/** Asked for tracks by their own addresses, it opens those and no others. */
const links = args.slice(args.indexOf('--') + 1).flatMap((url) => {
  const { searchParams } = new URL(url);
  return searchParams.has('list') ? [] : (searchParams.get('v') ?? []);
});
const tracks = scenario.tracks.filter(({ id }) => !links.length || links.includes(id));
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
  // The address of one track answers with that track.
  const [one] = links.length || scenario.onlyFirst ? entries : [];
  console.log(
    JSON.stringify(one ? { ...one, _type: 'video' } : { _type: 'playlist', title, entries }),
  );
}

async function download(): Promise<number> {
  if (scenario.crash) return scenario.crash;
  const folder = (type: string) =>
    values('-P')
      .find((value) => value.startsWith(`${type}:`))!
      .slice(type.length + 1);
  const [home, temp] = [folder('home'), folder('temp')];
  const archive = values('--download-archive')[0];
  const filter = values('--match-filters')[0]!;
  const longest = Number(/duration<\?(\d+)/.exec(filter)![1]);
  mkdirSync(temp, { recursive: true });
  if (!args.includes('--no-write-playlist-metafiles'))
    writeFileSync(path.join(home, `${title} [PL].jpg`), 'the picture of the playlist');

  let code = 0;
  for (const track of tracks) {
    const { id, durationS, fate } = track;
    const done = archive && existsSync(archive) ? readFileSync(archive, 'utf8') : '';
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
    if (fate === 'refused') {
      await pause();
      fail(
        `[youtube] ${id}: Video unavailable. This content isn't available, try again later. The current session has been rate-limited by YouTube for up to an hour.`,
      );
      await pause();
      code = 1;
      continue;
    }
    const { isLive = false } = track;
    const facts = { id, title: track.title, duration: durationS, is_live: isLive };
    print('pre_process', facts);
    if (durationS >= longest || (isLive && filter.includes('!is_live'))) continue;
    if (fate === 'huge' && args.includes('--max-filesize')) continue;

    const name = fileName(track.title, id);
    const part = path.join(temp, `${name}.webm.part`);
    writeFileSync(part, 'half a song');
    printProgress(id, '50.0%');
    await sleep(track.downloadMs ?? scenario.downloadMs ?? 0);
    while (track.waitsFor && !existsSync(track.waitsFor)) await sleep(10);
    const tried = `${scenarioFile}.${id}`;
    if (fate === 'broken' || (fate === 'shaky' && !existsSync(tried))) {
      writeFileSync(tried, '');
      await pause();
      fail('unable to download video data: HTTP Error 403: Forbidden');
      await pause();
      code = 1;
      continue;
    }
    if (fate === 'dropped') {
      fail(
        '\r[download] Got error: 1024 bytes read, 5000 more expected. Giving up after 10 retries',
      );
      await pause();
      code = 1;
      continue;
    }
    copyFileSync(track.audio!, part);
    printProgress(id, '100.0%');
    const filepath = path.join(home, `${name}${path.extname(track.audio!)}`);
    renameSync(part, filepath);
    writeFileSync(path.join(home, `${name}.jpg`), 'a picture');
    print('after_move', { ...facts, filepath });
    if (archive) appendFileSync(archive, `youtube ${id}\n`);
  }
  return code;
}

/** `%(title).150B [%(id)s]`, after `--replace-in-metadata title` and without slashes. */
function fileName(rawTitle: string, id: string): string {
  const at = args.indexOf('--replace-in-metadata');
  const replaced = at < 0 ? rawTitle : rawTitle.replace(new RegExp(args[at + 2]!), args[at + 3]!);
  let short = replaced.replace(/\p{Cc}/gu, '').replaceAll('/', '⧸');
  while (Buffer.byteLength(short) > 150) short = short.slice(0, -1);
  return `${short} [${id}]`;
}

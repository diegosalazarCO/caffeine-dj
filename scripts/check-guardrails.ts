// Enforces the PRD's non-negotiable guardrails on what git tracks and what the build emits.
// Run with `npm run guard`. Exits 1 and lists every violation.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { KIT_FILES } from '../src/core/kit-files.ts';
import { PAD_EFFECTS, PAD_SONGS } from './demo-pads.ts';
import { LIBRARIES } from './kit-recipes.ts';
import { LICENSES } from './licenses.ts';

const DEMO_DIR = 'public/demo-tracks/';
/** Git keeps every version of a song for ever. A visitor loads one song at a time, so for them only the first one counts. */
const DEMO_LIMIT_BYTES = 20_000_000;
/** The recordings of our own band. The owner chose them over computed sounds, see `docs/decisions.md`. */
const KIT_DIR = 'public/kits/';
export const KIT_LIMIT_BYTES = 750_000;
const KITS_LIMIT_BYTES = 4_000_000;
/** The loops of the live Remixer in the demo, and the list that names them. */
const PADS_DIR = 'public/demo-pads/';
const PADS_PACK = `${PADS_DIR}pack.json`;
const PADS_LIMIT_BYTES = 40_000_000;
const AUDIO = /\.(mp3|ogg|oga|opus|m4a|m4b|aac|wav|aiff?|flac|webm|wma)$/i;
/** A film that we render has a song of the library under it. A film of our own sounds is not kept in git either. */
const FILM = /\.(mp4|m4v|mov|mkv|avi)$/i;
const PRIVATE =
  /(^|\/)(local-crates|DJ-Crates|\.pads(-\d+)?(-new)?)\/|(^|\/)(pack\.json|bpm-cache\.jsonl?|\.playlist\.json|\.download-archive\.txt|\.env[^/]*)$/;
const DOWNLOADER = /yt-dlp|youtube-dl|sync-playlist/i;
const PURE = /^src\/(core|app)\/.*(?<!\.test)\.ts$/;
const HIDDEN_INPUT = /\bnew Date\(|\bDate\.now\(|\bMath\.random\(/;

interface DemoTrack {
  file: string;
  license: string;
  sourceUrl?: string;
}

interface DemoPack {
  loops: { id: string; song: string; songId: string }[];
  effects: { id: string }[];
}

/** Returns one message per violation. */
export function checkGuardrails(root: string): string[] {
  const problems: string[] = [];
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  // Tracked plus new-but-not-ignored, so a problem shows up before it is staged.
  const files = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: root })
    .toString()
    .split('\0')
    .filter((path) => path && existsSync(join(root, path)));

  for (const path of files) {
    if (
      AUDIO.test(path) &&
      ![DEMO_DIR, KIT_DIR, PADS_DIR].some((folder) => path.startsWith(folder))
    )
      problems.push(`${path}: audio outside ${DEMO_DIR}, ${KIT_DIR} and ${PADS_DIR}`);
    if (FILM.test(path)) problems.push(`${path}: a film must not be in git`);
    if (PRIVATE.test(path) && path !== PADS_PACK)
      problems.push(`${path}: private file must not be in git`);
    if (path.startsWith('.github/workflows/') && DOWNLOADER.test(read(path)))
      problems.push(`${path}: the downloader must never run in GitHub Actions`);
    // Ordinary JavaScript, so neither the compiler nor the import rules can catch it.
    if (PURE.test(path) && HIDDEN_INPUT.test(read(path)))
      problems.push(
        `${path}: take the time or a random source as an argument, so a set can replay`,
      );
  }

  const audioIn = (folder: string, limitBytes: number) => {
    const audio = files.filter((path) => path.startsWith(folder) && AUDIO.test(path));
    const bytes = audio.reduce((sum, path) => sum + statSync(join(root, path)).size, 0);
    if (bytes > limitBytes)
      problems.push(
        `${folder}: ${(bytes / 1e6).toFixed(1)} MB is over the ${limitBytes / 1e6} MB limit`,
      );
    return audio;
  };
  const credits = existsSync(join(root, 'CREDITS.md')) ? read('CREDITS.md') : '';

  const kits = audioIn(KIT_DIR, KITS_LIMIT_BYTES);
  const known = Object.values(KIT_FILES).map(({ file }) => KIT_DIR + file);
  for (const path of kits)
    if (!known.includes(path)) problems.push(`${path}: not listed in src/core/kit-files.ts`);
  if (kits.length) {
    for (const { repository, title } of Object.values(LIBRARIES))
      if (!credits.includes(`https://github.com/${repository}`))
        problems.push(`${KIT_DIR}: ${title} is missing from CREDITS.md`);
  }

  const demo = audioIn(DEMO_DIR, DEMO_LIMIT_BYTES);

  if (demo.length) {
    const manifestPath = 'public/demo-manifest.json';
    const tracks: DemoTrack[] = existsSync(join(root, manifestPath))
      ? JSON.parse(read(manifestPath)).tracks
      : [];
    for (const path of demo) {
      const track = tracks.find((entry) => basename(entry.file) === basename(path));
      if (!track) {
        problems.push(`${path}: not listed in ${manifestPath}`);
        continue;
      }
      if (!Object.hasOwn(LICENSES, track.license))
        problems.push(
          `${path}: license "${track.license}" is not one of ${Object.keys(LICENSES).join(', ')}`,
        );
      if (!track.sourceUrl || !credits.includes(track.sourceUrl))
        problems.push(`${path}: its sourceUrl is missing from CREDITS.md`);
    }
  }

  const pads = audioIn(PADS_DIR, PADS_LIMIT_BYTES);
  const hasPack = files.includes(PADS_PACK);
  if (pads.length || hasPack) {
    const { loops, effects }: DemoPack = hasPack
      ? JSON.parse(read(PADS_PACK))
      : { loops: [], effects: [] };
    const listed = new Set([...loops, ...effects].map(({ id }) => `${PADS_DIR}${id}.webm`));
    for (const path of pads)
      if (!listed.has(path)) problems.push(`${path}: not listed in ${PADS_PACK}`);
    for (const path of listed)
      if (!pads.includes(path)) problems.push(`${path}: listed in ${PADS_PACK}, and not there`);
    // No title in the message: in a pack of the library it would be one of the owner's songs.
    const strange = loops.filter(({ song, songId }) => PAD_SONGS[songId] !== song).length;
    if (strange)
      problems.push(`${PADS_PACK}: ${strange} loops of songs that are not in scripts/demo-pads.ts`);
    for (const { id } of effects)
      if (!PAD_EFFECTS.includes(id))
        problems.push(`${PADS_DIR}${id}.webm: not an effect in scripts/demo-pads.ts`);
    // A loop is a piece of a song, so whoever made the song is named for it too.
    for (const song of new Set(loops.map(({ songId }) => PAD_SONGS[songId])))
      if (song && !credits.includes(`"${song}"`))
        problems.push(`${PADS_DIR}: "${song}" is missing from CREDITS.md`);
  }

  const dist = join(root, 'dist');
  if (existsSync(dist)) {
    for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
      const path = join(entry.parentPath, entry.name);
      if (
        entry.isFile() &&
        /\.(js|html|css|json|map)$/.test(entry.name) &&
        DOWNLOADER.test(readFileSync(path, 'utf8'))
      )
        problems.push(`${path}: the downloader is bundled into the public site`);
    }
  }
  return problems;
}

if (import.meta.main) {
  const problems = checkGuardrails(process.cwd());
  if (problems.length) {
    console.error(`Guardrails broken:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log('Guardrails hold.');
}

// Enforces the PRD's non-negotiable guardrails on what git tracks and what the build emits.
// Run with `npm run guard`. Exits 1 and lists every violation.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { LICENSES } from './licenses.ts';

const DEMO_DIR = 'public/demo-tracks/';
/** Git keeps every version of a song for ever. A visitor loads one song at a time, so for them only the first one counts. */
const DEMO_LIMIT_BYTES = 20_000_000;
const AUDIO = /\.(mp3|ogg|oga|opus|m4a|m4b|aac|wav|aiff?|flac|webm|wma)$/i;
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
    if (AUDIO.test(path) && !path.startsWith(DEMO_DIR))
      problems.push(`${path}: audio outside ${DEMO_DIR}`);
    if (PRIVATE.test(path)) problems.push(`${path}: private file must not be in git`);
    if (path.startsWith('.github/workflows/') && DOWNLOADER.test(read(path)))
      problems.push(`${path}: the downloader must never run in GitHub Actions`);
    // Ordinary JavaScript, so neither the compiler nor the import rules can catch it.
    if (PURE.test(path) && HIDDEN_INPUT.test(read(path)))
      problems.push(
        `${path}: take the time or a random source as an argument, so a set can replay`,
      );
  }

  const demo = files.filter((path) => path.startsWith(DEMO_DIR) && AUDIO.test(path));
  const bytes = demo.reduce((sum, path) => sum + statSync(join(root, path)).size, 0);
  if (bytes > DEMO_LIMIT_BYTES)
    problems.push(
      `${DEMO_DIR}: ${(bytes / 1e6).toFixed(1)} MB is over the ${DEMO_LIMIT_BYTES / 1e6} MB limit`,
    );

  if (demo.length) {
    const manifestPath = 'public/demo-manifest.json';
    const tracks: DemoTrack[] = existsSync(join(root, manifestPath))
      ? JSON.parse(read(manifestPath)).tracks
      : [];
    const credits = existsSync(join(root, 'CREDITS.md')) ? read('CREDITS.md') : '';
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

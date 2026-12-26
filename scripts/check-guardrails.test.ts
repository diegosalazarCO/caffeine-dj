import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KIT_FILES } from '../src/core/kit-files.ts';
import { checkGuardrails } from './check-guardrails.ts';
import { LIBRARIES } from './kit-recipes.ts';

let root: string;

function write(path: string, content: string | Uint8Array = 'x') {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

const SOURCE = 'https://example.org/track';
function writeDemo(license: string, credits = SOURCE) {
  write('public/demo-tracks/a.webm');
  write(
    'public/demo-manifest.json',
    JSON.stringify({ tracks: [{ file: 'demo-tracks/a.webm', license, sourceUrl: SOURCE }] }),
  );
  write('CREDITS.md', credits);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'guard-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('checkGuardrails', () => {
  it('passes a clean repo with a licensed, credited demo track', () => {
    writeDemo('CC-BY-4.0');
    expect(checkGuardrails(root)).toEqual([]);
  });

  it.each([
    ['audio outside the demo folder', 'src/song.mp3', 'audio outside'],
    ['a music video', 'public/song.mp4', 'a film must not'],
    ['a recording of the screen', 'docs/Look.MOV', 'a film must not'],
    ['the BPM cache', 'local-bridge/bpm-cache.jsonl', 'private file'],
    ['the address of a playlist', 'House/.playlist.json', 'private file'],
    ['a crate folder', 'DJ-Crates/house/notes.txt', 'private file'],
    ['the list of loops, which names the songs', 'public/pack.json', 'private file'],
    ['a folder of loops', '.pads-new/notes.txt', 'private file'],
    ['the folder of loops of the second version', '.pads-2/notes.txt', 'private file'],
    ['the folder of the third version', '.pads-3/notes.txt', 'private file'],
    ['an unfinished one', '.pads-3-new/notes.txt', 'private file'],
    ['an env file', '.env.local', 'private file'],
  ])('rejects %s', (_name, path, message) => {
    write(path);
    expect(checkGuardrails(root).join()).toContain(message);
  });

  it('rejects ignored audio that was force-added', () => {
    write('.gitignore', '*.mp3');
    write('song.mp3');
    execFileSync('git', ['add', '-f', 'song.mp3'], { cwd: root });
    expect(checkGuardrails(root).join()).toContain('audio outside');
  });

  it.each(['CC-BY-ND-4.0', 'CC-BY-NC-ND-3.0', 'All rights reserved', 'toString'])(
    'rejects %s, which does not let us remix',
    (license) => {
      writeDemo(license);
      expect(checkGuardrails(root).join()).toContain('license');
    },
  );

  it('rejects a demo track without a credit', () => {
    writeDemo('CC-BY-4.0', 'nothing here');
    expect(checkGuardrails(root).join()).toContain('CREDITS.md');
  });

  it('rejects a demo set over 20 MB', () => {
    writeDemo('CC0-1.0');
    write('public/demo-tracks/a.webm', new Uint8Array(20_000_001));
    expect(checkGuardrails(root).join()).toContain('over the 20 MB limit');
  });

  it('passes a kit of the band that is listed and credited, and no other', () => {
    const file = KIT_FILES.rock!.file;
    write(`public/kits/${file}`);
    const problems = checkGuardrails(root);
    expect(problems).toHaveLength(Object.keys(LIBRARIES).length);
    for (const problem of problems) expect(problem).toContain('is missing from CREDITS.md');
    const addresses = Object.values(LIBRARIES).map((one) => `https://github.com/${one.repository}`);
    write('CREDITS.md', addresses.join('\n'));
    expect(checkGuardrails(root)).toEqual([]);
    write('public/kits/polka-12345678.webm');
    expect(checkGuardrails(root).join()).toContain('not listed');
  });

  it('rejects kits over 4 MB', () => {
    write('public/kits/a.webm', new Uint8Array(4_000_001));
    expect(checkGuardrails(root).join()).toContain('over the 4 MB limit');
  });

  it('rejects a clock or dice inside the pure layers, but not in their tests', () => {
    write('src/core/a.ts', 'export const t = () => Date.now();');
    write('src/app/b.ts', 'export const r = Math.random();');
    write('src/core/a.test.ts', 'Math.random();');
    write('src/audio/c.ts', 'Math.random();');
    expect(checkGuardrails(root)).toHaveLength(2);
  });

  it('rejects the downloader in a workflow or in the built site', () => {
    write('.github/workflows/x.yml', 'run: yt-dlp URL');
    write('dist/assets/index.js', 'spawn("yt-dlp")');
    expect(checkGuardrails(root)).toHaveLength(2);
  });
});

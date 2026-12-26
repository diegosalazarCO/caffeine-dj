// Renders a sketch of the Producer as a music video: the cable figure plays the notes of the song, with its sound.
//
//   npm run render-video -- ~/DJ-Packs/producer/sketches/hopkins-whole ~/DJ-Packs/videos/never.mp4 \
//     --title "Never Be Like You" --credit "A remix of Flume and Kai" --figure hand --from 60 --to 90
//
// A sketch holds a voice of the owner's library, so the film may not lie inside the repository. Whether it goes online
// is the owner's choice alone, as a remix, with the song and its artist named: `--credit` writes them into the picture.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { readSketch } from '../../../scripts/sketch-sheet.ts';
import { startFilm } from '../../../shared/ffmpeg.ts';
import { minutes } from '../../../src/core/lib/time.ts';
import { browserOptions } from '../browser.ts';

/** What the page for videos offers. See `src/ui/video/`. */
declare global {
  var video: {
    load(sheet: unknown, words?: { title?: string; credit?: string }): Promise<void>;
    frame(timeS: number): void;
  };
}

const REPOSITORY = resolve(import.meta.dirname, '../../..');
/** With a graphics chip a picture takes a fraction of the time. Without one these wishes change nothing. */
const WITH_CHIP = ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: 'string' },
    /** Whose song and voice it is. */
    credit: { type: 'string' },
    /** One of the figures of `src/ui/leg/figures.ts`. */
    figure: { type: 'string' },
    /** Width and height in pixels. `1080x1920` stands upright, for a phone. */
    size: { type: 'string', default: '1920x1080' },
    fps: { type: 'string', default: '30' },
    /** Seconds of the song, for a part of it. */
    from: { type: 'string', default: '0' },
    to: { type: 'string' },
  },
});
const [folder, out] = positionals.map((path) =>
  resolve(path.replace(/^~(?=\/)/, process.env['HOME']!)),
);
if (!folder || !out)
  throw new Error(
    'Use: npm run render-video -- <folder of the sketch> out.mp4 [--from 60 --to 90]',
  );
if (!relative(REPOSITORY, out).startsWith('..'))
  throw new Error('The film holds music of the library. Write it outside the repository');
const [width, height] = values.size.split('x').map(Number);
const fps = Number(values.fps);
if (!(width! > 0 && height! > 0 && fps > 0)) throw new Error('Use --size 1920x1080 --fps 30');

const { sheet, sound } = readSketch(folder, values.title);
const fromS = Number(values.from);
const toS = Math.min(sheet.lengthS, Number(values.to ?? sheet.lengthS));
const frames = Math.floor((toS - fromS) * fps);
if (!(frames > 0)) throw new Error(`Nothing lies between ${fromS} s and ${toS} s`);

const cacheDir = mkdtempSync(join(tmpdir(), 'video-'));
// First, because without a browser there is nothing to serve and nobody to stop the server.
const browser = await chromium.launch({ ...browserOptions, args: WITH_CHIP });
const server = await createServer({
  root: REPOSITORY,
  cacheDir,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
});
mkdirSync(dirname(out), { recursive: true });
const film = startFilm(out, fps, sound, { from: fromS, to: toS });
try {
  await server.listen();
  const { port } = server.httpServer!.address() as AddressInfo;
  const page = await browser.newPage({ viewport: { width: width!, height: height! } });
  page.on('pageerror', (error) => console.error(error.message));
  const figure = values.figure ? `?figure=${encodeURIComponent(values.figure)}` : '';
  await page.goto(`http://127.0.0.1:${port}/src/ui/video/video.html${figure}`);
  await page.waitForFunction(() => 'video' in globalThis);
  const words = { title: sheet.title, ...(values.credit ? { credit: values.credit } : {}) };
  await page.evaluate(([notes, said]) => globalThis.video.load(notes, said), [
    sheet,
    words,
  ] as const);

  const screen = await page.context().newCDPSession(page);
  const began = performance.now();
  console.log(`${sheet.title}: ${frames} pictures of ${width}x${height}, ${fps} a second`);
  for (let frame = 0; frame < frames; frame++) {
    await page.evaluate((timeS) => globalThis.video.frame(timeS), fromS + frame / fps);
    const { data } = await screen.send('Page.captureScreenshot', {
      format: 'png',
      optimizeForSpeed: true,
    });
    await film.add(Buffer.from(data, 'base64'));
    if ((frame + 1) % (10 * fps) === 0 || frame + 1 === frames) {
      const eachS = (performance.now() - began) / 1000 / (frame + 1);
      const leftS = eachS * (frames - frame - 1);
      console.log(
        `${minutes(fromS + (frame + 1) / fps)}  ${Math.round(1000 * eachS)} ms each, ${minutes(leftS)} left`,
      );
    }
  }
  await film.finish();
  console.log(out);
} finally {
  // If it has failed, its own words matter less than the first failure.
  await film.finish().catch(() => {});
  await browser.close();
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}

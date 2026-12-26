// Renders a sketch of the Producer as a music video: the cable figure plays the notes of the song, with its sound.
//
//   npm run render-video -- ~/DJ-Packs/producer/sketches/<sketch> ~/DJ-Packs/videos/<name>.mp4 \
//     --title "<the song>" --credit "A remix of <its artist>" --layout body --figure hand --from 60 --to 90
//
// A sketch holds a voice of the owner's library, so the film is written outside of any git checkout. Whether it goes
// online is the owner's choice alone, as a remix, with the song and its artist named: `--credit` writes them into the picture.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser } from '@playwright/test';
import { checkoutOf } from '../../../scripts/checkout-of.ts';
import { readSketch } from '../../../scripts/sketch-sheet.ts';
import { startFilm, type Film } from '../../../shared/ffmpeg.ts';
import { minutes } from '../../../src/core/lib/time.ts';
import { browserOptions } from '../browser.ts';
import { startDevServer, type DevServer } from '../dev-server.ts';

/** What the page for videos offers. See `src/ui/video/`. */
declare global {
  var video: {
    load(sheet: unknown, words?: { title?: string; credit?: string }): Promise<void>;
    frame(timeS: number): void;
  };
}

/** With a graphics chip a picture takes half the time. Without one these wishes change nothing. */
const WITH_CHIP = ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: 'string' },
    /** Whose song and voice it is. */
    credit: { type: 'string' },
    /** How the picture is laid out, and which figure plays: the page says which there are. */
    layout: { type: 'string' },
    figure: { type: 'string' },
    /** Width and height in pixels. `1080x1920` stands upright, for a phone. */
    size: { type: 'string', default: '1920x1080' },
    fps: { type: 'string', default: '30' },
    /** Seconds of the song, for a part of it. */
    from: { type: 'string', default: '0' },
    to: { type: 'string' },
  },
});
const [folder, out] = positionals.map((path) => resolve(path.replace(/^~(?=\/)/, homedir())));
if (!folder || !out)
  throw new Error(
    'Use: npm run render-video -- <folder of the sketch> out.mp4 [--from 60 --to 90]',
  );
// The guard and `.gitignore` know a film by this ending.
if (!/\.mp4$/i.test(out)) throw new Error('The film is an MP4: name it so');
const checkout = checkoutOf(out);
if (checkout)
  throw new Error(
    `The film holds music of the library, and ${checkout} is a git checkout. Write it elsewhere`,
  );
const [width, height] = values.size.split('x').map(Number);
const fps = Number(values.fps);
if (!(width! > 0 && height! > 0 && fps > 0)) throw new Error('Use --size 1920x1080 --fps 30');

const { sheet, sound } = readSketch(folder, values.title);
const fromS = Number(values.from);
const toS = Math.min(sheet.lengthS, Number(values.to ?? sheet.lengthS));
const frames = Math.floor((toS - fromS) * fps);
if (!(frames > 0)) throw new Error(`Nothing lies between ${fromS} s and ${toS} s`);
const query = new URLSearchParams();
if (values.layout) query.set('layout', values.layout);
if (values.figure) query.set('figure', values.figure);

// First, because without a browser there is nothing to serve and nobody to stop the server.
const browser = await launch();
let server: DevServer | undefined;
let film: Film | undefined;
try {
  server = await startDevServer();
  mkdirSync(dirname(out), { recursive: true });
  // To the end of the last picture, so that a sound which is too short is refused before the first one.
  film = startFilm(out, fps, sound, { from: fromS, to: fromS + frames / fps });
  const page = await browser.newPage({ viewport: { width: width!, height: height! } });
  page.on('pageerror', (error) => console.error(error.message));
  await page.goto(`${server.at('src/ui/video/video.html')}?${query}`);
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
      const at = minutes(fromS + (frame + 1) / fps);
      console.log(`${at}  ${Math.round(1000 * eachS)} ms each, ${minutes(leftS)} left`);
    }
  }
  await film.finish();
  console.log(out);
} catch (error) {
  // Half a film would play, and look like a whole one.
  film?.drop();
  // If ffmpeg has stopped, what it said is the reason, and not the pipe that broke after it.
  await film?.finish().catch((why: Error) => {
    if (!/given up/.test(why.message)) console.error(why.message);
  });
  throw error;
} finally {
  await browser.close();
  await server?.close();
}

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ ...browserOptions, args: WITH_CHIP });
  } catch (error) {
    if (!/Executable doesn't exist/.test(String(error))) throw error;
    throw new Error(
      'Playwright does not find the browser it was released with. Name one that is on this machine with ' +
        'CHROMIUM_PATH, as tests/e2e/browser.ts says, or install it with: npx playwright install chromium',
    );
  }
}

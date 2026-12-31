// Renders a sketch of the Producer as a music video: the cable figure plays the notes of the song, with its sound.
//
//   npm run render-video -- ~/DJ-Packs/producer/sketches/<sketch> ~/DJ-Packs/videos/<name>.mp4 \
//     --title "<the song>" --credit nerviovivomix --layout body --figure hand --from 60 --to 90
//
// With `--drawing <folder>` the woman of cables plays it in place of a figure (`src/ui/video/woman/`): the folder holds the
// maps of her drawing. No picture of hers depends on the one before, so several browsers share the work (`--hands`).
//
// A sketch holds a voice of the owner's library, so the film is written outside of any git checkout. Whether it goes
// online is the owner's choice alone, as a remix. The picture names the song and, with `--credit`, the owner as its maker.
// The artist of the song is named in the text beside the film. The faces of the words lie beside the films too (`--faces`).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser, type Page } from '@playwright/test';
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
    /** Who made this remix, small below the title. */
    credit: { type: 'string' },
    /** How the picture is laid out, and which figure plays: the page says which there are. */
    layout: { type: 'string' },
    figure: { type: 'string' },
    /** Width and height in pixels. `1080x1920` stands upright, for a phone. */
    size: { type: 'string', default: '1920x1080' },
    fps: { type: 'string', default: '30' },
    /** Each side is painted so many times as large and made smaller by the film, which leaves every line smooth. */
    sharp: { type: 'string', default: '1' },
    drawing: { type: 'string' },
    /** The folder with the faces that `src/ui/video/words.css` names. */
    faces: { type: 'string', default: join(homedir(), 'DJ-Packs/videos/fonts') },
    hands: { type: 'string', default: '1' },
    /** Only these moments of the song, each as a picture beside the film's name: to look at before a film is made. */
    stills: { type: 'string' },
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
const drawing = values.drawing && resolve(values.drawing.replace(/^~(?=\/)/, homedir()));
if (drawing && !existsSync(drawing)) throw new Error(`There is no folder ${drawing}`);
const sharp = Number(values.sharp);
// A figure dances on from one picture to the next, so only one browser can draw it.
const hands = drawing ? Math.max(1, Number(values.hands)) : 1;
const stills = values.stills?.split(',').map(Number);

const server: DevServer = await startDevServer();
const browsers: Browser[] = [];
let film: Film | undefined;
try {
  mkdirSync(dirname(out), { recursive: true });
  // To the end of the last picture, so that a sound which is too short is refused before the first one.
  const excerpt = { from: fromS, to: fromS + frames / fps };
  if (!stills)
    film = startFilm(
      out,
      fps,
      sound,
      excerpt,
      sharp > 1 ? { width: width!, height: height! } : undefined,
    );
  const cameras = await Promise.all(
    Array.from({ length: stills ? 1 : hands }, async () => {
      const browser = await launch();
      browsers.push(browser);
      return cameraOn(browser, server);
    }),
  );
  if (stills) {
    for (const timeS of stills) {
      const file = out.replace(/\.mp4$/i, `-${timeS}.png`);
      writeFileSync(file, await cameras[0]!(timeS));
      console.log(file);
    }
  } else {
    const began = performance.now();
    console.log(`${sheet.title}: ${frames} pictures of ${width}x${height}, ${fps} a second`);
    // Each browser takes every so many-th picture, and the film gets them in their order.
    const next = cameras.map((shoot, hand) => shoot(fromS + hand / fps));
    // A failure is met below, in its turn.
    next.forEach((picture) => picture.catch(() => {}));
    for (let frame = 0; frame < frames; frame++) {
      const hand = frame % cameras.length;
      const picture = await next[hand]!;
      if (frame + cameras.length < frames) {
        next[hand] = cameras[hand]!(fromS + (frame + cameras.length) / fps);
        next[hand].catch(() => {});
      }
      await film!.add(picture);
      if ((frame + 1) % (10 * fps) === 0 || frame + 1 === frames) {
        const eachS = (performance.now() - began) / 1000 / (frame + 1);
        const leftS = eachS * (frames - frame - 1);
        const at = minutes(fromS + (frame + 1) / fps);
        console.log(`${at}  ${Math.round(1000 * eachS)} ms each, ${minutes(leftS)} left`);
      }
    }
    await film!.finish();
    console.log(out);
  }
} catch (error) {
  // Half a film would play, and look like a whole one.
  film?.drop();
  // If ffmpeg has stopped, what it said is the reason, and not the pipe that broke after it.
  await film?.finish().catch((why: Error) => {
    if (!/given up/.test(why.message)) console.error(why.message);
  });
  throw error;
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  await server.close();
}

/** Opens the page with the song, and answers with what takes its picture at a time. */
async function cameraOn(
  browser: Browser,
  { at }: DevServer,
): Promise<(timeS: number) => Promise<Buffer>> {
  const page: Page = await browser.newPage({
    viewport: { width: width!, height: height! },
    deviceScaleFactor: sharp,
  });
  page.on('pageerror', (error) => console.error(error.message));
  if (drawing)
    await page.route('**/woman/maps/**', (route) =>
      route.fulfill({
        path: join(drawing, new URL(route.request().url()).pathname.split('/maps/')[1]!),
      }),
    );
  await page.route('**/film-faces/**', (route) =>
    route.fulfill({
      path: join(values.faces, basename(new URL(route.request().url()).pathname)),
    }),
  );
  await page.goto(
    `${at(drawing ? 'src/ui/video/woman/woman.html' : 'src/ui/video/video.html')}?${query}`,
  );
  await page.waitForFunction(() => 'video' in globalThis);
  const words = { title: sheet.title, ...(values.credit ? { credit: values.credit } : {}) };
  await page.evaluate(([notes, said]) => globalThis.video.load(notes, said), [
    sheet,
    words,
  ] as const);
  const screen = await page.context().newCDPSession(page);
  return async (timeS) => {
    await page.evaluate((now) => globalThis.video.frame(now), timeS);
    const { data } = await screen.send('Page.captureScreenshot', {
      format: 'png',
      optimizeForSpeed: true,
    });
    return Buffer.from(data, 'base64');
  };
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

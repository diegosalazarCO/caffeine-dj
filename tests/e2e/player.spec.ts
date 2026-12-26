// The demo, in a real browser.
import { DOING } from '../../src/app/view.ts';
import { expect, test, type Page } from '@playwright/test';
import {
  address,
  advance,
  button,
  calls,
  drawAnyway,
  fingers,
  LAYOUT_PROBLEMS,
  middleOf,
  songs,
  start,
  until,
  useStage,
} from './stage.ts';

useStage();

const pads = (page: Page) => page.getByRole('group', { name: 'Moods' });
const pad = (page: Page, mood: string) => pads(page).getByRole('button', { name: mood });
const commands = (page: Page) => page.evaluate('stage.commands()') as Promise<string[]>;

test('one tap plays a song, and a minute later it mixes itself into the next', async ({ page }) => {
  await start(page);
  const [playing, next] = [
    songs(page).getByRole('heading').first(),
    songs(page).getByRole('heading').last(),
  ];
  await expect(playing).toHaveText('House of the Rising Sun');
  await expect(next).toHaveText('Toccata and Fugue in D minor');
  expect((await middleOf(playing)).x).toBeLessThan((await middleOf(next)).x);
  await expect(page.locator('header').first()).toContainText('118.0 BPM');

  await until(page, 'PHASE_LOCKING');
  await expect(songs(page).getByRole('status')).toHaveText('Mixing in 4 bars');
  await expect(page.locator('header').first()).toContainText('Beats locked');
  await until(page, 'TRANSITIONING');
  await expect(songs(page).getByRole('status')).toHaveText(
    new RegExp(`^(${Object.values(DOING).join('|')})$`),
  );
  await until(page, 'CRUISING');
  await expect(playing).toHaveText('Toccata and Fugue in D minor');
  await expect(next).toHaveText('When the Saints Go Marching In');
});

test('Mix Next answers at once', async ({ page }) => {
  await start(page);
  await advance(page, 10);
  await button(page, 'Mix Next').tap();
  await expect(songs(page).getByRole('status')).toHaveText(/^Mixing in \d bars?$/);
  await expect(button(page, 'Mix Next')).toBeDisabled();
});

test('the way to mix can be tapped too', async ({ page }) => {
  await start(page);
  await page.getByText('Sweep').tap();
  await expect(page.getByRole('radio', { name: 'Sweep' })).toBeChecked();
  expect(await page.evaluate('stage.view().preset')).toBe('sweep');
});

test('the pad follows a finger, and lets go with it', async ({ page }) => {
  await start(page);
  const pad = page.getByRole('slider');
  const { x, y, width, height } = await middleOf(pad);
  const finger = await fingers(page);

  await finger.press(1, x, y);
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  for (let step = 1; step <= 10; step++) await finger.move(1, x - (width / 20) * step, y);
  await expect(pad).toHaveAttribute('aria-valuetext', 'Underwater 100%');
  // Off the pad, and still held.
  await finger.move(1, x + width / 4, 20);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Thin \d\d%, Echo 100%$/);
  expect(await calls(page)).not.toContain('releasePad');
  const last = await page.evaluate('stage.calls.at(-1)');
  expect(last).toEqual(['movePad', expect.closeTo(0.5, 2), 1]);

  await finger.lift(1);
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  expect((await calls(page)).filter((name) => name === 'releasePad')).toHaveLength(1);

  await finger.press(1, x, y + height / 4);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Swirl/);
  await finger.cancel();
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  expect((await calls(page)).filter((name) => name === 'releasePad')).toHaveLength(2);
});

test('an effect stays with Keep effect, until that is tapped off', async ({ page }) => {
  await start(page);
  const pad = page.getByRole('slider');
  const { x, y, height } = await middleOf(pad);
  await button(page, 'Keep effect').tap();
  await page.touchscreen.tap(x, y - height / 3);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Echo/);
  await advance(page, 5);
  await expect(pad).toHaveAttribute('aria-valuetext', /^Echo/);
  expect(await calls(page)).not.toContain('releasePad');
  await button(page, 'Keep effect').tap();
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');
  expect((await calls(page)).at(-1)).toBe('releasePad');
});

test('Hold to Build works with one thumb while the other is on the pad', async ({ page }) => {
  await start(page);
  const pad = await middleOf(page.getByRole('slider'));
  const build = await middleOf(button(page, 'Hold to Build'));
  const finger = await fingers(page);
  await finger.press(1, pad.x + 100, pad.y);
  await finger.press(2, build.x, build.y);
  await advance(page, 3);
  expect(await commands(page)).toContain('startBuild');
  expect(await commands(page)).not.toContain('endBuild');
  await finger.lift(2);
  await advance(page, 0.1);
  expect(await commands(page)).toContain('endBuild');
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', /^Thin/);
});

test('nothing stays held when a call or another app takes the screen', async ({ page }) => {
  await start(page);
  const build = await middleOf(button(page, 'Hold to Build'));
  const finger = await fingers(page);
  const ends = async () => (await commands(page)).filter((name) => name === 'endBuild').length;
  await finger.press(1, build.x, build.y);
  await advance(page, 1);
  await finger.cancel();
  await advance(page, 4);
  expect(await ends()).toBe(1);

  await page.keyboard.down('b');
  await advance(page, 1);
  await page.evaluate("window.dispatchEvent(new Event('blur'))");
  await advance(page, 4);
  expect(await ends()).toBe(2);
});

test('the keyboard does everything that a thumb does', async ({ page }) => {
  await page.goto(address);
  await expect(button(page, 'Start Set')).toBeEnabled();
  await page.keyboard.press('Space');
  await advance(page, 1);
  await expect(button(page, 'Pause')).toBeFocused();

  // Once, although the focused button would hear it too.
  await page.keyboard.press('Space');
  await expect(button(page, 'Play')).toBeVisible();
  await page.keyboard.press('Space');
  expect((await calls(page)).filter((name) => name === 'pause')).toHaveLength(1);

  await page.keyboard.press('4');
  await expect(page.getByRole('radio', { name: 'Glitch' })).toBeChecked();

  const pad = page.getByRole('slider');
  await pad.focus();
  await page.keyboard.down('ArrowLeft');
  await expect(pad).toHaveAttribute('aria-valuetext', /^Underwater/);
  await page.keyboard.up('ArrowLeft');
  await expect(pad).toHaveAttribute('aria-valuetext', 'No effect');

  await button(page, 'Hold to Build').focus();
  await page.keyboard.down('Enter');
  await advance(page, 1);
  expect(await commands(page)).toContain('startBuild');
  await page.keyboard.up('Enter');

  await button(page, 'Moods').press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(button(page, 'Moods')).toBeFocused();

  await advance(page, 5);
  await page.keyboard.press('n');
  await expect(songs(page).getByRole('status')).toHaveText(/^Mixing in/);
});

test('Space presses the button that has the focus', async ({ page }) => {
  await start(page);
  await button(page, 'Keep effect').press('Space');
  await expect(button(page, 'Keep effect')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('radio', { name: 'Glitch' }).press('Space');
  await expect(page.getByRole('radio', { name: 'Glitch' })).toBeChecked();

  await button(page, 'Hold to Build').focus();
  await page.keyboard.down('Space');
  await advance(page, 1);
  expect(await commands(page)).toContain('startBuild');
  expect(await commands(page)).not.toContain('endBuild');
  await page.keyboard.up('Space');
  await advance(page, 0.1);
  expect(await commands(page)).toContain('endBuild');

  await button(page, 'Moods').press('Space');
  await button(page, /^Greensleeves/).press('Space');
  await expect(songs(page).getByRole('heading').last()).toHaveText('Greensleeves');
  await button(page, 'Close').press('Space');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await calls(page)).not.toContain('pause');
});

test('Space pauses after a click, and once however long it is held', async ({ page }) => {
  await page.goto(address);
  await expect(button(page, 'Start Set')).toBeEnabled();
  await page.keyboard.down('Space');
  await expect(button(page, 'Pause')).toBeFocused();
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await advance(page, 1);
  expect(await calls(page)).not.toContain('pause');

  await page.getByText('Sweep').click();
  await expect(page.getByRole('radio', { name: 'Sweep' })).toBeChecked();
  await button(page, 'Moods').click();
  await button(page, 'Close').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('Space');
  expect(await calls(page)).toContain('pause');
});

test('a tapped song plays next, and every song shows its licence and source', async ({ page }) => {
  await start(page, '?broken=saints');
  await button(page, 'Moods').tap();
  const list = page.getByRole('dialog', { name: 'Moods' });
  for (const name of ['CC BY-NC-SA', 'Source of Greensleeves'])
    await expect(list.getByRole('link', { name }).first()).toHaveAttribute('href', /^https:/);
  await expect(list.getByRole('listitem')).toHaveCount(5);

  await button(page, /^Greensleeves/).tap();
  await expect(songs(page).getByRole('heading').last()).toHaveText('Greensleeves');
  await button(page, /Mountain King/).press('Enter');
  // Or Escape would no longer reach the list.
  await expect(button(page, /Mountain King/)).toBeFocused();
  await expect(button(page, /Mountain King/)).toContainText('Queued');

  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  await expect(songs(page).getByRole('heading').last()).toHaveText(
    'In the Hall of the Mountain King',
  );
  await expect(button(page, /Mountain King/)).toContainText('Next');
});

test('a song that will not play says so in the list, and the set goes on', async ({ page }) => {
  await start(page, '?broken=toccata');
  await expect(songs(page).getByRole('heading').last()).toHaveText(
    'When the Saints Go Marching In',
  );
  await button(page, 'Moods').tap();
  const row = button(page, /^Toccata/);
  await expect(row).toContainText('This file will not play');

  // A tap is another try, so the old problem makes room for the new promise.
  await button(page, /^Greensleeves/).tap();
  await row.tap();
  await expect(row).toContainText('Queued Elena Marsh');
  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  await advance(page, 1);
  await expect(row).toContainText('This file will not play');
  await expect(row).toBeEnabled();
});

test('an interruption asks for one tap, and the music goes on', async ({ page }) => {
  await start(page);
  await page.evaluate('stage.interrupt()');
  await expect(button(page, 'Play')).toBeAttached();
  const resume = button(page, 'Tap to resume');
  expect((await resume.boundingBox())!.width).toBe(390);
  await resume.tap();
  await expect(resume).toBeHidden();
  expect((await calls(page)).filter((name) => name === 'resume')).toHaveLength(2);
});

test('without a connection it offers another try', async ({ page }) => {
  await page.goto(`${address}?offline`);
  await expect(page.getByRole('status')).toContainText('The songs did not arrive');
  await page.evaluate('stage.goOnline()');
  // Anywhere on the screen.
  await expect(button(page, 'Try again')).toBeEnabled();
  await page.touchscreen.tap(200, 200);
  await expect(button(page, 'Start Set')).toBeEnabled();
});

test('a slow song says that it is loading, and the pressed button is not forgotten', async ({
  page,
}) => {
  await start(page, '?held=toccata');
  await expect(songs(page)).toContainText('Next, loading');
  await button(page, 'Mix Next').tap();
  await expect(songs(page).getByRole('status')).toHaveText('Loading next…');
  await page.evaluate("stage.deliver('toccata')");
  await advance(page, 0.5);
  await expect(songs(page).getByRole('status')).toHaveText(/^Mixing in/);
});

test.describe('the leg behind the page', () => {
  /** What the page looks like with nothing but the leg on it, which has faded in. */
  const LEG_ONLY =
    'main > :not(.figure) { visibility: hidden !important } .figure { opacity: 1 !important }';
  const legOnly = async (page: Page) =>
    (await page.screenshot({ style: LEG_ONLY })).toString('base64');
  interface Ink {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Of the page. */
    readonly share: number;
  }
  /** Where on the page there is ink, in pixels. */
  const inkIn = (page: Page, picture: string) =>
    page.evaluate(`(async () => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,${picture}')).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      let [left, right, top, bottom, count] = [Infinity, 0, Infinity, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        // The page is dark, and the cables are orange, which is mostly red: the page and the cable of palette.css.
        if (data[i] < 120) continue;
        const [x, y] = [(i / 4) % image.width, Math.floor(i / 4 / image.width)];
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
        count++;
      }
      const size = image.width / innerWidth;
      return {
        x: left / size, y: top / size, width: (right - left) / size, height: (bottom - top) / size,
        share: count / (image.width * image.height),
      };
    })()`) as Promise<Ink>;
  const ink = async (page: Page) => inkIn(page, await legOnly(page));
  test.beforeEach(async ({ page }) => {
    test.slow();
    await drawAnyway(page);
    await page.addInitScript(`window.drawn = 0;
      const next = window.requestAnimationFrame;
      window.requestAnimationFrame = (draw) => { window.drawn++; return next(draw); }`);
  });
  /** Without a graphics chip two pictures may take longer than the usual five seconds, if the computer is busy. */
  const patient = expect.configure({ timeout: 15_000 });
  /** Whether it looks different after a while. When it does not, nobody may ask for a frame either. */
  const moves = async (page: Page) => {
    const look = async () => [await legOnly(page), await page.evaluate('drawn')] as const;
    const [before, drawnBefore] = await look();
    expect((await inkIn(page, before)).share).toBeGreaterThan(0.01);
    await page.waitForTimeout(250);
    const [after, drawnAfter] = await look();
    return after !== before || drawnAfter !== drawnBefore;
  };

  test('moves while music plays, and stands still while it does not', async ({ page }) => {
    await start(page);
    expect(await moves(page)).toBe(true);
    await button(page, 'Pause').tap();
    await patient.poll(() => moves(page)).toBe(false);
    await button(page, 'Play').tap();
    expect(await moves(page)).toBe(true);
    await page.evaluate('stage.interrupt()');
    await patient.poll(() => moves(page)).toBe(false);
  });

  test('costs nothing while nobody sees the page', async ({ page }) => {
    await start(page);
    const show = (hidden: boolean) =>
      page.evaluate(`Object.defineProperty(document, 'hidden', { value: ${hidden}, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'))`);
    await show(true);
    expect(await moves(page)).toBe(false);
    await show(false);
    expect(await moves(page)).toBe(true);
  });

  test('stands still for those who asked for less movement', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    expect(await moves(page)).toBe(false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await patient.poll(() => moves(page)).toBe(true);
    // Whoever allows movement during a pause sees none until the music goes on.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await button(page, 'Pause').tap();
    await patient.poll(() => moves(page)).toBe(false);
    const still = await legOnly(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await moves(page)).toBe(false);
    expect(await legOnly(page)).toBe(still);
  });

  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [568, 320],
    [1440, 900],
    [2560, 1300],
  ] as const)
    test(`is as high as the page above the buttons, at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await start(page);
      const buttons = (await page.locator('.controls').first().boundingBox())!;
      const leg = await ink(page);
      expect(leg.height).toBeGreaterThan(0.85 * buttons.y);
      expect(leg.y).toBeGreaterThan(0);
      expect(leg.y + leg.height).toBeLessThan(buttons.y);
      expect(leg.x).toBeGreaterThan(0);
      expect(leg.x + leg.width).toBeLessThan(width);
    });

  test('opens its cables when a kick is heard', async ({ browser }) => {
    /** The leg at one and the same moment, a tenth of a second after the bass drum or without it. */
    const legAfter = async (bass: number) => {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await drawAnyway(page);
      await page.clock.install({ time: 0 });
      await page.goto(address);
      // From here on time passes only when the test says so.
      await page.clock.pauseAt(10_000);
      await button(page, 'Start Set').click();
      await advance(page, 1);
      await page.evaluate('stage.sound.A = new Float32Array(32).fill(1e-5)');
      await page.clock.runFor(500);
      await page.evaluate(`stage.sound.A[1] = ${bass}`);
      await page.clock.runFor(100);
      const picture = await legOnly(page);
      await page.close();
      return picture;
    };
    const [calm, again, kicked] = await Promise.all([1e-5, 1e-5, 0.1].map(legAfter));
    expect(again).toBe(calm);
    expect(kicked).not.toBe(calm);
  });

  test('is there again after the phone took its drawing away during a pause', async ({ page }) => {
    // Phones translate the shaders aside, and only a chip does. A drawing that comes back has to be asked for that
    // again, and answers nothing until then.
    await page.addInitScript(`const chip = WebGL2RenderingContext.prototype;
      const { getExtension, getProgramParameter } = chip;
      let isOn = false, looks = 0;
      addEventListener('webglcontextlost', () => { isOn = false; looks = 0; }, true);
      chip.getExtension = function (name) {
        if (name !== 'KHR_parallel_shader_compile') return getExtension.call(this, name);
        isOn = true;
        return { COMPLETION_STATUS_KHR: 0x91b1 };
      };
      chip.getProgramParameter = function (program, what) {
        if (what !== 0x91b1) return getProgramParameter.call(this, program, what);
        return isOn ? ++looks > 3 : null;
      };`);
    await start(page);
    await button(page, 'Pause').tap();
    await patient.poll(() => moves(page)).toBe(false);
    const before = await legOnly(page);
    await page.evaluate(`window.graphics = document.querySelector('.figure canvas')
      .getContext('webgl2').getExtension('WEBGL_lose_context');
      graphics.loseContext();`);
    await expect.poll(async () => (await legOnly(page)) === before).toBe(false);
    await page.evaluate('graphics.restoreContext()');
    await expect.poll(async () => (await legOnly(page)) === before).toBe(true);
    // And then nobody asks for a frame any more.
    expect(await moves(page)).toBe(false);
  });

  for (const name of ['Crossed legs', 'Hand'])
    test(`can be another figure, which moves as well and fits the page (${name})`, async ({
      page,
    }) => {
      await start(page);
      const oneLeg = await ink(page);
      await button(page, 'Moods').tap();
      const choice = page.getByRole('group', { name: 'Figure' });
      await expect(choice.getByRole('radio', { name: 'Auto' })).toBeChecked();
      await choice.getByText(name).tap();
      await expect(choice.getByRole('radio', { name })).toBeChecked();
      await button(page, 'Close').tap();
      // The one leg goes first. The other figure is as wide as the phone when it moves, and so not as high.
      await patient
        .poll(async () => (await ink(page)).width)
        .toBeGreaterThan(0.75 * page.viewportSize()!.width);
      expect(await moves(page)).toBe(true);
      const other = await ink(page);
      expect(other.y).toBeGreaterThan(oneLeg.y + 40);
      const buttons = (await page.locator('.controls').first().boundingBox())!;
      expect(other.x).toBeGreaterThan(0);
      expect(other.x + other.width).toBeLessThan(page.viewportSize()!.width);
      expect(other.y + other.height).toBeLessThan(buttons.y);
    });

  test('is changed by the DJ while a song plays, until a listener chooses one', async ({
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await page.goto(address);
    // From here on time passes only when the test says so.
    await page.clock.pauseAt(10_000);
    await button(page, 'Start Set').click();
    await advance(page, 1);
    /** The figure has been there for long, and the song is in the last bar before its next group of eight. */
    const lastBar = async () => {
      await page.clock.fastForward(81_000);
      await page.evaluate(`(async () => {
        const bar = () => stage.view().live.beat / 4;
        while (bar() % 8 > 7) await stage.advance(0.2);
        while (bar() % 8 < 7.1) await stage.advance(0.2);
      })()`);
      await page.clock.fastForward(100);
      expect(await page.evaluate('stage.view().phase')).toBe('CRUISING');
    };
    /** The figure goes until the bar is over, the next one is made, and comes. */
    const barIsOver = async () => {
      for (const ms of [2500, 1000]) await page.clock.fastForward(ms);
    };
    const nextGroup = async () => {
      await lastBar();
      await barIsOver();
    };
    /** The words of the pad stand lower in front of the crossed legs. */
    const words = page.locator('.corner');
    await expect(words).not.toHaveClass(/low/);
    // The beat it was to come on is not heard now, so it stays.
    await lastBar();
    await button(page, 'Pause').click();
    await barIsOver();
    await expect(words).not.toHaveClass(/low/);
    await button(page, 'Play').click();
    await nextGroup();
    await expect(words).toHaveClass(/low/);
    expect((await ink(page)).width).toBeGreaterThan(0.75 * page.viewportSize()!.width);

    await button(page, 'Moods').click();
    const choice = page.getByRole('group', { name: 'Figure' });
    await expect(choice.getByRole('radio', { name: 'Auto' })).toBeChecked();
    await choice.getByText('Crossed legs').click();
    await nextGroup();
    await expect(words).toHaveClass(/low/);
  });

  test('leaves the words of the pad a place: beside the one leg and the hand, and below the crossed legs', async ({
    page,
  }) => {
    /** How far the last line of the words is above the lower edge of the pad. */
    const gap = async (figure: string) => {
      await start(page, `?figure=${figure}`);
      const words = page.getByText('Let go, and it is back to normal.');
      const [line, pad] = [words, page.getByRole('slider')].map((one) => one.boundingBox());
      const [{ y, height }, edge] = [(await line)!, (await pad)!];
      return edge.y + edge.height - (y + height);
    };
    for (const figure of ['one', 'hand']) expect(await gap(figure)).toBeGreaterThan(60);
    const below = await gap('crossed');
    expect(below).toBeGreaterThanOrEqual(0);
    expect(below).toBeLessThan(24);
  });

  test('is left out where the browser cannot draw it', async ({ page }) => {
    await page.addInitScript('HTMLCanvasElement.prototype.getContext = () => null');
    await start(page);
    await expect(page.locator('.figure canvas')).toBeHidden();
    await button(page, 'Moods').tap();
    await expect(page.getByRole('link', { name: 'All credits' })).toBeVisible();
    // Nobody can choose what does not show.
    await expect(page.getByRole('group', { name: 'Figure' })).toHaveCount(0);
    await button(page, 'Close').tap();
    await advance(page, 10);
    await expect(button(page, 'Mix Next')).toBeEnabled();
  });

  test('is in nobody’s way', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await start(page);
    // It is behind whatever is on the page, and takes no click where there is nothing.
    const inFront = await page.evaluate(`(() => {
      const figure = document.querySelector('.figure');
      for (const node of figure.querySelectorAll('*')) node.style.pointerEvents = 'all';
      figure.style.pointerEvents = 'all';
      const over = (selector) => [...document.querySelectorAll(selector)].map((node) => {
        const { left, top, width, height } = node.getBoundingClientRect();
        const found = document.elementFromPoint(left + width / 2, top + height / 2);
        return figure.contains(found) ? node.textContent.trim() : null;
      }).filter((name) => name !== null);
      const covered = over('h2, header p, .moods button, .controls button, [role=slider], .corner p');
      // The page's own background is behind it, or nobody would see it.
      const { left, top, width } = figure.getBoundingClientRect();
      const below = document.elementsFromPoint(left + width / 2, top + 2);
      const seen = below.indexOf(figure) < below.indexOf(document.querySelector('main'));
      for (const node of [figure, ...figure.querySelectorAll('*')]) node.style.pointerEvents = '';
      return { covered, seen };
    })()`);
    expect(inFront).toEqual({ covered: [], seen: true });
    const touched = await page.evaluate(`(() => {
      for (let x = 0.025; x < 1; x += 0.05)
        for (let y = 0.025; y < 1; y += 0.05)
          if (document.elementFromPoint(x * innerWidth, y * innerHeight).closest('.figure canvas')) return true;
      return false;
    })()`);
    expect(touched).toBe(false);
  });

  for (const [width, height, figure] of [
    [390, 844, 'one'],
    [1440, 900, 'one'],
    [390, 844, 'crossed'],
    [1440, 900, 'crossed'],
    [390, 844, 'hand'],
    [1440, 900, 'hand'],
  ] as const)
    test(`lets every word in front of it be read, at ${width}x${height} (${figure})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await start(page, `?figure=${figure}`);
      const { x, y, width: across, height: down } = await ink(page);
      const leg = JSON.stringify({ left: x, right: x + across, bottom: y + down });
      // Words have a fade or a ground of their own, and the wires and plugs a rim.
      const { bare, seen } = (await page.evaluate(`(() => {
        const leg = ${leg};
        const main = document.querySelector('main');
        const words = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
        const bare = [];
        let seen = 0;
        while (words.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(words.currentNode);
          const box = range.getBoundingClientRect();
          if (!words.currentNode.data.trim() || box.width < 2) continue;
          // The leg moves, so whatever is near it counts.
          if (box.right < leg.left - 20 || box.left > leg.right + 20 || box.top > leg.bottom) continue;
          seen++;
          let node = words.currentNode.parentElement;
          const safe = ({ filter, backgroundColor }) =>
            filter.includes('drop-shadow') || !/^rgba\\(.*, 0\\)$/.test(backgroundColor);
          while (node !== main && !safe(getComputedStyle(node))) node = node.parentElement;
          if (node === main) bare.push(words.currentNode.data.trim());
        }
        return { bare, seen };
      })()`)) as { bare: string[]; seen: number };
      expect(bare).toEqual([]);
      expect(seen).toBeGreaterThan(3);
      expect(await page.locator('.wires .space').count()).toBeGreaterThanOrEqual(2);
      await expect(page.locator('.wires > svg')).toHaveCSS('filter', /drop-shadow/);
    });

  test('fades in while the start page fades out', async ({ page }) => {
    await page.goto(address);
    await button(page, 'Start Set').tap();
    const figure = page.locator('.figure');
    await expect(figure).toHaveCSS('opacity', '0');
    await expect(figure).toHaveCSS('opacity', '1');
  });
});

test('nothing moves by itself for those who asked for less movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const moving = () => page.evaluate('document.getAnimations().length');
  expect(await moving()).toBe(0);
  await button(page, 'Moods').tap();
  expect(await moving()).toBe(0);
  await button(page, 'Close').tap();
  await until(page, 'TRANSITIONING');
  await until(page, 'CRUISING');
  expect(await moving()).toBe(0);
});

test('the demo has its moods and nothing for an occasion', async ({ page }) => {
  await page.goto(address);
  await expect(pads(page).getByRole('button')).toHaveCount(9);
});

test('a visitor picks a mood first, and the set begins with it', async ({ page }) => {
  await page.goto(address);
  await expect(page.getByText(/^First up/)).toHaveText(/House of the Rising Sun/);
  await expect(pads(page).getByRole('button')).toHaveCount(9);
  await expect(pads(page).getByRole('button', { disabled: true })).toHaveCount(0);
  await pad(page, 'Heavy').tap();
  await expect(page.getByText(/^First up/)).toHaveText(/Toccata and Fugue/);
  await expect(button(page, 'Start Set')).toContainText('2 songs');
  await button(page, 'Start Set').tap();
  await advance(page, 1);
  await expect(songs(page).getByRole('heading').first()).toHaveText(/^Toccata/);
  await expect(songs(page).getByRole('heading').last()).toHaveText(/Mountain King$/);
});

test('a mood that is tapped in the middle of a song is heard within seconds', async ({ page }) => {
  await start(page);
  await advance(page, 10);
  await button(page, 'Moods').tap();
  await pad(page, 'Hacker').tap();
  await advance(page, 0.4);
  await expect(songs(page).getByRole('status')).toHaveText(/^Mixing in \d bars?$/);
  await expect(songs(page).getByRole('heading').last()).toHaveText(/^Toccata/);
  // The songs that fit are on top, and the others can still be had.
  const rows = page.getByRole('dialog').getByRole('listitem');
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText('Toccata');
  await expect(rows.nth(1)).toContainText('Mountain King');
  await button(page, 'Close').tap();
  await expect(button(page, 'Moods, Hacker')).toBeVisible();
  await advance(page, 25);
  await expect(songs(page).getByRole('heading').first()).toHaveText(/^Toccata/);
});

test('with room for them, the moods stay beside the pad', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await start(page);
  await expect(pads(page).getByRole('button')).toHaveCount(9);
  await pad(page, 'Party').click();
  await advance(page, 0.4);
  await expect(songs(page).getByRole('heading').last()).toHaveText(/^When the Saints/);
  await button(page, /^Songs$/).click();
  await expect(page.getByRole('dialog', { name: 'Songs' })).toBeVisible();
  await expect(pads(page)).toHaveCount(1);
});

for (const [width, height] of [
  [390, 844],
  [390, 664],
  [320, 568],
  [667, 375],
  [844, 390],
  [820, 1180],
  [1440, 900],
] as const)
  for (const library of ['famous', 'long'])
    test(`the start page has its place at ${width}x${height} with ${library} titles`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(`${address}?library=${library}`);
      await expect(button(page, 'Start Set')).toBeInViewport({ ratio: 1 });
      await expect(button(page, 'Start Set')).toBeEnabled();
      await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      const before = await middleOf(pad(page, 'Chill'));
      await pad(page, 'Heavy').tap();
      await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      expect(await middleOf(pad(page, 'Chill'))).toEqual(before);
    });

/** A figure that is there and does not move. A browser for tests would need long to draw it again and again. */
async function standStill(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drawAnyway(page);
}

for (const [width, height, figure] of [
  [375, 553, 'one'],
  [667, 375, 'one'],
  [640, 360, 'one'],
  [667, 331, 'one'],
  [568, 320, 'one'],
  [375, 553, 'crossed'],
  [667, 375, 'crossed'],
  [568, 320, 'crossed'],
  [375, 553, 'hand'],
  [667, 375, 'hand'],
  [568, 320, 'hand'],
] as const)
  test(`the words of the pad lie on nothing in the low room at ${width}x${height} (${figure})`, async ({
    page,
  }) => {
    if (figure !== 'one') await standStill(page);
    await page.setViewportSize({ width, height });
    await start(page, `?figure=${figure}`);
    await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
    // In the lowest two there is no room beside the cable.
    if (height < 340) return;
    const { y } = await middleOf(page.getByRole('slider'));
    expect((await page.getByText('Press and drag').boundingBox())!.y).toBeGreaterThan(y);
  });

for (const [width, height] of [
  [390, 844],
  [375, 667],
  [320, 568],
  [844, 390],
  [820, 1180],
  [1440, 900],
] as const)
  for (const [library, figure] of [
    ['famous', 'one'],
    ['long', 'one'],
    ['long', 'crossed'],
    ['long', 'hand'],
  ] as const)
    test(`everything has its place at ${width}x${height} with ${library} titles (${figure})`, async ({
      page,
    }) => {
      if (figure !== 'one') await standStill(page);
      await page.setViewportSize({ width, height });
      await start(page, `?library=${library}&figure=${figure}`);
      const pad = page.getByRole('slider');
      await expect.poll(() => page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      const before = await pad.boundingBox();
      expect(before!.height).toBeGreaterThan(130);
      await until(page, 'PHASE_LOCKING');
      expect(await page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      await until(page, 'TRANSITIONING');
      await advance(page, 1);
      expect(await page.evaluate(LAYOUT_PROBLEMS)).toEqual([]);
      // Nothing jumps when the songs change places.
      await until(page, 'CRUISING');
      expect(await pad.boundingBox()).toEqual(before);
    });

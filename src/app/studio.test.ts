import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioStatus, SyncStatus } from '../core/bridge-api.ts';
import { SourceUnreachable } from '../core/ports.ts';
import { StudioWatch, type StudioView } from './studio.ts';

const quiet: StudioStatus = {
  mode: 'studio',
  usedBytes: 1000,
  limitBytes: 20e9,
  sync: null,
  measuring: null,
  maySync: true,
};
const syncing = (done: number, more: Partial<SyncStatus> = {}): StudioStatus => ({
  ...quiet,
  sync: { crate: 'Party', state: 'running', done, total: 9, message: `Song ${done}`, ...more },
});
const measuring = (done: number): StudioStatus => ({ ...quiet, measuring: { done, total: 300 } });

const asleep = () => Promise.reject(new SourceUnreachable('asleep'));

let mac: StudioStatus;
let clockS: number;
let watch: StudioWatch;
let views: StudioView[];
/** How long a listing of the crates takes. */
let listingS: number;
/** When the Mac was asked, and when the crates were listed. */
let askedAtS: number[];
let newsAtS: number[];
const status = vi.fn<() => Promise<StudioStatus>>();
const startSync = vi.fn(async () => {});

/** Lets the clock run, as the page does. */
async function run(seconds: number) {
  for (const untilS = clockS + seconds; clockS < untilS - 1e-6;) {
    watch.tick();
    for (let turn = 0; turn < 10; turn++) await null;
    clockS = Math.round((clockS + 0.1) * 10) / 10;
  }
}

/** Opens the page. The Mac has just said how it is doing. */
function open() {
  const list = async () => {
    newsAtS.push(clockS - 100);
    // Nothing else happens on the page while it takes over the songs.
    clockS += listingS;
  };
  watch = new StudioWatch({ status, startSync }, mac, list, () => clockS);
  watch.subscribe((view) => views.push(view));
}

beforeEach(() => {
  mac = quiet;
  // Any clock that never stops will do, so it need not begin at zero.
  clockS = 100;
  views = [];
  askedAtS = [];
  newsAtS = [];
  listingS = 0;
  startSync.mockReset();
  status.mockReset().mockImplementation(async () => {
    askedAtS.push(clockS - 100);
    return mac;
  });
  open();
});

describe('asking the Mac how it is doing', () => {
  it('begins at once, and goes on every 15 seconds while nothing happens', async () => {
    await run(31);
    expect(askedAtS).toEqual([0, 15, 30].map((s) => expect.closeTo(s)));
    // The page has known this from the start.
    expect(views).toEqual([{ status: quiet, offline: false, refusal: null }]);
  });

  it.each([
    ['downloads', syncing(1)],
    ['looks for the beat', measuring(1)],
  ])('is every 2 seconds while it %s', async (_, busy) => {
    mac = busy;
    await run(7);
    expect(askedAtS).toHaveLength(4);
    mac = quiet;
    await run(60);
    expect(askedAtS.length).toBeLessThanOrEqual(4 + 5);
  });

  it('is done with ever longer pauses while there is no answer', async () => {
    const failedAtS: number[] = [];
    status.mockImplementation(() => {
      failedAtS.push(clockS - 100);
      return asleep();
    });
    await run(60);
    expect(failedAtS).toEqual([0, 2, 6, 14, 29, 44, 59].map((s) => expect.closeTo(s)));
    expect(views.slice(1)).toEqual([{ status: quiet, offline: true, refusal: null }]);
  });

  it('is soon again after every first failure', async () => {
    for (const pause of [1, 2]) {
      status.mockImplementationOnce(asleep);
      await run(3);
      expect(askedAtS).toHaveLength(pause);
      await run(14);
    }
  });

  it('never happens twice at the same time', async () => {
    let answer = (_: StudioStatus) => {};
    status.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await run(40);
    expect(status).toHaveBeenCalledTimes(1);
    answer(quiet);
    await run(14);
    expect(status).toHaveBeenCalledTimes(1);
    await run(2);
    expect(status).toHaveBeenCalledTimes(2);
  });
});

describe('news', () => {
  it('is not the same answer again, and not a Mac that has nothing to do', async () => {
    mac = measuring(3);
    open();
    await run(5);
    expect(newsAtS).toEqual([]);
    mac = quiet;
    await run(100);
    expect(newsAtS).toHaveLength(1);
  });

  it.each([
    ['a song was added', syncing(1), syncing(2)],
    ['a song was analysed', measuring(1), measuring(2)],
    ['a download has ended', syncing(9), syncing(9, { state: 'finished' })],
    ['a new playlist has a name', syncing(0, { crate: null }), syncing(0)],
    ['the Terminal has downloaded something', quiet, { ...quiet, usedBytes: 2000 }],
  ])('is that %s', async (_, before, after) => {
    mac = before;
    open();
    await run(3);
    expect(newsAtS).toEqual([]);
    mac = after;
    await run(16);
    expect(newsAtS).toHaveLength(1);
  });

  it('is not every piece of a song on its way', async () => {
    mac = syncing(1);
    open();
    await run(3);
    mac = { ...syncing(1), usedBytes: 5000 };
    await run(10);
    expect(newsAtS).toEqual([]);
  });

  it('comes every 5 seconds at the most, and once more when the work has ended', async () => {
    for (let done = 0; done < 20; done++) {
      mac = measuring(done);
      await run(1);
    }
    mac = quiet;
    await run(30);
    const pauses = newsAtS.slice(1).map((atS, i) => atS - newsAtS[i]!);
    expect(Math.min(...pauses.slice(0, -1))).toBeGreaterThanOrEqual(5 - 1e-6);
    expect(newsAtS).toHaveLength(5);
    // The Mac was done after 20 seconds.
    expect(newsAtS.at(-1)).toBeGreaterThan(20);
  });

  it('of a big library takes 2 % of the time at the most, but the end of the work does not wait', async () => {
    listingS = 0.4;
    for (let done = 0; done < 100; done++) {
      mac = measuring(done);
      await run(1);
    }
    const [first, ...others] = newsAtS;
    expect(first).toBeLessThan(5);
    // 20 seconds after each one has ended.
    expect(others.length).toBeGreaterThanOrEqual(4);
    for (const [i, atS] of others.entries())
      expect(atS - newsAtS[i]!).toBeGreaterThanOrEqual(50 * 0.4 + 0.4 - 1e-6);
    await run(20 - ((clockS - 100 - newsAtS.at(-1)!) % 20) + 3);
    const [endedS, count] = [clockS - 100, newsAtS.length];
    mac = quiet;
    await run(3);
    expect(newsAtS).toHaveLength(count + 1);
    expect(newsAtS.at(-1)! - endedS).toBeLessThan(3);
  });

  it('waits for the listing before', async () => {
    let finish = () => {};
    const list = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    watch = new StudioWatch({ status, startSync }, quiet, list, () => clockS);
    for (let done = 0; done < 20; done++) {
      mac = measuring(done);
      await run(1);
    }
    mac = quiet;
    await run(3);
    expect(list).toHaveBeenCalledTimes(1);
    finish();
    await run(0.2);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('is that the Mac is gone, once, and that it is back', async () => {
    await run(1);
    status.mockImplementationOnce(asleep).mockImplementationOnce(asleep);
    await run(17);
    expect(views.at(-1)).toMatchObject({ offline: true, status: quiet });
    expect(newsAtS).toHaveLength(1);
    await run(5);
    expect(views.at(-1)).toMatchObject({ offline: false });
    expect(newsAtS).toHaveLength(2);
  });
});

describe('a download', () => {
  const request = { url: 'https://www.youtube.com/playlist?list=x' };

  it('shows as soon as it has begun', async () => {
    await run(5);
    startSync.mockImplementationOnce(async () => void (mac = syncing(0)));
    expect(await watch.download(request)).toBe(true);
    expect(startSync).toHaveBeenCalledWith(request);
    await run(0.1);
    expect(views.at(-1)?.status?.sync?.state).toBe('running');
  });

  it('is asked about once more when an older answer was on its way', async () => {
    let answer = (_: StudioStatus) => {};
    status.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await run(1);
    await watch.download(request);
    mac = syncing(0);
    await run(1);
    expect(status).toHaveBeenCalledTimes(1);
    answer(quiet);
    await run(0.3);
    expect(status).toHaveBeenCalledTimes(2);
    expect(views.at(-1)?.status).toEqual(mac);
  });

  it('can be refused, until the next attempt', async () => {
    startSync.mockRejectedValueOnce(new Error('Another sync is running.'));
    expect(await watch.download(request)).toBe(false);
    expect(views.at(-1)?.refusal).toBe('Another sync is running.');
    const second = watch.download(request);
    expect(views.at(-1)?.refusal).toBeNull();
    expect(await second).toBe(true);
  });

  it('says what to do when nobody answers', async () => {
    startSync.mockImplementationOnce(asleep);
    expect(await watch.download(request)).toBe(false);
    expect(views.at(-1)?.refusal).toMatch(/^The studio does not answer/);
  });
});

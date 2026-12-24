// A Booth with both DJs, for tests: songs and loops without sound, on one clock that a test moves.
import type { DeckId } from '../core/deck.ts';
import { FakeMixer } from '../core/fake-mixer.ts';
import { steadyTrack } from '../core/fake-tracks.ts';
import { FakeLoopSource } from '../core/jam/fake-loop-source.ts';
import { fakePack } from '../core/jam/fake-pack.ts';
import { FakePlayer } from '../core/jam/fake-player.ts';
import type { Pack, Sound } from '../core/jam/loops.ts';
import type { Night, NightBook } from '../core/jam/ports.ts';
import { seededRandom } from '../core/lib/random.ts';
import { SourceUnreachable, type Crate, type Track, type TrackFile } from '../core/ports.ts';
import type { TrackAnalysis } from '../core/track.ts';
import type { Wish } from '../core/wish.ts';
import { Booth, HeldSource } from './booth.ts';
import { Session, type SessionOptions, type SessionPorts } from './session.ts';
import type { SessionView } from './view.ts';

const FADE_S = 2;
/** A loop of 8 bars, on a phone. */
const DECODE_S = 0.05;
/** How closely a test listens. */
const LOOK_S = 0.05;

const NO_NIGHTS: NightBook = { past: () => [], keep: () => {} };

/** Lets promises that wait for nothing but each other finish. */
export const settle = async () => {
  for (let turn = 0; turn < 60; turn++) await null;
};

/** What waits for the clock. */
class Alarms {
  private readonly nowS: () => number;
  private waiting: { readonly atS: number; readonly ring: () => void }[] = [];

  constructor(nowS: () => number) {
    this.nowS = nowS;
  }

  after(seconds: number): Promise<void> {
    const atS = this.nowS() + seconds;
    return new Promise((ring) => this.waiting.push({ atS, ring }));
  }

  ring() {
    const isDue = ({ atS }: { readonly atS: number }) => atS <= this.nowS() + 1e-6;
    const due = this.waiting.filter(isDue);
    this.waiting = this.waiting.filter((each) => !isDue(each));
    for (const { ring } of due) ring();
  }
}

/** Takes as long to fade a song out as the real one. */
export class FadingMixer extends FakeMixer {
  readonly alarms = new Alarms(() => this.timeS);
  /** The clock of a page stands still until the first tap. */
  isPaused = true;
  /** How often sound was asked for inside a tap. */
  resumes = 0;

  override async resume() {
    this.isPaused = false;
    this.resumes++;
  }
  override async pause() {
    this.isPaused = true;
  }
  override async fadeOut(deck: DeckId) {
    if (this.heard().some((each) => each.deck === deck)) await this.alarms.after(FADE_S);
    await super.fadeOut(deck);
  }
}

class DecodingPlayer extends FakePlayer {
  private readonly alarms: Alarms;

  constructor(mixer: FadingMixer) {
    super(mixer);
    this.alarms = mixer.alarms;
  }

  override async load(sound: Sound, file: ArrayBuffer) {
    await super.load(sound, file);
    await this.alarms.after(DECODE_S);
  }
}

export interface FakeStudioOptions {
  /** Null: a library without loops. */
  readonly pack?: Pack | null;
  /** So many songs of two minutes at 120 BPM. */
  readonly songs?: number;
  readonly remixes?: boolean;
  readonly wish?: Wish;
  readonly seed?: number;
  /** Recorded remixes, which are played while there are no loops. */
  readonly recordings?: Crate;
  /** False: the Mac sleeps when the page opens. */
  readonly isAwake?: boolean;
  /** The files of the loops wait for `loops.deliver` from the beginning. */
  readonly isSlow?: boolean;
}

export async function fakeStudio({
  pack = fakePack(),
  songs = 6,
  remixes = true,
  wish = { moods: [], leftOut: [] },
  seed = 1,
  recordings,
  isAwake = true,
  isSlow = false,
}: FakeStudioOptions = {}) {
  const mixer = new FadingMixer();
  const player = new DecodingPlayer(mixer);
  const loops = new FakeLoopSource(pack);
  loops.isAwake = isAwake;
  loops.isSlow = isSlow;
  const analyses = new Map<string, TrackAnalysis>();
  const tracks = Array.from({ length: songs }, (_, i): Track => {
    const profile = steadyTrack(120, { bars: 60 });
    analyses.set(`song-${i}`, profile);
    return { id: `song-${i}`, title: `Paper Lantern ${i}`, profile };
  });
  for (const { id, profile } of recordings?.tracks ?? [])
    analyses.set(id, profile as TrackAnalysis);
  const mac = {
    isAwake,
    /** So long a song is on its way. */
    songS: 0,
    /** Every song that was asked for. */
    reads: [] as string[],
    /** Songs whose file does not play. */
    broken: new Set<string>(),
    crates: [
      { id: 'c', name: 'Crate', keepOrder: true, tracks },
      ...(recordings ? [recordings] : []),
    ] as Crate[],
  };
  const expectAwake = () => {
    if (!mac.isAwake) throw new SourceUnreachable('The Mac sleeps');
  };
  let latest = 0;
  const source = {
    async crates() {
      expectAwake();
      return mac.crates;
    },
    /** As the real one, it hangs up on the song before. */
    async read(id: string): Promise<TrackFile> {
      const call = ++latest;
      mac.reads.push(id);
      if (mac.songS) await mixer.alarms.after(mac.songS);
      else await null;
      if (call !== latest) throw new SourceUnreachable('Another song was asked for');
      expectAwake();
      if (mac.broken.has(id)) throw new Error('This file is missing');
      return { audio: new ArrayBuffer(4), analysis: analyses.get(id)! };
    },
  };
  const book: Night[] = [];
  const nights: NightBook = {
    past: () => book,
    keep(night) {
      const others = book.filter(({ seed }) => seed !== night.seed);
      book.splice(0, Infinity, night, ...others);
    },
  };
  const held = new HeldSource(source);
  const session = new Session({ mixer, source: held }, { wish, random: seededRandom(seed) });
  const random = seededRandom(seed + 1000);
  const booth = new Booth({
    ...{ mixer, session, held, player, loops, nights, random, remixes },
  });
  const shown: { view: SessionView } = { view: booth.view() };
  booth.subscribe((view) => (shown.view = view));
  await booth.refresh();
  await settle();

  /** Songs that are heard, also while they fade, and the loops in each layer. */
  const heard = () => ({
    songs: mixer.heard().map(({ deck }) => deck),
    loops: player.heardAt(player.nowFrame()),
  });
  /** The clock runs, unless the sound is paused, and the booth looks at it every so often, and at the end. */
  const wait = async (seconds: number, look: () => void = () => {}, everyS = 0.1) => {
    const steps = Math.round(seconds / LOOK_S);
    const ticks = Math.round(everyS / LOOK_S);
    for (let step = 1; step <= steps; step++) {
      if (!mixer.isPaused) mixer.timeS += LOOK_S;
      mixer.alarms.ring();
      if (step % ticks === 0 || step === steps) booth.tick();
      await settle();
      look();
    }
  };
  /** Waits until something is so, and says how long that took. */
  const until = async (isSo: () => boolean, mostS = 60, look?: () => void): Promise<number> => {
    const fromS = mixer.timeS;
    for (let step = 0; step < mostS / LOOK_S && !isSo(); step++) await wait(LOOK_S, look, LOOK_S);
    if (!isSo()) throw new Error(`still not so after ${mostS} s`);
    return mixer.timeS - fromS;
  };
  const start = async () => {
    booth.start();
    await settle();
  };
  const choose = async (on: boolean) => {
    booth.setWish({ remixer: { on, chosen: [] } });
    await settle();
  };
  /** Both the Mac's songs and its loops. */
  const setAwake = (isAwake: boolean) => {
    mac.isAwake = loops.isAwake = isAwake;
  };
  return {
    ...{ booth, session, mixer, player, loops, held, mac, book, shown, tracks },
    ...{ heard, wait, until, start, choose, setAwake },
  };
}
export type FakeStudio = Awaited<ReturnType<typeof fakeStudio>>;

/** At the end of a phrase everything may rest for two beats. In the slow room they last 1.15 s: 24 looks at most. */
export const TWO_BEATS_S = 24.5 * LOOK_S;

/** Whoever takes out the last layer by hand hears nothing for 4 bars at most, which last 9.2 s in the slow room. */
const FOUR_BARS_S = 9.3;

/** What somebody notices who listens all the time, and what the phone has to hold for it. */
export function listenTo({ heard, mixer, player, booth, shown }: FakeStudio) {
  const found = {
    /** The longest time without any sound, and when it was too long. */
    ...{ silentS: 0, silences: [] as string[] },
    /** For so long a song and the drums of the loops were heard at once. */
    bothDrumsS: 0,
    /** Decoded songs, and the loops as one more. */
    inMemory: 0,
    ...{ bytes: 0, fileBytes: 0 },
    /** Now. */
    ...{ songs: 0, loops: 0 },
    /** How often songs came or went. */
    takeovers: 0,
  };
  let silentS = 0;
  let last: readonly string[] = [];
  /** What sounded last was taken out by the listener. */
  const isWanted = () => {
    const pads = shown.view.jam?.layers ?? [];
    return (
      last.length > 0 && last.every((layer) => pads.some((pad) => pad.layer === layer && pad.mine))
    );
  };
  const look = () => {
    const { songs, loops } = heard();
    const layers = Object.keys(loops);
    const isSilent = !songs.length && !layers.length;
    silentS = isSilent ? silentS + LOOK_S : 0;
    if (!isSilent) last = songs.length ? [] : layers;
    if (silentS > (isWanted() ? FOUR_BARS_S : TWO_BEATS_S))
      found.silences.push(`${mixer.timeS.toFixed(2)} s`);
    found.silentS = Math.max(found.silentS, silentS);
    if (songs.length && layers.includes('drums')) found.bothDrumsS += LOOK_S;
    if (songs.length > 0 !== found.songs > 0) found.takeovers++;
    [found.songs, found.loops] = [songs.length, layers.length];
    const { bytes } = player.report;
    found.inMemory = Math.max(found.inMemory, mixer.loaded.size + (bytes ? 1 : 0));
    found.bytes = Math.max(found.bytes, bytes);
    found.fileBytes = Math.max(found.fileBytes, booth['shelf'].fileBytes);
  };
  return { found, look };
}

/**
 * A class that is made and used like `Session`, but everything goes through a Booth without a pack. With it the tests of
 * Session show that nothing changes for a library without loops.
 */
export function throughBooth(Real: typeof Session) {
  return class extends Booth {
    private readonly inner: Session;

    constructor({ mixer, source }: SessionPorts, options?: SessionOptions) {
      const held = new HeldSource(source);
      const session = new Real({ mixer, source: held }, options);
      super({
        ...{ mixer, session, held, nights: NO_NIGHTS, random: () => 0.5 },
        player: new FakePlayer(mixer),
        loops: new FakeLoopSource(null),
        remixes: options?.wish?.remixer?.on ?? false,
      });
      this.inner = session;
    }

    leave() {
      return this.inner.leave();
    }
    get canLeave() {
      return this.inner.canLeave;
    }
    get songsHeld() {
      return this.inner.songsHeld;
    }
  };
}

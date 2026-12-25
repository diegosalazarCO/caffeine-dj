// Plays a whole set through the real Session and WebMixer, faster than real time.
import { encodeWav } from '../../../shared/wav.ts';
import { Session } from '../../../src/app/session.ts';
import { WebMixer } from '../../../src/audio/web-mixer.ts';
import type { SetOptions as DjOptions } from '../../../src/core/conductor.ts';
import type { SoundCommand } from '../../../src/core/conductor/state.ts';
import type { DeckId } from '../../../src/core/deck.ts';
import type { Genre } from '../../../src/core/genre.ts';
import type { Plan } from '../../../src/core/plan.ts';
import type { Mixer, Track } from '../../../src/core/ports.ts';
import type { TrackAnalysis } from '../../../src/core/track.ts';
import type { Preset } from '../../../src/core/style.ts';
import { KitSource } from '../../../src/sources/kit-source.ts';
import { decksMade } from './made-nodes.ts';
import { genresIn } from './measure.ts';
import { perform, type Music } from './tracks.ts';

export const RATE = 48_000;
/** As often as a slow phone calls `tick`. */
const TICK_S = 0.25;

/** A track that is either played by `tracks.ts` or fetched. */
export interface SetTrack {
  readonly id: string;
  readonly title: string;
  readonly artist?: string;
  readonly analysis: TrackAnalysis;
  readonly music?: Music;
  readonly url?: string;
  /** The library does not answer before this moment. */
  readonly arrivesAtS?: number;
}

/** Something the listener does. */
export type Gesture = { readonly atS: number } & (
  | { readonly type: 'mixNext' | 'buildDown' | 'buildUp' | 'padUp' }
  | { readonly type: 'pad'; readonly x: number; readonly y: number }
  | { readonly type: 'preset'; readonly preset: Preset }
);

export interface SetOptions extends DjOptions {
  readonly tracks: readonly SetTrack[];
  readonly durationS: number;
  /** Blend, unless a test is about something else. */
  readonly preset?: Preset;
  readonly gestures?: readonly Gesture[];
  /** Adds what each deck plays before its strip, as channels 3 and 4. */
  readonly bareDecks?: boolean;
  /** As for `kitsIn`. */
  readonly kits?: KitFolder;
  /** What every bridge plays instead of what the DJ has chosen. It has to be as long. */
  readonly bridge?: Plan;
}

/** Where the recordings of our own band are: in a folder beside the page, or, with false, nowhere. */
export type KitFolder = string | false;

/** The site has its recordings right beside the page. In a folder that does not exist, every kit answers 404. */
export function kitsIn(folder: KitFolder = ''): KitSource | undefined {
  return folder === false ? undefined : new KitSource(new URL(folder, document.baseURI).href);
}

/** One line of what happened. */
export interface SetMix {
  readonly startS: number;
  readonly endS: number;
  readonly style: string;
  readonly from: string;
  readonly to: string;
  /** Speed of the next track while the two are together. */
  readonly rate: number;
  readonly segments: number;
}

export interface SetReport {
  readonly mixes: readonly SetMix[];
  readonly commands: readonly SoundCommand[];
  /** What the interface hears of each deck at each tick, as the power of a tone: 1 for a full-scale one. */
  readonly heard: readonly { readonly atS: number; readonly A: number; readonly B: number }[];
  /** Why tracks were skipped, by id. */
  readonly problems: Readonly<Record<string, string>>;
  /** The files of all recordings that our own band has played. */
  readonly kits: readonly string[];
  readonly renderS: number;
}

/** What the session asked of the mixer, and how to wait until it has been done. */
export class Watched implements Mixer {
  readonly commands: SoundCommand[] = [];
  readonly mixes: SetMix[] = [];
  /** Which file each deck holds. */
  readonly onDeck = new Map<DeckId, ArrayBuffer>();
  readonly titles = new Map<ArrayBuffer, string>();
  private readonly mixer: WebMixer;
  private readonly bridge: Plan | undefined;
  private readonly busy = new Set<Promise<unknown>>();
  private wanted: readonly Genre[] = [];

  constructor(mixer: WebMixer, bridge?: Plan) {
    this.mixer = mixer;
    this.bridge = bridge;
  }

  get kitsPlayed(): readonly string[] {
    return this.mixer.kitsPlayed;
  }

  nowS = () => this.mixer.nowS();
  resume = () => this.watch(this.mixer.resume());
  pause = () => this.mixer.pause();
  unload = (deck: DeckId) => this.watch(this.mixer.unload(deck));
  fadeOut = (deck: DeckId) => this.mixer.fadeOut(deck);
  movePad = (x: number, y: number) => this.mixer.movePad(x, y);
  releasePad = (neutralAtS: number) => this.mixer.releasePad(neutralAtS);
  hear = (deck: DeckId) => this.mixer.hear(deck);
  lagS = () => this.mixer.lagS();

  prepareBand(genres: readonly Genre[]): Promise<void> {
    this.wanted = genres;
    return this.watch(
      this.mixer.prepareBand(this.bridge && genres.length ? genresIn(this.bridge) : genres),
    );
  }

  load(deck: DeckId, file: ArrayBuffer): Promise<void> {
    this.onDeck.set(deck, file);
    const loaded = this.watch(this.mixer.load(deck, file));
    // The mixer does this by itself, but a render would not wait for it.
    void loaded.then(
      () => this.prepareBand(this.wanted),
      () => {},
    );
    return loaded;
  }

  run(planned: SoundCommand): void {
    const command = this.withBridge(planned);
    this.commands.push(command);
    if (command.type === 'mix') {
      const { plan, startS, endS, outgoing, incoming } = command.mix;
      const title = (deck: DeckId) => this.titles.get(this.onDeck.get(deck)!) ?? '?';
      this.mixes.push({
        ...{ startS, endS, style: plan.style },
        ...{ from: title(outgoing), to: title(incoming.deck) },
        ...{ rate: incoming.segments[0]!.rate, segments: incoming.segments.length },
      });
    }
    this.mixer.run(command);
  }

  private withBridge(command: SoundCommand): SoundCommand {
    if (!this.bridge || command.type !== 'mix' || !command.mix.plan.drums) return command;
    if (command.mix.plan.beats !== this.bridge.beats) throw new Error('A bridge of another length');
    return { ...command, mix: { ...command.mix, plan: this.bridge } };
  }

  watch<T>(work: Promise<T>): Promise<T> {
    this.busy.add(work);
    const done = () => this.busy.delete(work);
    work.then(done, done);
    return work;
  }

  /** Everything that does not need the clock to move is finished, and the decks know about it. */
  async settled(): Promise<void> {
    do {
      await Promise.allSettled(this.busy);
      await nextTask();
    } while (this.busy.size);
    // A deck answers its messages in order.
    await Promise.all(decksMade().map((deck) => deck.latency()));
  }
}

export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => resolve();
    port2.postMessage(null);
  });
}

export async function read({ music, url }: SetTrack): Promise<ArrayBuffer> {
  if (music) return encodeWav(perform(music, RATE), RATE).buffer;
  const response = await fetch(url!);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.arrayBuffer();
}

/** A session with these tracks on a context that somebody else runs. */
export async function openSession(
  ctx: BaseAudioContext,
  playback: { start(): Promise<void>; pause(): Promise<void> },
  options: Omit<SetOptions, 'durationS'>,
) {
  const { tracks, maxSoloBars, leaving, seed, played, routines, preset = 'blend' } = options;
  const mixer = new Watched(new WebMixer(ctx, playback, kitsIn(options.kits)), options.bridge);
  const late: { atS: number; arrive: () => void }[] = [];
  const crate = { id: 'set', name: 'Set', keepOrder: true, tracks: tracks as readonly Track[] };
  const session = new Session(
    {
      mixer,
      source: {
        crates: async () => [crate],
        read: async (id) => {
          const track = tracks.find((other) => other.id === id)!;
          const { arrivesAtS = 0 } = track;
          if (mixer.nowS() < arrivesAtS)
            await new Promise<void>((arrive) => late.push({ atS: arrivesAtS, arrive }));
          const file = await mixer.watch(read(track));
          mixer.titles.set(file, track.title);
          return { audio: file, analysis: track.analysis };
        },
      },
    },
    { maxSoloBars, leaving, seed, played, routines, preset },
  );
  await session.refresh();
  /** Hands over the files that arrive by now. */
  const deliver = () => {
    for (const file of late.splice(0)) file.atS <= mixer.nowS() ? file.arrive() : late.push(file);
  };
  return { session, mixer, deliver };
}

function obey(session: Session, gesture: Gesture): void {
  switch (gesture.type) {
    case 'mixNext':
      return session.mixNext();
    case 'buildDown':
    case 'buildUp':
      return session.holdBuild(gesture.type === 'buildDown');
    case 'pad':
      return session.movePad(gesture.x, gesture.y);
    case 'padUp':
      return session.releasePad();
    case 'preset':
      return session.setPreset(gesture.preset);
  }
}

/** Renders the first `durationS` seconds of a set. */
export async function renderSet(
  options: SetOptions,
): Promise<{ channels: Float32Array<ArrayBuffer>[]; report: SetReport }> {
  const { durationS, gestures = [], bareDecks = false } = options;
  const startedAt = performance.now();
  const ctx = new OfflineAudioContext(bareDecks ? 4 : 2, Math.round(durationS * RATE), RATE);
  const silent = { start: async () => {}, pause: async () => {} };
  const { session, mixer, deliver } = await openSession(ctx, silent, options);
  const before = decksMade().length;
  // The decks are built before the clock starts, as on a page that waits for its first track.
  await mixer.resume();
  while (decksMade().length < before + 2) await nextTask();
  if (bareDecks) {
    const channels = new ChannelMergerNode(ctx, { numberOfInputs: 4 });
    decksMade()
      .slice(before)
      .forEach((deck, i) => {
        const mono = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' });
        deck.connect(mono).connect(channels, 0, 2 + i);
      });
    channels.connect(ctx.destination);
  }

  const heard: SetReport['heard'][number][] = [];
  const powerOf = (deck: DeckId) =>
    [...(mixer.hear(deck) ?? [])].reduce((sum, power) => sum + power, 0);
  const due = gestures.toSorted((a, b) => a.atS - b.atS);
  const moments = Array.from({ length: Math.ceil(durationS / TICK_S) }, (_, i) => i * TICK_S);
  // Gestures happen when they happen, not on a tick.
  for (const atS of new Set([...moments, ...due.map((gesture) => gesture.atS)]))
    void ctx.suspend(atS).then(async () => {
      if (atS === 0) await nextTask();
      if (atS === TICK_S) session.start();
      deliver();
      while (due[0] && due[0].atS <= atS + 1e-6) obey(session, due.shift()!);
      session.tick();
      heard.push({ atS, A: powerOf('A'), B: powerOf('B') });
      await mixer.settled();
      await ctx.resume();
    });
  const buffer = await ctx.startRendering();
  return {
    channels: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)),
    report: {
      mixes: mixer.mixes,
      commands: mixer.commands,
      heard,
      problems: Object.fromEntries(session.view().problems),
      kits: mixer.kitsPlayed,
      renderS: (performance.now() - startedAt) / 1000,
    },
  };
}

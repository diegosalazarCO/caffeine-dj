import { madeAtHz, peakS, strike, strikeInParts, type Instrument } from '../core/dsp/kit.ts';
import type { Genre } from '../core/genre.ts';
import { KIT_FILES, type KitFile, type KitTake } from '../core/kit-files.ts';
import { instrumentsOf } from '../core/pads.ts';
import type { Kits } from '../core/ports.ts';

/** A kit that does not arrive is asked for once more, after this long. */
const RETRY_MS = 3000;
/** After this long without the kits, computed voices are made ready in case a bridge comes first. */
const PATIENCE_MS = 3000;
/**
 * Every take is cut out so much before its start, from the silence between two of them. Browsers do not agree to the last
 * half millisecond where a file begins, and a note fades in without losing its attack.
 */
const LEAD_IN_S = 0.002;
/** While voices are made ahead, the page gets so much time after each so long piece of work. */
const [WORK_MS, REST_MS] = [4, 8];

/** One recording, or the only stroke of a computed voice. */
export interface Take extends Pick<KitTake, 'attackS' | 'gain' | 'isSoft' | 'hz'> {
  readonly buffer: AudioBuffer;
}

/** An instrument as one genre plays it. */
export interface BandSound {
  readonly isRecorded: boolean;
  /** -1 left to 1 right. Only for what is kept as one channel. */
  readonly pan?: number;
  readonly takes: readonly Take[];
}

type Kit = ReadonlyMap<Instrument, BandSound>;

/**
 * The sounds of our own band: recordings, and computed voices for whatever has none or does not arrive. Two kits take up to
 * 25 MB, so they are here only while a bridge may come.
 */
export class BandSounds {
  private readonly ctx: BaseAudioContext;
  private readonly kits: Kits | undefined;
  /** Only whole kits, so that a genre never changes its sound within a bridge. */
  private readonly recorded = new Map<Genre, Kit>();
  private readonly computed = new Map<Instrument, BandSound>();
  private readonly played = new Set<string>();
  /** What it was last told to get ready for. */
  private wanted: readonly Genre[] = [];
  /** Goes up with every order. Work for an older one stops where it is. */
  private order = 0;
  private unpacking: Promise<void> = Promise.resolve();

  /** Without `kits` all of it is computed. */
  constructor(ctx: BaseAudioContext, kits?: Kits) {
    this.ctx = ctx;
    this.kits = kits;
  }

  /** Gets ready to play these genres and lets go of the others. Only the latest call counts. */
  async prepare(genres: readonly Genre[]): Promise<void> {
    this.wanted = genres;
    const order = ++this.order;
    const isWanted = () => order === this.order;
    keepOnly(this.recorded, genres);
    keepOnly(this.computed, genres.flatMap(instrumentsOf));
    const missing = () =>
      genres.flatMap((genre) =>
        instrumentsOf(genre).filter((instrument) => !this.recorded.get(genre)?.has(instrument)),
      );
    const kits = this.fetchAll(genres, isWanted);
    // On a bad line they may take longer than the song. A bridge would then have to make its voices all at once.
    await Promise.race([kits, rest(PATIENCE_MS)]);
    await this.compute(missing(), isWanted);
    await kits;
    // A kit that came after all takes the place of its voices.
    if (isWanted()) keepOnly(this.computed, missing());
  }

  /** Makes room until `prepareAgain`. What is playing holds on to its own sounds until it is over. */
  release(): void {
    this.order++;
    this.recorded.clear();
    this.computed.clear();
  }

  /** Nobody asks twice for the same genres. Waits a little, because other ones may be asked for right now. */
  async prepareAgain(): Promise<void> {
    const { order } = this;
    await rest(REST_MS);
    if (order === this.order) await this.prepare(this.wanted);
  }

  /** What a stroke plays. A bridge can come without notice, so a voice that is missing is made at once. */
  of(genre: Genre, instrument: Instrument): BandSound {
    const recording = this.recorded.get(genre)?.get(instrument);
    if (recording) this.played.add(KIT_FILES[genre]!.file);
    return (
      recording ??
      this.computed.get(instrument) ??
      this.keep(instrument, strike(instrument, this.ctx.sampleRate))
    );
  }

  /** The files of all recordings that were played, for whoever measures the band and has to know which one it was. */
  get filesPlayed(): readonly string[] {
    return [...this.played];
  }

  get heldBytes(): number {
    return [
      ...[...this.recorded.values()].flatMap((kit) => [...kit.values()]),
      ...this.computed.values(),
    ]
      .flatMap(({ takes }) => takes)
      .reduce(
        (sum, { buffer: { length, numberOfChannels } }) =>
          sum + length * numberOfChannels * Float32Array.BYTES_PER_ELEMENT,
        0,
      );
  }

  /** One after the other, so that only one of them is in the way of the songs. */
  private async fetchAll(genres: readonly Genre[], isWanted: () => boolean): Promise<void> {
    for (const genre of genres) {
      if (this.recorded.has(genre)) continue;
      const kit = await this.fetch(genre, isWanted);
      if (!isWanted()) return;
      if (kit) this.recorded.set(genre, kit);
    }
  }

  /** Null when nobody wants it any more, or when it cannot be had. */
  private async fetch(genre: Genre, isWanted: () => boolean): Promise<Kit | null> {
    const kit = KIT_FILES[genre];
    if (!kit || !this.kits) return null;
    const attempt = async () => this.unpack(await this.kits!.read(kit.file), kit, isWanted);
    try {
      return await attempt().catch(async () => {
        await rest(RETRY_MS);
        return isWanted() ? attempt() : null;
      });
    } catch (error) {
      console.warn(`The band has no recordings for ${genre} and computes its sounds`, error);
      return null;
    }
  }

  /** Strictly in turn: for a moment, each takes another 20 MB. A song may begin to decode meanwhile, so it asks again after. */
  private unpack(file: ArrayBuffer, kit: KitFile, isWanted: () => boolean): Promise<Kit | null> {
    const work = this.unpacking.then(async () => {
      if (!isWanted()) return null;
      const tape = await this.ctx.decodeAudioData(file);
      return isWanted() ? cutUp(tape, kit) : null;
    });
    // Whoever comes next waits for its end only. A kit as the answer would stay in memory for ever.
    const isOver = () => {};
    this.unpacking = work.then(isOver, isOver);
    return work;
  }

  /** A little at a time. At once it would hold up the screen of a phone for a second. */
  private async compute(
    instruments: readonly Instrument[],
    isWanted: () => boolean,
  ): Promise<void> {
    if (!isWanted()) return;
    let restAtMs = performance.now() + WORK_MS;
    for (const instrument of instruments) {
      if (this.computed.has(instrument)) continue;
      const parts = strikeInParts(instrument, this.ctx.sampleRate);
      let part = parts.next();
      while (!part.done) {
        if (performance.now() >= restAtMs) {
          await rest(REST_MS);
          if (!isWanted()) return;
          restAtMs = performance.now() + WORK_MS;
        }
        part = parts.next();
      }
      this.keep(instrument, part.value);
    }
  }

  private keep(instrument: Instrument, sides: readonly Float32Array<ArrayBuffer>[]): BandSound {
    const { sampleRate } = this.ctx;
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: sides[0]!.length, sampleRate });
    sides.forEach((samples, side) => buffer.copyToChannel(samples, side));
    const hz = madeAtHz(instrument);
    const take = { buffer, attackS: peakS(instrument), gain: 1, ...(hz && { hz }) };
    const voice = { isRecorded: false, takes: [take] };
    this.computed.set(instrument, voice);
    return voice;
  }
}

const rest = (ms: number) => new Promise((rested) => setTimeout(rested, ms));

function keepOnly<T>(map: Map<T, unknown>, wanted: readonly T[]): void {
  for (const key of map.keys()) if (!wanted.includes(key)) map.delete(key);
}

/** Every take as a buffer of its own, because the whole tape is twice as large. Throws when some of it is missing. */
function cutUp(tape: AudioBuffer, { sounds }: KitFile): Kit {
  const { sampleRate } = tape;
  return new Map(
    Object.entries(sounds).map(([instrument, { channels, pan, takes }]) => {
      const cut = takes.map(({ fromS, lengthS, attackS, ...take }): Take => {
        const from = Math.round((fromS - LEAD_IN_S) * sampleRate);
        const length = Math.round((LEAD_IN_S + lengthS) * sampleRate);
        if (from + length > tape.length) throw new Error('The kit is shorter than its table says');
        const buffer = new AudioBuffer({ numberOfChannels: channels, length, sampleRate });
        for (let side = 0; side < channels; side++)
          tape.copyFromChannel(buffer.getChannelData(side), side, from);
        return { ...take, attackS: LEAD_IN_S + attackS, buffer };
      });
      return [instrument as Instrument, { isRecorded: true, ...(pan && { pan }), takes: cut }];
    }),
  );
}

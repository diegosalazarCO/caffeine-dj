// Whole evenings for tests and for `score-jam`: the DJ of the loops with a clock, and with a shelf that decodes what it
// wants, but without files or sound. The app never imports this.
import { FakePlayer } from './fake-player.ts';
import { newJam, stepJam, wantsOf, type JamEvent, type JamOptions, type JamState } from './jam.ts';
import { bytesOf, SAMPLE_RATE, type SoundId } from './loops.ts';
import { MOST_DECODED_BYTES } from './ports.ts';
import type { Score } from './score.ts';

type Asked =
  | Extract<JamEvent, { type: 'tick' }>
  | Extract<JamEvent, { type: 'start' }>
  | Extract<JamEvent, { type: 'tap' }>;
/** What happens, without what the evening knows by itself. */
export type Happening = Asked extends infer Event
  ? Event extends Asked
    ? Omit<Event, 'nowFrame' | 'ready' | 'atHand'>
    : never
  : never;

/** Every loop is decoded all the time, so that only the DJ decides what is heard. */
export class FakeEvening {
  readonly scores: Score[] = [];
  state: JamState;
  nowS = 0;
  protected readonly everything: ReadonlySet<SoundId>;

  constructor(options: JamOptions) {
    this.state = newJam(options);
    this.everything = new Set([...options.pack.loops.keys(), ...options.pack.effects.keys()]);
  }

  get nowFrame(): number {
    return Math.round(this.nowS * SAMPLE_RATE);
  }
  get ready(): ReadonlySet<SoundId> {
    return this.everything;
  }
  get atHand(): ReadonlySet<SoundId> {
    return this.everything;
  }

  happens(happening: Happening): Score | null {
    const { nowFrame, ready, atHand } = this;
    const [state, score] = stepJam(this.state, { ...happening, nowFrame, ready, atHand });
    this.state = state;
    if (score) this.sent(score);
    return score;
  }

  start(style: JamState['next']['style'] | null = null): Score | null {
    return this.happens({ type: 'start', style, atFrame: this.nowFrame + 0.2 * SAMPLE_RATE });
  }

  /** Lets time go by, with a tick every so often. */
  goOn(seconds: number, tickS = 3): this {
    const endS = this.nowS + seconds;
    while (this.nowS < endS) {
      this.nowS = Math.min(endS, this.nowS + tickS);
      this.passed();
      this.happens({ type: 'tick' });
    }
    return this;
  }

  protected sent(score: Score) {
    this.scores.push(score);
  }
  /** Some time went by. */
  protected passed() {}
}

/** With a player that refuses what cannot be played, and a shelf that takes its time and holds only so much. */
export class PlayedEvening extends FakeEvening {
  readonly player = new FakePlayer();
  /** Seconds that one loop takes from the Mac to the ear. */
  loadS = 0.3;
  /** Null: the Mac has everything. Otherwise only these can still be had. */
  mac: ReadonlySet<SoundId> | null = null;
  private readonly coming = new Map<SoundId, number>();

  override get nowFrame(): number {
    this.player.timeS = this.nowS;
    return this.player.nowFrame();
  }
  override get ready(): ReadonlySet<SoundId> {
    return this.player.ready;
  }
  override get atHand(): ReadonlySet<SoundId> {
    return this.mac ? new Set([...this.mac, ...this.player.ready]) : this.everything;
  }

  /** Decodes three at a time, the most urgent first, and drops what nobody wants any more to make room. */
  async fetch(): Promise<void> {
    const { pack } = this.state;
    const soundOf = (id: SoundId) => (pack.loops.get(id) ?? pack.effects.get(id))!;
    const wanted: SoundId[] = [];
    let bytes = 0;
    for (const id of wantsOf(this.state, this.nowFrame)) {
      bytes += bytesOf(soundOf(id));
      if (bytes > MOST_DECODED_BYTES) break;
      wanted.push(id);
    }
    for (const id of this.player.ready) if (!wanted.includes(id)) this.player.drop(id);
    const missing = wanted.filter((id) => !this.player.ready.has(id) && this.atHand.has(id));
    for (const id of this.coming.keys()) if (!missing.includes(id)) this.coming.delete(id);
    for (const id of missing.slice(0, 3))
      if (!this.coming.has(id)) this.coming.set(id, this.nowS + this.loadS);
    for (const [id, atS] of this.coming)
      if (atS <= this.nowS) {
        this.coming.delete(id);
        await this.player.load(soundOf(id), new ArrayBuffer(0));
      }
  }

  protected override sent(score: Score) {
    super.sent(score);
    this.player.play(score);
  }
}

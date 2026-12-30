// Whole evenings for tests and for `score-jam`: the DJ of the loops with a clock, and with a shelf that decodes what it
// wants, but without files or sound. The app never imports this.
import { FakePlayer } from './fake-player.ts';
import { soundsOf } from './hand.ts';
import {
  momentAt,
  newJam,
  stepJam,
  wantsOf,
  type JamEvent,
  type JamOptions,
  type JamState,
  type Tap,
  type Wish,
} from './jam.ts';
import type { Random } from './journey.ts';
import { bytesOf, PAD_LAYERS, PARTS, SAMPLE_RATE, type SoundId } from './loops.ts';
import { MOST_DECODED_BYTES } from './ports.ts';
import type { Beat, Score } from './score.ts';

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

const oneOf = <T>(options: readonly T[], random: Random): T =>
  options[Math.floor(random() * options.length)]!;

/** Any wish for what comes next. */
export function anyWish({ pack }: JamState, random: Random): Wish {
  const kind = random();
  if (kind < 0.35) return { type: 'browse', step: random() < 0.7 ? 1 : -1 };
  if (kind < 0.65) return { type: 'swap', part: oneOf(PARTS, random) };
  if (kind < 0.77) return { type: 'next' };
  if (kind < 0.85) return { type: 'again' };
  // None at all, one of them, or a few.
  const count = Math.floor(random() * 4);
  const styles = Array.from({ length: count }, () => oneOf(pack.styles, random));
  return { type: 'lock', styles };
}

/** Any tap that the screen offers. */
export function anyTap(state: JamState, random: Random): Tap {
  const kind = random();
  if (kind < 0.35) return anyWish(state, random);
  if (kind < 0.75) return { type: 'layer', layer: oneOf(PAD_LAYERS, random) };
  if (kind < 0.85) return { type: 'loop', sound: anyLoop(state, random) };
  return { type: kind < 0.92 ? 'guest' : 'drop' };
}

/** Of the variation that plays, or any other one of its style. */
function anyLoop({ pack, chapters, next }: JamState, random: Random): SoundId {
  const { style, hand } = chapters.at(-1) ?? next;
  const others = [...pack.loops.values()].filter((loop) => loop.style === style);
  return oneOf(random() < 0.5 ? soundsOf(pack, hand) : others.map(({ id }) => id), random);
}

export interface Out {
  readonly from: Beat;
  readonly to: Beat;
}

/** Every loop is decoded all the time, so that only the DJ decides what is heard. */
export class FakeEvening {
  readonly scores: Score[] = [];
  /** From when to when the listener wanted a layer to be silent. The state forgets it once it is over. */
  readonly outs: Out[] = [];
  state: JamState;
  nowS = 0;
  protected readonly everything: ReadonlySet<SoundId>;

  /** `from` is the evening that this one goes on from: nothing is dealt for it, which is most of the work. */
  constructor(options: JamOptions, from?: FakeEvening) {
    this.state = from?.state ?? newJam(options);
    this.everything =
      from?.everything ?? new Set([...options.pack.loops.keys(), ...options.pack.effects.keys()]);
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

  /** The same evening, to try out what else could happen. */
  fork(): FakeEvening {
    const { pack, seed, nights } = this.state;
    const other = new FakeEvening({ pack, seed, nights }, this);
    other.scores.push(...this.scores);
    other.outs.push(...this.outs);
    return Object.assign(other, { nowS: this.nowS });
  }

  happens(happening: Happening): Score | null {
    const { nowFrame, ready, atHand } = this;
    const { holds } = this.state;
    const [state, score] = stepJam(this.state, { ...happening, nowFrame, ready, atHand });
    this.state = state;
    const { beat } = momentAt(state, nowFrame);
    for (const hold of state.holds)
      if (!hold.sound && !holds.includes(hold)) this.outs.push({ from: beat, to: hold.until });
    if (score) this.sent(score);
    return score;
  }

  start(): Score | null {
    return this.happens({ type: 'start', atFrame: this.nowFrame + 0.2 * SAMPLE_RATE });
  }

  tap(tap: Tap): Score | null {
    return this.happens({ type: 'tap', tap });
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

  /** Everything is there from the start, as if loops took no room. Only for the rules of the player. */
  async holdAll(): Promise<this> {
    const { loops, effects } = this.state.pack;
    for (const sound of [...loops.values(), ...effects.values()])
      await this.player.load({ ...sound, beats: 0, lead: 0, tail: 0 }, new ArrayBuffer(0));
    return this;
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

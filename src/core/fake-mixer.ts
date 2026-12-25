// A mixer without sound for tests in any layer. It obeys the commands and knows nothing else, so it can
// say what a listener would hear, and it refuses orders that a real deck could not carry out in time.
import type { SoundCommand } from './conductor/state.ts';
import { sourceAt, type DeckId, type Segment } from './deck.ts';
import type { Genre } from './genre.ts';
import { laneAt, type Mix } from './plan.ts';
import type { Mixer } from './ports.ts';

/** What `signalsmith-stretch` was measured to need. */
const DECK_LEAD_S = 0.2;

interface FakeDeck {
  segments: [Segment, ...Segment[]];
  loop?: { fromSourceS: number; toSourceS: number; untilS: number };
}

export interface Heard {
  readonly deck: DeckId;
  readonly sourceS: number;
  readonly fader: number;
}

export class FakeMixer implements Mixer {
  timeS = 0;
  readonly commands: SoundCommand[] = [];
  /** Decks that hold a decoded track, and the most there ever were. */
  readonly loaded = new Set<DeckId>();
  peakLoaded = 0;
  readonly brokenFiles = new Set<ArrayBuffer>();
  /** What the band was told to get ready for, in order of time. */
  readonly bands: (readonly Genre[])[] = [];
  /** What `hear` says of each deck. A test sets it. */
  readonly sound: Record<DeckId, Float32Array | null> = { A: null, B: null };
  speakerLagS = 0;
  neutralAtS: number | null = null;
  private readonly decks = new Map<DeckId, FakeDeck>();
  private mix: Mix | null = null;

  nowS() {
    return this.timeS;
  }

  async resume() {}

  async pause() {}

  async load(deck: DeckId, file: ArrayBuffer) {
    if (this.loaded.has(deck)) throw new Error(`deck ${deck} still holds a track`);
    this.loaded.add(deck);
    this.peakLoaded = Math.max(this.peakLoaded, this.loaded.size);
    await null;
    if (this.brokenFiles.has(file)) throw new Error('This file will not play');
  }

  async unload(deck: DeckId) {
    await null;
    this.loaded.delete(deck);
    this.decks.delete(deck);
  }

  async fadeOut(deck: DeckId) {
    this.decks.delete(deck);
  }

  async prepareBand(genres: readonly Genre[]) {
    this.bands.push(genres);
  }

  movePad() {}

  releasePad(neutralAtS: number) {
    this.neutralAtS = neutralAtS;
  }

  hear(deck: DeckId): Float32Array | null {
    return this.sound[deck];
  }

  lagS() {
    return this.speakerLagS;
  }

  run(command: SoundCommand) {
    this.commands.push(command);
    switch (command.type) {
      case 'play':
        this.mix = null;
        return this.start(command.start.deck, command.start.segments);
      case 'mix':
        this.expectLead(command.mix.startS);
        this.mix = command.mix;
        return this.start(command.mix.incoming.deck, command.mix.incoming.segments);
      case 'changeTempo':
        this.schedule(command.deck, command.segment);
        return;
      case 'touch':
        return this.expectLead(command.beatTimesS[0]!, 0);
      case 'loop': {
        const { fromSourceS, toSourceS } = command;
        const deck = this.schedule(command.deck, command.segment);
        deck.loop = { fromSourceS, toSourceS, untilS: Infinity };
        return;
      }
      case 'endLoop': {
        const deck = this.schedule(command.deck, command.segment);
        if (deck.loop) deck.loop.untilS = command.segment.atS;
        return;
      }
      case 'startBuild':
        return this.expectLead(command.build.startS, 0);
      case 'endBuild':
        return this.expectLead(command.atS, 0);
    }
  }

  /** The decks with their fader up, and where in its file each one is. */
  heard(): Heard[] {
    return [...this.decks].flatMap(([deck, { segments, loop }]) => {
      if (this.timeS < segments[0].atS) return [];
      let sourceS = sourceAt({ segments }, this.timeS);
      if (loop && this.timeS < loop.untilS && sourceS >= loop.toSourceS)
        sourceS =
          loop.fromSourceS + ((sourceS - loop.fromSourceS) % (loop.toSourceS - loop.fromSourceS));
      const fader = this.faderOf(deck);
      return fader > 0 ? [{ deck, sourceS, fader }] : [];
    });
  }

  private faderOf(deck: DeckId): number {
    const { mix, timeS } = this;
    if (!mix) return 1;
    const side = deck === mix.outgoing ? 'outgoing' : 'incoming';
    if (timeS < mix.startS) return side === 'outgoing' ? 1 : 0;
    if (timeS >= mix.endS) return side === 'outgoing' ? 0 : 1;
    const passed = mix.beatTimesS.findLastIndex((beatS) => beatS <= timeS);
    const [from, to] = [mix.beatTimesS[passed]!, mix.beatTimesS[passed + 1]!];
    return laneAt(mix.plan, side, 'fader', passed + (timeS - from) / (to - from));
  }

  private start(id: DeckId, [first, ...later]: readonly Segment[]) {
    if (!first) throw new Error(`deck ${id} was started without a segment`);
    this.expectLead(first.atS);
    this.decks.set(id, { segments: [first, ...later] });
  }

  private schedule(id: DeckId, segment: Segment): FakeDeck {
    this.expectLead(segment.atS);
    const deck = this.decks.get(id);
    if (!deck) throw new Error(`deck ${id} is not playing`);
    deck.segments.push(segment);
    return deck;
  }

  private expectLead(atS: number, leadS = DECK_LEAD_S) {
    if (atS < this.timeS + leadS - 1e-9)
      throw new Error(`an order for ${atS} s arrived at ${this.timeS} s, too late to carry out`);
  }
}

/** Our own band is the music between the two songs of a bridge, and the only thing that is heard. */
export function bandPlaysAlone(mix: Mix | null | undefined, timeS: number): boolean {
  if (!mix?.plan.drums) return false;
  const [fromS, toS] = mix.plan.drums.aloneBeats.map((beat) => mix.beatTimesS[beat]!);
  return timeS >= fromS! && timeS < toS!;
}

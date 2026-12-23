import type { DeckId } from '../core/deck.ts';
import { BANDS, Bands } from '../core/dsp/bands.ts';

/** Short enough to tell one beat from the next, and long enough to tell the bass from the kick. */
const SIZE = 2048;

/** Reads how strong each band is at one place. */
class Ear {
  readonly powers = new Float32Array(BANDS);
  private readonly node: AnalyserNode;
  private readonly bins: Float32Array<ArrayBuffer>;
  private readonly bands: Bands;

  constructor(ctx: BaseAudioContext, source: AudioNode) {
    this.node = new AnalyserNode(ctx, { fftSize: SIZE, smoothingTimeConstant: 0 });
    source.connect(this.node);
    this.bins = new Float32Array(this.node.frequencyBinCount);
    this.bands = new Bands(this.bins.length, ctx.sampleRate);
  }

  listen(): void {
    this.node.getFloatFrequencyData(this.bins);
    this.bands.read(this.bins, this.powers);
  }
}

/** Hears both decks apart, and what the effects of the listener make of them together. */
export class Ears {
  private readonly decks: Readonly<Record<DeckId, Ear>>;
  private readonly all: Ear;
  private band: Ear | null = null;
  private readonly heard: Readonly<Record<DeckId, Float32Array>>;
  private readonly ctx: BaseAudioContext;
  private listenedAtS = -1;

  constructor(ctx: BaseAudioContext, decks: Readonly<Record<DeckId, AudioNode>>, all: AudioNode) {
    this.ctx = ctx;
    this.decks = { A: new Ear(ctx, decks.A), B: new Ear(ctx, decks.B) };
    this.all = new Ear(ctx, all);
    this.heard = { A: new Float32Array(BANDS), B: new Float32Array(BANDS) };
  }

  /** Our own band belongs to no deck. It is heard on both, or what moves with a song would stand still under it. */
  addBand(source: AudioNode): void {
    this.band = new Ear(this.ctx, source);
  }

  /** The same array each time, with the power in each band: 1 for a full-scale tone. */
  hear(deck: DeckId): Float32Array {
    // Within one moment the answer is the same for both decks.
    if (this.ctx.currentTime !== this.listenedAtS) this.listen();
    return this.heard[deck];
  }

  private listen(): void {
    this.listenedAtS = this.ctx.currentTime;
    const { decks, all, band: drums, heard } = this;
    for (const ear of [decks.A, decks.B, all, drums]) ear?.listen();
    for (let band = 0; band < BANDS; band++) {
      const [a, b, c] = [decks.A.powers[band]!, decks.B.powers[band]!, drums?.powers[band] ?? 0];
      // What leaves the rack is shared out as the decks share what goes in. So a roll or an echo is heard as
      // loud as it is, also between two beats of the deck itself.
      const share = a + b + c > 0 ? all.powers[band]! / (a + b + c) : 0;
      heard.A[band] = (a + c) * share;
      heard.B[band] = (b + c) * share;
    }
  }
}

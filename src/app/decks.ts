import type { DeckId } from '../core/deck.ts';
import type { Mixer, Track } from '../core/ports.ts';

const DECKS: readonly DeckId[] = ['A', 'B'];

/** What is on the two decks. They are filled and freed strictly in turn, so there are never three tracks in memory. */
export class Decks {
  private readonly mixer: Mixer;
  /** What each deck holds, and which load put it there. */
  private readonly held = new Map<DeckId, { readonly track: Track; readonly load: number }>();
  private work: Promise<unknown> = Promise.resolve();

  constructor(mixer: Mixer) {
    this.mixer = mixer;
  }

  trackOn(deck: DeckId): Track | undefined {
    return this.held.get(deck)?.track;
  }

  /** How many songs take memory, also those that are being unpacked or fade away. */
  get count(): number {
    return this.held.size;
  }

  /** Decodes a file onto the free deck, unless nobody wants it any more when its turn comes. */
  fill(track: Track, file: ArrayBuffer, load: number, isWanted: () => boolean): Promise<DeckId> {
    return this.inTurn(async () => {
      if (!isWanted()) throw new Error('No longer wanted');
      const deck = DECKS.find((id) => !this.held.has(id));
      if (!deck) throw new Error('Both decks are in use');
      this.held.set(deck, { track, load });
      await this.mixer.load(deck, file);
      return deck;
    });
  }

  fadeOut(deck: DeckId): Promise<void> {
    return this.inTurn(() => this.mixer.fadeOut(deck));
  }

  free(deck: DeckId): Promise<void> {
    return this.inTurn(() => this.empty(deck));
  }

  /** Frees the deck that a load has filled, if it got that far. */
  freeLoad(load: number): Promise<void> {
    return this.inTurn(async () => {
      for (const [deck, held] of this.held) if (held.load === load) await this.empty(deck);
    });
  }

  /** Fades out whatever sounds, all at once, and frees both decks. */
  clear(): Promise<void> {
    return this.inTurn(async () => {
      const decks = [...this.held.keys()];
      await Promise.all(decks.map((deck) => this.mixer.fadeOut(deck)));
      for (const deck of decks) await this.empty(deck);
    });
  }

  /** Resolves when everything that was asked for until now is done. */
  settled(): Promise<unknown> {
    return this.work;
  }

  private async empty(deck: DeckId) {
    await this.mixer.unload(deck);
    this.held.delete(deck);
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.work.then(work);
    this.work = done.catch(() => {});
    return done;
  }
}

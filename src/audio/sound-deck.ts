import type { Segment } from '../core/deck.ts';
import type { MonoAudio } from '../core/ports.ts';
import { clockReaches } from './clock.ts';
import { DeckStrip } from './deck-strip.ts';
import { decode, monoCopy } from './decode.ts';
import { StretchDeck, type Loop } from './stretch-deck.ts';

/** A new player needs 0.4 s before its first beat, and a set starts 0.2 s after its first track is in. */
const REST_S = 0.2;
/** A file that breaks one player after the other gets no more of them. */
const MAX_REPAIRS = 3;
const FADE_OUT_S = 2;

/**
 * One of the two physical decks: a player and its strip. When the player breaks, which silences it for
 * good, the deck gets a new one that goes on where the music should be by then.
 */
export class SoundDeck {
  readonly strip: DeckStrip;
  /** Tempo of its track at rate 1. */
  bpm = 120;
  private readonly ctx: BaseAudioContext;
  private readonly restedAtS: number;
  private player!: StretchDeck;
  /** The encoded file, which is small, for a player that has to be replaced. */
  private file: Blob | null = null;
  private repairs = 0;
  private repaired: Promise<void> = Promise.resolve();

  private constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.strip = new DeckStrip(ctx);
    this.restedAtS = ctx.currentTime + REST_S;
  }

  /** Needs `loadWorklets` and a context that has been resumed. */
  static async create(ctx: BaseAudioContext): Promise<SoundDeck> {
    const deck = new SoundDeck(ctx);
    deck.player = await deck.createPlayer();
    return deck;
  }

  /** Resolves once the track can start. */
  async load(file: ArrayBuffer, wantsMono: boolean): Promise<MonoAudio | null> {
    // Decoding takes the bytes away, so the copy comes first.
    const copy = new Blob([file]);
    const track = await decode(this.ctx, file);
    const mono = wantsMono ? await monoCopy(track) : null;
    // A file that no player survived says nothing about this one.
    await this.repaired.catch(() => this.startAfresh());
    this.repairs = 0;
    this.file = copy;
    await this.player.load(track);
    await clockReaches(this.ctx, this.restedAtS);
    return mono;
  }

  /** Stops at once and frees the track. */
  async unload(): Promise<void> {
    this.file = null;
    await this.repaired.catch(() => {});
    await this.player.unload();
  }

  play(segment: Segment, loop: Loop | null = null): void {
    void this.player.play(segment, loop);
  }

  /** Resolves when the deck is silent. */
  async fadeOut(): Promise<void> {
    const nowS = this.ctx.currentTime;
    this.strip.fadeOut(nowS, nowS + FADE_OUT_S);
    await clockReaches(this.ctx, nowS + FADE_OUT_S);
  }

  private async createPlayer(): Promise<StretchDeck> {
    const player = await StretchDeck.create(this.ctx, () => {
      this.repaired = this.repaired.then(() => this.replacePlayer());
      this.repaired.catch((error: unknown) => console.error('A deck could not be repaired', error));
    });
    player.output.connect(this.strip.input);
    return player;
  }

  private startAfresh(): Promise<void> {
    this.repairs = 0;
    this.file = null;
    return (this.repaired = this.replacePlayer());
  }

  private async replacePlayer(): Promise<void> {
    if (++this.repairs > MAX_REPAIRS) throw new Error('This file breaks the player');
    console.warn('A deck stopped working and is being replaced');
    // Until the new one is ready the old one still takes orders, for the new one to carry out.
    const broken = this.player;
    broken.abandon();
    const player = await this.createPlayer();
    const { file } = this;
    if (file) {
      const track = await decode(this.ctx, await file.arrayBuffer());
      if (this.file === file) await player.load(track);
    }
    this.player = player;
    if (file && this.file === file) await player.takeOver(broken);
  }
}

import type { SoundCommand } from '../core/conductor/state.ts';
import type { DeckId, Segment } from '../core/deck.ts';
import type { Genre } from '../core/genre.ts';
import type { LoopPlayer } from '../core/jam/ports.ts';
import type { DeckStart, Mix } from '../core/plan.ts';
import {
  SoundNotStarted,
  SourceUnreachable,
  type AnyPiece,
  type Kits,
  type Mixer,
  type Recorder,
} from '../core/ports.ts';
import { BandSounds } from './band-sounds.ts';
import { clockReaches, clockRuns } from './clock.ts';
import { createEngine, loadWorklets, type Engine } from './engine.ts';
import { LoopRig } from './loop-rig.ts';
import { recordNode } from './recorder.ts';

/** Starts and stops the audio clock, and keeps the phone awake in between. */
export interface Playback {
  /** Has to run inside the listener's tap. */
  start(): Promise<void>;
  pause(): Promise<void>;
}

/** Fading out before a pause and in again after it. */
const PAUSE_FADE_S = 0.05;

/** The mixer you can hear. Everything it does is scheduled ahead on the audio clock. */
export class WebMixer implements Mixer, Recorder {
  /** For the DJ who plays loops instead of songs, through the same rack. */
  readonly loops: LoopPlayer;
  private readonly ctx: BaseAudioContext;
  private readonly playback: Playback;
  private readonly bandSounds: BandSounds;
  private building: Promise<Engine> | null = null;
  private engine: Engine | null = null;
  private paused = false;
  /** How many songs are on their way into a deck. */
  private loading = 0;

  /** Without `kits` our own band plays computed sounds only. */
  constructor(ctx: BaseAudioContext, playback: Playback, kits?: Kits) {
    this.ctx = ctx;
    this.playback = playback;
    this.loops = new LoopRig(ctx, () => (this.building ??= this.build()));
    this.bandSounds = new BandSounds(ctx, kits);
    // Only a head start. If it fails, building the engine tries again and says why.
    loadWorklets(ctx).catch(() => {});
  }

  nowS(): number {
    return this.ctx.currentTime;
  }

  async resume(): Promise<void> {
    this.paused = false;
    // No waiting before this line, or the tap no longer counts.
    const started = this.playback.start();
    this.building ??= this.build(started);
    // `load` reports it, where the interface can show it.
    this.building.catch(() => {});
    await started;
    const nowS = this.nowS();
    this.engine?.rack.fadeTo(1, nowS, nowS + PAUSE_FADE_S);
  }

  async pause(): Promise<void> {
    this.paused = true;
    if (this.engine && this.ctx.state === 'running') {
      const nowS = this.nowS();
      this.engine.rack.fadeTo(0, nowS, nowS + PAUSE_FADE_S);
      await clockReaches(this.ctx, nowS + PAUSE_FADE_S);
    }
    // The listener may have changed their mind during the fade.
    if (this.paused) await this.playback.pause();
  }

  async load(deck: DeckId, file: ArrayBuffer): Promise<void> {
    this.loading++;
    // Nothing takes more memory than unpacking a song.
    this.bandSounds.release();
    try {
      const { decks } = await (this.building ??= this.build());
      await decks[deck].load(file);
    } finally {
      if (!--this.loading) void this.bandSounds.prepareAgain();
    }
  }

  async unload(deck: DeckId): Promise<void> {
    await this.engine?.decks[deck].unload();
  }

  async fadeOut(deck: DeckId): Promise<void> {
    await this.engine?.decks[deck].fadeOut();
  }

  run(command: SoundCommand): void {
    if (!this.engine) return;
    const { decks, rack } = this.engine;
    switch (command.type) {
      case 'play': {
        const [first] = command.start.segments;
        this.start(command.start);
        decks[command.start.deck].strip.follow({ fader: [[0, 1, 'step']] }, [first!.atS]);
        return this.followTempo(command.start.deck, first!);
      }
      case 'mix':
        return this.mix(command.mix);
      case 'changeTempo':
        decks[command.deck].play(command.segment);
        return this.followTempo(command.deck, command.segment);
      case 'touch':
        decks[command.deck].strip.follow(command.touch.lanes, command.beatTimesS, command.echoS);
        return;
      case 'loop': {
        const { deck, segment, fromSourceS: fromS, toSourceS: toS } = command;
        return decks[deck].play(segment, { fromS, toS });
      }
      case 'endLoop':
        return decks[command.deck].play(command.segment);
      case 'startBuild':
        return rack.build.start(command.build);
      case 'endBuild':
        return rack.build.end(command.atS);
    }
  }

  prepareBand(genres: readonly Genre[]): Promise<void> {
    return this.bandSounds.prepare(genres);
  }

  /** See `BandSounds`. */
  get kitsPlayed(): readonly string[] {
    return this.bandSounds.filesPlayed;
  }

  movePad(x: number, y: number): void {
    this.engine?.rack.pad.move(x, y, this.nowS());
  }

  releasePad(neutralAtS: number): void {
    this.engine?.rack.pad.release(this.nowS(), neutralAtS);
  }

  hear(deck: DeckId): Float32Array | null {
    return this.engine?.ears.hear(deck) ?? null;
  }

  record(onPiece: AnyPiece): () => void {
    if (!this.engine) throw new Error('Start the music first.');
    return recordNode(this.engine.rack.output, onPiece);
  }

  lagS(): number {
    // Not every browser knows, and an offline context has none.
    return ('outputLatency' in this.ctx && (this.ctx as AudioContext).outputLatency) || 0;
  }

  private async build(started?: Promise<void>): Promise<Engine> {
    try {
      await started;
      await clockRuns(this.ctx);
      return (this.engine = await createEngine(this.ctx));
    } catch (error) {
      // The next song or tap tries again.
      this.building = null;
      if (error instanceof SourceUnreachable) throw error;
      console.error('The sound did not start', error);
      throw new SoundNotStarted('The sound did not start');
    }
  }

  private mix({ plan, beatTimesS, echoS, endS, outgoing, incoming }: Mix): void {
    const { decks, rack, drummer } = this.engine!;
    this.start(incoming);
    decks[outgoing].strip.follow(plan.outgoing, beatTimesS, echoS);
    decks[incoming.deck].strip.follow(plan.incoming, beatTimesS);
    if (plan.drums) {
      drummer.play(plan.drums, beatTimesS, this.bandSounds);
      // The band changes the tempo as soon as the first song is gone.
      for (let beat = plan.drums.aloneBeats[0]; beat < plan.beats; beat++)
        rack.pad.setBeat(beatTimesS[beat + 1]! - beatTimesS[beat]!, beatTimesS[beat]!);
    }
    // All strokes are scheduled and hold on to their own sounds. The rest would only take memory.
    this.bandSounds.release();
    this.followTempo(incoming.deck, { ...incoming.segments.at(-1)!, atS: endS });
  }

  /** Behind a closed fader. */
  private start({ deck: id, trimDb, bpm, segments }: DeckStart): void {
    const deck = this.engine!.decks[id];
    deck.bpm = bpm;
    deck.strip.reset(trimDb, this.nowS());
    for (const segment of segments) deck.play(segment);
  }

  /** The echo repeats in time with the track that leads. */
  private followTempo(deck: DeckId, { atS, rate }: Segment): void {
    const { decks, rack } = this.engine!;
    rack.pad.setBeat(60 / (decks[deck].bpm * rate), atS);
  }
}

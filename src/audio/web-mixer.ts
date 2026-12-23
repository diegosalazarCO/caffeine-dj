import type { SoundCommand } from '../core/conductor/state.ts';
import type { DeckId, Segment } from '../core/deck.ts';
import type { DeckStart, Mix } from '../core/plan.ts';
import { SoundNotStarted, SourceUnreachable, type Mixer, type MonoAudio } from '../core/ports.ts';
import { clockReaches, clockRuns } from './clock.ts';
import { Drummer } from './drummer.ts';
import { createEngine, loadWorklets, type Engine } from './engine.ts';

/** Starts and stops the audio clock, and keeps the phone awake in between. */
export interface Playback {
  /** Has to run inside the listener's tap. */
  start(): Promise<void>;
  pause(): Promise<void>;
}

/** Fading out before a pause and in again after it. */
const PAUSE_FADE_S = 0.05;

/** The mixer you can hear. Everything it does is scheduled ahead on the audio clock. */
export class WebMixer implements Mixer {
  private readonly ctx: BaseAudioContext;
  private readonly playback: Playback;
  private building: Promise<Engine> | null = null;
  private engine: Engine | null = null;
  /** Comes with the first bridge. */
  private drummer: Drummer | null = null;
  private paused = false;

  constructor(ctx: BaseAudioContext, playback: Playback) {
    this.ctx = ctx;
    this.playback = playback;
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

  async load(deck: DeckId, file: ArrayBuffer, wantsMono: boolean): Promise<MonoAudio | null> {
    const { decks } = await (this.building ??= this.build());
    return decks[deck].load(file, wantsMono);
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
        return decks[command.deck].strip.follow(
          command.touch.lanes,
          command.beatTimesS,
          command.echoS,
        );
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

  movePad(x: number, y: number): void {
    this.engine?.rack.pad.move(x, y, this.nowS());
  }

  releasePad(neutralAtS: number): void {
    this.engine?.rack.pad.release(this.nowS(), neutralAtS);
  }

  hear(deck: DeckId): Float32Array | null {
    return this.engine?.ears.hear(deck) ?? null;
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
    const { decks } = this.engine!;
    this.start(incoming);
    decks[outgoing].strip.follow(plan.outgoing, beatTimesS, echoS);
    decks[incoming.deck].strip.follow(plan.incoming, beatTimesS);
    if (plan.drums) (this.drummer ??= this.hireDrummer()).play(plan.drums, beatTimesS);
    this.followTempo(incoming.deck, { ...incoming.segments.at(-1)!, atS: endS });
  }

  private hireDrummer(): Drummer {
    const { rack, ears } = this.engine!;
    const drummer = new Drummer(this.ctx);
    drummer.output.connect(rack.input);
    ears.addBand(drummer.output);
    return drummer;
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

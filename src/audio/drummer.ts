import { BASS_HZ, strike, type Instrument } from '../core/dsp/kit.ts';
import { valueAtIndex } from '../core/lib/series.ts';
import type { DrumPart, Hit } from '../core/plan.ts';
import { DeckStrip } from './deck-strip.ts';

/** How fast a note of the bass comes and goes. Any faster is a click. */
const NOTE_EDGE_S = 0.008;

/** Plays our own band, through a strip like the ones of the decks, so that it is as late as they are. */
export class Drummer {
  private readonly ctx: BaseAudioContext;
  /** What the band plays, after its fader. */
  readonly output: AudioNode;
  private readonly strip: DeckStrip;
  /** Made when a bridge first needs them: all of them together take 10 MB. */
  private readonly sounds = new Map<Instrument, AudioBuffer>();

  /** Needs `loadWorklets` first. */
  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.strip = new DeckStrip(ctx);
    this.output = this.strip.output;
  }

  /** Schedules all of it. The drums of the bridge before have to be over. */
  play({ hits, lanes }: DrumPart, beatTimesS: readonly number[]): void {
    this.strip.reset(0, this.ctx.currentTime);
    this.strip.follow(lanes, beatTimesS);
    for (const hit of hits) this.hit(hit, beatTimesS);
  }

  private hit({ drum, beat, gain, note }: Hit, beatTimesS: readonly number[]): void {
    const { ctx } = this;
    const atS = valueAtIndex(beatTimesS, beat);
    const sound = new AudioBufferSourceNode(ctx, {
      buffer: this.soundOf(drum),
      playbackRate: note ? note.hz / BASS_HZ : 1,
    });
    const level = new GainNode(ctx, { gain: note ? 0 : gain });
    sound.connect(level).connect(this.strip.input);
    sound.start(atS);
    if (!note) return;
    const endS = valueAtIndex(beatTimesS, beat + note.beats);
    level.gain.setValueAtTime(0, atS);
    level.gain.linearRampToValueAtTime(gain, atS + NOTE_EDGE_S);
    level.gain.setValueAtTime(gain, endS - NOTE_EDGE_S);
    level.gain.linearRampToValueAtTime(0, endS);
    sound.stop(endS);
  }

  private soundOf(instrument: Instrument): AudioBuffer {
    const known = this.sounds.get(instrument);
    if (known) return known;
    const { sampleRate } = this.ctx;
    const sides = strike(instrument, sampleRate);
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: sides[0]!.length, sampleRate });
    sides.forEach((samples, side) => buffer.copyToChannel(samples, side));
    this.sounds.set(instrument, buffer);
    return buffer;
  }
}

import { BASS_HZ, INSTRUMENTS, strike, strikeInParts, type Instrument } from '../core/dsp/kit.ts';
import { valueAtIndex } from '../core/lib/series.ts';
import type { DrumPart, Hit } from '../core/plan.ts';
import { DeckStrip } from './deck-strip.ts';

/** How fast a note of the bass comes and goes. Any faster is a click. */
const NOTE_EDGE_S = 0.008;

/** While the sounds are made ahead, the page gets so much time after each so long piece of work. */
const [WORK_MS, REST_MS] = [4, 8];

/** Plays our own band, through a strip like the ones of the decks, so that it is as late as they are. */
export class Drummer {
  readonly output: AudioNode;
  private readonly ctx: BaseAudioContext;
  /** Comes with the first bridge, because its effects cost a phone work also while nobody plays. */
  private strip: DeckStrip | null = null;
  /** All of them together take 10 MB. */
  private readonly sounds = new Map<Instrument, AudioBuffer>();
  private isPrepared = false;

  /** Needs `loadWorklets` before it plays. */
  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.output = new GainNode(ctx);
  }

  /** Makes all sounds ahead, a little at a time. At once they would hold up the screen of a phone for a second. */
  async prepare(): Promise<void> {
    if (this.isPrepared) return;
    this.isPrepared = true;
    let restAtMs = performance.now() + WORK_MS;
    for (const instrument of INSTRUMENTS) {
      const parts = strikeInParts(instrument, this.ctx.sampleRate);
      let part = parts.next();
      while (!part.done) {
        if (performance.now() >= restAtMs) {
          await new Promise((rested) => setTimeout(rested, REST_MS));
          restAtMs = performance.now() + WORK_MS;
        }
        part = parts.next();
      }
      // A bridge that came sooner has made its own.
      if (!this.sounds.has(instrument)) this.keep(instrument, part.value);
    }
  }

  /** Schedules all of it. The drums of the bridge before have to be over. */
  play({ hits, lanes }: DrumPart, beatTimesS: readonly number[]): void {
    const strip = (this.strip ??= this.openStrip());
    strip.reset(0, this.ctx.currentTime);
    strip.follow(lanes, beatTimesS);
    for (const hit of hits) this.hit(strip, hit, beatTimesS);
  }

  private openStrip(): DeckStrip {
    const strip = new DeckStrip(this.ctx);
    strip.output.connect(this.output);
    return strip;
  }

  private hit(
    strip: DeckStrip,
    { drum, beat, gain, note }: Hit,
    beatTimesS: readonly number[],
  ): void {
    const { ctx } = this;
    const atS = valueAtIndex(beatTimesS, beat);
    const sound = new AudioBufferSourceNode(ctx, {
      buffer: this.soundOf(drum),
      playbackRate: note ? note.hz / BASS_HZ : 1,
    });
    const level = new GainNode(ctx, { gain: note ? 0 : gain });
    sound.connect(level).connect(strip.input);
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
    return (
      this.sounds.get(instrument) ?? this.keep(instrument, strike(instrument, this.ctx.sampleRate))
    );
  }

  private keep(instrument: Instrument, sides: readonly Float32Array<ArrayBuffer>[]): AudioBuffer {
    const { sampleRate } = this.ctx;
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: sides[0]!.length, sampleRate });
    sides.forEach((samples, side) => buffer.copyToChannel(samples, side));
    this.sounds.set(instrument, buffer);
    return buffer;
  }
}

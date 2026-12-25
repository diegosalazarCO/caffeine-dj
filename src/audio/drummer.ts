import { BASSES, type Instrument } from '../core/dsp/kit.ts';
import type { Genre } from '../core/genre.ts';
import { valueAtIndex } from '../core/lib/series.ts';
import type { DrumPart, Hit, Lanes } from '../core/plan.ts';
import type { BandSound, BandSounds, Take } from './band-sounds.ts';
import { DeckStrip } from './deck-strip.ts';
import { STEP_S } from './params.ts';
import { createRounding } from './rounding.ts';

/** How fast a sound comes in that does not begin by itself. Any faster is a click. */
const FADE_IN_S = 0.002;
/** A computed note has nothing at its start that could be lost. */
const COMPUTED_EDGE_S = 0.008;
/** A recording is still loud where a note ends, and a chord more so than a string. */
const [BASS_FADE_S, CHORD_FADE_S] = [0.03, 0.06];
/** What should have begun already comes in this much later, where it is by then. */
const LEAD_S = 0.01;
/** So fast a hand or a foot closes a cymbal. */
const CHOKE_S = 0.03;
/** Takes this close to each other are of the same note. In octaves. */
const SAME_NOTE = 0.5 / 12;

/** Of one pair of cymbals: each stroke ends the one before it. */
const HATS: ReadonlySet<Instrument> = new Set<Instrument>([
  'hat',
  'rockHat',
  'openHat',
  'pedalHat',
]);

/** A stroke that is scheduled and can still be cut short. */
interface Stroke {
  readonly source: AudioBufferSourceNode;
  readonly level: AudioParam;
  readonly loudness: number;
}

/** Plays our own band, through a strip like the ones of the decks, so that it is as late as they are. */
export class Drummer {
  readonly output: AudioNode;
  private readonly ctx: BaseAudioContext;
  /** Comes with the first bridge, because its effects cost a phone work also while nobody plays. */
  private strip: DeckStrip | null = null;
  /** Where the players stand, from left to right. Shared, because a bridge has hundreds of strokes. */
  private readonly places = new Map<number, AudioNode>();

  /** Needs `loadWorklets` before it plays. */
  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.output = new GainNode(ctx);
  }

  /** Schedules all of it. The drums of the bridge before have to be over. */
  play({ hits, lanes }: DrumPart, beatTimesS: readonly number[], sounds: BandSounds): void {
    const strip = (this.strip ??= this.openStrip());
    const { currentTime } = this.ctx;
    strip.reset(0, currentTime);
    // A shaker is on its way before the first beat.
    strip.follow(whereTheyBegin(lanes), [currentTime + STEP_S]);
    strip.follow(lanes, beatTimesS);

    const ringing = new Map<Genre, { beat: number; strokes: Stroke[] }>();
    for (const hit of hits) {
      const atS = valueAtIndex(beatTimesS, hit.beat) + (hit.lateS ?? 0);
      const stroke = this.strike(hit, sounds.of(hit.kit, hit.drum), atS, beatTimesS);
      if (!HATS.has(hit.drum)) continue;
      const before = ringing.get(hit.kit);
      if (before?.beat === hit.beat) before.strokes.push(stroke);
      else {
        for (const { source, level, loudness } of before?.strokes ?? []) {
          level.setValueAtTime(loudness, atS);
          level.linearRampToValueAtTime(0, atS + CHOKE_S);
          source.stop(atS + CHOKE_S);
        }
        ringing.set(hit.kit, { beat: hit.beat, strokes: [stroke] });
      }
    }
  }

  private openStrip(): DeckStrip {
    const strip = new DeckStrip(this.ctx);
    // Behind the strip, because its filters make peaks taller.
    const rounding = createRounding(this.ctx);
    strip.output.connect(rounding.input);
    rounding.output.connect(this.output);
    return strip;
  }

  private strike(hit: Hit, sound: BandSound, atS: number, beatTimesS: readonly number[]): Stroke {
    const { ctx } = this;
    const { drum, beat, note } = hit;
    const { isRecorded, pan } = sound;
    const { buffer, attackS, hz, gain } = takeFor(hit, sound.takes);
    const rate = note && hz ? note.hz / hz : 1;
    // In the middle a panner is 3 dB quieter than no panner.
    const loudness = hit.gain * gain * (pan ? Math.SQRT2 : 1);
    const beginsS = this.onSample(atS - attackS / rate);
    const soonS = this.onSample(ctx.currentTime + LEAD_S);
    const isLate = beginsS < soonS;
    const startS = isLate ? soonS : beginsS;

    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    const isFadedIn = isLate || note !== undefined;
    const { gain: level } = this.connect(source, isFadedIn ? 0 : loudness, pan);
    source.start(startS, isLate ? (startS - beginsS) * rate : 0);
    if (isFadedIn) {
      const fadeInS = note && !isRecorded ? COMPUTED_EDGE_S : FADE_IN_S;
      level.setValueAtTime(0, startS);
      level.linearRampToValueAtTime(loudness, startS + fadeInS);
    }
    if (note) {
      // The hand may be late, but the next note is not.
      const endS = valueAtIndex(beatTimesS, beat + note.beats);
      const fadeOutS = Math.min(isRecorded ? fadeOutOf(drum) : COMPUTED_EDGE_S, (endS - atS) / 2);
      level.setValueAtTime(loudness, endS - fadeOutS);
      level.linearRampToValueAtTime(0, endS);
      source.stop(endS);
    }
    return { source, level, loudness };
  }

  /** Between two samples a browser draws a line, and with that a hi-hat loses up to 3 dB of its treble. */
  private onSample(timeS: number): number {
    const { sampleRate } = this.ctx;
    return Math.round(timeS * sampleRate) / sampleRate;
  }

  private connect(source: AudioNode, gain: number, pan = 0): GainNode {
    const level = new GainNode(this.ctx, { gain });
    source.connect(level).connect(this.placeOf(pan));
    return level;
  }

  private placeOf(pan: number): AudioNode {
    const known = this.places.get(pan);
    if (known) return known;
    const { ctx } = this;
    // Stereo also where only mono sounds play, or the worklets of the strip would leave the right side silent.
    const place = pan
      ? new StereoPannerNode(ctx, { pan })
      : new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' });
    place.connect(this.strip!.input);
    this.places.set(pan, place);
    return place;
  }
}

/** The same lanes, held at the values they start with. */
const whereTheyBegin = (lanes: Lanes): Lanes =>
  Object.fromEntries(
    Object.entries(lanes).map(([lane, [first]]) => [lane, first ? [[0, first[1], 'step']] : []]),
  );

const fadeOutOf = (instrument: Instrument) =>
  (BASSES as readonly Instrument[]).includes(instrument) ? BASS_FADE_S : CHORD_FADE_S;

/** One of the recordings that fit: as soft or as strong, and of the nearest note. */
function takeFor({ isSoft, note, take }: Hit, takes: readonly Take[]): Take {
  const alike = takes.filter((each) => each.isSoft === isSoft);
  const fitting = alike.length ? alike : takes;
  const nearest = note ? ofNearestNote(fitting, note.hz) : fitting;
  return nearest[take % nearest.length]!;
}

/** Two takes of one note are some cents apart, so the nearest one alone would play every time. */
function ofNearestNote(takes: readonly Take[], wantedHz: number): readonly Take[] {
  const octavesFrom = (hz: number) => (take: Take) => Math.abs(Math.log2((take.hz ?? hz) / hz));
  const farFromNote = octavesFrom(wantedHz);
  const nearest = takes.reduce((best, take) =>
    farFromNote(take) < farFromNote(best) ? take : best,
  );
  const farFromNearest = octavesFrom(nearest.hz ?? wantedHz);
  return takes.filter((take) => farFromNearest(take) <= SAME_NOTE);
}

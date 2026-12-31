// A player of loops without sound for tests in any layer. It knows only the scores it gets, so it can say what a
// listener would hear, and it refuses what a real one could not play, or could play only late.
import { isSame } from '../lib/same.ts';
import type { Mixer } from '../ports.ts';
import { bytesOf, LAYERS, SAMPLE_RATE, type Layer, type Sound, type SoundId } from './loops.ts';
import { MOST_DECODED_BYTES, type LoopPlayer, type PlayerReport } from './ports.ts';
import {
  beatOf,
  frameOf,
  GESTURES_AHEAD_BEATS,
  type Beat,
  type Clip,
  type Gesture,
  type Score,
  type Stretch,
} from './score.ts';

/** What the real one needs to start a sound on time: 20 ms. */
const LEAD_FRAMES = 0.02 * SAMPLE_RATE;
/** So long the echo rings after `leave`. */
const RING_FRAMES = 3 * SAMPLE_RATE;

/** All that was sent since the first score, each clip with the end it really had. */
interface Evening {
  readonly tempo: readonly Stretch[];
  readonly clips: readonly Clip[];
  readonly gestures: readonly Gesture[];
}
const NOTHING: Evening = { tempo: [], clips: [], gestures: [] };

export class FakePlayer implements LoopPlayer {
  /** Its own clock. Without effect when it shares that of a mixer. */
  timeS = 0;
  /** In the order in which they came. */
  readonly scores: Score[] = [];
  /** The most that was ever held at once. */
  peakBytes = 0;
  readonly brokenFiles = new Set<ArrayBuffer>();
  private readonly mixer: Pick<Mixer, 'nowS'> | null;
  /** Also those that are being decoded, which take their memory already. */
  private readonly held = new Map<SoundId, { readonly sound: Sound; isReady: boolean }>();
  private readySounds: ReadonlySet<SoundId> | null = null;
  private readonly emptied = new WeakSet<ArrayBuffer>();
  private evening = NOTHING;
  private leaving: { readonly goneFrame: number; readonly resolve: () => void } | null = null;
  /** The next score is the first of another evening. */
  private hasLeft = false;

  /** In the app both read the same audio clock. */
  constructor(mixer: Pick<Mixer, 'nowS'> | null = null) {
    this.mixer = mixer;
  }

  /** Also lets a `leave` end whose time has come. So a test that waits for one has to look at the clock. */
  nowFrame(): number {
    const now = Math.round((this.mixer?.nowS() ?? this.timeS) * SAMPLE_RATE);
    if (this.leaving && now >= this.leaving.goneFrame) {
      const { resolve } = this.leaving;
      this.leaving = null;
      this.hasLeft = true;
      this.held.clear();
      this.readySounds = null;
      resolve();
    }
    return now;
  }

  /** The sounds that can be heard now. The same set until one comes or goes, as the real shelf has it. */
  get ready(): ReadonlySet<SoundId> {
    return (this.readySounds ??= new Set(
      [...this.held].flatMap(([id, { isReady }]) => (isReady ? [id] : [])),
    ));
  }

  get report(): PlayerReport {
    let bytes = 0;
    for (const { sound } of this.held.values()) bytes += bytesOf(sound);
    return { late: 0, bytes };
  }

  async load(sound: Sound, file: ArrayBuffer) {
    this.expectStay('load a sound');
    if (this.held.has(sound.id)) throw new Error(`${sound.id} is held already`);
    if (this.emptied.has(file)) throw new Error('this file was decoded before, so it is empty now');
    this.emptied.add(file);
    const bytes = this.report.bytes + bytesOf(sound);
    if (bytes > MOST_DECODED_BYTES)
      throw new Error(`${(bytes / 1e6).toFixed(1)} MB of decoded loops are too much`);
    this.peakBytes = Math.max(this.peakBytes, bytes);
    const mine = { sound, isReady: false };
    this.held.set(sound.id, mine);
    await null;
    if (this.brokenFiles.has(file)) {
      if (this.held.get(sound.id) === mine) this.held.delete(sound.id);
      this.readySounds = null;
      throw new Error('This loop will not play');
    }
    mine.isReady = true;
    this.readySounds = null;
  }

  drop(id: SoundId) {
    this.held.delete(id);
    this.readySounds = null;
    const isIt = ({ sound }: Clip) => sound === id;
    if (this.evening.clips.some(isIt)) this.cut(this.nowFrame(), isIt);
  }

  play(score: Score) {
    const now = this.nowFrame();
    this.expectStay('play a score');
    const evening = this.hasLeft ? NOTHING : this.evening;
    this.expectInTime(score, evening, now);
    for (const clip of score.clips) this.expectPlayable(clip, score.from, evening);
    expectOneInEachLayer(score.clips);
    expectSameGestures(score, evening.gestures);

    this.hasLeft = false;
    this.scores.push(score);
    const { tempo, clips, gestures } = evening;
    const [first] = score.tempo;
    this.evening = {
      tempo: [...tempo.filter(({ beat }) => beat < first!.beat), ...score.tempo],
      clips: [
        ...endedAt(clips, score.from).filter(
          (old) => !score.clips.some((clip) => isOne(old, clip)),
        ),
        ...score.clips,
      ],
      gestures: [
        ...gestures.filter(
          (sent) => sent.at < score.from || score.gestures.some((gesture) => isSame(sent, gesture)),
        ),
        ...score.gestures.filter((gesture) => !gestures.some((sent) => isSame(sent, gesture))),
      ],
    };
  }

  /** It does not end while the clock stands still, just as the real one. */
  leave(atFrame: number): Promise<void> {
    this.expectStay('leave');
    this.cut(atFrame);
    return new Promise((resolve) => {
      this.leaving = { goneFrame: atFrame + RING_FRAMES, resolve };
    });
  }

  /**
   * What is heard in each layer, or what was, or will be if nobody sends another score. What rings in the echo after
   * `leave` does not count. The last evening is known until the next one begins.
   */
  heardAt(frame: number): Partial<Record<Layer, SoundId>> {
    const { tempo, clips } = this.evening;
    if (!tempo.length) return {};
    const beat = beatOf(tempo, frame);
    const sounding = clips.filter(({ from, to }) => from <= beat && (to === null || beat < to));
    return Object.fromEntries(
      LAYERS.flatMap((layer) => {
        const clip = sounding.find((each) => each.layer === layer);
        return clip ? [[layer, clip.sound]] : [];
      }),
    );
  }

  private cut(atFrame: number, isMeant: (clip: Clip) => boolean = () => true) {
    const { tempo, clips } = this.evening;
    if (!clips.length) return;
    const ended = endedAt(clips.filter(isMeant), beatOf(tempo, atFrame));
    this.evening = {
      ...this.evening,
      clips: [...clips.filter((clip) => !isMeant(clip)), ...ended],
    };
  }

  private expectStay(what: string) {
    if (this.leaving) throw new Error(`cannot ${what} before the last evening is gone`);
  }

  private expectInTime({ tempo, from }: Score, evening: Evening, now: number) {
    const frame = frameOf(tempo, from);
    if (frame < now + LEAD_FRAMES)
      throw new Error(`a score for frame ${frame} arrived at ${now}, too late to carry out`);
    if (evening.tempo.length && frameOf(evening.tempo, from) !== frame)
      throw new Error(`beat ${from} has moved, but the beats before it are played already`);
  }

  private expectPlayable(clip: Clip, scoreFrom: Beat, { clips }: Evening) {
    const { layer, sound, from, to, anchor } = clip;
    const name = `${sound} in ${layer} at beat ${from}`;
    if (!this.held.get(sound)?.isReady) throw new Error(`${name} is not loaded`);
    if (anchor > from) throw new Error(`${name} begins before its first beat`);
    if (to !== null && to <= from) throw new Error(`${name} ends before it begins`);
    const goesOn = clips.some(
      (old) => isOne(old, clip) && (old.to === null || old.to >= scoreFrom),
    );
    if (from < scoreFrom && !goesOn) throw new Error(`${name} starts in the past`);
  }
}

/** The same start of the same sound, whatever its end. */
const isOne = (a: Clip, b: Clip) =>
  a.layer === b.layer && a.sound === b.sound && a.from === b.from && a.anchor === b.anchor;

const endedAt = (clips: readonly Clip[], beat: Beat): Clip[] =>
  clips
    .filter(({ from }) => from < beat)
    .map((clip) => (clip.to === null || clip.to > beat ? { ...clip, to: beat } : clip));

function expectOneInEachLayer(clips: readonly Clip[]) {
  const inOrder = clips.toSorted((a, b) => a.from - b.from);
  for (const [i, { layer, sound, to }] of inOrder.entries()) {
    const next = inOrder.slice(i + 1).find((clip) => clip.layer === layer);
    if (next && (to === null || to > next.from))
      throw new Error(`${sound} and ${next.sound} are both in ${layer} at beat ${next.from}`);
  }
}

/** One that has begun stays in every score until it is over, as it was. */
function expectSameGestures({ from, gestures }: Score, sent: readonly Gesture[]) {
  for (const old of sent) {
    const isOn = old.at < from && old.at + old.beats > from;
    if (isOn && !gestures.some((gesture) => isSame(gesture, old)))
      throw new Error(`the gesture at beat ${old.at} changed after it began`);
  }
  for (const gesture of gestures) {
    if (sent.some((old) => isSame(gesture, old))) continue;
    if (gesture.at < from) throw new Error(`a gesture at beat ${gesture.at} starts in the past`);
    if (gesture.at >= from + GESTURES_AHEAD_BEATS)
      throw new Error(`a gesture at beat ${gesture.at} was sent too early`);
  }
}

import { SAMPLE_RATE } from '../core/jam/loops.ts';
import { EDGE_FRAMES, type StrandPlan } from './strand-plan.ts';

/** What is nearer than 20 ms cannot be on time any more. */
export const LEAD_FRAMES = 960;
/** A sound that has to leave at once does it in this window: 10 to 30 ms from now. */
const AT_ONCE_FRAMES = [480, 1440] as const;

/** Four months. A source that was told to stop can only be told a later time. */
const NEVER_S = 1e7;

const seconds = (frame: number) => frame / SAMPLE_RATE;
/** When a file starts or stops. A hair too early would put all of it between two samples, so it is a hair too late. */
const onFrame = (frame: number) => seconds(frame + 1 / 4096);

/** One sound that is scheduled, through a gain of its own that lets it come and go without a click. */
export class Strand {
  readonly plan: StrandPlan;
  readonly startFrame: number;
  /** It could not be whole on its line. */
  readonly isLate: boolean;
  private readonly source: AudioBufferSourceNode;
  private readonly level: AudioParam;
  /** Where it has faded in. */
  private readonly fullFrame: number;
  /** The end that was asked for last. What is asked too late comes a little later. */
  private wantedEnd = Infinity;
  /** Between these two it fades out. */
  private fadeFrame = Infinity;
  private goneFrame = Infinity;

  /** What should have started already starts as soon as it can, at the place where it would be by then. */
  constructor(output: AudioNode, buffer: AudioBuffer, plan: StrandPlan, nowFrame: number) {
    const { context } = output;
    const { lineFrame, readFrame, earlyFrames, loop } = plan;
    const lateFrames = Math.max(0, nowFrame + LEAD_FRAMES - (lineFrame - earlyFrames));
    const edgeFrames = EDGE_FRAMES[plan.layer];
    this.plan = plan;
    this.startFrame = lineFrame - earlyFrames + lateFrames;
    // Where a file starts whole there may be less than an edge before its first beat.
    this.fullFrame =
      this.startFrame + (lateFrames ? edgeFrames : Math.min(edgeFrames, earlyFrames));
    this.isLate = this.fullFrame > lineFrame;

    this.source = new AudioBufferSourceNode(context, {
      buffer,
      loop: loop !== null,
      ...(loop && { loopStart: seconds(loop[0]), loopEnd: seconds(loop[1]) }),
    });
    // A mono file would be heard on the left only: the worklets of the strip do not spread it.
    const gain = new GainNode(context, { gain: 0, channelCount: 2, channelCountMode: 'explicit' });
    this.level = gain.gain;
    this.source.connect(gain).connect(output);
    this.source.onended = () => {
      gain.disconnect();
      // The browser may keep the node for a while, but not the sound.
      this.source.buffer = null;
    };
    const readFrom = readFrame - earlyFrames + lateFrames;
    this.source.start(onFrame(this.startFrame), seconds(loop ? wrapped(readFrom, loop) : readFrom));
    this.level.setValueAtTime(0, seconds(this.startFrame));
    this.level.linearRampToValueAtTime(1, seconds(this.fullFrame));
    this.endAt(plan.endFrame, nowFrame);
  }

  get endFrame(): number {
    return this.wantedEnd;
  }

  isOver(nowFrame: number): boolean {
    return nowFrame >= this.goneFrame;
  }

  /** Whether its end can still be changed. */
  isFree(nowFrame: number): boolean {
    return this.fadeFrame > nowFrame + LEAD_FRAMES;
  }

  /** Silent from this frame on, or as soon as it can be. At Infinity it goes on. */
  endAt(endFrame: number, nowFrame: number): void {
    if (endFrame === this.wantedEnd || !this.isFree(nowFrame)) return;
    this.wantedEnd = endFrame;
    const edgeFrames = EDGE_FRAMES[this.plan.layer];
    const fadeFrame = Math.max(endFrame - edgeFrames, nowFrame + LEAD_FRAMES);
    this.fadeOut(fadeFrame, fadeFrame + edgeFrames);
  }

  /** Within 30 ms, wherever it is. */
  stop(nowFrame: number): void {
    const [fadeFrame, goneFrame] = AT_ONCE_FRAMES.map((frames) => nowFrame + frames);
    if (this.fadeFrame <= fadeFrame!) return;
    this.wantedEnd = goneFrame!;
    this.fadeOut(fadeFrame!, goneFrame!);
  }

  /** Only for one that has not started yet: it never does. */
  cancel(): void {
    this.wantedEnd = this.fadeFrame = this.goneFrame = -Infinity;
    this.source.stop();
  }

  private fadeOut(fadeFrame: number, goneFrame: number): void {
    if (fadeFrame <= this.startFrame) return this.cancel();
    const { level, fullFrame } = this;
    const changedFrame = Math.min(this.fadeFrame, fadeFrame);
    if (changedFrame < Infinity) level.cancelScheduledValues(seconds(changedFrame));
    if (changedFrame <= fullFrame) {
      // The end of fading in was taken away too. It comes back, as far as there is time for it.
      const topFrame = Math.min(fadeFrame, fullFrame);
      level.linearRampToValueAtTime(this.fadedIn(topFrame), seconds(topFrame));
    }
    if (fadeFrame < Infinity) {
      if (fadeFrame > fullFrame) level.setValueAtTime(1, seconds(fadeFrame));
      level.linearRampToValueAtTime(0, seconds(goneFrame));
    }
    this.source.stop(fadeFrame < Infinity ? onFrame(goneFrame) : NEVER_S);
    this.fadeFrame = fadeFrame;
    this.goneFrame = goneFrame;
  }

  private fadedIn(frame: number): number {
    const { startFrame, fullFrame } = this;
    return frame < fullFrame ? (frame - startFrame) / (fullFrame - startFrame) : 1;
  }
}

function wrapped(readFrame: number, [fromFrame, toFrame]: readonly [number, number]): number {
  return readFrame < toFrame
    ? readFrame
    : fromFrame + ((readFrame - fromFrame) % (toFrame - fromFrame));
}

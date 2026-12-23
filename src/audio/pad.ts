import { asShare } from '../core/lib/share.ts';
import { createEcho } from './echo.ts';
import { createFlanger } from './effects.ts';
import { createHighPass, NO_RESONANCE_DB, PARKED_HZ } from './filters.ts';
import { glide, settle } from './params.ts';

/** A thumb that rests around the middle changes nothing. */
const SILENT_SHARE = 0.08;
/** Quick enough to follow the thumb, slow enough not to click. */
const FOLLOW_S = 0.015;
const RESONANCE_DB = 6;
/** Left goes down to a rumble from the next room, right up to a small radio. */
const LOW_PASS_HZ = { from: 20_000, to: 200 };
const HIGH_PASS_HZ = { from: 20, to: 2000 };
/** The strongest feedback whose repeats still sound like the music. */
const SWIRL_FEEDBACK = 0.7;
const ECHO_WET = 0.8;
const ECHO_FEEDBACK = 0.6;

type Knob = 'lowPassHz' | 'lowPassQ' | 'highPassHz' | 'highPassQ' | EffectKnob;
type EffectKnob = 'swirl' | 'swirlFeedback' | 'echoSend' | 'echoWet' | 'echoFeedback';
type Settings = Readonly<Record<Knob, number>>;

/**
 * What a place on the pad does: low-pass to the left, high-pass to the right, echo above and flanger
 * below. `x` and `y` go from -1 to 1. A low-pass at `openHz` lets everything through.
 */
export function padSettings(x: number, y: number, openHz: number): Settings {
  const [left, right] = [pushed(-x), pushed(x)];
  const [up, down] = [pushed(y), pushed(-y)];
  const resonance = (push: number) => NO_RESONANCE_DB + (RESONANCE_DB - NO_RESONANCE_DB) * push;
  return {
    lowPassHz: left ? between(LOW_PASS_HZ, left) : openHz,
    lowPassQ: resonance(left),
    highPassHz: right ? between(HIGH_PASS_HZ, right) : PARKED_HZ,
    highPassQ: resonance(right),
    swirl: down,
    swirlFeedback: down * SWIRL_FEEDBACK,
    echoSend: up ? 1 : 0,
    echoWet: up * ECHO_WET,
    echoFeedback: up * ECHO_FEEDBACK,
  };
}

/** 0 inside the silent middle and 1 at the edge, with no jump in between. */
function pushed(towards: number): number {
  return asShare((towards - SILENT_SHARE) / (1 - SILENT_SHARE));
}

/** Equal distances on the pad are equal musical intervals. */
function between({ from, to }: { from: number; to: number }, push: number): number {
  return from * (to / from) ** push;
}

/** The listener's effects over the whole mix. */
export class Pad {
  readonly input: AudioNode;
  readonly output: AudioNode;
  /** Tells the echo how long a beat lasts from `atS` on. */
  readonly setBeat: (beatS: number, atS: number) => void;
  private readonly knobs: Readonly<Record<Knob, AudioParam>>;
  private readonly openHz: number;

  /** Needs `loadWorklets` first. */
  constructor(ctx: BaseAudioContext) {
    // The highest frequency there is, where the browser passes sound untouched.
    this.openHz = ctx.sampleRate / 2;
    const lowPass = new BiquadFilterNode(ctx, {
      type: 'lowpass',
      frequency: this.openHz,
      Q: NO_RESONANCE_DB,
    });
    const highPass = createHighPass(ctx);
    const flanger = createFlanger(ctx);
    const echo = createEcho(ctx);
    lowPass.connect(highPass).connect(flanger.node).connect(echo.input);

    this.input = lowPass;
    this.output = echo.output;
    this.setBeat = echo.setBeat;
    this.knobs = {
      lowPassHz: lowPass.frequency,
      lowPassQ: lowPass.Q,
      highPassHz: highPass.frequency,
      highPassQ: highPass.Q,
      swirl: flanger.wet,
      swirlFeedback: flanger.feedback,
      echoSend: echo.send,
      echoWet: echo.wet,
      echoFeedback: echo.feedback,
    };
  }

  move(x: number, y: number, nowS: number): void {
    this.turn(x, y, (param, target) => glide(param, target, nowS, FOLLOW_S));
  }

  /** Starts the way back to neutral now and arrives at `neutralAtS`. */
  release(nowS: number, neutralAtS: number): void {
    this.turn(0, 0, (param, target) => settle(param, target, nowS, neutralAtS));
  }

  private turn(x: number, y: number, move: (param: AudioParam, target: number) => void): void {
    const settings = padSettings(x, y, this.openHz);
    for (const knob of Object.keys(settings) as Knob[]) move(this.knobs[knob], settings[knob]);
  }
}

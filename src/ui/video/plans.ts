// How the picture of a film is laid out: where the figure stands, where the score lies and which way it runs.
import type { Point, Size } from '../lib/pad.ts';
import type { ScorePlan } from './drawing.ts';

/**
 * - `body`: the score, and the figure into which it runs. A note lights up at the line of now, where it still lies
 *   flat at its pitch, and then bends into the top of a cable of the figure: the body is the echo of the music.
 * - `score`: the score alone, with a line for now. What has sounded lies behind it.
 * - `figure`: the figure alone.
 */
export const LAYOUTS = ['body', 'score', 'figure'] as const;
export type Layout = (typeof LAYOUTS)[number];

export interface Plan {
  /** The room of the figure in the picture, in pixels. */
  readonly figure: (Point & Size) | null;
  readonly score: ScorePlan | null;
  /** How much of the score shows at each place of the picture, as a mask for CSS: what is to come is pale. */
  readonly fade: string;
}

/** So many bars are seen of what is to come: slow enough to read a note, and fast enough to see where the song goes. */
const AHEAD_BARS = 2;
/** In the picture of the score alone, now is so far from the edge at which the notes leave. */
const NOW_AT = 0.6;
/**
 * With a body, a line bends into its cable after it has sounded at now, for about so long in seconds: a beat of the
 * song, or two, or half of one, whichever is nearest. So the bead of a hit goes into the body on a beat, while the
 * next hit lights up in the score. Never for more than this share of what is seen of the score.
 */
const [JOIN_S, JOIN_MOST] = [0.45, 0.4];
/** What is to come shows this much, against what sounds. */
const PALE = 0.62;
/** Air around the picture, and below the score for the words, as shares of the shorter side. */
const [AIR, WORDS] = [0.03, 0.1];
/**
 * Reels, TikTok and Shorts lay their buttons and their caption over the lowest fifth of an upright film, and their bar
 * over the highest tenth. So its words stand between them. The figure alone fills the picture, and leaves this share of
 * the height to them above it.
 */
const HEAD = 0.18;
/** Beside each other, the body has this share of the width and the score begins here. On top of each other, of the height. */
const BESIDE = { body: 0.5, score: 0.53 };
const ABOVE = { body: 0.6, score: 0.32 };

/** How long a line needs from now into the body, for a song with such beats. */
export function joinOf(beatS: number, aheadS: number): number {
  return Math.min(beatS * 2 ** Math.round(Math.log2(JOIN_S / beatS)), JOIN_MOST * aheadS);
}

/** `barS` and `beatS` are how long a bar and a beat of the song are, in seconds: the score runs by them. */
export function planOf(
  layout: Layout,
  { width, height }: Size,
  barS: number,
  beatS: number = barS / 4,
): Plan {
  const short = Math.min(width, height);
  const [air, words] = [AIR * short, WORDS * short];
  const whole = { x: air, y: air, width: width - 2 * air, height: height - 2 * air };
  if (layout === 'figure') {
    const top = width < height ? HEAD * height : air;
    const figure = { ...whole, y: top, height: height - air - top };
    return { figure, score: null, fade: 'none' };
  }
  const aheadS = AHEAD_BARS * barS;
  const unit = short / 1080;
  const isWide = width >= height;
  const hasBody = layout === 'body';
  const joinS = hasBody ? joinOf(beatS, aheadS) : 0;
  const pale = `rgb(0 0 0 / ${PALE})`;
  if (isWide) {
    // Time runs from right to left, and high notes are above.
    const nowX = (hasBody ? BESIDE.score : NOW_AT) * width;
    const perS = (width - nowX) / aheadS;
    const now = { x: nowX, y: height - air - words };
    const score = {
      ...{ now, future: { x: 1, y: 0 }, across: { x: 0, y: air - now.y }, perS, aheadS, joinS },
      ...{ behindS: hasBody ? joinS : nowX / perS, unit },
    };
    const at = (100 * nowX) / width;
    // What has sounded shows in full, from the line of now on: into the body, or to where the score alone fades out.
    const past = hasBody ? '#000' : 'transparent, #000 22%';
    const fade = `linear-gradient(to right, ${past}, #000 ${at}%, ${pale} ${at}%, ${pale} 90%, rgb(0 0 0 / 0.2))`;
    const figure = hasBody ? { ...whole, width: BESIDE.body * width - air } : null;
    return { figure, score, fade };
  }
  // On a phone held upright the notes fall from above, low ones on the left, as on a piano that plays by itself.
  const nowY = (hasBody ? ABOVE.score : NOW_AT) * height;
  const perS = nowY / aheadS;
  const score = {
    ...{ now: { x: air, y: nowY }, future: { x: 0, y: -1 }, across: { x: width - 2 * air, y: 0 } },
    ...{ perS, aheadS, joinS, behindS: hasBody ? joinS : (height - nowY) / perS },
    unit,
  };
  const at = 100 * (1 - nowY / height);
  const past = hasBody ? '#000' : 'transparent 8%, #000 26%';
  const fade = `linear-gradient(to top, ${past}, #000 ${at}%, ${pale} ${at}%, ${pale} 92%, rgb(0 0 0 / 0.2))`;
  const top = (1 - ABOVE.body) * height;
  const figure = hasBody ? { ...whole, y: top, height: height - air - top } : null;
  return { figure, score, fade };
}

// How the picture of a film is laid out: where the figure stands, where the score lies and which way it runs.
import type { Point, Size } from '../lib/pad.ts';
import type { ScorePlan } from './drawing.ts';

/**
 * - `body`: the figure and the score that it plays. The score is what is to come, and the body is now: each line bends
 *   into the top of one of its cables just before it sounds.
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
 * A line leaves the score so long before it sounds, in seconds, to bend into the body. Never for more than this share
 * of what is seen of it: a song with very short bars would have no score left.
 */
const [JOIN_S, JOIN_MOST] = [0.9, 0.4];
/** What is to come shows this much, against what sounds. */
const PALE = 0.62;
/** Air around the picture, and below the score for the words, as shares of the shorter side. */
const [AIR, WORDS] = [0.03, 0.1];
/** Beside each other, the body has this share of the width and the score begins here. On top of each other, of the height. */
const BESIDE = { body: 0.5, score: 0.53 };
const ABOVE = { body: 0.6, score: 0.37 };

/** `barS` is how long a bar of the song is, in seconds: the score runs by it. */
export function planOf(layout: Layout, { width, height }: Size, barS: number): Plan {
  const short = Math.min(width, height);
  const [air, words] = [AIR * short, WORDS * short];
  const whole = { x: air, y: air, width: width - 2 * air, height: height - 2 * air };
  if (layout === 'figure') return { figure: whole, score: null, fade: 'none' };
  const aheadS = AHEAD_BARS * barS;
  const unit = short / 1080;
  const isWide = width >= height;
  const hasBody = layout === 'body';
  const joinS = hasBody ? Math.min(JOIN_S, JOIN_MOST * aheadS) : 0;
  const pale = `rgb(0 0 0 / ${PALE})`;
  if (isWide) {
    // Time runs from right to left, and high notes are above.
    const nowX = (hasBody ? BESIDE.score : NOW_AT) * width;
    const perS = (width - nowX) / (aheadS - joinS);
    const now = { x: nowX, y: height - air - words };
    const score = {
      ...{ now, future: { x: 1, y: 0 }, across: { x: 0, y: air - now.y }, perS, aheadS, joinS },
      ...{ behindS: hasBody ? 0 : nowX / perS, hasNowLine: !hasBody, unit },
    };
    const at = (100 * nowX) / width;
    const fade = hasBody
      ? `linear-gradient(to right, #000 ${at - 6}%, ${pale} ${at + 10}%, ${pale} 90%, rgb(0 0 0 / 0.2))`
      : `linear-gradient(to right, transparent, #000 22%, #000 ${at}%, ${pale} ${at}%, ${pale} 90%, rgb(0 0 0 / 0.2))`;
    const figure = hasBody ? { ...whole, width: BESIDE.body * width - air } : null;
    return { figure, score, fade };
  }
  // On a phone held upright the notes fall from above, low ones on the left, as on a piano that plays by itself.
  const nowY = (hasBody ? ABOVE.score : NOW_AT) * height;
  const perS = nowY / (aheadS - joinS);
  const score = {
    ...{ now: { x: air, y: nowY }, future: { x: 0, y: -1 }, across: { x: width - 2 * air, y: 0 } },
    ...{ perS, aheadS, joinS, behindS: hasBody ? 0 : (height - nowY) / perS },
    ...{ hasNowLine: !hasBody, unit },
  };
  const at = 100 * (1 - nowY / height);
  const fade = hasBody
    ? `linear-gradient(to top, #000 ${at + 6}%, ${pale} ${at + 16}%, ${pale} 92%, rgb(0 0 0 / 0.2))`
    : `linear-gradient(to top, transparent 8%, #000 26%, #000 ${at}%, ${pale} ${at}%, ${pale} 92%, rgb(0 0 0 / 0.2))`;
  const top = (1 - ABOVE.body) * height;
  const figure = hasBody ? { ...whole, y: top, height: height - air - top } : null;
  return { figure, score, fade };
}

// Which variation comes next, and what the listener can make of it before its turn.
import { baseOf, dealHand, openingOf, type Deal } from './hand.ts';
import {
  diceFor,
  drawStay,
  nextStyle,
  openingStyle,
  steadyDiceFor,
  type Random,
} from './journey.ts';
import { PARTS, type Pack, type Part, type SoundId, type StyleId } from './loops.ts';
import type { Hand, JamState, Shown, Variation } from './state.ts';
import { swapped } from './swap.ts';

/** What is known of tonight before anything is dealt. */
type Tonight = Pick<JamState, 'pack' | 'seed' | 'nights' | 'locked' | 'taps' | 'chapters'>;

/** Of the variations that were shown in one place, so many are remembered. */
const MOST_SEEN = 12;

/** The styles that may be played: those that are locked in, as far as the pack has them. */
function allowedIn({ pack, locked }: Pick<JamState, 'pack' | 'locked'>): readonly StyleId[] {
  const styles = pack.styles.filter((style) => locked.includes(style));
  return styles.length ? styles : pack.styles;
}

export const isAllowed = (
  state: Pick<JamState, 'pack' | 'locked'>,
  { style }: { readonly style: StyleId },
): boolean => allowedIn(state).includes(style);

export const canOpen = (pack: Pack, hand: Hand, sounds: ReadonlySet<SoundId>): boolean =>
  openingOf(pack, hand).every((id) => sounds.has(id));

const shown = ({ style, hand }: Variation): Shown => ({
  ...{ style, hand, tapped: false },
  ...{ seen: [{ style, hand }], at: 0 },
});

/** What follows the last chapter, or what opens. Null when too little is at hand for any style. */
export function dealNext(tonight: Tonight, atHand: ReadonlySet<SoundId>): Shown | null {
  const { chapters } = tonight;
  // Too little of a style can be there, as long as the Mac is away.
  let styles = allowedIn(tonight);
  while (styles.length) {
    const style = styleFrom(tonight, styles)!;
    const deal = dealOf(tonight, style, [], atHand);
    const hand = dealHand(deal, diceFor(tonight, 'hand', chapters.length));
    if (hand) return shown({ style, hand });
    styles = styles.filter((other) => other !== style);
  }
  return null;
}

function styleFrom(tonight: Tonight, styles: readonly StyleId[]): StyleId | undefined {
  const { nights, chapters, locked } = tonight;
  if (!chapters.length) return openingStyle({ styles, nights }, steadyDiceFor(tonight, 'opening'));
  const route = chapters.map(({ style }) => style);
  const since = route.findLastIndex((style) => style !== route.at(-1)) + 1;
  const stay = drawStay(locked.length > 0, steadyDiceFor(tonight, 'stay', since));
  const journey = { styles, nights, route, areLocked: locked.length > 0 };
  return nextStyle(journey, stay, diceFor(tonight, 'style', route.length));
}

const dealOf = (
  { pack, nights, chapters: past }: Tonight,
  style: StyleId,
  seen: readonly Variation[],
  atHand: ReadonlySet<SoundId>,
): Deal => ({ pack, nights, style, past, seen, atHand });

// ===== What the listener makes of it =====

/** Another variation of the same genre, or the one that was shown before. Null when there is none. */
export function browsed(
  tonight: Tonight,
  { style, hand, seen, at }: Shown,
  step: 1 | -1,
  atHand: ReadonlySet<SoundId>,
): Shown | null {
  const { pack } = tonight;
  const known = seen[at + step];
  if (known) {
    const isThere = canOpen(pack, known.hand, atHand);
    return isThere ? { ...known, tapped: true, seen, at: at + step } : null;
  }
  if (step < 0) return null;
  const other = dealHand(
    dealOf(tonight, style, seen, atHand),
    diceFor(tonight, 'hand', tonight.chapters.length),
  );
  if (!other || baseOf(pack, other) === baseOf(pack, hand)) return null;
  const all = [...seen, { style, hand: other }].slice(-MOST_SEEN);
  return { style, hand: other, tapped: true, seen: all, at: all.length - 1 };
}

/** The same variation with another song for one part. Null when no other one fits. */
export function withSwap(
  tonight: Tonight,
  { style, hand, swapped: before = [], seen, at }: Shown,
  part: Part,
  atHand: ReadonlySet<SoundId>,
): Shown | null {
  const deal = dealOf(tonight, style, seen, atHand);
  const order: Random = steadyDiceFor(tonight, 'order', PARTS.indexOf(part));
  const other = swapped(deal, hand, part, order, diceFor(tonight, 'tap', 0));
  if (!other) return null;
  const now = { style, hand: other, swapped: [...new Set([...before, part])] };
  return { ...now, tapped: true, seen: seen.with(at, now), at };
}

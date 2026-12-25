// Which variation comes next, and what the listener can make of it before its turn.
import { baseOf, basesOf, dealHand, openingOf, type Deal } from './hand.ts';
import {
  diceFor,
  drawStay,
  nextSpot,
  openingSpot,
  spotAmong,
  stayedFor,
  steadyDiceFor,
  type Random,
  type Spot,
} from './journey.ts';
import { homesIn, PARTS, type Home, type Pack, type Part, type SoundId } from './loops.ts';
import type { Hand, JamState, Shown, Variation } from './state.ts';
import { swapped } from './swap.ts';

/** What is known of tonight before anything is dealt. */
type Tonight = Pick<JamState, 'pack' | 'seed' | 'nights' | 'locked' | 'taps' | 'chapters'>;

/** Of the variations that were shown in one place, so many are remembered: more than a genre has songs. */
const MOST_SEEN = 40;

export const isAllowed = (
  { pack, locked }: Pick<JamState, 'pack' | 'locked'>,
  { style }: Pick<Home, 'style'>,
): boolean => locked.includes(style) || !pack.styles.some((each) => locked.includes(each));

/** Where the DJ may go: to the genres that are locked in, as far as the pack has them. */
const spotsIn = (tonight: Tonight): readonly Spot[] =>
  homesIn(tonight.pack)
    .filter((home) => isAllowed(tonight, home))
    .map((home) => ({ ...home, songs: basesOf(tonight.pack, home).length }));

export const canOpen = (pack: Pack, hand: Hand, sounds: ReadonlySet<SoundId>): boolean =>
  openingOf(pack, hand).every((id) => sounds.has(id));

/** What follows the last chapter, or what opens. Null when too little is at hand for any genre. */
export function dealNext(tonight: Tonight, atHand: ReadonlySet<SoundId>): Shown | null {
  const dealt = dealAmong(tonight, spotsIn(tonight), [], atHand, (spots) => goTo(tonight, spots));
  return dealt && { ...dealt, tapped: false, seen: [dealt], at: 0 };
}

function goTo(tonight: Tonight, spots: readonly Spot[]): Spot | undefined {
  const { nights, chapters: route, locked } = tonight;
  if (!route.length) return openingSpot({ spots, nights }, steadyDiceFor(tonight, 'opening'));
  const { style } = route.at(-1)!;
  const since = route.length - stayedFor(route, (home) => home.style === style);
  const areLocked = locked.length > 0;
  const stay = drawStay(areLocked, steadyDiceFor(tonight, 'stay', since));
  const random = diceFor(tonight, 'style', route.length);
  return nextSpot({ spots, nights, route, areLocked }, stay, random);
}

/**
 * A variation where the DJ wants to go. As long as the Mac is away too little of it can be there, and then it goes where it
 * would go if it did not know the place. What was shown last is never dealt again.
 */
function dealAmong(
  tonight: Tonight,
  spots: readonly Spot[],
  seen: readonly Variation[],
  atHand: ReadonlySet<SoundId>,
  choose: (spots: readonly Spot[]) => Spot | undefined,
): Variation | null {
  const spot = choose(spots);
  if (!spot) return null;
  const { pack, chapters } = tonight;
  const { style, room } = spot;
  const hand = dealHand(
    dealOf(tonight, { style, room }, seen, atHand),
    diceFor(tonight, 'hand', chapters.length),
  );
  const last = seen.at(-1);
  if (hand && !(last && baseOf(pack, hand) === baseOf(pack, last.hand)))
    return { style, room, hand };
  const others = spots.filter((other) => other !== spot);
  return dealAmong(tonight, others, seen, atHand, choose);
}

const dealOf = (
  { pack, nights, chapters: past }: Tonight,
  { style, room }: Home,
  seen: readonly Variation[],
  atHand: ReadonlySet<SoundId>,
): Deal => ({ pack, nights, style, room, past, seen, atHand });

// ===== What the listener makes of it =====

/**
 * Another variation of the same genre, or the one that was shown before. Null when there is none. What was shown here counts
 * as if it had been played, so whoever goes on comes through all the tempos of the genre.
 */
export function browsed(
  tonight: Tonight,
  { style, seen, at }: Shown,
  step: 1 | -1,
  atHand: ReadonlySet<SoundId>,
): Shown | null {
  const { pack, chapters } = tonight;
  const known = seen[at + step];
  if (known) {
    const isThere = canOpen(pack, known.hand, atHand);
    return isThere ? { ...known, tapped: true, seen, at: at + step } : null;
  }
  if (step < 0) return null;
  const own = spotsIn({ ...tonight, locked: [style] });
  const route = [...chapters, ...seen];
  const other = dealAmong(tonight, own, seen, atHand, (spots) =>
    spotAmong(spots, route, diceFor(tonight, 'style', route.length)),
  );
  if (!other) return null;
  const all = [...seen, other].slice(-MOST_SEEN);
  return { ...other, tapped: true, seen: all, at: all.length - 1 };
}

/** The same variation with another song for one part. Null when no other one fits. */
export function withSwap(
  tonight: Tonight,
  { style, room, hand, swapped: before = [], seen, at }: Shown,
  part: Part,
  atHand: ReadonlySet<SoundId>,
): Shown | null {
  const deal = dealOf(tonight, { style, room }, seen, atHand);
  const order: Random = steadyDiceFor(tonight, 'order', PARTS.indexOf(part));
  const other = swapped(deal, hand, part, order, diceFor(tonight, 'tap', 0));
  if (!other) return null;
  const now = { style, room, hand: other, swapped: [...new Set([...before, part])] };
  return { ...now, tapped: true, seen: seen.with(at, now), at };
}

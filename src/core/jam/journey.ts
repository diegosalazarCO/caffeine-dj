// Where the DJ goes tonight: which style opens, which one follows, how long it stays, and what the last nights have to do
// with it. Nothing here follows a timetable, so no two nights take the same way.
import { partWay } from '../lib/share.ts';
import { drawnInTurn, seededRandom } from '../lib/random.ts';
import { STYLE, type RoomId, type SoundId, type StyleId } from './loops.ts';
import type { Night } from './ports.ts';

export type Random = () => number;

/** The same whole numbers always give the same dice. So a night can be replayed, and a tap changes only what follows it. */
export const diceOf = (...numbers: readonly number[]): Random =>
  seededRandom(numbers.reduce((mixed, n) => Math.imul(mixed ^ n, 0x01000193), 0x811c9dc5));

/** One of the options. Nothing when none of them has a chance. */
export const draw = <T>(
  options: readonly T[],
  chanceOf: (option: T) => number,
  random: Random,
): T | undefined =>
  drawnInTurn(
    options.filter((option) => chanceOf(option) > 0),
    chanceOf,
    random,
  )[0];

const TASTES = ['groove', 'sing', 'thin', 'break', 'carry', 'guest', 'drop', 'cut'] as const;
/** Some nights sing more, some break more, and some like one way into the next style. */
export type Temper = Readonly<Record<(typeof TASTES)[number], number>>;
const TEMPER = [0.6, 1.5] as const;

export function temperOf(seed: number): Temper {
  const random = diceOf(seed);
  const factors = TASTES.map((taste) => [taste, partWay(...TEMPER, random())]);
  return Object.fromEntries(factors) as Temper;
}

export interface Journey {
  /** The ones that can be played. */
  readonly styles: readonly StyleId[];
  readonly nights: readonly Night[];
  /** The styles of tonight, up to the one that plays. */
  readonly route: readonly StyleId[];
}

/** How little a style wants to open again that opened last night, the night before, or the one before that. */
const OPENED = [0.03, 0.25, 0.6];

export function openingStyle(
  { styles, nights }: Omit<Journey, 'route'>,
  random: Random,
): StyleId | undefined {
  const chanceOf = (style: StyleId) =>
    OPENED[nights.findIndex(({ route }) => route[0] === style)] ?? 1;
  return draw(styles, chanceOf, random);
}

/** After so many styles in one room the DJ has to go to the other, and how gladly it does so before. */
const STAY: Readonly<Record<RoomId, { readonly most: number; readonly leaves: number }>> = {
  fast: { most: 5, leaves: 0.5 },
  slow: { most: 2, leaves: 1.5 },
};
/** The change of tempo is the largest there is, so it needs so many styles between two of them. */
const LEAST_STAY = 2;
/** A style is as welcome as any other after so many others. */
const RESTED_AFTER = 4;
const NEW_TONIGHT = 1.6;
/** Not nothing: with few styles there may be no other way. */
const KNOWN_WAY = 1e-6;
/** So many styles make a beginning that somebody would recognise, in so many nights. */
const BEGINNING = 3;
const NIGHTS_REMEMBERED = 10;

/** Nothing when there is no other style than the one that plays. */
export function nextStyle({ styles, nights, route }: Journey, random: Random): StyleId | undefined {
  const now = route.at(-1)!;
  const others = styles.filter((style) => style !== now);
  const roomOf = (style: StyleId) => STYLE[style].room;
  const stay = route.length - 1 - route.findLastIndex((style) => roomOf(style) !== roomOf(now));
  const { most, leaves } = STAY[roomOf(now)];
  const doorTo = (style: StyleId) => {
    if (roomOf(style) === roomOf(now)) return stay >= most ? 0 : 1;
    return stay < LEAST_STAY ? 0 : leaves;
  };
  const chanceOf = (style: StyleId) => {
    const last = route.lastIndexOf(style);
    const gone = last < 0 ? NEW_TONIGHT : Math.min(1, (route.length - last) / RESTED_AFTER) ** 2;
    const heat = 1.15 - Math.abs(STYLE[style].heat - STYLE[now].heat);
    return isKnown([...route, style], nights) ? KNOWN_WAY : gone * heat;
  };
  return (
    draw(others, (style) => chanceOf(style) * doorTo(style), random) ??
    // A pack with one style in a room has no choice but to leave it early.
    draw(others, chanceOf, random)
  );
}

/** Whether a night that begins like this would begin as one of the last ones did. */
function isKnown(route: readonly StyleId[], nights: readonly Night[]): boolean {
  if (route.length !== BEGINNING) return false;
  return nights
    .slice(0, NIGHTS_REMEMBERED)
    .some((night) => route.every((style, i) => night.route[i] === style));
}

/** From and to how many phrases of 8 bars a style stays, so that it lasts two minutes, more or less, in both rooms. */
const LENGTHS: Readonly<Record<RoomId, readonly [number, number]>> = {
  fast: [6, 11],
  slow: [5, 8],
};
/** The first change comes soon, so that everybody hears that this is not one recording. */
const FIRST_LENGTH = [4, 6] as const;

export function drawLength(style: StyleId, isFirst: boolean, random: Random): number {
  const [least, most] = isFirst ? FIRST_LENGTH : LENGTHS[STYLE[style].room];
  return least + Math.floor(random() * (most - least + 1));
}

/** How little the DJ wants a loop that was heard last night, the night before, or the one before that. */
const HEARD = [0.05, 0.2, 0.5];
const USED_TONIGHT = 0.08;

/** The chance of each loop to be dealt: things that were just heard rest. */
export function freshness(
  nights: readonly Night[],
  tonight: ReadonlySet<SoundId>,
): (id: SoundId) => number {
  const heard = nights.slice(0, HEARD.length).map(({ sounds }) => new Set(sounds));
  return (id) =>
    (HEARD[heard.findIndex((sounds) => sounds.has(id))] ?? 1) *
    (tonight.has(id) ? USED_TONIGHT : 1);
}

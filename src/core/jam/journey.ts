// Where the DJ goes tonight: which style opens, which one follows, how long it stays, and what the last nights have to do
// with it. Nothing here follows a timetable, so no two nights take the same way.
import { partWay } from '../lib/share.ts';
import { drawnInTurn, seededRandom } from '../lib/random.ts';
import { LOOP_BEATS, ROOMS, SAMPLE_RATE, STYLE, type SoundId, type StyleId } from './loops.ts';
import type { Night } from './ports.ts';

export type Random = () => number;

/** The same whole numbers always give the same dice. So a night can be replayed, and a tap changes only what follows it. */
export const diceOf = (...numbers: readonly number[]): Random =>
  seededRandom(numbers.reduce((mixed, n) => Math.imul(mixed ^ n, 0x01000193), 0x811c9dc5));

/** Tells the dice of one place in the night from each other. */
const FOR = {
  ...{ opening: 1, style: 2, stay: 3, hand: 4, length: 5, phrase: 6, way: 7, effect: 8 },
  ...{ tap: 9, order: 10 },
} as const;
type Purpose = keyof typeof FOR;
interface Tonight {
  readonly seed: number;
  readonly taps: number;
}
/** The number of taps is part of these, so that a tap changes what comes after it, and the same taps give the same. */
export const diceFor = ({ seed, taps }: Tonight, what: Purpose, place: number): Random =>
  diceOf(seed, taps, FOR[what], place);
/** These stay as they are all night, whatever is tapped. */
export const steadyDiceFor = ({ seed }: Pick<Tonight, 'seed'>, what: Purpose, place = 0): Random =>
  diceOf(seed, FOR[what], place);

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
  /** The ones that may be played: all of the pack, or those that are locked in. */
  readonly styles: readonly StyleId[];
  readonly nights: readonly Night[];
  /** The style of each variation of tonight, up to the one that plays. */
  readonly route: readonly StyleId[];
  /** The listener locked these styles in, so they want to hear each of them. */
  readonly areLocked?: boolean;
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

/** The styles one after the other, each only once for as long as it stays. */
export const genresOf = (route: readonly StyleId[]): readonly StyleId[] =>
  route.filter((style, i) => style !== route[i - 1]);

/** From and to how many variations a genre stays: with some locked in, the listener wants to hear all of them soon. */
const STAY = [3, 5] as const;
const STAY_AMONG_LOCKED = [2, 4] as const;
export const drawStay = (isAmongLocked: boolean, random: Random): number =>
  wholeFrom(isAmongLocked ? STAY_AMONG_LOCKED : STAY, random);

const wholeFrom = ([least, most]: readonly [number, number], random: Random): number =>
  least + Math.floor(random() * (most - least + 1));

/** A style is as welcome as any other after so many others. */
const RESTED_AFTER = 4;
const NEW_TONIGHT = 1.6;
/** Another tempo and another key are the largest change there is. */
const OTHER_ROOM = 0.6;
/** So many styles make a beginning that somebody would recognise, in so many nights. */
const BEGINNING = 3;
/** Turns count for so many rounds. If they counted all night, one that is locked in late would have to catch up. */
const TURNS_COUNTED = 2;
const NIGHTS_REMEMBERED = 10;

/**
 * The style of the next variation: mostly the same one, for `stay` variations, and then one that is near. Of those that are
 * locked in, one that had the fewest turns lately comes first, or two that are near each other would leave out a third.
 */
export function nextStyle(
  { styles, nights, route, areLocked = false }: Journey,
  stay: number,
  random: Random,
): StyleId | undefined {
  const now = route.at(-1)!;
  const others = styles.filter((style) => style !== now);
  const stayed = route.length - 1 - route.findLastIndex((style) => style !== now);
  if (styles.includes(now) && (stayed < stay || !others.length)) return now;

  const genres = genresOf(route);
  const lately = genres.slice(-TURNS_COUNTED * styles.length);
  const turnsOf = (style: StyleId) => lately.filter((genre) => genre === style).length;
  const fewest = Math.min(...others.map(turnsOf));
  const due = areLocked ? others.filter((style) => turnsOf(style) === fewest) : others;
  const isFree = (style: StyleId) => !isKnown([...genres, style], nights);
  const isNear = (style: StyleId) => STYLE[now].near.includes(style);
  const wishes: readonly ((style: StyleId) => boolean)[] = [
    (style) => isNear(style) && isFree(style),
    isFree,
    isNear,
    () => true,
  ];
  const options = wishes.map((isWanted) => due.filter(isWanted)).find(({ length }) => length);
  const chanceOf = (style: StyleId) => {
    const last = genres.lastIndexOf(style);
    const gone = last < 0 ? NEW_TONIGHT : Math.min(1, (genres.length - last) / RESTED_AFTER) ** 2;
    return gone * (STYLE[style].room === STYLE[now].room ? 1 : OTHER_ROOM);
  };
  return draw(options ?? [], chanceOf, random);
}

/** Whether a night that begins like this would begin as one of the last ones did. */
function isKnown(genres: readonly StyleId[], nights: readonly Night[]): boolean {
  if (genres.length !== BEGINNING) return false;
  return nights
    .slice(0, NIGHTS_REMEMBERED)
    .some(({ route }) => genresOf(route).slice(0, BEGINNING).join() === genres.join());
}

/** From and to how many seconds a variation lasts, in whole phrases. */
const LENGTH_S = [78, 124] as const;
/** The first change comes soon, so that everybody hears that this is not one recording. */
const FIRST_LENGTH_S = [54, 84] as const;

/** In phrases of 8 bars. */
export function drawLength(style: StyleId, isFirst: boolean, random: Random): number {
  const phraseS = (LOOP_BEATS * ROOMS[STYLE[style].room].beatFrames) / SAMPLE_RATE;
  const [least, most] = isFirst ? FIRST_LENGTH_S : LENGTH_S;
  return wholeFrom([Math.ceil(least / phraseS), Math.floor(most / phraseS)], random);
}

/** How little the DJ wants a loop that was heard last night, the night before, or the one before that. */
const HEARD = [0.05, 0.2, 0.5];
/** For a loop that was used once tonight. More uses share it, and it comes back bit by bit over so many variations. */
const USED_TONIGHT = 0.08;
const RESTED_LOOP_AFTER = 8;
/** With the same drums again nobody would hear that anything has changed. Far below all others, also below a tired one. */
const USED_JUST_NOW = 0.0001;

/** The chance of each loop to be dealt: things that were just heard rest. `tonight` has the latest variation last. */
export function freshness(
  nights: readonly Night[],
  tonight: readonly ReadonlySet<SoundId>[],
): (id: SoundId) => number {
  const heard = nights.slice(0, HEARD.length).map(({ sounds }) => new Set(sounds));
  const tonightOf = (id: SoundId) => {
    if (tonight.at(-1)?.has(id)) return USED_JUST_NOW;
    const uses = tonight.filter((sounds) => sounds.has(id)).length;
    if (!uses) return 1;
    const ago = tonight.length - tonight.findLastIndex((sounds) => sounds.has(id));
    return (USED_TONIGHT / uses) * Math.min(1, ago / RESTED_LOOP_AFTER) ** 2;
  };
  return (id) => (HEARD[heard.findIndex((sounds) => sounds.has(id))] ?? 1) * tonightOf(id);
}

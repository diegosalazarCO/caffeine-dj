// Where the DJ goes tonight: which genre opens in which tempo, which ones follow, how long they stay, and what the last
// nights have to do with it. Nothing here follows a timetable, so no two nights take the same way.
import { partWay } from '../lib/share.ts';
import { drawnInTurn, seededRandom } from '../lib/random.ts';
import {
  bpmOf,
  isOneHome,
  LOOP_BEATS,
  STYLE,
  type Home,
  type RoomId,
  type SoundId,
  type StyleId,
} from './loops.ts';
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

/** Somewhere to go. */
export interface Spot extends Home {
  /** So many can be the base of a variation there. */
  readonly songs: number;
}
export interface Journey {
  /** Where the DJ may go: everywhere that the pack has, or only the genres that are locked in. */
  readonly spots: readonly Spot[];
  readonly nights: readonly Night[];
  /** The variations of tonight, up to the one that plays. */
  readonly route: readonly Home[];
  /** The listener locked these genres in, so they want to hear each of them. */
  readonly areLocked?: boolean;
}
const stylesIn = (spots: readonly Spot[]): readonly StyleId[] => [
  ...new Set(spots.map(({ style }) => style)),
];

/** How little a style wants to open again that opened last night, the night before, or the one before that. */
const OPENED = [0.03, 0.25, 0.6];

export function openingSpot(
  { spots, nights }: Pick<Journey, 'spots' | 'nights'>,
  random: Random,
): Spot | undefined {
  const chanceOf = (style: StyleId) =>
    OPENED[nights.findIndex(({ route }) => route[0] === style)] ?? 1;
  const opening = draw(stylesIn(spots), chanceOf, random);
  return draw(
    spots.filter(({ style }) => style === opening),
    (spot) => pullOf(spot, []),
    random,
  );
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

/** For how many variations it has been like this, up to the latest. */
export const stayedFor = (route: readonly Home[], isSo: (home: Home) => boolean): number =>
  route.length - 1 - route.findLastIndex((home) => !isSo(home));

/**
 * Where the next variation is: mostly in the same genre, for `stay` variations, and then in one that is near. A tempo that
 * came only for the last variation of a genre would be gone at once, so it does not come.
 */
export function nextSpot(journey: Journey, stay: number, random: Random): Spot | undefined {
  const { spots, route } = journey;
  const now = route.at(-1)!;
  const isSame = ({ style }: Home) => style === now.style;
  const left = spots.every(isSame) ? Infinity : stay - stayedFor(route, isSame);
  const goesOn = left > 0 && spots.some(isSame);
  const style = goesOn ? now.style : nextStyle(journey, random);
  const own = spots.filter((spot) => spot.style === style);
  if (goesOn && left < LEAST_IN_TEMPO) return nearest(own, now.room);
  return spotAmong(own, route, random);
}

/** A style is as welcome as any other after so many others. */
const RESTED_AFTER = 4;
const NEW_TONIGHT = 1.6;
/** For one that does not have the tempo that plays. Another tempo and another key are the largest change there is. */
const OTHER_ROOM = 0.6;
/** So many styles make a beginning that somebody would recognise, in so many nights. */
const BEGINNING = 3;
/** Turns count for so many rounds. If they counted all night, one that is locked in late would have to catch up. */
const TURNS_COUNTED = 2;
const NIGHTS_REMEMBERED = 10;

/**
 * Another genre, rather one that is near. Of those that are locked in, one that had the fewest turns lately comes first, or
 * two that are near each other would leave out a third.
 */
function nextStyle(
  { spots, nights, route, areLocked = false }: Journey,
  random: Random,
): StyleId | undefined {
  const now = route.at(-1)!;
  const styles = stylesIn(spots);
  const others = styles.filter((style) => style !== now.style);
  const genres = genresOf(route.map(({ style }) => style));
  const lately = genres.slice(-TURNS_COUNTED * styles.length);
  const turnsOf = (style: StyleId) => lately.filter((genre) => genre === style).length;
  const fewest = Math.min(...others.map(turnsOf));
  const due = areLocked ? others.filter((style) => turnsOf(style) === fewest) : others;
  const isFree = (style: StyleId) => !isKnown([...genres, style], nights);
  const isNear = (style: StyleId) => STYLE[now.style].near.includes(style);
  // Two that are near each other could go on in turn for half an hour. Of those that are locked in, each has its turn anyway.
  const isBack = (style: StyleId) => !areLocked && style === genres.at(-2);
  const wishes: readonly ((style: StyleId) => boolean)[] = [
    (style) => isNear(style) && isFree(style) && !isBack(style),
    (style) => isNear(style) && isFree(style),
    isFree,
    isNear,
    () => true,
  ];
  const options = wishes.map((isWanted) => due.filter(isWanted)).find(({ length }) => length);
  const chanceOf = (style: StyleId) => {
    const last = genres.lastIndexOf(style);
    const gone = last < 0 ? NEW_TONIGHT : Math.min(1, (genres.length - last) / RESTED_AFTER) ** 2;
    const hasTempo = spots.some((spot) => isOneHome(spot, { style, room: now.room }));
    return gone * (hasTempo ? 1 : OTHER_ROOM);
  };
  return draw(options ?? [], chanceOf, random);
}

/** A genre stays in one tempo for so many variations at least. */
const LEAST_IN_TEMPO = 2;
/** So much rather a new genre begins in the tempo that plays than in another one: one thing changes at a time. */
const ONE_THING = 3;
/** The chances of a tempo halve so many times in each octave that it is away, which is with every 9 %. */
const NEAR_POWER = 8;
/** For a tempo on the side that the last one was on. */
const TURNING_BACK = 0.35;

/**
 * In which of its tempos a genre goes on after this route, or begins. A new genre that does not have the tempo that plays
 * begins in the nearest one. A move goes rather to a neighbour than far, and rather on than back. With as many songs
 * everywhere, going on and moving are even, and nobody stays until the songs of a tempo come round again.
 */
export function spotAmong(
  own: readonly Spot[],
  route: readonly Home[],
  random: Random,
): Spot | undefined {
  const now = route.at(-1)!;
  const here = own.find(({ room }) => room === now.room);
  const others = own.filter((spot) => spot !== here);
  if (!here || !others.length) return nearest(own, now.room);
  const isNew = here.style !== now.style;
  const stayed = stayedFor(route, (home) => isOneHome(home, here));
  if (!isNew && stayed < LEAST_IN_TEMPO) return here;

  const before = route.findLast(({ room }) => room !== now.room);
  const cameUp = before ? Math.sign(octavesUp(before.room, now.room)) : 0;
  const wayTo = ({ room }: Spot) => {
    const up = octavesUp(now.room, room);
    const isBack = cameUp !== 0 && Math.sign(up) !== cameUp;
    return 2 ** (-NEAR_POWER * Math.abs(up)) * (isBack ? TURNING_BACK : 1);
  };
  const allWays = others.reduce((sum, spot) => sum + wayTo(spot), 0);
  const past = route.slice(0, route.length - stayed);
  const staying = isNew ? ONE_THING : stayed < here.songs ? 1 : 0;
  const chanceOf = (spot: Spot) =>
    pullOf(spot, past) * (spot === here ? staying : wayTo(spot) / allWays);
  return draw(own, chanceOf, random);
}

const octavesUp = (from: RoomId, to: RoomId): number => Math.log2(bpmOf(to) / bpmOf(from));

const nearest = (own: readonly Spot[], room: RoomId): Spot | undefined => {
  const distanceOf = (spot: Spot) => Math.abs(octavesUp(room, spot.room));
  return own.toSorted((a, b) => distanceOf(a) - distanceOf(b))[0];
};

/** Many songs pull more than few. Where each of them was the base about once tonight, it is a quarter. */
function pullOf(spot: Spot, route: readonly Home[]): number {
  const turns = route.filter((home) => isOneHome(home, spot)).length;
  return Math.sqrt(spot.songs) / (1 + turns / spot.songs) ** 2;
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
export function drawLength(room: RoomId, isFirst: boolean, random: Random): number {
  const phraseS = (LOOP_BEATS * 60) / bpmOf(room);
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

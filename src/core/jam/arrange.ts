// What a phrase sounds like: its kind, its two halves and its end.
import { fitsOver, isOneSong } from './hand.ts';
import { draw, type Random } from './journey.ts';
import {
  BAR_BEATS,
  DRUM_LAYERS,
  isInBed,
  LAYERS_OF,
  LOOP_BEATS,
  PAD_LAYERS,
  type PadLayer,
  type SoundId,
} from './loops.ts';
import type { Beat } from './score.ts';
import {
  carries,
  changesBetween,
  drumsIn,
  HALF_BEATS,
  heldIn,
  isOut,
  isOver,
  isSameStack,
  isSilent,
  lastIn,
  layersIn,
  optionsOver,
  settle,
  sinceWhen,
  stackBefore,
  stacksOf,
  type Options,
  type Scene,
} from './stacks.ts';
import type { Ending, Line, PhraseKind, Stack } from './state.ts';

/**
 * Every 4 or 8 bars something changes, and on a line two layers at most: more at once sounds like another song. Exempt are a
 * drop or a cut, the way into another variation up to its own bed, and the hinge.
 */
const LONGEST_STILL_BEATS = 8 * BAR_BEATS;
const MOST_CHANGES = 2;
/** So long a voice sings at most, and then it rests for so long at least. */
const LONGEST_VOICE_BEATS = 16 * BAR_BEATS;
const VOICE_REST_BEATS = 8 * BAR_BEATS;
/** Whoever hears no voice for so long gets one, if one fits. */
const VOICE_DUE_BEATS = 32 * BAR_BEATS;

/** A phrase that has no place in time yet. */
export interface Draft {
  readonly kind: PhraseKind;
  readonly beats: number;
  readonly bed: string;
  /** From which beat of the phrase on each stack sounds. The first one is 0. */
  readonly steps: readonly (readonly [beat: number, stack: Stack])[];
  readonly ending: Ending;
}

// ===== Kinds of phrases =====

/** Without the first four it is no groove: they are what people dance to. */
const CORE = ['kick', 'hats', 'bass', 'band'] as const;

/** What makes a stack one of a kind. The rest is chance. */
interface Shape {
  /** These sound wherever they can. */
  readonly needs: readonly PadLayer[];
  /** These do not, unless the listener wants them. */
  readonly never: readonly PadLayer[];
  /** How often each of the others is there, for one time without it. */
  readonly odds: Readonly<Partial<Record<PadLayer, number>>>;
  /** What else has to be so. */
  readonly isIt?: (stack: Stack, before: Stack) => boolean;
  /** A voice can do with a single drum, or with none. */
  readonly isBare?: true;
}
type Common = 'groove' | 'sing' | 'thin' | 'break' | 'peak';

const hasLead = ({ riff, voice }: Stack): boolean => (riff ?? voice) !== undefined;
const isThin = (stack: Stack): boolean =>
  layersIn(stack).length > 2 && layersIn(stack).length < 6 && CORE.some((layer) => !stack[layer]);

/** The first half of each kind. */
const FIRST: Readonly<Record<Common, Shape>> = {
  // Percussion or a riff over it also makes a break possible: only what is there already can carry one.
  groove: { needs: CORE, never: ['voice'], odds: { snare: 5, perc: 1.8, riff: 1.4 } },
  sing: {
    needs: ['kick', 'bass', 'voice'],
    never: ['riff'],
    odds: { snare: 4, hats: 8, perc: 0.7, band: 8 },
    isIt: ({ voice }) => voice !== undefined,
  },
  thin: {
    needs: [],
    never: ['voice'],
    odds: { snare: 0.6, hats: 1.2, perc: 1, riff: 1.5 },
    isIt: isThin,
  },
  // Kick and bass go first, and what is left thins out in the second half.
  break: {
    needs: ['band'],
    never: ['kick', 'bass'],
    odds: { hats: 1.5, riff: 2, voice: 2 },
    isBare: true,
  },
  peak: { needs: [...CORE, 'snare'], never: [], odds: { perc: 3, riff: 3, voice: 5 } },
};
const SECOND: Readonly<Record<Common, Shape>> = {
  groove: FIRST.groove,
  sing: FIRST.sing,
  // It fills up again.
  thin: { needs: [], never: ['voice'], odds: { kick: 3, hats: 2, bass: 2, band: 2 } },
  break: {
    needs: ['band'],
    never: ['kick', 'bass'],
    odds: { snare: 0.1, perc: 0.4 },
    isIt: (stack, before) => hasLead(stack) && drumsIn(stack) <= Math.max(1, drumsIn(before) - 1),
    isBare: true,
  },
  peak: { needs: CORE, never: [], odds: { snare: 5, perc: 2 } },
};
/** One change is better heard than two. */
const CHANCE_OF_CHANGES = [0.4, 1, 0.6];

/** Where a stack is drawn: the beat is that of the scene. */
interface Place {
  readonly bed: string;
  readonly voices: readonly (SoundId | undefined)[];
  readonly mostChanges: number;
  /** Up to where it will go on at least. */
  readonly end: Beat;
}

/** All that can follow, and what may follow by the rules: none of these stands still for too long, or has a voice alone. */
function stacksAt(scene: Scene, { bed, voices, mostChanges, end }: Place, shape: Shape) {
  const { pack, at, lines } = scene;
  const before = stackBefore(scene);
  const options = optionsOver(scene, bed, at, before, voices);
  const stillSince = sinceWhen(lines, ({ stack }) => isSameStack(stack, before));
  const mustMove = end - stillSince > LONGEST_STILL_BEATS;
  const isMoved = (stack: Stack) => !mustMove || !isSameStack(stack, before);
  const isSung = (stack: Stack) => shape.isBare || hasBeatUnder(stack, options);
  const isOfKind = (stack: Stack) => isShaped(shape, options, stack, before);
  const within = (most: number) => stacksOf(pack, options, before, most).filter(carries);
  const isBest = (stack: Stack) => isMoved(stack) && isSung(stack) && isOfKind(stack);
  // After a silence there is nothing that could go on.
  const best = within(isSilent(before) ? Infinity : mostChanges).filter(isBest);
  return { before, options, isMoved, isSung, isBest, within, best };
}

/**
 * One of the stacks that can follow. Where the listener holds so much that no stack is of this kind, or none keeps the
 * smaller rules, these give way one after the other. Nothing when nothing can sound.
 */
function drawStack(scene: Scene, place: Place, shape: Shape, random: Random): Stack | undefined {
  const { before, options, isMoved, isSung, isBest, within, best } = stacksAt(scene, place, shape);
  const chanceOf = chancesAfter(scene, shape);
  if (best.length) return draw(best, chanceOf, random);
  // Whatever cannot go on has to leave, however much it is, as when the bed of the last variation takes its riff along.
  const leaving = PAD_LAYERS.filter((layer) => !options[layer].includes(before[layer])).length;
  const near = within(Math.max(place.mostChanges, leaving));
  const wishes: readonly ((stack: Stack) => boolean)[] = [
    isBest,
    (stack) => isMoved(stack) && isSung(stack),
    isMoved,
    () => true,
  ];
  const found = wishes.map((isWanted) => near.filter(isWanted)).find(({ length }) => length > 0);
  if (found) return draw(found, chanceOf, random);
  // A voice alone has to rest, and then it is quiet until the drums are back.
  const all = stacksOf(scene.pack, options, before, Infinity).filter((stack) =>
    layersIn(stack).some((layer) => layer !== 'voice'),
  );
  const sizeOf = (stack: Stack) => layersIn(stack).length;
  return (
    draw(all.filter(carries), chanceOf, random) ?? all.toSorted((a, b) => sizeOf(b) - sizeOf(a))[0]
  );
}

/** Where no stack is quite of a kind, the closest ones are the likeliest. */
const NEEDED = 8;
/** One loop for another in the same layer is a change that has to last, or it sounds like a mistake. */
const SWAPPED_AGAIN = 0.03;
const SWAP_LASTS_BEATS = 16 * BAR_BEATS;

/** A song on the card has to be heard. One that the listener chose comes as soon as it may, and all others give way. */
const CHOSEN = 100;

/** Whether this loop is of the song that the card names for its layer. The bed always comes, so it does not count here. */
function isNamed({ pack, choice }: Scene, layer: PadLayer, sound: SoundId): boolean {
  const first = isInBed(layer) ? undefined : choice[layer][0];
  return first !== undefined && isOneSong(pack, sound, first);
}

/** Whether the variation has a song for this layer that nobody has heard yet. */
function isUnheard(scene: Scene, layer: PadLayer): boolean {
  const { choice, lines, since } = scene;
  if (isInBed(layer) || !choice[layer].length) return false;
  return !lines.some(({ from, stack }) => {
    const sound = stack[layer];
    return from >= since && sound !== undefined && isNamed(scene, layer, sound);
  });
}

/** The layers whose song the listener chose and has not heard yet. */
const chosenIn = (scene: Scene): readonly PadLayer[] =>
  scene.swapped.flatMap((part) => LAYERS_OF[part]).filter((layer) => isUnheard(scene, layer));

/** What has to come soon. Drums and hats come by themselves. */
function dueIn(scene: Scene): readonly PadLayer[] {
  // After one phrase it is time for a riff and percussion, before the bed changes once more.
  const isLate = scene.at >= scene.since + LOOP_BEATS;
  const isDue = {
    // A break needs a band and something over it that is there already.
    band: isPeakNear(scene),
    riff: isPeakNear(scene) || (isLate && isUnheard(scene, 'riff')),
    perc: isPeakNear(scene) || (isLate && isUnheard(scene, 'perc')),
    voice: isVoiceDue(scene),
  };
  return (['band', 'riff', 'perc', 'voice'] as const).filter((layer) => isDue[layer]);
}

/** How much more gladly than usual the DJ takes a loop, because it is due, or its song was chosen and not heard yet. */
function waitsOf(scene: Scene): (layer: PadLayer, sound: SoundId) => number {
  const [chosen, due] = [chosenIn(scene), dueIn(scene)];
  return (layer, sound) => {
    if (!isInBed(layer) && !isNamed(scene, layer, sound)) return 1;
    if (chosen.includes(layer)) return CHOSEN;
    return due.includes(layer) ? NEEDED : 1;
  };
}

function chancesAfter(scene: Scene, shape: Shape): (stack: Stack) => number {
  const { lines, at } = scene;
  const waitOf = waitsOf(scene);
  const before = stackBefore(scene);
  const oddsOf = (layer: PadLayer): number => {
    if (shape.needs.includes(layer)) return NEEDED;
    return shape.never.includes(layer) ? 1 / NEEDED : (shape.odds[layer] ?? 1);
  };
  const isYoung = (layer: PadLayer) =>
    at - sinceWhen(lines, ({ stack }) => (stack[layer] ?? before[layer]) === before[layer]) <
    SWAP_LASTS_BEATS;
  return (stack) => {
    const chances = PAD_LAYERS.map((layer) => {
      const [now, last] = [stack[layer], before[layer]];
      const isSwap = now !== undefined && last !== undefined && now !== last;
      const odds = now ? oddsOf(layer) * waitOf(layer, now) : 1;
      return odds * (isSwap && isYoung(layer) ? SWAPPED_AGAIN : 1);
    });
    const changes = CHANCE_OF_CHANGES[changesBetween(before, stack)] ?? 1;
    return chances.reduce((product, chance) => product * chance, changes);
  };
}

const canHave = (options: Options, layer: PadLayer): boolean =>
  options[layer].some((sound) => sound !== undefined);

function isShaped(
  { needs, never, isIt }: Shape,
  options: Options,
  stack: Stack,
  before: Stack,
): boolean {
  return (
    needs.every((layer) => stack[layer] || !canHave(options, layer)) &&
    never.every((layer) => !stack[layer] || !options[layer].includes(undefined)) &&
    (isIt?.(stack, before) ?? true)
  );
}

/** A voice over one drum alone sounds forgotten. */
const hasBeatUnder = (stack: Stack, options: Options): boolean =>
  !stack.voice ||
  drumsIn(stack) >= Math.min(2, DRUM_LAYERS.filter((layer) => canHave(options, layer)).length);

// ===== Which kind =====

const COMMON = { groove: 2, sing: 3, thin: 0.9, break: 3.2 } as const;
const AGAIN = 0.35;
/** From one peak to the next break: so many phrases at least, and at most. */
const PEAK_RESTS = 2;
const PEAK_DUE = 8;

/** Phrases since the last peak, or all of tonight. */
export function sincePeak({ phrases }: Scene): number {
  const music = phrases.filter(({ kind }) => kind !== 'hinge');
  return music.length - 1 - music.findLastIndex(({ kind }) => kind === 'peak');
}

/** So late a phrase leads up to the next break already. */
const isPeakNear = (scene: Scene): boolean => sincePeak(scene) >= PEAK_DUE - 2;

/** Whether kick and bass can leave, and a riff or a voice carries on over the band. Not against the will of the listener. */
export function canBreak(scene: Scene): boolean {
  const { holds, at, phrases } = scene;
  // A break ends with a stop, and two of them within 8 bars would be heard as a mistake.
  if (phrases.at(-1)?.ending === 'stop') return false;
  const before = stackBefore(scene);
  const isHeld = (layer: PadLayer) => heldIn(holds, layer, at, before) !== undefined;
  const isFree = !isOut(holds, 'band', at) && !isHeld('kick') && !isHeld('bass');
  const bed = bedNow(scene);
  const canRiff = riffsOver(scene, bed).length > 0 && !isOut(holds, 'riff', at);
  return isFree && (canRiff || canSingOver(scene, bed)) && isInReach(scene, 'break');
}

/** Whether a phrase of this kind is no more than two changes away. */
const isInReach = (scene: Scene, kind: Common): boolean =>
  stacksAt(scene, placeOf(scene, bedNow(scene), kind), FIRST[kind]).best.length > 0;

/** Where there is a voice that was sung over these very bars, no other one. */
function voicesOver({ pack, choice }: Scene, bed: string): readonly SoundId[] {
  const all = choice.voice.filter((id) => fitsOver(pack, id, bed));
  const own = all.filter((id) => pack.loops.get(id)?.bed === bed);
  return own.length ? own : all;
}
const riffsOver = ({ pack, choice }: Scene, bed: string) =>
  choice.riff.filter((id) => fitsOver(pack, id, bed));

/** Beats since the last voice, or since the start of the night. 0 while one sings. */
const voiceRest = ({ lines, at }: Scene): number =>
  Math.max(0, at - sinceWhen(lines, ({ stack }) => !stack.voice));

const isVoiceDue = (scene: Scene): boolean => voiceRest(scene) >= VOICE_DUE_BEATS;

/** Whether a voice may sound for a whole phrase from here on. */
export function canSing(scene: Scene): boolean {
  const { lines, holds, at } = scene;
  const before = stackBefore(scene);
  if (isOut(holds, 'voice', at) || heldIn(holds, 'riff', at, before)) return false;
  // A night begins rested.
  if (!lastIn(lines, 'voice')) return true;
  if (!before.voice) return voiceRest(scene) >= VOICE_REST_BEATS;
  const since = sinceWhen(lines, ({ stack }) => stack.voice !== undefined);
  return at + LOOP_BEATS - since <= LONGEST_VOICE_BEATS;
}

const canSingOver = (scene: Scene, bed: string): boolean =>
  voicesOver(scene, bed).length > 0 && canSing(scene);

function drawKind(scene: Scene, { left, noBreak }: Order, random: Random): Common {
  const last = scene.phrases.at(-1)?.kind;
  if (last === 'break') return 'peak';
  const isDue = sincePeak(scene) >= PEAK_DUE;

  const mayBreak = left > 1 && (isDue || !noBreak) && canBreak(scene);
  if (mayBreak && isDue) return 'break';
  const sings = canSingOver(scene, bedNow(scene)) && isInReach(scene, 'sing');
  if (sings && isVoiceDue(scene)) return 'sing';
  // The next variation is on its way, so this one ends with its feet on the ground.
  const canGroove = isInReach(scene, 'groove');
  if (left === 1 && last !== 'groove' && canGroove) return 'groove';
  const isPossible = {
    groove: canGroove,
    sing: sings,
    // It takes away what a break or a voice that is due would come in over.
    thin: !['thin', 'turn', 'open'].includes(last!) && !isVoiceDue(scene) && !isPeakNear(scene),
    break: mayBreak && sincePeak(scene) >= PEAK_RESTS,
  };
  const kinds = ['groove', 'sing', 'thin', 'break'] as const;
  // A voice that the listener chose needs a phrase to sing in, and a riff needs one without a voice.
  const chosen = chosenIn(scene);
  const wishFor = (kind: (typeof kinds)[number]) =>
    chosen.includes(kind === 'sing' ? 'voice' : 'riff') ? NEEDED : 1;
  const chanceOf = (kind: (typeof kinds)[number]) =>
    isPossible[kind]
      ? COMMON[kind] * scene.temper[kind] * (kind === last ? AGAIN : 1) * wishFor(kind)
      : 0;
  return draw(kinds, chanceOf, random) ?? 'thin';
}

// ===== The bed =====

/** The bed that goes on, or the first one of a new hand. One that the listener put in stays as long as they want it. */
function bedNow({ pack, lines, choice, holds, at, since }: Scene): string {
  const last = lines.at(-1);
  const isHeld = ({ bed }: Line) =>
    sinceWhen(lines, (line) => line.bed === bed) >= since &&
    holds.some(
      ({ layer, sound, until }) =>
        sound && until > at && isInBed(layer) && isOver(pack, layer, sound, bed),
    );
  if (last && (choice.beds.includes(last.bed) || isHeld(last))) return last.bed;
  return choice.beds[0] ?? last!.bed;
}

/** Phrases for which a bed plays before the other one of its song takes over, and how gladly it does so then. */
const BED_LASTS = 2;
const OTHER_BED = 0.6;
const OTHER_BED_AT_PEAK = 0.75;

/** The other bed, where it is time for it. */
function drawOtherBed(scene: Scene, kind: Common, random: Random): string | undefined {
  const { lines, choice, at } = scene;
  const now = bedNow(scene);
  const age = (at - sinceWhen(lines, ({ bed }) => bed === now)) / LOOP_BEATS;
  const isOld = now === lines.at(-1)?.bed && choice.beds.includes(now) && age >= BED_LASTS;
  const other = choice.beds.find((bed) => bed !== now);
  if (!isOld || !other || kind === 'break') return undefined;
  // Some voices and riffs fit only one of the two. While nobody has heard them, the bed goes where they can come in.
  const unheard = (['riff', 'voice'] as const).filter((layer) => isUnheard(scene, layer));
  const comingOver = (bed: string) =>
    unheard.filter((layer) => choice[layer].some((id) => fitsOver(scene.pack, id, bed))).length;
  const gain = comingOver(other) - comingOver(now);
  if (gain) return gain > 0 ? other : undefined;
  return random() < (kind === 'peak' ? OTHER_BED_AT_PEAK : OTHER_BED) ? other : undefined;
}

// ===== One phrase =====

/** Where one phrase has to lead to another, it leaves less to chance. */
export interface Order {
  /** Phrases up to the end of the variation, with this one. */
  readonly left: number;
  readonly kind?: Common;
  readonly ending?: Ending;
  /** What the phrase after this one will end with. */
  readonly notEnding?: Ending;
  /** The last phrase may have to lead up to a drop, and it cannot right after a break. Only a peak that is overdue comes first. */
  readonly noBreak?: boolean;
  /** The voice that came as a guest goes on. */
  readonly voiceStays?: boolean;
}

export function drawPhrase(scene: Scene, order: Order, random: Random): Draft {
  const kind = order.kind ?? drawKind(scene, order, random);
  const [bed, first] = drawFirstHalf(scene, kind, order.voiceStays ?? false, random);
  const later = halfWay(scene, bed, first);
  const second = drawSecondHalf(later, kind, bed, random);
  return {
    ...{ kind, bed, beats: LOOP_BEATS },
    steps: [
      [0, first],
      [HALF_BEATS, second],
    ],
    ending:
      order.ending ??
      (kind === 'break' ? 'stop' : drawEnding(scene, second, order.notEnding, random)),
  };
}

/** For the first half of a phrase. */
function placeOf(scene: Scene, bed: string, kind: Common, voiceStays = false): Place {
  const { voice } = stackBefore(scene);
  const voices = canSing(scene) ? voicesOver(scene, bed) : [];
  // A guest goes on, even where the bed has a voice of its own.
  const isStaying =
    voiceStays && voice && scene.choice.voice.includes(voice) && fitsOver(scene.pack, voice, bed);
  return {
    bed,
    voices: isStaying && canSing(scene) ? [voice] : [undefined, ...voices],
    // Everything comes back at once. That is what a drop is.
    mostChanges: kind === 'peak' ? Infinity : MOST_CHANGES,
    end: scene.at + HALF_BEATS,
  };
}

function drawFirstHalf(
  scene: Scene,
  kind: Common,
  voiceStays: boolean,
  random: Random,
): readonly [bed: string, stack: Stack] {
  const [now, other] = [bedNow(scene), drawOtherBed(scene, kind, random)];
  const place = (bed: string) => placeOf(scene, bed, kind, voiceStays);
  const before = stackBefore(scene);
  // What the listener put in does not have to make room.
  const isFree = (['riff', 'voice'] as const).every((layer) => {
    const held = heldIn(scene.holds, layer, scene.at, before);
    return !held || !other || fitsOver(scene.pack, held, other);
  });
  const canChange = other && isFree && stacksAt(scene, place(other), FIRST[kind]).best.length > 0;
  const bed = canChange ? other : now;
  // Nothing can be drawn when the listener took out everything.
  const stack =
    drawStack(scene, place(bed), FIRST[kind], random) ??
    settle(scene, before, bed, scene.at, before);
  return [bed, stack];
}

/** The same scene 4 bars later, when this has sounded meanwhile. */
function halfWay(scene: Scene, bed: string, stack: Stack): Scene {
  const { at, lines } = scene;
  return { ...scene, at: at + HALF_BEATS, lines: [...lines, { from: at, stack, bed, anchor: at }] };
}

/** In bar 5 a layer may come, go or be swapped: rather after a regular stretch, and hardly after a restless one. */
function drawSecondHalf(scene: Scene, kind: Common, bed: string, random: Random): Stack {
  const before = stackBefore(scene);
  // A voice that sings goes on to the end of its phrase, and in a break one may come in.
  const voices = kind === 'break' && canSing(scene) ? voicesOver(scene, bed) : [];
  const place: Place = {
    ...{ bed, mostChanges: MOST_CHANGES },
    voices: before.voice ? [before.voice] : [undefined, ...voices],
    end: scene.at + HALF_BEATS,
  };
  const stack = () => drawStack(scene, place, SECOND[kind], random);
  const stillSince = sinceWhen(scene.lines, (line) => isSameStack(line.stack, before));
  const gap = evenGap(scene);
  const chance = gap === null ? 0.5 : gap === HALF_BEATS ? 0.2 : 0.85;
  const mustDraw =
    kind === 'break' || place.end - stillSince > LONGEST_STILL_BEATS || chosenIn(scene).length > 0;
  return (
    ((mustDraw || random() < chance) && stack()) || settle(scene, before, bed, scene.at, before)
  );
}

/** The distance between the last two changes, if it was the same as the one before. */
function evenGap({ lines }: Scene): number | null {
  const changes: Beat[] = [];
  for (let i = lines.length - 1; i > 0 && changes.length < 3; i--)
    if (!isSameStack(lines[i]!.stack, lines[i - 1]!.stack)) changes.push(lines[i]!.from);
  const [last = 0, middle = 0, first = 0] = changes;
  return changes.length === 3 && last - middle === middle - first ? last - middle : null;
}

/** What a stack becomes from a beat of the phrase on, given the one before it. */
export type Step = readonly [beat: number, wish: (before: Stack) => Stack];

/** Wishes as they will be heard: after the will of the listener, after the rules, and never the same stack for too long. */
export function settled(
  scene: Scene,
  bed: string,
  beats: number,
  wishes: readonly Step[],
  random: Random,
): Draft['steps'] {
  let now = scene;
  return wishes.map(([beat, wish], i) => {
    const at = scene.at + beat;
    now = { ...now, at };
    const before = stackBefore(now);
    let stack = settle(now, wish(before), bed, at, before);
    const end = scene.at + (wishes[i + 1]?.[0] ?? beats);
    const stillSince = sinceWhen(now.lines, (line) => isSameStack(line.stack, before));
    if (isSameStack(stack, before) && end - stillSince > LONGEST_STILL_BEATS) {
      const voices = [before.voice];
      stack =
        drawStack(now, { bed, voices, mostChanges: MOST_CHANGES, end }, FIRST.groove, random) ??
        stack;
    }
    now = { ...now, lines: [...now.lines, { from: at, stack, bed, anchor: at }] };
    return [beat, stack] as const;
  });
}

// ===== Endings =====

const ENDINGS = { none: 3, gap: 1, lift: 1.2, hats: 0.8, stutter: 0.8, throw: 1 } as const;

/** Never the one that was heard last, so that it does not become a habit. */
export function drawEnding(
  { phrases }: Scene,
  stack: Stack,
  not: Ending | undefined,
  random: Random,
): Ending {
  const last = phrases.findLast(({ ending }) => ending !== 'none')?.ending;
  const { kick, hats, ...others } = stack;
  const drums = drumsIn(stack);
  const music = layersIn(stack).length - drums;
  const isPossible = {
    ...{ none: true, stutter: true, throw: true },
    gap: drums > 0 && music > 0,
    lift: kick !== undefined && drums > 1 && layersIn(others).length > 0,
    hats: kick !== undefined && hats !== undefined && music > 0,
  };
  const endings = ['none', 'gap', 'lift', 'hats', 'stutter', 'throw'] as const;
  const chanceOf = (ending: (typeof endings)[number]) =>
    isPossible[ending] && (ending === 'none' || (ending !== last && ending !== not))
      ? ENDINGS[ending]
      : 0;
  return draw(endings, chanceOf, random) ?? 'none';
}

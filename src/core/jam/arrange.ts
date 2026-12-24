// What a phrase sounds like: its kind, its two halves and its end. The rules of the music are filters here, not chances:
// a stack that breaks one of them is never among the options.
import { bedOf, fitsOver, isOneSong, roomOf, type Choice } from './hand.ts';
import { draw, type Random, type Temper } from './journey.ts';
import {
  BAR_BEATS,
  LOOP_BEATS,
  PAD_LAYERS,
  type Pack,
  type PadLayer,
  type RoomId,
  type SoundId,
  type StyleId,
} from './loops.ts';
import type { Beat } from './score.ts';
import type { Ending, Hold, Line, Phrase, PhraseKind, Stack, Way } from './state.ts';

export const HALF_BEATS = LOOP_BEATS / 2;
/** The two bars between two tempos, in which band, bass and shakers ring on. */
export const HINGE_BEATS = 2 * BAR_BEATS;
/** The new bed waits until the echo of the old key is gone. That takes this long, and usually it waits twice as long. */
const QUICK_BED_BEATS = 2 * BAR_BEATS;
/** The same loops go on for 16 bars at most, and so does a voice. Then it rests for 8 bars at least. */
const LONGEST_STILL_BEATS = 16 * BAR_BEATS;
const LONGEST_VOICE_BEATS = 16 * BAR_BEATS;
const VOICE_REST_BEATS = 8 * BAR_BEATS;
/** Whoever hears no voice for so long gets one, if one fits. */
const VOICE_DUE_BEATS = 32 * BAR_BEATS;

/** All that the DJ looks at when it decides what comes next. */
export interface Scene {
  readonly pack: Pack;
  readonly style: StyleId;
  readonly room: RoomId;
  readonly temper: Temper;
  /** The loops of the hand that can sound now. */
  readonly choice: Choice;
  readonly ready: ReadonlySet<SoundId>;
  readonly holds: readonly Hold[];
  /** What was heard and written so far. Empty only before the first phrase. */
  readonly lines: readonly Line[];
  /** All phrases of tonight. */
  readonly phrases: readonly Phrase[];
  /** Where the next phrase begins. */
  readonly at: Beat;
}

/** A phrase that has no place in time yet. */
export interface Draft {
  readonly kind: PhraseKind;
  readonly beats: number;
  readonly bed: string;
  /** From which beat of the phrase on each stack sounds. The first one is 0. */
  readonly steps: readonly (readonly [beat: number, stack: Stack])[];
  readonly ending: Ending;
}

const NOTHING: Stack = {};

/** Leaves out layers without a sound. */
const stackOf = (layers: { readonly [layer in PadLayer]?: SoundId | undefined }): Stack =>
  Object.fromEntries(Object.entries(layers).filter(([, sound]) => sound !== undefined));

const isSameStack = (a: Stack, b: Stack): boolean =>
  PAD_LAYERS.every((layer) => a[layer] === b[layer]);

export const isSilent = (stack: Stack): boolean => PAD_LAYERS.every((layer) => !stack[layer]);

/**
 * Whether this can stand alone for some bars. A band without drums needs something over it: by itself it is 5 to 11 LU
 * below the whole stack, and a quiet one sounds as if the music had stopped.
 */
export const carries = ({ drums, bass, band, riff, voice }: Stack): boolean =>
  drums !== undefined || (band !== undefined && (riff ?? voice ?? bass) !== undefined);

/** Since which beat this has been so, up to the last line. */
function sinceWhen(lines: readonly Line[], isSo: (line: Line) => boolean): Beat {
  const other = lines.findLastIndex((line) => !isSo(line));
  return lines[other + 1]?.from ?? Infinity;
}

/** What was heard in this layer last. It can be silent by now. */
export const lastIn = (lines: readonly Line[], layer: PadLayer): SoundId | undefined =>
  lines.findLast(({ stack }) => stack[layer])?.stack[layer];

const stackBefore = ({ lines }: Scene): Stack => lines.at(-1)?.stack ?? NOTHING;

// ===== What the listener decided =====

export const isOut = (holds: readonly Hold[], layer: PadLayer, at: Beat): boolean =>
  holds.some((hold) => hold.layer === layer && hold.sound === null && hold.until > at);

/** Whether what the listener put in is in this stack. Bass and band stay when the bed changes: they change with it. */
export function isKept({ layer, sound }: Hold, stack: Stack): boolean {
  if (sound === null) return false;
  return layer === 'bass' || layer === 'band' ? stack[layer] !== undefined : stack[layer] === sound;
}

/**
 * The loop that the listener put into a layer, while it sounds. Once it had to go, because the DJ went on to where it does
 * not fit, it does not come back by itself.
 */
export const heldIn = (
  holds: readonly Hold[],
  layer: PadLayer,
  at: Beat,
  before: Stack,
): SoundId | undefined =>
  holds.some((hold) => hold.layer === layer && hold.until > at && isKept(hold, before))
    ? before[layer]
    : undefined;

/**
 * What becomes of a wish once the listener and the rules have had their say. Something always sounds, except after the
 * listener took out the last layer.
 */
export function settle(scene: Scene, wish: Stack, bed: string, at: Beat, before: Stack): Stack {
  const { pack, holds, room, ready } = scene;
  const stack: Partial<Record<PadLayer, SoundId>> = { ...wish };
  const held = (layer: PadLayer) => {
    const own = heldIn(holds, layer, at, before);
    const isPart = layer === 'bass' || layer === 'band';
    const sound = own && isPart ? bedOf(pack, bed)[layer] : own;
    return sound && roomOf(pack, sound) === room && isOver(pack, layer, sound, bed)
      ? sound
      : undefined;
  };
  for (const layer of PAD_LAYERS) {
    const mine = held(layer);
    if (isOut(holds, layer, at)) delete stack[layer];
    else if (mine) stack[layer] = mine;
    // The other half of the old bed can have made room for something else by now.
    if (stack[layer] && !ready.has(stack[layer])) delete stack[layer];
  }
  if (stack.voice && stack.riff) delete stack[held('riff') ? 'voice' : 'riff'];
  if (stack.drums && stack.shakers && isOneSong(pack, stack.drums, stack.shakers))
    delete stack[held('shakers') ? 'drums' : 'shakers'];
  return isSilent(stack) ? somethingFor(scene, bed, at, before) : stack;
}

/** Bass and band have to be those of the bed, a voice or a riff has to fit it. */
function isOver(pack: Pack, layer: PadLayer, sound: SoundId, bed: string): boolean {
  if (layer === 'bass' || layer === 'band') return bedOf(pack, bed)[layer] === sound;
  return fitsOver(pack, sound, bed);
}

/** The lightest first: it only has to keep the time until the next phrase. */
const FILLERS: readonly PadLayer[] = ['shakers', 'band', 'drums', 'bass', 'riff'];

/** One layer that keeps the music going where nothing else is left. */
function somethingFor(scene: Scene, bed: string, at: Beat, before: Stack): Stack {
  const { pack, choice, holds } = scene;
  const sounds: { readonly [layer in PadLayer]?: SoundId | undefined } = {
    shakers: spareBeat(scene, 'shakers'),
    drums: spareBeat(scene, 'drums'),
    ...bedOf(pack, bed),
    riff: choice.riffs.find((id) => fitsOver(pack, id, bed)),
  };
  const canSound = (layer: PadLayer) => {
    const sound = sounds[layer];
    return sound !== undefined && scene.ready.has(sound) && !isOut(holds, layer, at);
  };
  const free = FILLERS.find(canSound);
  if (free) return stackOf({ [free]: sounds[free] });
  // The listener took out the last layer, so it is quiet until the drums come back.
  if (isSilent(before)) return NOTHING;
  // A voice that was left alone has to rest. The drums are always the first to come back.
  return stackOf({ drums: sounds.drums });
}

/** Drums or shakers for where nothing else is left: if need be, any that are decoded and have this tempo. */
export function spareBeat(scene: Scene, layer: 'drums' | 'shakers'): SoundId | undefined {
  const { pack, room, ready } = scene;
  const isSpare = (id: SoundId) => {
    const loop = pack.loops.get(id);
    return loop?.layer === layer && loop.room === room;
  };
  return beatIn(scene, layer) ?? [...ready].find(isSpare);
}

/** Between two styles the hand of the new one may have none for the bed of the old one. */
const spareRiff = ({ pack, ready }: Scene, bed: string): SoundId | undefined =>
  [...ready].find((id) => pack.loops.get(id)?.layer === 'riff' && fitsOver(pack, id, bed));

/** The drums or shakers that go on: the last ones, if they belong to the chapter. */
function beatIn({ lines, choice }: Scene, layer: 'drums' | 'shakers'): SoundId | undefined {
  const last = lastIn(lines, layer);
  return last && choice[layer].includes(last) ? last : choice[layer][0];
}

// ===== Kinds of phrases =====

const COMMON = { groove: 2, sing: 3, thin: 0.9, break: 2.2 } as const;
const AGAIN = 0.35;
/** From one peak to the next break: so many phrases at least, and at most. */
const PEAK_RESTS = 2;
const PEAK_DUE = 9;

const lastPhrase = ({ phrases }: Scene): Phrase | undefined => phrases.at(-1);

/** Phrases since the last peak, or all of tonight. */
export function sincePeak({ phrases }: Scene): number {
  const music = phrases.filter(({ kind }) => kind !== 'hinge');
  return music.length - 1 - music.findLastIndex(({ kind }) => kind === 'peak');
}

/** Whether everything but the band and a riff or a voice can leave. Not against the will of the listener. */
export function canBreak(scene: Scene): boolean {
  const { holds, at } = scene;
  const isHeld = (layer: PadLayer) => heldIn(holds, layer, at, stackBefore(scene)) !== undefined;
  const isFree = !isOut(holds, 'band', at) && !isHeld('drums') && !isHeld('bass');
  return isFree && hasLead(scene, bedNow(scene));
}

const voicesOver = ({ pack, choice }: Scene, bed: string) =>
  choice.voices.filter((id) => fitsOver(pack, id, bed));
const riffsOver = ({ pack, choice }: Scene, bed: string) =>
  choice.riffs.filter((id) => fitsOver(pack, id, bed));

/** Beats since the last voice, or since the start of the night. 0 while one sings. */
const voiceRest = ({ lines, at }: Scene): number =>
  Math.max(0, at - sinceWhen(lines, ({ stack }) => !stack.voice));

/** Whether a voice may sound from `at` on for a whole phrase. */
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

const canRiff = (scene: Scene, bed: string): boolean =>
  riffsOver(scene, bed).length > 0 && !isOut(scene.holds, 'riff', scene.at);
const canSingOver = (scene: Scene, bed: string): boolean =>
  voicesOver(scene, bed).length > 0 && canSing(scene);
/** Something that can carry a break over this band. */
const hasLead = (scene: Scene, bed: string): boolean =>
  canRiff(scene, bed) || canSingOver(scene, bed);

/** `left`: phrases up to the end of the chapter, with this one. */
function drawKind(scene: Scene, left: number, random: Random): PhraseKind {
  const last = lastPhrase(scene)?.kind;
  if (last === 'break') return 'peak';
  const mayBreak = left >= 2 && canBreak(scene);
  if (mayBreak && sincePeak(scene) >= PEAK_DUE) return 'break';
  // The next style is on its way, so this one ends with its feet on the ground.
  if (left === 1 && last !== 'groove') return 'groove';
  const sings = canSingOver(scene, bedNow(scene));
  if (sings && voiceRest(scene) >= VOICE_DUE_BEATS) return 'sing';
  const isPossible = {
    groove: true,
    sing: sings,
    thin: last !== 'thin' && last !== 'turn' && last !== 'open',
    break: mayBreak && sincePeak(scene) >= PEAK_RESTS,
  };
  const kinds = ['groove', 'sing', 'thin', 'break'] as const;
  const chanceOf = (kind: (typeof kinds)[number]) =>
    isPossible[kind] ? COMMON[kind] * scene.temper[kind] * (kind === last ? AGAIN : 1) : 0;
  return draw(kinds, chanceOf, random) ?? 'groove';
}

// ===== The parts =====

/** The bed that goes on, or the first one of a new hand. */
const bedNow = ({ lines, choice }: Scene): string => {
  const last = lines.at(-1)?.bed;
  return last && choice.beds.includes(last) ? last : (choice.beds[0] ?? last!);
};

/** Phrases for which this has been the same. */
const ageOf = (scene: Scene, isSo: (line: Line) => boolean): number =>
  (scene.at - sinceWhen(scene.lines, isSo)) / LOOP_BEATS;

/** The other bed, where it is time for it, and what the listener holds fits it. */
function drawBed(scene: Scene, kind: PhraseKind, random: Random): string {
  const { pack, holds, lines, choice, at } = scene;
  const now = bedNow(scene);
  const before = stackBefore(scene);
  if (now !== lines.at(-1)?.bed) return now;
  const age = ageOf(scene, ({ bed }) => bed === now);
  const isTime = kind === 'peak' ? age >= 2 : age >= 3 && random() < 0.5;
  const other = choice.beds.find((bed) => bed !== now);
  if (!isTime || !other) return now;
  if (kind === 'sing' && !voicesOver(scene, other).length) return now;
  if (kind === 'break' && !hasLead(scene, other)) return now;
  const mine = PAD_LAYERS.map((layer) => [layer, heldIn(holds, layer, at, before)] as const);
  const fits = mine.every(([layer, sound]) => !sound || isOver(pack, layer, sound, other));
  return fits ? other : now;
}

function drawVoice(
  scene: Scene,
  bed: string,
  random: Random,
  chanceToStay = 0.6,
): SoundId | undefined {
  const { pack, lines, style } = scene;
  const singing = stackBefore(scene).voice;
  const voices = voicesOver(scene, bed);
  if (singing && voices.includes(singing) && random() < chanceToStay) return singing;
  const heard = new Set(lines.map(({ stack }) => stack.voice));
  const chanceOf = (id: SoundId) => {
    if (id === singing) return 0.3;
    if (heard.has(id)) return 0.7;
    return pack.loops.get(id)!.style === style ? 1.5 : 2;
  };
  return draw(voices, chanceOf, random);
}

const drawRiff = (scene: Scene, bed: string, random: Random): SoundId | undefined =>
  draw(riffsOver(scene, bed), () => 1, random);

/** Where one phrase has to lead to another, it leaves less to chance. */
export interface Order {
  /** Phrases up to the end of the chapter, with this one. */
  readonly left: number;
  readonly kind?: PhraseKind;
  readonly ending?: Ending;
  /** What the phrase after this one will end with. */
  readonly notEnding?: Ending;
  /** The voice that came as a guest goes on. */
  readonly voiceStays?: boolean;
}

export function drawPhrase(scene: Scene, order: Order, random: Random): Draft {
  const kind = order.kind ?? drawKind(scene, order.left, random);
  const bed = drawBed(scene, kind, random);
  const beat = drawBeat(scene, kind, bed, random);
  const wish = drawWish(scene, kind, bed, beat, order.voiceStays ?? false, random);
  const steps = settled(
    scene,
    { kind, bed, beats: LOOP_BEATS },
    [
      [0, () => wish],
      [HALF_BEATS, (first) => drawSecondHalf(scene, kind, bed, first, random)],
    ],
    random,
  );
  const ending =
    order.ending ??
    (kind === 'break' ? 'stop' : drawEnding(scene, steps.at(-1)![1], order.notEnding, random));
  return { kind, beats: LOOP_BEATS, bed, steps, ending };
}

interface Beats {
  readonly drums: SoundId | undefined;
  readonly shakers: SoundId | undefined;
}

/** One large change at a time: new drums only without a new bed, except at a peak, and new shakers only without both. */
function drawBeat(scene: Scene, kind: PhraseKind, bed: string, random: Random): Beats {
  const [drums, shakers] = [beatIn(scene, 'drums'), beatIn(scene, 'shakers')];
  const isNewBed = bed !== scene.lines.at(-1)?.bed;
  const isPeak = kind === 'peak';
  const newDrums = drumsAge(scene, drums) >= 2 ? otherOf(scene.choice.drums, drums) : undefined;
  if (newDrums && (!isNewBed || isPeak) && random() < (isPeak ? 0.7 : 0.4))
    return { drums: newDrums, shakers };
  if (isNewBed || random() >= 0.35) return { drums, shakers };
  return { drums, shakers: otherOf(scene.choice.shakers, shakers) ?? shakers };
}

/** Phrases since the drums changed. A break without drums does not make them new. */
const drumsAge = (scene: Scene, drums: SoundId | undefined): number =>
  ageOf(scene, ({ stack }) => !stack.drums || stack.drums === drums);

const otherOf = (sounds: readonly SoundId[], sound: SoundId | undefined): SoundId | undefined =>
  sounds.find((id) => id !== sound);

function drawWish(
  scene: Scene,
  kind: PhraseKind,
  bed: string,
  { drums, shakers }: Beats,
  voiceStays: boolean,
  random: Random,
): Stack {
  const { bass, band } = bedOf(scene.pack, bed);
  const all = { drums, shakers, bass, band };
  const riff = canRiff(scene, bed) ? drawRiff(scene, bed, random) : undefined;
  /** Either a voice or a riff, and nothing where neither fits. */
  const lead = (chanceOfVoice: number) => {
    const sings = canSing(scene) && (random() < chanceOfVoice || !riff);
    const voice = sings ? drawVoice(scene, bed, random, voiceStays ? 1 : undefined) : undefined;
    return voice ? { voice } : { riff };
  };
  switch (kind) {
    case 'break':
      return stackOf({ band, ...lead(0.55) });
    case 'peak':
      return stackOf({ ...all, ...lead(voiceStays ? 1 : 0.75) });
    case 'sing': {
      const voice = drawVoice(scene, bed, random);
      return stackOf({ ...all, voice, shakers: random() < 0.35 ? undefined : shakers });
    }
    case 'thin': {
      const shapes = [
        { drums, shakers, bass },
        { drums, bass, riff },
        { shakers, bass, band },
        { drums, shakers, riff },
      ];
      return stackOf(draw(shapes, (shape) => (carries(shape) ? 1 : 0), random)!);
    }
    default: {
      const [hasRiff, hasShakers] = [random() < 0.45, random() < 0.7];
      return stackOf({
        ...all,
        riff: hasRiff ? riff : undefined,
        shakers: hasShakers ? shakers : undefined,
      });
    }
  }
}

// ===== Something changes =====

/** What a stack becomes from a beat of the phrase on, given the one before it. */
type Step = readonly [beat: number, wish: (before: Stack) => Stack];

/**
 * The wishes as they will be heard: after the will of the listener, after the rules, and never with the same loops for more
 * than 16 bars, unless the listener holds everything that could move.
 */
function settled(
  scene: Scene,
  { kind, bed, beats }: { kind: PhraseKind; bed: string; beats: number },
  wishes: readonly Step[],
  random: Random,
): Draft['steps'] {
  let before = stackBefore(scene);
  let stillSince = sinceWhen(scene.lines, ({ stack }) => isSameStack(stack, before));
  return wishes.map(([beat, wish], i) => {
    const at = scene.at + beat;
    const end = scene.at + (wishes[i + 1]?.[0] ?? beats);
    let stack = settle(scene, wish(before), bed, at, before);
    if (isSameStack(stack, before) && end - stillSince > LONGEST_STILL_BEATS)
      stack = drawMove(scene, kind, bed, stack, at, random) ?? stack;
    if (!isSameStack(stack, before)) stillSince = at;
    before = stack;
    return [beat, stack] as const;
  });
}

/** In bar 5 one layer may come, go or be swapped: rather after a regular stretch, and hardly after a restless one. */
function drawSecondHalf(
  scene: Scene,
  kind: PhraseKind,
  bed: string,
  first: Stack,
  random: Random,
): Stack {
  if (kind === 'break')
    return random() < 0.5 ? stackOf({ ...first, shakers: beatIn(scene, 'shakers') }) : first;
  const gap = evenGap(scene);
  const chance = gap === null ? 0.4 : gap === HALF_BEATS ? 0.15 : 0.85;
  if (random() >= chance) return first;
  return drawMove(scene, kind, bed, first, scene.at + HALF_BEATS, random) ?? first;
}

/** The distance between the last two changes, if it was the same as the one before. */
function evenGap({ lines }: Scene): number | null {
  const changes: Beat[] = [];
  for (let i = lines.length - 1; i > 0 && changes.length < 3; i--)
    if (!isSameStack(lines[i]!.stack, lines[i - 1]!.stack)) changes.push(lines[i]!.from);
  const [last = 0, middle = 0, first = 0] = changes;
  return changes.length === 3 && last - middle === middle - first ? last - middle : null;
}

/** The same stack with one layer more, less or swapped. Nothing when the listener holds all that could move. */
function drawMove(
  scene: Scene,
  kind: PhraseKind,
  bed: string,
  stack: Stack,
  at: Beat,
  random: Random,
): Stack | undefined {
  const { drums, bass, band, riff, voice } = stack;
  const newRiff = riff ?? drawRiff(scene, bed, random);
  const newDrums = otherOf(scene.choice.drums, drums);
  const swapped = stackOf({ ...stack, drums: newDrums ?? drums });
  const isFull = drums && bass && band && kind !== 'peak';
  const toggled = (layer: PadLayer, sound: SoundId | undefined) =>
    stackOf({ ...stack, [layer]: stack[layer] ? undefined : sound });
  const usual: readonly Move[] = [
    [2, toggled('shakers', beatIn(scene, 'shakers'))],
    [voice || !newRiff ? 0 : 1, toggled('riff', newRiff)],
    [drums && newDrums && drumsAge(scene, drums) >= 1 ? 1.2 : 0, swapped],
    [isFull ? 0.5 : 0, toggled('bass', undefined)],
  ];
  /** For when the listener holds the layers that usually move. */
  const last: readonly Move[] = [
    [1, swapped],
    [1, stackOf({ ...stack, shakers: otherOf(scene.choice.shakers, stack.shakers) })],
    ...(['bass', 'band'] as const).map(
      (layer) => [1, toggled(layer, bedOf(scene.pack, bed)[layer])] as const,
    ),
    [voice ? 1 : 0, toggled('voice', undefined)],
  ];
  const drawn = (moves: readonly Move[]) => {
    const options = moves
      .map(([chance, wish]) => [chance, settle(scene, wish, bed, at, stack)] as const)
      .filter(([, option]) => !isSameStack(option, stack) && (carries(option) || !carries(stack)));
    return draw(options, ([chance]) => chance, random)?.[1];
  };
  return drawn(usual) ?? drawn(last);
}
type Move = readonly [chance: number, stack: Stack];

// ===== Endings =====

const ENDINGS = { none: 3, gap: 1, stutter: 1, throw: 1 } as const;

/** Never the one that was heard last, so that it does not become a habit. */
function drawEnding(
  { phrases }: Scene,
  stack: Stack,
  not: Ending | undefined,
  random: Random,
): Ending {
  const last = phrases.findLast(({ ending }) => ending !== 'none')?.ending;
  const { drums, shakers, ...others } = stack;
  const canGap = (drums || shakers) && !isSilent(others);
  const isPossible = (ending: Ending) =>
    ending === 'none' ||
    (ending !== last && ending !== not && (ending !== 'gap' || canGap === true));
  const endings = ['none', 'gap', 'stutter', 'throw'] as const;
  return draw(endings, (ending) => (isPossible(ending) ? ENDINGS[ending] : 0), random) ?? 'none';
}

// ===== Ways into a style =====

/** Drums, riff and voice leave, and the rest rings on. If the band is silent, the shakers do. */
export function drawHinge(scene: Scene, random: Random): Draft {
  const { bass, band, shakers = beatIn(scene, 'shakers') } = stackBefore(scene);
  const [kind, bed, beats] = ['hinge', scene.lines.at(-1)!.bed, HINGE_BEATS] as const;
  // Whatever the listener put in belongs to the old tempo and leaves with it.
  const open = { ...scene, holds: scene.holds.filter(({ sound }) => sound === null) };
  // The bass stays, and the filter takes it away bit by bit. If it left with the drums, there would be a hole.
  const wish = band
    ? stackOf({ bass, band, shakers: stackBefore(scene).shakers })
    : stackOf({ shakers });
  const steps = settled(open, { kind, bed, beats }, [[0, () => wish]], random);
  const isTwice = scene.phrases.at(-1)?.ending === 'throw';
  // With neither drums nor shakers the new tempo begins with its band, and that may not sound over an echo in the old key.
  const isBare = (['drums', 'shakers'] as const).every((layer) =>
    isOut(scene.holds, layer, scene.at + beats),
  );
  return { kind, beats, bed, steps, ending: isTwice || isBare ? 'none' : 'throw' };
}

/** The voice with which the next style can come as a guest: it fits the band that plays and the one that follows. */
export const guestOver = (scene: Scene): SoundId | undefined =>
  scene.choice.voices.find(
    (id) =>
      scene.pack.loops.get(id)!.style === scene.style &&
      fitsOver(scene.pack, id, scene.lines.at(-1)!.bed) &&
      fitsOver(scene.pack, id, scene.choice.beds[0]!),
  );

/** The first phrase of a chapter. The scene is already that of the new style, and its past that of the old one. */
export function drawTurn(scene: Scene, way: Way, isTapped: boolean, random: Random): Draft {
  if (way === 'drop' || way === 'cut') return drawPhrase(scene, { left: 2, kind: 'peak' }, random);
  const { pack, choice, phrases, lines } = scene;
  const [drums, shakers] = [choice.drums[0], choice.shakers[0]];
  const last = lines.at(-1);
  const bed = way === 'carry' || way === 'guest' ? last!.bed : choice.beds[0]!;
  const { bass, band } = bedOf(pack, bed);
  const kind = way === 'open' ? 'open' : 'turn';
  const wishes = (): readonly Step[] => {
    switch (way) {
      case 'open': {
        // No drums yet, because a song of the other DJ may still be fading out.
        const [riff, voice] = [drawRiff(scene, bed, random), drawVoice(scene, bed, random)];
        const leads = [{}, ...(riff ? [{ riff }] : []), ...(voice ? [{ voice }] : [])];
        const lead = draw(leads, () => 1, random);
        const beat = draw([{ drums }, { drums, bass }], () => 1, random)!;
        return [
          [0, () => stackOf({ shakers, band, ...lead })],
          [HALF_BEATS, () => stackOf({ shakers, band, ...lead, ...beat })],
        ];
      }
      case 'guest': {
        const voice = guestOver(scene);
        const guest = stackOf({ drums: last!.stack.drums ?? drums, bass, band, voice });
        return [
          [0, () => guest],
          [HALF_BEATS, () => stackOf({ ...guest, shakers })],
        ];
      }
      case 'hinge':
        return [
          [0, () => stackOf({ drums, shakers })],
          [isTapped ? QUICK_BED_BEATS : HALF_BEATS, () => stackOf({ drums, shakers, bass, band })],
        ];
      default:
        return [
          [0, () => stackOf({ drums: last?.stack.drums, shakers, bass, band })],
          [HALF_BEATS, () => stackOf({ drums, shakers, bass, band })],
        ];
    }
  };
  // While the old key echoes, a bass or a band that the listener put in waits with the others.
  const isBed = ({ layer, sound }: Hold) =>
    sound !== null && (layer === 'bass' || layer === 'band');
  const open =
    way === 'hinge' ? { ...scene, holds: scene.holds.filter((hold) => !isBed(hold)) } : scene;
  const steps = settled(open, { kind, bed, beats: LOOP_BEATS }, wishes(), random);
  const isAfterGap = phrases.at(-1)?.ending === 'gap';
  const ending =
    way === 'guest' && !isAfterGap ? 'gap' : drawEnding(scene, steps.at(-1)![1], undefined, random);
  return { kind, beats: LOOP_BEATS, bed, steps, ending };
}

/** After a tap on a style of the same tempo: its drums and shakers over the old bed, up to the next line of 4 bars. */
export function drumsFirst(scene: Scene, beats: number, random: Random): Draft {
  const { bed, stack } = scene.lines.at(-1)!;
  const [drums, shakers] = [scene.choice.drums[0], scene.choice.shakers[0]];
  const wish = stackOf({ drums, shakers, bass: stack.bass, band: stack.band });
  const steps = settled(scene, { kind: 'turn', bed, beats }, [[0, () => wish]], random);
  return { kind: 'turn', beats, bed, steps, ending: 'none' };
}

/**
 * After a tap on Drop: the band with a riff, or the shakers if it is silent, and all of the rest will come back at once.
 * In a new tempo it is only the shakers, because the echo of the old key is still there.
 */
export function thinOut(scene: Scene, beats: number, isNew: boolean, random: Random): Draft {
  const { choice, pack } = scene;
  const last = scene.lines.at(-1)!;
  const bed = isNew ? choice.beds[0]! : last.bed;
  const { band = last.stack.shakers ? undefined : bedOf(pack, bed).band, shakers } = last.stack;
  const riff = last.stack.riff ?? drawRiff(scene, bed, random) ?? spareRiff(scene, bed);
  const old = { band, shakers, riff: band && riff };
  const wish = stackOf(isNew ? { shakers: choice.shakers[0] } : old);
  const steps = settled(scene, { kind: 'break', bed, beats }, [[0, () => wish]], random);
  return { kind: 'break', beats, bed, steps, ending: 'stop' };
}

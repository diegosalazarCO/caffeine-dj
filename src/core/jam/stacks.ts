// What may sound together from a beat on. The rules of the music and the will of the listener are filters here, not
// chances: a stack that breaks one of them is never among the options.
import { bedOf, fitsOver, isOneSong, roomOf, type Choice } from './hand.ts';
import type { Temper } from './journey.ts';
import {
  BAR_BEATS,
  DRUM_LAYERS,
  isDrum,
  isInBed,
  LOOP_BEATS,
  PAD_LAYERS,
  type DrumLayer,
  type Pack,
  type PadLayer,
  type Part,
  type RoomId,
  type SoundId,
} from './loops.ts';
import type { Beat } from './score.ts';
import type { Hold, Line, Phrase, Stack } from './state.ts';

export const HALF_BEATS = LOOP_BEATS / 2;

/** All that the DJ looks at when it decides what comes next. */
export interface Scene {
  readonly pack: Pack;
  readonly room: RoomId;
  readonly temper: Temper;
  /** The loops of the hand that can sound now. */
  readonly choice: Choice;
  /** The parts for which the listener chose the song. */
  readonly swapped: readonly Part[];
  readonly ready: ReadonlySet<SoundId>;
  readonly holds: readonly Hold[];
  /** What was heard and written so far. Empty only before the first phrase. */
  readonly lines: readonly Line[];
  /** All phrases of tonight. */
  readonly phrases: readonly Phrase[];
  /** Where the variation begins. */
  readonly since: Beat;
  /** Where the next phrase begins. */
  readonly at: Beat;
}

/** The echo of the old key has to be gone before a new bed, voice or riff comes in. */
export const ECHO_BEATS = 2 * BAR_BEATS;
/** When that echo is gone, as heard from this beat. 0 where the last change of tempo ended without a throw. */
export function echoEndAt(phrases: readonly Phrase[], at: Beat): Beat {
  const last = phrases.findLast(({ kind, from, beats }) => kind === 'hinge' && from + beats <= at);
  return last?.ending === 'throw' ? last.from + last.beats + ECHO_BEATS : 0;
}
/** The new tempo has begun, and the throw at the end of the old one still rings. Only drums may sound with it. */
export const isEchoing = ({ phrases }: Pick<Scene, 'phrases'>, at: Beat): boolean =>
  at < echoEndAt(phrases, at);

export const NOTHING: Stack = {};

/** Leaves out layers without a sound. */
export const stackOf = (layers: { readonly [layer in PadLayer]?: SoundId | undefined }): Stack =>
  Object.fromEntries(Object.entries(layers).filter(([, sound]) => sound !== undefined));

export const changesBetween = (a: Stack, b: Stack): number =>
  PAD_LAYERS.filter((layer) => a[layer] !== b[layer]).length;
export const isSameStack = (a: Stack, b: Stack): boolean => changesBetween(a, b) === 0;

export const layersIn = (stack: Stack): readonly PadLayer[] =>
  PAD_LAYERS.filter((layer) => stack[layer]);
export const isSilent = (stack: Stack): boolean => !layersIn(stack).length;
export const drumsIn = (stack: Stack): number => layersIn(stack).filter(isDrum).length;

/**
 * Whether this can stand alone for some bars. Without a kick it takes the band and something with a body of its own.
 * Snare and hats have none, since the drums are split into thin layers: with a band they are 6 to 7 LU below the evening,
 * and up to 17. That is a hole and not a quiet place. With a riff, a voice, a bass or percussion it is 1 to 3.
 */
export function carries(stack: Stack): boolean {
  const { kick, perc, bass, band, riff, voice } = stack;
  if (kick) return layersIn(stack).length > 1;
  return band !== undefined && (riff ?? voice ?? bass ?? perc) !== undefined;
}

/** The percussion is a whole beat without its kick, so these two of its own song would sound twice with it. */
export const IN_PERC = ['snare', 'hats'] as const;
export const isTwice = (pack: Pack, perc: SoundId | undefined, other: SoundId | undefined) =>
  perc !== undefined && other !== undefined && isOneSong(pack, perc, other);

// ===== The past =====

/** Since which beat this has been so, up to the last line. */
export function sinceWhen(lines: readonly Line[], isSo: (line: Line) => boolean): Beat {
  const other = lines.findLastIndex((line) => !isSo(line));
  return lines[other + 1]?.from ?? Infinity;
}

/** What was heard in this layer last. It can be silent by now. */
export const lastIn = (lines: readonly Line[], layer: PadLayer): SoundId | undefined =>
  lines.findLast(({ stack }) => stack[layer])?.stack[layer];

export const stackBefore = ({ lines }: Pick<Scene, 'lines'>): Stack =>
  lines.at(-1)?.stack ?? NOTHING;

// ===== What the listener decided =====

export const isOut = (holds: readonly Hold[], layer: PadLayer, at: Beat): boolean =>
  holds.some((hold) => hold.layer === layer && hold.sound === null && hold.until > at);

/** Whether what the listener put in is in this stack. Bass and band stay when the bed changes: they change with it. */
export function isKept({ layer, sound }: Hold, stack: Stack): boolean {
  if (sound === null) return false;
  return isInBed(layer) ? stack[layer] !== undefined : stack[layer] === sound;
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

/** The same, as far as it can go on over this bed. */
function heldOver(
  { pack, holds, room }: Scene,
  layer: PadLayer,
  bed: string,
  at: Beat,
  before: Stack,
): SoundId | undefined {
  const own = heldIn(holds, layer, at, before);
  const sound = own && isInBed(layer) ? bedOf(pack, bed)[layer] : own;
  return sound && roomOf(pack, sound) === room && isOver(pack, layer, sound, bed)
    ? sound
    : undefined;
}

/** Bass and band have to be those of the bed, a voice or a riff has to fit it. */
export function isOver(pack: Pack, layer: PadLayer, sound: SoundId, bed: string): boolean {
  if (isInBed(layer)) return bedOf(pack, bed)[layer] === sound;
  return fitsOver(pack, sound, bed);
}

// ===== What can be drawn =====

/** What each layer can have at a beat. `undefined` is silence, and missing where the listener wants the layer. */
export type Options = Readonly<Record<PadLayer, readonly (SoundId | undefined)[]>>;

export function optionsOver(
  scene: Scene,
  bed: string,
  at: Beat,
  before: Stack,
  voices: readonly (SoundId | undefined)[],
): Options {
  const { pack, choice, holds, ready } = scene;
  const { bass, band } = bedOf(pack, bed);
  const riffs = choice.riff.filter((id) => fitsOver(pack, id, bed));
  const free = { ...choice, bass: [bass], band: [band], riff: riffs };
  const isRinging = isEchoing(scene, at);
  const optionsIn = (layer: PadLayer): Options[PadLayer] => {
    if (isOut(holds, layer, at) || (isRinging && !isDrum(layer))) return [undefined];
    const held = heldOver(scene, layer, bed, at, before);
    if (held && ready.has(held)) return [held];
    if (layer === 'voice') return voices;
    return [undefined, ...free[layer].filter((id) => ready.has(id))];
  };
  return Object.fromEntries(PAD_LAYERS.map((layer) => [layer, optionsIn(layer)])) as Options;
}

/**
 * Every stack out of these options that keeps the rules and is no more than so many changes away. In the order of the
 * options, the first layer slowest, as the draws of an evening depend on it.
 *
 * It walks down the layers and writes a stack only where one is complete. Building every half of a stack as an object
 * of its own took a fifth of all the time in which the DJ decides.
 */
export function stacksOf(
  pack: Pack,
  options: Options,
  before: Stack,
  mostChanges: number,
): readonly Stack[] {
  const all: Stack[] = [];
  const sounds: Chosen = {};
  for (const layer of PAD_LAYERS) sounds[layer] = undefined;
  const fill = (index: number, changes: number, count: number): void => {
    const layer = PAD_LAYERS[index];
    if (layer === undefined) {
      const stack: Partial<Record<PadLayer, SoundId>> = {};
      for (const each of PAD_LAYERS) if (sounds[each]) stack[each] = sounds[each];
      all.push(count ? stack : NOTHING);
      return;
    }
    for (const sound of options[layer]) {
      const now = changes + (sound === before[layer] ? 0 : 1);
      if (now > mostChanges || (sound && !isAllowedWith(pack, sounds, layer, sound))) continue;
      sounds[layer] = sound || undefined;
      fill(index + 1, now, sound ? count + 1 : count);
    }
  };
  fill(0, 0, 0);
  return all;
}

/**
 * What each layer has on the way down. Only the layers before the one that is being decided count: those after it still
 * hold what was tried last, and each is written anew before a stack is read.
 */
type Chosen = { [layer in PadLayer]?: SoundId | undefined };

/**
 * In the order of `PAD_LAYERS`, so the percussion comes after the drums and the voice after the riff. A rule may only
 * look at layers before its own.
 */
function isAllowedWith(pack: Pack, stack: Chosen, layer: PadLayer, sound: SoundId): boolean {
  if (layer === 'voice') return !stack.riff;
  return layer !== 'perc' || !IN_PERC.some((drum) => isTwice(pack, sound, stack[drum]));
}

// ===== What becomes of a wish =====

/**
 * What becomes of a wish once the listener and the rules have had their say. Something always sounds, except after the
 * listener took out the last layer.
 */
export function settle(scene: Scene, wish: Stack, bed: string, at: Beat, before: Stack): Stack {
  const { pack, holds, ready } = scene;
  const stack: Partial<Record<PadLayer, SoundId>> = { ...wish };
  const held = (layer: PadLayer) => heldOver(scene, layer, bed, at, before);
  const isRinging = isEchoing(scene, at);
  for (const layer of PAD_LAYERS) {
    const mine = held(layer);
    if (isOut(holds, layer, at) || (isRinging && !isDrum(layer))) delete stack[layer];
    else if (mine) stack[layer] = mine;
    // The other half of the old bed can have made room for something else by now.
    if (stack[layer] && !ready.has(stack[layer])) delete stack[layer];
  }
  if (stack.voice && stack.riff) delete stack[held('riff') ? 'voice' : 'riff'];
  for (const layer of IN_PERC)
    if (isTwice(pack, stack.perc, stack[layer])) delete stack[held('perc') ? layer : 'perc'];
  return isSilent(stack) ? somethingFor(scene, bed, at, before) : stack;
}

/** The lightest first: it only has to keep the time until the next phrase. */
const FILLERS: readonly PadLayer[] = ['perc', 'band', 'hats', 'kick', 'snare', 'bass', 'riff'];

/** One layer that keeps the music going where nothing else is left. */
function somethingFor(scene: Scene, bed: string, at: Beat, before: Stack): Stack {
  const { pack, choice, holds, ready } = scene;
  const sounds: { readonly [layer in PadLayer]?: SoundId | undefined } = {
    ...bedOf(pack, bed),
    ...Object.fromEntries(DRUM_LAYERS.map((layer) => [layer, spareBeat(scene, layer)])),
    riff: choice.riff.find((id) => fitsOver(pack, id, bed)),
  };
  const isRinging = isEchoing(scene, at);
  const canSound = (layer: PadLayer) => {
    const sound = sounds[layer];
    if (isRinging && !isDrum(layer)) return false;
    return sound !== undefined && ready.has(sound) && !isOut(holds, layer, at);
  };
  const free = FILLERS.find(canSound);
  if (free) return stackOf({ [free]: sounds[free] });
  // The listener took out the last layer, so it is quiet until the drums come back.
  if (isSilent(before)) return NOTHING;
  // A voice that was left alone has to rest. The drums stay, or are the first to come back.
  const still = stackOf(Object.fromEntries(BACK.map((layer) => [layer, before[layer]])));
  return isSilent(still) ? spareDrums(scene) : still;
}

/** The drums that come back when nothing else is left. */
export const BACK: readonly DrumLayer[] = ['kick', 'snare', 'hats'];
export const spareDrums = (scene: Scene): Stack =>
  stackOf(Object.fromEntries(BACK.map((layer) => [layer, spareBeat(scene, layer)])));

/** A drum loop for where nothing else is left: if need be, any that is decoded and has this tempo. */
function spareBeat(scene: Scene, layer: DrumLayer): SoundId | undefined {
  const { pack, room, ready } = scene;
  const isSpare = (id: SoundId) => {
    const loop = pack.loops.get(id);
    return loop?.layer === layer && loop.room === room;
  };
  return beatIn(scene, layer) ?? [...ready].find(isSpare);
}

/** The drum loop that goes on: the last one, if it belongs to the variation. */
export function beatIn({ lines, choice }: Scene, layer: DrumLayer): SoundId | undefined {
  const last = lastIn(lines, layer);
  return last && choice[layer].includes(last) ? last : choice[layer][0];
}

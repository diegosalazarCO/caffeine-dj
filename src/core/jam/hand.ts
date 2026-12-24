// The loops of one chapter: which ones are dealt, and which of them fit each other.
import { freshness, draw, type Random } from './journey.ts';
import {
  STYLE,
  type Loop,
  type Pack,
  type PadLayer,
  type RoomId,
  type SoundId,
  type StyleId,
} from './loops.ts';
import type { Night } from './ports.ts';
import type { Hand } from './state.ts';

interface Contents {
  /** Bass and band of each bed. */
  readonly beds: ReadonlyMap<string, Bed>;
  /** By style and layer. */
  readonly piles: ReadonlyMap<string, readonly Loop[]>;
}
export interface Bed {
  readonly bass: SoundId;
  readonly band: SoundId;
}

const pileOf = (style: StyleId, layer: PadLayer) => `${style} ${layer}`;

/** A pack never changes, so it is sorted only once. */
const sorted = new WeakMap<Pack, Contents>();
function contentsOf(pack: Pack): Contents {
  const known = sorted.get(pack);
  if (known) return known;
  const loops = [...pack.loops.values()];
  const idsOf = (layer: PadLayer) =>
    new Map(loops.flatMap(({ layer: its, bed, id }) => (its === layer && bed ? [[bed, id]] : [])));
  const [basses, bands] = [idsOf('bass'), idsOf('band')];
  const beds = new Map([...bands].map(([bed, band]) => [bed, { band, bass: basses.get(bed)! }]));
  const piles = new Map<string, Loop[]>();
  for (const loop of loops) {
    const place = pileOf(loop.style, loop.layer);
    piles.set(place, [...(piles.get(place) ?? []), loop]);
  }
  const contents = { beds, piles };
  sorted.set(pack, contents);
  return contents;
}

export const bedOf = (pack: Pack, bed: string): Bed => contentsOf(pack).beds.get(bed)!;

/** Whether a voice or a riff may sound while this bed carries the harmony. The other layers do not care. */
export function fitsOver(pack: Pack, sound: SoundId, bed: string): boolean {
  const loop = pack.loops.get(sound)!;
  if (loop.layer !== 'voice' && loop.layer !== 'riff') return true;
  // A riff is cut from a band, so over the same bars of the same song it would be the same thing twice.
  const band = pack.loops.get(bedOf(pack, bed).band)!;
  const isTwice = loop.layer === 'riff' && loop.songId === band.songId && loop.bar === band.bar;
  return loop.over.includes(bed) && !isTwice;
}

/** Drums and shakers of one song are the same drums twice. */
export const isOneSong = (pack: Pack, a: SoundId, b: SoundId): boolean =>
  pack.loops.get(a)!.songId === pack.loops.get(b)!.songId;

/** The chance of a second loop out of the same song in the same layer. */
const SAME_SONG = 0.2;
/** How often a riff of another style is dealt, and how often the guest already comes from the style after this one. */
const STRANGE_RIFF = 0.35;
const FORETASTE = 0.5;
const VOICES = 3;

export interface Deal {
  readonly pack: Pack;
  readonly style: StyleId;
  /** The style that comes after this one, as far as it is known. */
  readonly after: StyleId | null;
  readonly atHand: ReadonlySet<SoundId>;
  readonly nights: readonly Night[];
  readonly tonight: ReadonlySet<SoundId>;
}

/** Null when too little of the style is at hand to open with it. */
export function dealHand(deal: Deal, random: Random): Hand | null {
  const { pack, style, after, atHand } = deal;
  const chanceOf = freshness(deal.nights, deal.tonight);
  const take = (
    layer: PadLayer,
    from: StyleId,
    count: number,
    fits: (loop: Loop) => boolean = () => true,
    had: readonly SoundId[] = [],
  ) => {
    const pile = contentsOf(pack).piles.get(pileOf(from, layer)) ?? [];
    const free = pile.filter(({ id }) => atHand.has(id) && !had.includes(id)).filter(fits);
    const taken: Loop[] = [];
    while (taken.length < count) {
      const songs = new Set(taken.map(({ songId }) => songId));
      const rest = free.filter((loop) => !taken.includes(loop));
      const weightOf = ({ id, songId }: Loop) => chanceOf(id) * (songs.has(songId) ? SAME_SONG : 1);
      const loop = draw(rest, weightOf, random);
      if (!loop) break;
      taken.push(loop);
    }
    return taken.map(({ id }) => id);
  };

  const [first, second = first] = take('band', style, 2, ({ bed }) =>
    atHand.has(bedOf(pack, bed!).bass),
  ).map((band) => pack.loops.get(band)!.bed!);
  // First the shakers, because there are fewer of them, and enough drums are left whatever they are.
  const shakers = take('shakers', style, 2);
  const drums = take(
    'drums',
    style,
    2,
    ({ id }) => !shakers.some((other) => isOneSong(pack, id, other)),
  );
  if (!first || !second || !shakers.length || !drums.length) return null;

  const over =
    (...beds: readonly string[]) =>
    ({ id }: Loop) =>
      beds.some((bed) => fitsOver(pack, id, bed));
  const mates = pack.styles.filter((id) => id !== style && STYLE[id].room === STYLE[style].room);
  const oneOf = (styles: readonly StyleId[]) => draw(styles, () => 1, random);

  const voices = take('voice', style, 1, over(first));
  voices.push(...take('voice', style, 1, over(second), voices));
  const host = after && mates.includes(after) && random() < FORETASTE ? after : oneOf(mates);
  if (host) voices.push(...take('voice', host, 1, over(first, second)));
  voices.push(...take('voice', style, VOICES - voices.length, over(first, second), voices));

  const riffs = take('riff', style, 1, over(first));
  riffs.push(...take('riff', style, 1, over(second), riffs));
  const stranger = random() < STRANGE_RIFF ? oneOf(mates) : undefined;
  if (stranger) riffs.push(...take('riff', stranger, 1, over(first, second)));
  return { beds: [first, second], drums, shakers, riffs, voices };
}

/** What has to be there before a chapter can begin with this hand. */
export function openingOf(pack: Pack, { beds, drums, shakers }: Hand): readonly SoundId[] {
  const { bass, band } = bedOf(pack, beds[0]);
  return [drums[0]!, shakers[0]!, band, bass];
}

/** Every loop of a hand, those first that are heard first. */
export function soundsOf(pack: Pack, hand: Hand): readonly SoundId[] {
  const { bass, band } = bedOf(pack, hand.beds[1]);
  const [drums, shakers] = [hand.drums.slice(1), hand.shakers.slice(1)];
  return [
    ...openingOf(pack, hand),
    ...[hand.voices.slice(0, 1), hand.riffs.slice(0, 1), [band, bass], drums, shakers].flat(),
    ...[hand.voices.slice(1), hand.riffs.slice(1)].flat(),
  ];
}

/** The part of a hand that can sound now. */
export interface Choice {
  readonly beds: readonly string[];
  readonly drums: readonly SoundId[];
  readonly shakers: readonly SoundId[];
  readonly riffs: readonly SoundId[];
  readonly voices: readonly SoundId[];
}

export function choiceOf(pack: Pack, hand: Hand, ready: ReadonlySet<SoundId>): Choice {
  const only = (ids: readonly SoundId[]) => ids.filter((id) => ready.has(id));
  const beds = [...new Set(hand.beds)].filter((id) => {
    const { bass, band } = bedOf(pack, id);
    return ready.has(bass) && ready.has(band);
  });
  return {
    beds,
    drums: only(hand.drums),
    shakers: only(hand.shakers),
    riffs: only(hand.riffs),
    voices: only(hand.voices),
  };
}

export const roomOf = (pack: Pack, sound: SoundId): RoomId => pack.loops.get(sound)!.room;

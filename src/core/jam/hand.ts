// The loops of one variation: a base song, and few others that fit it. Which ones are dealt, and which fit each other.
import { drawnInTurn } from '../lib/random.ts';
import { draw, freshness, type Random } from './journey.ts';
import {
  bytesOf,
  homesIn,
  liesOver,
  ROOM_IDS,
  STYLE,
  type Home,
  type Loop,
  type Pack,
  type PadLayer,
  type Part,
  type RoomId,
  type SoundId,
} from './loops.ts';
import type { Night } from './ports.ts';
import type { Hand, Variation } from './state.ts';

interface Bed {
  readonly bass: SoundId;
  readonly band: SoundId;
}
/** A song with chords and a bass, on which a variation can be built. */
interface Base {
  readonly songId: string;
  readonly beds: readonly string[];
}
interface Contents {
  readonly beds: ReadonlyMap<string, Bed>;
  /** By home. */
  readonly bases: ReadonlyMap<string, readonly Base[]>;
  /** By home and layer. */
  readonly piles: ReadonlyMap<string, readonly Loop[]>;
  readonly mostHandBytes: number;
}

function sortedInto(
  loops: readonly Loop[],
  placeOf: (loop: Loop) => string,
): ReadonlyMap<string, readonly Loop[]> {
  const places = new Map<string, Loop[]>();
  for (const loop of loops) {
    const place = placeOf(loop);
    const pile = places.get(place);
    if (pile) pile.push(loop);
    else places.set(place, [loop]);
  }
  return places;
}

const nameOf = ({ style, room }: Home) => `${style} ${room}`;
const pileOf = (home: Home, layer: PadLayer) => `${nameOf(home)} ${layer}`;

/** The hand that plays, the next one and the effects of both rooms have to fit into the memory together. */
const TWO_HANDS_BYTES = 110_000_000;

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
  const piles = sortedInto(loops, (loop) => pileOf(loop, loop.layer));
  const basesOf = (home: Home): readonly Base[] =>
    [...sortedInto(piles.get(pileOf(home, 'band'))!, ({ songId }) => songId)].map(
      ([songId, bands]) => ({ songId, beds: bands.map(({ bed }) => bed!) }),
    );
  const bytesIn = (room: RoomId) =>
    [...pack.effects.values()].reduce(
      (sum, effect) => sum + (effect.room === room ? bytesOf(effect) : 0),
      0,
    );
  const [most = 0, second = 0] = ROOM_IDS.map(bytesIn).toSorted((a, b) => b - a);
  const contents: Contents = {
    ...{ beds, piles },
    bases: new Map(homesIn(pack).map((home) => [nameOf(home), basesOf(home)])),
    mostHandBytes: (TWO_HANDS_BYTES - most - second) / 2,
  };
  sorted.set(pack, contents);
  return contents;
}

export const bedOf = (pack: Pack, bed: string): Bed => contentsOf(pack).beds.get(bed)!;

export const songOf = (pack: Pack, sound: SoundId): string => pack.loops.get(sound)!.songId;
export const isOneSong = (pack: Pack, a: SoundId, b: SoundId): boolean =>
  songOf(pack, a) === songOf(pack, b);

/** The song that a variation is built around. */
export const baseOf = (pack: Pack, { beds }: Hand): string =>
  songOf(pack, bedOf(pack, beds[0]).band);

/** What a variation is about in one part. Nothing where it does without. */
export function soundOf(pack: Pack, hand: Hand, part: Part): SoundId | undefined {
  if (part === 'bed') return bedOf(pack, hand.beds[0]).band;
  return hand[part === 'drums' ? 'kick' : part][0];
}

/** Whether a voice or a riff may sound while this bed carries the harmony. The other layers do not care. */
export function fitsOver(pack: Pack, sound: SoundId, bed: string): boolean {
  const loop = pack.loops.get(sound)!;
  if (!liesOver(loop.layer)) return true;
  // A riff is cut from a band, so over the same bars of the same song it would be the same thing twice.
  const band = pack.loops.get(bedOf(pack, bed).band)!;
  const isTwice = loop.layer === 'riff' && loop.songId === band.songId && loop.bar === band.bar;
  return loop.over.includes(bed) && !isTwice;
}

// ===== Dealing =====

/** Where it is for, and out of what. */
export interface Deal extends Home {
  readonly pack: Pack;
  readonly atHand: ReadonlySet<SoundId>;
  readonly nights: readonly Night[];
  /** The variations of tonight up to the one that this follows. */
  readonly past: readonly Variation[];
  /** Those that were shown in this place already, the latest last. */
  readonly seen: readonly Variation[];
}

type Check = (loop: Loop) => boolean;

/** Every loop that a genre has in a layer and a tempo, and those of them that are at hand. */
export const loopsOf = (pack: Pack, layer: PadLayer, home: Home): readonly Loop[] =>
  contentsOf(pack).piles.get(pileOf(home, layer)) ?? [];
export const loopsIn = (deal: Deal, layer: PadLayer, home: Home = deal): readonly Loop[] =>
  loopsOf(deal.pack, layer, home).filter(({ id }) => deal.atHand.has(id));

/** Whose voices and riffs may come as a guest: its own, and those of the near genres that have this tempo. */
export const hostsOf = (pack: Pack, { style, room }: Home): readonly Home[] =>
  [style, ...STYLE[style].near]
    .filter((host) => pack.rooms.get(host)?.includes(room))
    .map((host) => ({ style: host, room }));

/** The beds of a song that are at hand. */
export function bedsAtHand({ pack, atHand }: Deal, { beds }: Base): readonly string[] {
  return beds.filter((bed) => Object.values(bedOf(pack, bed)).every((id) => atHand.has(id)));
}

export const basesOf = (pack: Pack, home: Home): readonly Base[] =>
  contentsOf(pack).bases.get(nameOf(home)) ?? [];

/** The loop of another layer that was cut from the same bars of the same song. */
export const mateOf = (deal: Deal, loop: Loop, layer: PadLayer): Loop | undefined =>
  loopsIn(deal, layer, loop).find(({ songId, bar }) => songId === loop.songId && bar === loop.bar);

/** Null when too little is at hand to open there. */
export function dealHand(deal: Deal, random: Random): Hand | null {
  const { pack, past, seen, nights } = deal;
  const chanceOf = freshness(
    nights,
    [...past, ...seen].map(({ hand }) => new Set(soundsOf(pack, hand))),
  );
  const base = drawBase(deal, chanceOf, random);
  const beat = base && drawBeat(deal, base.songId, chanceOf, random);
  if (!beat) return null;
  const chanceOfBed = (bed: string) => (isSungByItself(deal, bed) ? OWN_VOICE : 1);
  const [first, second = first] = drawnInTurn(bedsAtHand(deal, base), chanceOfBed, random);
  const beds = [first!, second!] as const;
  return lean(pack, { beds, ...beat, ...drawLeads(deal, beds, chanceOf, random) });
}

/** People know a song by its singer, so a bed over which its own voice fits comes first more often. */
const OWN_VOICE = 3;
export const isSungByItself = (deal: Deal, bed: string): boolean =>
  ownOver(deal, bed, 'voice').length > 0;

type Chances = (id: SoundId) => number;

/** Every song has its turn before one of them is the base again, and then the ones that were first come first. */
function drawBase(deal: Deal, chanceOf: Chances, random: Random): Base | undefined {
  const { pack, past, seen } = deal;
  const all = basesOf(pack, deal).filter((base) => bedsAtHand(deal, base).length > 0);
  const [played, shown] = [past, seen].map((each) => each.map(({ hand }) => baseOf(pack, hand)));
  const heard = [...played!, ...shown!];
  const turnsOf = ({ songId }: Base) => heard.filter((id) => id === songId).length;
  const least = (bases: readonly Base[]) => Math.min(...bases.map(turnsOf));
  const recent = heard.slice(heard.length - Math.floor(all.length / 2));
  const wishes: readonly ((base: Base) => boolean)[] = [
    ({ songId }) => songId !== played!.at(-1) && songId !== shown!.at(-1),
    ({ songId }) => songId !== shown!.at(-1),
    () => true,
  ];
  const open =
    wishes.map((isWanted) => all.filter(isWanted)).find(({ length }) => length > 0) ?? [];
  const due = open.filter((base) => turnsOf(base) === least(open));
  // A song that gave its drums to the last one would not be heard as a new one.
  const last = past.at(-1) ? songsIn(pack, past.at(-1)!.hand) : [];
  const rested = due.filter(({ songId }) => !recent.includes(songId) && !last.includes(songId));
  const chanceOfBase = (base: Base) =>
    Math.max(...bedsAtHand(deal, base).map((bed) => chanceOf(bedOf(pack, bed).band)));
  return draw(rested.length ? rested : due, chanceOfBase, random);
}

/** Kick, snare and hats out of one song, rather out of the base itself, and the percussion of another one. */
function drawBeat(
  deal: Deal,
  base: string,
  chanceOf: Chances,
  random: Random,
): Pick<Hand, 'kick' | 'snare' | 'hats' | 'perc'> | null {
  /** The first wish that some loop meets decides. */
  const take = (layer: PadLayer, ...wishes: readonly Check[]): Loop | undefined => {
    const all = loopsIn(deal, layer);
    const options = wishes.map((isWanted) => all.filter(isWanted)).find(({ length }) => length > 0);
    return draw(options ?? [], ({ id }) => chanceOf(id), random);
  };
  const has = (loop: Loop, layer: PadLayer) => mateOf(deal, loop, layer) !== undefined;
  const isOwn: Check = ({ songId }) => songId === base;
  const kick = take(
    'kick',
    (loop) => isOwn(loop) && has(loop, 'hats'),
    (loop) => has(loop, 'hats') && has(loop, 'snare'),
    (loop) => has(loop, 'hats'),
    () => true,
  );
  if (!kick) return null;
  const isOther: Check = ({ songId }) => songId !== kick.songId;
  // When the drums are strangers, the percussion of the base itself keeps the number of songs small.
  const perc = take('perc', (loop) => isOther(loop) && isOwn(loop), isOther);
  const hats =
    mateOf(deal, kick, 'hats') ??
    take(
      'hats',
      ({ songId }) => songId !== perc?.songId,
      () => true,
    );
  if (!hats) return null;
  return {
    kick: [kick.id],
    snare: idsOf(mateOf(deal, kick, 'snare')),
    hats: idsOf(hats, perc && hatsOf(deal, perc)),
    perc: idsOf(perc),
  };
}

/** The hats of the song that the percussion is from, for a change half way. */
export const hatsOf = (deal: Deal, { songId }: Loop): Loop | undefined =>
  loopsIn(deal, 'hats').find((loop) => loop.songId === songId);

/** Each loop once. */
export const idsOf = (...loops: readonly (Loop | undefined)[]): readonly SoundId[] => [
  ...new Set(loops.flatMap((loop) => loop?.id ?? [])),
];

/** Where the base has a voice and no riff, another song often lends one. */
const GUEST_RIFF = 0.6;
/** So often a guest may be of a near genre: a colour, and not the rule. The near ones have many more loops than the own one. */
const NEAR_GUEST = 0.2;
const FITS_BOTH = 2;

/**
 * The voice and the riff of the base where they fit, and one guest at most. It never sings next to the base's own voice,
 * because the card names one song for each part.
 */
function drawLeads(
  deal: Deal,
  beds: Hand['beds'],
  chanceOf: Chances,
  random: Random,
): Pick<Hand, 'riff' | 'voice'> {
  const [voice, riff] = [ownLeads(deal, beds, 'voice'), ownLeads(deal, beds, 'riff')];
  const isColour = random() < NEAR_GUEST;
  const guest = (layer: 'voice' | 'riff') => {
    const all = guestsOver(deal, beds, layer);
    const wanted = all.filter(({ style }) => (style !== deal.style) === isColour);
    const chanceOfGuest = ({ id }: Loop) =>
      chanceOf(id) * (fitsOver(deal.pack, id, beds[1]) ? FITS_BOTH : 1);
    return idsOf(draw(wanted.length ? wanted : all, chanceOfGuest, random));
  };
  if (!voice.length) {
    const singer = guest('voice');
    return { voice: singer, riff: singer.length || riff.length ? riff : guest('riff') };
  }
  return { voice, riff: riff.length || random() >= GUEST_RIFF ? riff : guest('riff') };
}

/** The voices or riffs of the song of a bed that fit over it, and first what was sung over these very bars. */
function ownOver(deal: Deal, bed: string, layer: 'voice' | 'riff'): readonly Loop[] {
  const { pack } = deal;
  const base = songOf(pack, bedOf(pack, bed).band);
  return loopsIn(deal, layer)
    .filter(({ id, songId }) => songId === base && fitsOver(pack, id, bed))
    .toSorted((a, b) => Number(b.bed === bed) - Number(a.bed === bed));
}

/** Two at most, and first the one that fits the first bed. */
export const ownLeads = (
  deal: Deal,
  beds: Hand['beds'],
  layer: 'voice' | 'riff',
): readonly SoundId[] => idsOf(...beds.flatMap((bed) => ownOver(deal, bed, layer))).slice(0, 2);

/** Voices or riffs of other songs over the first bed. */
export function guestsOver(
  deal: Deal,
  [bed]: Hand['beds'],
  layer: 'voice' | 'riff',
): readonly Loop[] {
  const { pack } = deal;
  const base = songOf(pack, bedOf(pack, bed).band);
  return hostsOf(pack, deal).flatMap((host) =>
    loopsIn(deal, layer, host).filter(
      ({ id, songId }) => songId !== base && fitsOver(pack, id, bed),
    ),
  );
}

/** Leaves out what is missed least, until two hands and the effects fit into the memory. */
export function lean(pack: Pack, hand: Hand): Hand {
  const { mostHandBytes } = contentsOf(pack);
  const first = (layer: 'riff' | 'voice' | 'hats') => (from: Hand) => ({
    ...from,
    [layer]: from[layer].slice(0, 1),
  });
  const steps: readonly ((from: Hand) => Hand)[] = [
    first('riff'),
    first('voice'),
    first('hats'),
    (from) => {
      const [bed] = from.beds;
      const fitting = (layer: 'riff' | 'voice') =>
        from[layer].filter((id) => fitsOver(pack, id, bed));
      return { ...from, beds: [bed, bed], riff: fitting('riff'), voice: fitting('voice') };
    },
  ];
  let left = hand;
  for (const step of steps) {
    if (bytesOfHand(pack, left) <= mostHandBytes) break;
    left = step(left);
  }
  return left;
}

const bytesOfHand = (pack: Pack, hand: Hand): number =>
  soundsOf(pack, hand).reduce((sum, id) => sum + bytesOf(pack.loops.get(id)!), 0);

// ===== What a hand holds =====

export const songsIn = (pack: Pack, hand: Hand): readonly string[] => [
  ...new Set(soundsOf(pack, hand).map((id) => songOf(pack, id))),
];

/** What has to be there before a variation can begin. */
export function openingOf(pack: Pack, { beds, kick, snare, hats }: Hand): readonly SoundId[] {
  const { bass, band } = bedOf(pack, beds[0]);
  return [kick[0]!, hats[0]!, band, bass, ...snare.slice(0, 1)];
}

/** Every loop of a hand, those first that are heard first. */
export function soundsOf(pack: Pack, hand: Hand): readonly SoundId[] {
  const { bass, band } = bedOf(pack, hand.beds[1]);
  const { voice, riff, perc, hats } = hand;
  return [
    ...new Set([
      ...openingOf(pack, hand),
      ...[voice.slice(0, 1), perc, riff.slice(0, 1), [band, bass], hats.slice(1)].flat(),
      ...[voice.slice(1), riff.slice(1)].flat(),
    ]),
  ];
}

/** The part of a hand that can sound now. */
export type Choice = Omit<Hand, 'beds'> & { readonly beds: readonly string[] };

export function choiceOf(pack: Pack, hand: Hand, ready: ReadonlySet<SoundId>): Choice {
  const only = (layer: Exclude<PadLayer, 'bass' | 'band'>) =>
    hand[layer].filter((id) => ready.has(id));
  return {
    ...{ kick: only('kick'), snare: only('snare'), hats: only('hats'), perc: only('perc') },
    ...{ riff: only('riff'), voice: only('voice') },
    beds: [...new Set(hand.beds)].filter((bed) =>
      Object.values(bedOf(pack, bed)).every((id) => ready.has(id)),
    ),
  };
}

export const roomOf = (pack: Pack, sound: SoundId): RoomId => pack.loops.get(sound)!.room;

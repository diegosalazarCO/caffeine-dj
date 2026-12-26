// Another song for one part of a variation, while everything else stays as it is.
import { drawnInTurn } from '../lib/random.ts';
import {
  basesOf,
  bedsAtHand,
  fitsOver,
  guestsOver,
  hatsOf,
  hostsOf,
  idsOf,
  lean,
  loopsIn,
  loopsOf,
  mateOf,
  isSungByItself,
  ownLeads,
  songOf,
  songsIn,
  soundOf,
  type Deal,
} from './hand.ts';
import { draw, freshness, type Random } from './journey.ts';
import { liesOver, type Loop, type PadLayer, type Part, type SoundId } from './loops.ts';
import type { Hand } from './state.ts';

/**
 * So many songs the DJ deals at most, and with another bed the riff gives way before a fifth one comes in. Whoever swaps
 * single parts can go beyond it: they chose each song and see it on the card.
 */
const MOST_SONGS = 4;

/**
 * The same hand with the next song for this part. The songs have one order for the whole night, those first that were not
 * heard in the last ones. So whoever goes on swapping hears each one that fits before the first is back. Null when no other
 * one fits what stays.
 */
export function swapped(
  deal: Deal,
  hand: Hand,
  part: Part,
  order: Random,
  random: Random,
): Hand | null {
  const songs = songsFor(deal, part, order);
  const now = soundOf(deal.pack, hand, part);
  const at = now ? songs.indexOf(songOf(deal.pack, now)) : -1;
  for (const song of [...songs.slice(at + 1), ...songs.slice(0, Math.max(0, at))]) {
    const other = withSong(deal, hand, part, song, random);
    if (other) return lean(deal.pack, other);
  }
  return null;
}

/** All songs that have something for this part, also those that do not fit now. */
function songsFor(deal: Deal, part: Part, order: Random): readonly string[] {
  const { pack, nights } = deal;
  const layer: PadLayer = part === 'bed' ? 'band' : part === 'drums' ? 'kick' : part;
  const hosts = liesOver(layer) ? hostsOf(pack, deal) : [deal];
  const loops = hosts.flatMap((host) => loopsOf(pack, layer, host));
  const chanceOf = freshness(nights, []);
  const inOrder = drawnInTurn(loops, ({ id }) => chanceOf(id), order);
  return [...new Set(inOrder.map(({ songId }) => songId))];
}

/** Null when this song has nothing that fits. */
function withSong(deal: Deal, hand: Hand, part: Part, song: string, random: Random): Hand | null {
  const { pack } = deal;
  const isIts = ({ songId }: Loop) => songId === song;
  const isFrom = (sound: SoundId | undefined, other: string) =>
    sound !== undefined && songOf(pack, sound) === other;
  const [kick, hats, perc] = [hand.kick[0], hand.hats[0], hand.perc[0]];
  switch (part) {
    case 'drums': {
      const all = loopsIn(deal, 'kick').filter(isIts);
      const other = all.find((loop) => mateOf(deal, loop, 'hats')) ?? all[0];
      if (!other || isFrom(perc, song)) return null;
      // The hats go with the kick of their song, unless they were swapped before.
      const isOneBeat = kick !== undefined && isFrom(hats, songOf(pack, kick));
      const mate = isOneBeat ? mateOf(deal, other, 'hats') : undefined;
      return {
        ...hand,
        kick: [other.id],
        snare: idsOf(mateOf(deal, other, 'snare')),
        hats: mate ? [mate.id, ...hand.hats.slice(1)] : hand.hats,
      };
    }
    case 'hats': {
      const other = loopsIn(deal, 'hats').find(isIts);
      if (!other || isFrom(perc, song)) return null;
      return { ...hand, hats: [other.id, ...hand.hats.slice(1)] };
    }
    case 'perc': {
      const other = loopsIn(deal, 'perc').find(isIts);
      if (!other || isFrom(kick, song) || isFrom(hats, song)) return null;
      const change = idsOf(hatsOf(deal, other));
      return { ...hand, perc: [other.id], hats: [...hand.hats.slice(0, 1), ...change] };
    }
    case 'bed': {
      const base = basesOf(pack, deal).find(({ songId }) => songId === song);
      const isSung = (bed: string) => Number(isSungByItself(deal, bed));
      const [first, second = first] = (base ? bedsAtHand(deal, base) : []).toSorted(
        (a, b) => isSung(b) - isSung(a),
      );
      if (!first || !second) return null;
      const beds = [first, second] as const;
      const leads = (layer: 'voice' | 'riff') => leadsOver(deal, beds, layer, hand[layer], random);
      const other = { ...hand, beds, voice: leads('voice'), riff: leads('riff') };
      const isFull = songsIn(pack, other).length > MOST_SONGS;
      return isFull ? { ...other, riff: ownLeads(deal, beds, 'riff') } : other;
    }
    default: {
      const all = hostsOf(pack, deal).flatMap((host) => loopsIn(deal, part, host));
      const fitting = all.filter((loop) => isIts(loop) && fitsOver(pack, loop.id, hand.beds[0]));
      return fitting.length ? { ...hand, [part]: idsOf(...fitting).slice(0, 2) } : null;
    }
  }
}

/** Those that were there and fit the new chords, else those of the new song, and else a guest. */
function leadsOver(
  deal: Deal,
  beds: Hand['beds'],
  layer: 'voice' | 'riff',
  before: readonly SoundId[],
  random: Random,
): readonly SoundId[] {
  const kept = before.filter((id) => fitsOver(deal.pack, id, beds[0]));
  if (kept.length) return kept;
  const own = ownLeads(deal, beds, layer);
  return own.length ? own : idsOf(draw(guestsOver(deal, beds, layer), () => 1, random));
}

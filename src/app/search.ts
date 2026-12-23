import type { Track } from '../core/ports.ts';
import { plain } from './names.ts';

const MOST = 50;

type Name = readonly [title: string, artist: string];
/** Making the names plain takes far longer than looking through them, and each letter typed is a search. */
const names = new WeakMap<Track, Name>();

function nameOf(track: Track): Name {
  const known = names.get(track);
  if (known) return known;
  const name: Name = [plain(track.title), plain(track.artist ?? '')];
  names.set(track, name);
  return name;
}

/** Finds songs by title and artist. The words can be in any order, and need not be complete. */
export function searchSongs(songs: readonly Track[], text: string): readonly Track[] {
  const words = plain(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const found: { track: Track; score: number; length: number }[] = [];
  for (const track of songs) {
    const [title, artist] = nameOf(track);
    const score = scoreOf(title, artist, words);
    if (score) found.push({ track, score, length: title.length + artist.length });
  }
  // In a short name the words are more of it.
  found.sort((a, b) => b.score - a.score || a.length - b.length);
  return found.slice(0, MOST).map(({ track }) => track);
}

/** Zero when a word is missing. */
function scoreOf(title: string, artist: string, words: readonly string[]): number {
  let score = 0;
  for (const word of words) {
    const [inTitle, inArtist] = [matchOf(title, word), matchOf(artist, word)];
    if (!inTitle && !inArtist) return 0;
    score += inTitle >= inArtist ? 2 * inTitle + 1 : 2 * inArtist;
  }
  return score;
}

/** A whole word is better than the beginning of one, and that is better than the middle. */
function matchOf(text: string, word: string): number {
  if (text.includes(` ${word} `)) return 3;
  if (text.includes(` ${word}`)) return 2;
  return text.includes(word) ? 1 : 0;
}

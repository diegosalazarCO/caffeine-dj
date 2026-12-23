import type { Track } from '../core/ports.ts';
import { plain } from '../core/lib/names.ts';

const MOST = 50;
/** Letters with a plain form that Unicode does not know. */
const PLAIN: Record<string, string> = { ø: 'o', ß: 'ss', æ: 'ae', ł: 'l' };

/** A title or an artist. */
interface Name {
  readonly words: string;
  /** In one piece, because AC/DC and T.N.T. are typed without the signs. */
  readonly joined: string;
}
type Names = readonly [title: Name, artist: Name];
/** Making the names plain takes far longer than looking through them, and each letter typed is a search. */
const names = new WeakMap<Track, Names>();

const typed = (text: string) => plain(text).replace(/[øßæł]/g, (letter) => PLAIN[letter]!);

function nameOf(text = ''): Name {
  const words = typed(text);
  return { words, joined: words.replaceAll(' ', '') };
}

function namesOf(track: Track): Names {
  const known = names.get(track);
  if (known) return known;
  const both: Names = [nameOf(track.title), nameOf(track.artist)];
  names.set(track, both);
  return both;
}

/** Finds songs by title and artist. The words can be in any order, and need not be complete. */
export function searchSongs(songs: readonly Track[], text: string): readonly Track[] {
  const words = typed(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const found: { track: Track; score: number; length: number }[] = [];
  for (const track of songs) {
    const [title, artist] = namesOf(track);
    const score = scoreOf(title, artist, words);
    if (score) found.push({ track, score, length: title.words.length + artist.words.length });
  }
  // In a short name the words are more of it.
  found.sort((a, b) => b.score - a.score || a.length - b.length);
  return found.slice(0, MOST).map(({ track }) => track);
}

/** Zero when a word is missing. */
function scoreOf(title: Name, artist: Name, words: readonly string[]): number {
  let score = 0;
  for (const word of words) {
    const [inTitle, inArtist] = [matchOf(title, word), matchOf(artist, word)];
    if (!inTitle && !inArtist) return 0;
    score += inTitle >= inArtist ? 2 * inTitle + 1 : 2 * inArtist;
  }
  return score;
}

/** A whole word is better than the beginning of one, and that is better than the middle. */
function matchOf({ words, joined }: Name, word: string): number {
  if (!joined.includes(word)) return 0;
  if (joined === word || words.includes(` ${word} `)) return 3;
  return joined.startsWith(word) || words.includes(` ${word}`) ? 2 : 1;
}

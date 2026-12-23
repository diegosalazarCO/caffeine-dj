import type { Track } from '../core/ports.ts';

const MOST = 50;

/** Finds songs by title and artist. The words can be in any order, and need not be complete. */
export function searchSongs(songs: Iterable<Track>, text: string): readonly Track[] {
  const words = plain(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const found: { track: Track; score: number; length: number }[] = [];
  for (const track of songs) {
    const [title, artist] = [plain(track.title), plain(track.artist ?? '')];
    const score = scoreOf(title, artist, words);
    if (score) found.push({ track, score, length: title.length + artist.length });
  }
  // In a short name the words are more of it.
  found.sort((a, b) => b.score - a.score || a.length - b.length);
  return found.slice(0, MOST).map(({ track }) => track);
}

/** Without case, accents and punctuation, and with a space around every word. */
function plain(text: string): string {
  const letters = text
    .normalize('NFD')
    .replace(/[\p{M}'’]/gu, '')
    .toLowerCase();
  return ` ${letters.replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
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

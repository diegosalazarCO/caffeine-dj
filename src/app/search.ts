import type { Track } from '../core/ports.ts';

const MOST = 50;

/** Finds songs by title and artist. The words can be in any order, and need not be complete. */
export function searchSongs(songs: Iterable<Track>, text: string): readonly Track[] {
  const words = plain(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const found: { track: Track; score: number }[] = [];
  for (const track of songs) {
    const score = scoreOf(plain(track.title), plain(track.artist ?? ''), words);
    if (score) found.push({ track, score });
  }
  found.sort((a, b) => b.score - a.score);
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
    const best = Math.max(4 * matchOf(title, word), 3 * matchOf(artist, word));
    if (!best) return 0;
    score += best;
  }
  return score;
}

/** A whole word is better than the beginning of one, and that is better than the middle. */
function matchOf(text: string, word: string): number {
  if (text.includes(` ${word} `)) return 4;
  if (text.includes(` ${word}`)) return 3;
  return text.includes(word) ? 1 : 0;
}

import type { Track } from '../core/ports.ts';

/** Words and signs between the artists of one song. */
const BETWEEN = /[,;&/+]|\s(?:feat|ft|featuring|vs|x|and)\b\.?\s/iu;

/** Without case, accents and punctuation, and with one space around every word. */
export function plain(text: string): string {
  const letters = text
    .normalize('NFD')
    .replace(/[\p{M}'’]/gu, '')
    .toLowerCase();
  return ` ${letters.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

/**
 * The same for two videos of a song, such as the album version and the music video. A live version or a remix
 * says so in its title. Null when there is too little to go by.
 */
export function nameOf({ title, artist }: Track): string | null {
  const words = [plain(artist ?? ''), plain(title)];
  return words.every((text) => text.trim()) ? words.join('|') : null;
}

/** Everybody in a field such as "A, B & C". */
export function artistsIn(artist = ''): readonly string[] {
  return artist
    .split(BETWEEN)
    .map((name) => plain(name).trim())
    .filter(Boolean);
}

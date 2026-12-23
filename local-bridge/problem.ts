/** Something the owner can fix. The message is a sentence for them; no stack trace is shown. */
export class Problem extends Error {
  override name = 'Problem';
}

/** One line of text that is safe to print: a track's title could carry terminal commands. */
export function printable(text: string): string {
  return text
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
}

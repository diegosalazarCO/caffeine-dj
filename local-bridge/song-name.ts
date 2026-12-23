export interface SongName {
  title: string;
  artist?: string;
}

/** A bracket is an advertisement when one of these is in it, and nothing else but the fillers. */
const ADVERTISING =
  /^(official|oficial|officiel(le)?|v[ií]deos?|videoclip|clip|mv|lyrics?|letra|paroles|audio|visuali[sz]er|download|hd|hq|uhd|[48]k|\d+p|\d+fps|remaster(ed|izado)?)$/;
const FILLER =
  /^(the|with|in|and|con|en|free|link|digital|original|music|musical|song|full|high|quality|version|(19|20)\d\d)$/;
/** Another recording of the song, which the listener wants to know. */
const VERSION =
  'live|directo|vivo|(?:re)?mix(?:ed)?|edit|acoustic|ac[uú]stico|unplugged|cover|demo|session|instrumental|version';
const HAS_VERSION = new RegExp(`\\b(${VERSION})\\b`, 'i');
/** "Live at the Hall", "Radio Edit" or "From the Film", but not "Far from Home". */
const IS_VERSION = new RegExp(`^(${VERSION}|from|part|pt)\\b|\\b(${VERSION})$`, 'i');
const DASH = /\s+[-–—]\s+/;

function isAdvertising(text: string): boolean {
  const words =
    text
      .toLowerCase()
      .replace('m/v', 'mv')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return (
    words.some((word) => ADVERTISING.test(word)) &&
    words.every((word) => ADVERTISING.test(word) || FILLER.test(word))
  );
}
const unlessAdvertising = (text: string) => (isAdvertising(text) ? '' : text);

/** "TheBandVEVO" and "The Band" are the same. */
const plain = (name: string) =>
  name
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]/gu)
    ?.join('');
const isBy = (name: string, artist = '') =>
  [artist, ...artist.split(',')].some((one) => plain(one) && plain(one) === plain(name));

function dropAdvertising(raw: string, artist?: string): string {
  const [name = '', ...parts] = raw
    .replace(/\s*[([【][^()[\]【】]*[)\]】]/g, unlessAdvertising)
    .replace(/(\s+[-–—])?\s+official\s.*$/i, unlessAdvertising)
    .replace(/\s+[-–—]\s+[^-–—]*remaster[^-–—]*$/i, unlessAdvertising)
    .replace(/(?<![-–—|])\s+(hd|hq|4k|(with )?lyrics)$/i, '')
    .split(/\s+[|｜]\s+/);
  // "The Band - The Song | The Album"
  const kept = parts.filter(
    (part) =>
      !isAdvertising(part) && !isBy(part, artist) && (HAS_VERSION.test(part) || !DASH.test(name)),
  );
  return [name, ...kept].join(' | ').trim() || raw;
}

/**
 * Makes a name from YouTube fit for a list of songs: "The Band - The Song (Official Video)", uploaded
 * by "Some Records", is "The Song" by "The Band". One that leaves doubts stays as it is.
 */
export function cleanSongName(raw: SongName): SongName {
  const artist = raw.artist?.replace(/ - Topic$|\s*VEVO$/, '').trim();
  const title = dropAdvertising(raw.title.replace(/\s+/g, ' ').trim(), artist);
  const parts = title.split(DASH);
  const [first, last] = [parts[0]!, parts.at(-1)!];
  const afterFirst = title.slice(first.length).replace(DASH, '');
  const beforeLast = title.slice(0, title.length - last.length).replace(/\s+[-–—]\s+$/, '');
  // Several names are musicians. A single one is often only the channel, spelled as one word.
  const several = artist?.includes(',');
  const by = (name: string) => (several ? artist! : name);

  if (parts.length > 1) {
    if (isBy(first, artist)) return { title: afterFirst, artist: by(first) };
    if (isBy(last, artist)) return { title: beforeLast, artist: by(last) };
    // "The Song - Live", and "03 - The Song" from an old collection.
    const song = parts[1]!.replace(/\s*[([|｜].*$/, '');
    const isName = /\p{L}/u.test(first) && !IS_VERSION.test(song);
    if (isName && !several) return { title: afterFirst, artist: first };
  }
  return { title, ...(artist && { artist }) };
}

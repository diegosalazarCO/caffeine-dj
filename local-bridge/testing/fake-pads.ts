// The folder that the live Remixer's tool leaves in the library. Titles are made up, and so is any sound.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  BEAT_FRAMES,
  ENOUGH,
  PAD_LAYERS,
  ROOMS,
  STYLE,
  STYLES,
  type LoopFile,
  type PackFile,
  type PadLayer,
  type RoomId,
  type StyleId,
} from '../../src/core/jam/loops.ts';

interface PadsOptions {
  /** Another one gives another pack. */
  readonly seed?: number;
  /** Where the tool writes until it is done, or where it wrote the first version. */
  readonly folder?: string;
  /** The file to copy for a sound. Without it no file holds any sound. */
  readonly soundOf?: (sound: PackFile['loops' | 'effects'][number]) => string;
}

export function writePads(
  library: string,
  { seed = 1, folder = '.pads-2', soundOf }: PadsOptions = {},
): PackFile {
  const dir = path.join(library, folder);
  const pack = smallPack(seed);
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack));
  for (const sound of [...pack.loops, ...pack.effects]) {
    const file = path.join(dir, `${sound.id}.webm`);
    if (soundOf) copyFileSync(soundOf(sound), file);
    else writeFileSync(file, `the sound of ${sound.id}`);
  }
  return pack;
}

/** Songs of a style, one for each of its beds. */
const SONGS = ENOUGH.band;
/** The bar of a song where a layer is cut out. Kick, snare and hats are one cut, and so are a bed and its voice. */
const BAR: Readonly<Record<PadLayer, number>> = {
  ...{ kick: 24, snare: 24, hats: 24, perc: 32 },
  ...{ bass: 8, band: 8, voice: 8, riff: 40 },
};
const EDGES = { lead: 4_800, tail: 4_800 };

/** All styles, each with just as many loops as it needs to take part. A voice or a riff fits all beds of its room. */
function smallPack(seed: number): PackFile {
  // Like the real ones, which are a hash of the file.
  const idOf = (...parts: readonly (string | number)[]) =>
    createHash('sha256')
      .update([seed, ...parts].join())
      .digest('base64url')
      .slice(0, 16);
  const loops = STYLES.flatMap((style) =>
    PAD_LAYERS.flatMap((layer) =>
      Array.from({ length: ENOUGH[layer === 'bass' ? 'band' : layer] }, (_, i): LoopFile => {
        // From the last song on, so that there is always one with other drums.
        const song = layer === 'perc' ? SONGS - i : i + 1;
        return {
          ...{ id: idOf(style, layer, song), style, layer, bar: BAR[layer], ...EDGES },
          ...{ song: `${STYLE[style].name} Song ${song}`, songId: `${style}-${song}` },
          channels: layer === 'band' || layer === 'riff' ? 2 : 1,
          ...(BAR[layer] === BAR.band && { bed: bedOf(style, song) }),
          ...((layer === 'voice' || layer === 'riff') && { over: bedsIn(STYLE[style].room) }),
          ...(layer === 'voice' && { enters: [0, 4] }),
        };
      }),
    ),
  );
  const effects = (Object.keys(ROOMS) as RoomId[]).flatMap((room) =>
    (['rise', 'hit'] as const).map((kind) => ({
      ...{ id: idOf(room, kind), room, kind, beats: kind === 'rise' ? 8 : 4, ...EDGES },
      channels: 2 as const,
    })),
  );
  return { version: 2, beatFrames: BEAT_FRAMES, loops, effects };
}

const bedOf = (style: StyleId, song: number) => `${style}-${song}-${BAR.band}`;
const bedsIn = (room: RoomId) =>
  STYLES.filter((style) => STYLE[style].room === room).flatMap((style) =>
    Array.from({ length: SONGS }, (_, i) => bedOf(style, i + 1)),
  );

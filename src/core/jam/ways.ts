// How one variation goes into the next, like a DJ with faders: one thing after the other, and something always stays.
import { canSing, drawEnding, drawPhrase, settled, type Draft, type Step } from './arrange.ts';
import { bedOf, fitsOver } from './hand.ts';
import { draw, type Random } from './journey.ts';
import { BAR_BEATS, DRUM_LAYERS, LOOP_BEATS, ROOMS, type RoomId, type SoundId } from './loops.ts';
import {
  BACK,
  beatIn,
  echoEndAt,
  HALF_BEATS,
  isOut,
  isTwice,
  lastIn,
  NOTHING,
  settle,
  stackBefore,
  stackOf,
  type Scene,
} from './stacks.ts';
import type { Stack, Way } from './state.ts';

/** Two bars in which the old tempo rings out. */
export const HINGE_BEATS = 2 * BAR_BEATS;

/** Kick, snare, percussion, riff and voice leave, and the rest rings on. If the band is silent, the hats do. */
export function drawHinge(scene: Scene, next: RoomId, random: Random): Draft {
  const { bass, band, hats } = stackBefore(scene);
  const { bed } = scene.lines.at(-1)!;
  // Whatever the listener put in belongs to the old tempo and leaves with it.
  const open = { ...scene, holds: scene.holds.filter(({ sound }) => sound === null) };
  // The bass stays, and the filter takes it away bit by bit. If it left with the drums, there would be a hole.
  const wish = stackOf(band ? { bass, band, hats } : { hats: hats ?? beatIn(scene, 'hats') });
  const steps = settled(open, bed, HINGE_BEATS, [[0, () => wish]], random);
  const isThrown = scene.phrases.at(-1)?.ending === 'throw';
  // A room with another echo cuts the old one on the line, so nobody would hear the throw.
  const isCut = ROOMS[scene.room].echoS !== ROOMS[next].echoS;
  // Without drums the new tempo begins with its band, and that may not sound over an echo in the old key.
  const isBare = DRUM_LAYERS.every((layer) => isOut(scene.holds, layer, scene.at + HINGE_BEATS));
  return {
    ...{ kind: 'hinge', beats: HINGE_BEATS, bed, steps },
    ending: isThrown || isCut || isBare ? 'none' : 'throw',
  };
}

/** The voice with which the next variation can come as a guest: it fits the band that plays and the one that follows. */
export function guestOver({ pack, choice, lines }: Scene): SoundId | undefined {
  const last = lastIn(lines, 'voice');
  return choice.voice.find(
    (id) =>
      id !== last && fitsOver(pack, id, lines.at(-1)!.bed) && fitsOver(pack, id, choice.beds[0]!),
  );
}

/** The first phrase of a variation. The scene is already its own, and the past that of the one before. */
export function drawTurn(scene: Scene, way: Way, random: Random): Draft {
  if (way === 'drop' || way === 'cut') return drawPhrase(scene, { left: 2, kind: 'peak' }, random);
  const { choice, phrases, lines } = scene;
  const stays = way === 'carry' || way === 'guest';
  const bed = stays ? lines.at(-1)!.bed : choice.beds[0]!;
  const wishes = stepsOf(scene, way, bed, random);
  const steps = settled(scene, bed, LOOP_BEATS, wishes, random);
  const isAfterGap = phrases.at(-1)?.ending === 'gap';
  const isGap = way === 'guest' && !isAfterGap;
  return {
    ...{ kind: way === 'open' ? 'open' : 'turn', bed, beats: LOOP_BEATS, steps },
    ending: isGap ? 'gap' : drawEnding(scene, steps.at(-1)![1], undefined, random),
  };
}

function stepsOf(scene: Scene, way: Way, bed: string, random: Random): readonly Step[] {
  const { pack, choice } = scene;
  const [kick, snare, hats] = BACK.map((layer) => choice[layer][0]);
  const { bass, band } = bedOf(pack, bed);
  switch (way) {
    case 'open': {
      const leads = (['riff', 'voice'] as const).flatMap((layer) =>
        choice[layer].filter((id) => fitsOver(pack, id, bed)).map((id) => ({ [layer]: id })),
      );
      const [perc] = choice.perc;
      const body = { perc, ...draw(leads, () => 1, random) };
      // No kick yet, because a song of the other DJ may still be fading out. The bass is only for where nothing else fits.
      const first = stackOf({ hats, band, ...(perc || leads.length ? body : { bass }) });
      const rest = draw([{ snare }, { bass }], () => 1, random)!;
      return [
        [0, () => first],
        [HALF_BEATS, () => stackOf({ ...first, kick, ...rest })],
      ];
    }
    case 'guest': {
      const voice = guestOver(scene);
      return [
        [0, (old) => stackOf({ kick, hats, ...old, bass, band, voice, riff: undefined })],
        [HALF_BEATS, (now) => ({ ...now, ...stackOf({ hats }) })],
      ];
    }
    case 'hinge':
      return [
        [0, () => stackOf({ kick, snare, hats })],
        [HALF_BEATS, () => stackOf({ kick, snare, hats, bass, band })],
      ];
    default: {
      const { voice } = canSing(scene) ? stackBefore(scene) : NOTHING;
      return [
        [0, (old) => stackOf({ kick, ...old, hats, perc: undefined, bass, band, voice })],
        [HALF_BEATS, (now) => stackOf({ ...now, kick, snare })],
      ];
    }
  }
}

/**
 * After a tap on Drop: the band with a riff, or with the percussion where no riff fits, and the hats if they sounded. All of
 * the rest will come back at once. While the echo of an old key is there, it is only hats and percussion.
 */
export function thinOut(scene: Scene, beats: number, isNew: boolean): Draft {
  const { choice, pack, at } = scene;
  const last = scene.lines.at(-1)!;
  const bed = isNew ? choice.beds[0]! : last.bed;
  const band = isOut(scene.holds, 'band', at) ? undefined : bedOf(pack, bed).band;
  const riffs = [last.stack.riff, ...choice.riff].flatMap((id) => id ?? []);
  const riff = band && riffs.find((id) => fitsOver(pack, id, bed));
  const perc = last.stack.perc ?? choice.perc[0];
  const beat = beatIn(scene, 'hats');
  const hats = isNew ? beat : last.stack.hats;
  // The percussion has the hats of its own song in it already.
  const thin = riff
    ? { hats, band, riff }
    : { hats: isTwice(pack, perc, hats) ? undefined : hats, band, perc };
  const free = echoEndAt(scene.phrases, at);
  const wishes: readonly (readonly [beat: number, stack: Stack])[] =
    at < free
      ? [
          [0, stackOf({ hats: beat, perc: choice.perc[0] })],
          [free - at, stackOf(thin)],
        ]
      : [[0, stackOf(thin)]];
  let before = stackBefore(scene);
  const steps = wishes.map(([after, wish]) => {
    before = settle(scene, wish, bed, at + after, before);
    return [after, before] as const;
  });
  return { ...{ kind: 'break', beats, bed, steps }, ending: 'stop' };
}

// How one variation goes into the next, like a DJ with faders: one thing after the other, and something always stays.
import { canSing, drawEnding, drawPhrase, settled, type Draft, type Step } from './arrange.ts';
import { bedOf, fitsOver } from './hand.ts';
import { draw, type Random } from './journey.ts';
import { BAR_BEATS, DRUM_LAYERS, LOOP_BEATS, type SoundId } from './loops.ts';
import {
  BACK,
  beatIn,
  HALF_BEATS,
  isEchoing,
  isOut,
  lastIn,
  NOTHING,
  settle,
  stackBefore,
  stackOf,
  type Scene,
} from './stacks.ts';
import type { Way } from './state.ts';

/** Two bars in which the old tempo rings out. */
export const HINGE_BEATS = 2 * BAR_BEATS;

/** Kick, snare, percussion, riff and voice leave, and the rest rings on. If the band is silent, the hats do. */
export function drawHinge(scene: Scene, random: Random): Draft {
  const { bass, band, hats } = stackBefore(scene);
  const { bed } = scene.lines.at(-1)!;
  // Whatever the listener put in belongs to the old tempo and leaves with it.
  const open = { ...scene, holds: scene.holds.filter(({ sound }) => sound === null) };
  // The bass stays, and the filter takes it away bit by bit. If it left with the drums, there would be a hole.
  const wish = stackOf(band ? { bass, band, hats } : { hats: hats ?? beatIn(scene, 'hats') });
  const steps = settled(open, bed, HINGE_BEATS, [[0, () => wish]], random);
  const isTwice = scene.phrases.at(-1)?.ending === 'throw';
  // Without drums the new tempo begins with its band, and that may not sound over an echo in the old key.
  const isBare = DRUM_LAYERS.every((layer) => isOut(scene.holds, layer, scene.at + HINGE_BEATS));
  return {
    ...{ kind: 'hinge', beats: HINGE_BEATS, bed, steps },
    ending: isTwice || isBare ? 'none' : 'throw',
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
      // No kick yet, because a song of the other DJ may still be fading out.
      const leads = (['riff', 'voice', 'perc'] as const).flatMap((layer) =>
        choice[layer].filter((id) => fitsOver(pack, id, bed)).map((id) => ({ [layer]: id })),
      );
      const lead = draw([NOTHING, ...leads], () => 1, random)!;
      const rest = draw([{ snare }, { bass }], () => 1, random)!;
      return [
        [0, () => stackOf({ hats, band, ...lead })],
        [HALF_BEATS, () => stackOf({ hats, band, ...lead, kick, ...rest })],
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
 * After a tap on Drop: the band with a riff, or the hats if it is silent, and all of the rest will come back at once. While
 * the echo of an old key is there, it is only the hats.
 */
export function thinOut(scene: Scene, beats: number, isNew: boolean): Draft {
  const { choice, pack } = scene;
  const last = scene.lines.at(-1)!;
  const bed = isNew ? choice.beds[0]! : last.bed;
  const { hats, band = hats ? undefined : bedOf(pack, bed).band } = last.stack;
  const riff = last.stack.riff ?? choice.riff.find((id) => fitsOver(pack, id, bed));
  const isBare = isNew || isEchoing(scene, scene.at);
  const wish = isBare ? { hats: beatIn(scene, 'hats') } : { hats, band, riff: band && riff };
  const stack = settle(scene, stackOf(wish), bed, scene.at, stackBefore(scene));
  return { kind: 'break', beats, bed, steps: [[0, stack]], ending: 'stop' };
}

// How a note looks on a cable. In the player only the strong cables and the ropes open where their voice sounds, and the
// thin ones swing: they hear bands of a mixed sound, and what is in one is seldom one instrument. A sheet has every note
// on its own strand. So here a thin cable swells where a note is: a hit is a bead that runs down it, and a held note a
// long bulge. A figure that is drawn like this is the same one at rest, to the last bit.
import { COMPOSITION, SLEEVE, type Kind, type Spec } from '../leg/cables.ts';
import type { Design, LimbDesign } from '../leg/design.ts';

/**
 * How many times its width a note of full strength adds to a cable of each kind, where the drawing does not say it for
 * that cable. Chosen by looking at a riff alone on the one leg, in a film of 1920 by 1080:
 *
 * - A thin cable is three pixels wide there. Under four times as much, a bead on it is lost among the others.
 * - A rope comes apart into its two strands, and a sleeve bulges. With the player's 0.5 a single note could not be told.
 * - The strong ones open into two walls as they always do, and the fine wires stay fine. What swings is smoothed along
 *   the limb, so a fine wire would not show beads but become a thick one, and the engraving a blur.
 */
const OPENS: Partial<Record<Kind, number>> = { middle: 4, rope: 1.3, braid: 1.3 };

/**
 * In the player a voice is a band of the sound, and the high bands have the fine wires: twigs, hairs and short ropes.
 * In a sheet the strands from 4 to 8 are the tune and the voice, which are what a film is about, and the two strands
 * of the bass have five strong cables between them. So on the one leg some cables listen to another strand here, and
 * each strand of a melody has a cable that begins at the top, where the score goes into the body:
 *
 * - Two of the three strong cables of strand 2 are for 7 and 8, where most of the voice is.
 * - The great rope, which runs down the whole leg, changes with the small one: 6 has more notes than 5.
 * - The wires that come out of the sleeve go on with what the sleeve plays, down to the ankle.
 *
 * The other figures keep their voices until somebody has looked at them, and so does the figure that stands alone: it
 * was looked at as it is.
 */
const STRANDS: readonly { readonly is: (spec: Spec) => boolean; readonly strand: number }[] = [
  { is: ({ kind, voice, width }) => kind === 'strong' && voice === 2 && width === 4.3, strand: 7 },
  { is: ({ kind, voice, width }) => kind === 'strong' && voice === 2 && width === 3.1, strand: 8 },
  { is: ({ kind, voice, hangs }) => voice === 5 && (kind === 'rope' || !!hangs), strand: 6 },
  { is: ({ kind, voice }) => kind === 'rope' && voice === 6, strand: 5 },
  {
    is: ({ kind, startsUnder }) => kind === 'hair' && startsUnder === SLEEVE,
    strand: SLEEVE.voice,
  },
];
const strandOf = (spec: Spec): number =>
  COMPOSITION.includes(spec)
    ? (STRANDS.find(({ is }) => is(spec))?.strand ?? spec.voice)
    : spec.voice;

/** The same figure, with cables that show notes. With `joined`, it plays a score that goes into it at the top. */
export function showingNotes(design: Design, joined = false): Design {
  return { ...design, limbs: design.limbs.map((limb) => limbShowingNotes(limb, joined)) };
}

/** Cables know each other as they are written down, so each one is made once, and all that name it get the new one. */
function limbShowingNotes(limb: LimbDesign, joined: boolean): LimbDesign {
  const made = new Map<Spec, Spec>();
  const of = (spec: Spec): Spec => {
    const known = made.get(spec);
    if (known) return known;
    const opens = spec.opens ?? OPENS[spec.kind];
    const its: Spec = {
      ...spec,
      voice: joined ? strandOf(spec) : spec.voice,
      ...(opens === undefined ? {} : { opens }),
      ...(spec.startsUnder ? { startsUnder: of(spec.startsUnder) } : {}),
      ...(spec.endsUnder ? { endsUnder: of(spec.endsUnder) } : {}),
    };
    made.set(spec, its);
    return its;
  };
  return {
    ...limb,
    cables: limb.cables.map(of),
    outline: [of(limb.outline[0]), of(limb.outline[1])],
    throws: limb.throws.map((thrown) => ({
      ...thrown,
      edge: of(thrown.edge),
      lines: thrown.lines.map(of),
    })),
  };
}

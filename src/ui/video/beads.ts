// How a note looks on a cable. In the player only the strong cables and the ropes open where their voice sounds, and the
// thin ones swing: they hear bands of a mixed sound, and what is in one is seldom one instrument. A sheet has every note
// on its own strand. So here a thin cable swells where a note is: a hit is a bead that runs down it, and a held note a
// long bulge. A figure that is drawn like this is the same one at rest, to the last bit.
import type { Kind, Spec } from '../leg/cables.ts';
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

/** The same figure, with cables that show notes. */
export function showingNotes(design: Design): Design {
  return { ...design, limbs: design.limbs.map(limbShowingNotes) };
}

/** Cables know each other as they are written down, so each one is made once, and all that name it get the new one. */
function limbShowingNotes(limb: LimbDesign): LimbDesign {
  const made = new Map<Spec, Spec>();
  const of = (spec: Spec): Spec => {
    const known = made.get(spec);
    if (known) return known;
    const opens = spec.opens ?? OPENS[spec.kind];
    const its: Spec = {
      ...spec,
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

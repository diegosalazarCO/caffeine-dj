// With the real moods. What a listener can wish for is in wish.test.ts.
import { expect, it } from 'vitest';
import { steadyTrack } from '../core/fake-tracks.ts';
import type { Crate } from '../core/ports.ts';
import { profileOf } from '../core/profile.ts';
import type { Sound } from '../core/track.ts';
import { Library } from './library.ts';
import { SECTION, toggledSection } from '../core/wish.ts';

const NEUTRAL: Sound = {
  ...{ energy: 0.5, glad: 0.5, electronic: 0.5, hypnotic: 0.5 },
  ...{ heavy: 0.5, mellow: 0.5, soulful: 0.5, indie: 0.5 },
};
const profile = profileOf(steadyTrack(120));
/** Songs that go from one sound to nearly another, so that no two fit a mood equally well. */
const crate = (id: string, count: number, sound: (share: number) => Partial<Sound>): Crate => ({
  id,
  name: id,
  keepOrder: false,
  tracks: Array.from({ length: count }, (_, i) => ({
    id: `${id} ${i}`,
    title: `Song ${id} ${i}`,
    profile: { ...profile, sound: { ...NEUTRAL, ...sound(i / count) } },
  })),
});

it('compares the songs of the section with each other, so that Party is not nearly all of it', () => {
  const library = new Library({ moods: [], leftOut: [] });
  library.list([
    crate('Rock', 300, (share) => ({ heavy: 1, glad: 0.3 * share, energy: share })),
    crate(`${SECTION.prefix}Dances`, 40, (share) => ({
      // Late Night has room for them all, so none has to go where it does not fit.
      ...{ mellow: 1, soulful: 1 },
      ...{ heavy: 0.1, energy: 0.7 + 0.3 * share, glad: 0.7 + 0.3 * share },
    })),
  ]);
  // Beside so much rock, every one of them is a song for a party.
  expect(library.counts.get('party')).toBe(40);
  library.setWish({ ...library.wish, ...toggledSection(library.wish) });
  expect(library.counts.get('party')).toBe(6);
  expect(library.fitting).toHaveLength(40);
});

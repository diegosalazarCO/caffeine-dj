import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INSTRUMENTS } from '../src/core/dsp/kit.ts';
import { KIT_FILES } from '../src/core/kit-files.ts';
import { KIT_RECIPES, LIBRARIES } from './kit-recipes.ts';
import { candidatesOf, SOURCES, sourcesOf } from './kit-studio.ts';
import { LICENSES } from './licenses.ts';

const recipes = Object.entries(KIT_RECIPES).map(([genre, { sounds }]) => ({ genre, sounds }));
const all = recipes.flatMap(({ sounds }) => Object.values(sounds));

describe('the recipes of the kits', () => {
  it('choose from exactly the originals whose hash we know', () => {
    const candidates = new Set(all.flatMap(candidatesOf));
    expect(Object.keys(SOURCES).sort()).toEqual([...candidates].sort());
    for (const path of all.flatMap(sourcesOf)) expect(candidates).toContain(path);
  });

  it('take only from libraries that are free for every use', () => {
    for (const { license } of Object.values(LIBRARIES)) {
      expect(license).toBe('CC0-1.0');
      expect(LICENSES[license]).toBeDefined();
    }
    for (const path of Object.keys(SOURCES))
      expect(Object.keys(LIBRARIES)).toContain(path.split('/')[0]);
  });

  it.each(recipes)('were followed when $genre was built', ({ genre, sounds }) => {
    const built = KIT_FILES[genre as keyof typeof KIT_FILES]!;
    expect(built.file).toMatch(new RegExp(`^${genre}-[0-9a-f]{8}\\.webm$`));
    expect(Object.keys(built.sounds).sort()).toEqual(Object.keys(sounds).sort());
    for (const [name, recipe] of Object.entries(sounds)) {
      expect(INSTRUMENTS).toContain(name);
      const { takes, channels, pan } = built.sounds[name as keyof typeof built.sounds]!;
      expect(channels, name).toBe(recipe.isStereo ? 2 : 1);
      expect(pan, name).toBe(recipe.pan);
      if (recipe.kind === 'stroke') {
        expect(
          takes.filter(({ isSoft }) => !isSoft),
          name,
        ).toHaveLength(recipe.full.takes);
        expect(
          takes.filter(({ isSoft }) => isSoft),
          name,
        ).toHaveLength(recipe.soft?.takes ?? 0);
      }
      if (recipe.kind === 'note') expect(takes, name).toHaveLength(recipe.notes.length);
      if (recipe.kind === 'chord')
        expect(takes, name).toHaveLength(recipe.roots.length * recipe.takes);
    }
  });

  // Whatever else lay there would go out with the site. A kit that is missing would only be noticed by its computed sounds.
  it.each(Object.values(KIT_FILES))('made $file, and it is the one in the folder', ({ file }) => {
    const kit = readFileSync(join(import.meta.dirname, '../public/kits', file));
    expect(file).toContain(`-${createHash('sha256').update(kit).digest('hex').slice(0, 8)}.`);
  });
});

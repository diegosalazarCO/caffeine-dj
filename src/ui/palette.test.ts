// Measures the palette: every pair of words and what is behind them, and that each pad has a colour of its own.
import { describe, expect, it } from 'vitest';
import { STYLES, type StyleId } from '../core/jam/loops.ts';
import { REMIXER_TILE, SECTION_TILE, TILES } from './lib/moods.ts';
import { STYLE_TILES } from './lib/styles.ts';
import icon from '../../public/icons/icon.svg?raw';
import manifest from '../../public/manifest.webmanifest?raw';
import page from '../../index.html?raw';
import palette from './palette.css?raw';

type Colour = readonly [number, number, number];

/** The colours of the first rule, which is what a browser has without any wish of its reader. */
const NAMED = new Map(
  [...palette.slice(0, palette.indexOf('@media')).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(
    ([, name, value]) => [name!, value!] as const,
  ),
);
/** As six digits, also for `var(--page)` and for what a `Tile` says. */
function hexOf(named: string): string {
  const name = /^var\((--[\w-]+)\)$/.exec(named)?.[1] ?? named;
  const value = NAMED.get(name) ?? name;
  if (/^#[0-9a-f]{6}$/.test(value)) return value;
  if (value === named) throw new Error(`${named} is no colour of palette.css`);
  return hexOf(value);
}

/** Red, green and blue as amounts of light. */
const lightOf = (hex: string) =>
  [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as unknown as Colour;

/** In OKLab, where equal steps look about equally large. Black and white are 1 apart. */
function seen([red, green, blue]: Colour): Colour {
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return [
    0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
    0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short,
  ];
}
const apart = (one: string, other: string) => {
  const [a, b] = [seen(lightOf(hexOf(one))), seen(lightOf(hexOf(other)))];
  return Math.hypot(...a.map((value, i) => value - b[i]!));
};
/** As WCAG defines it. */
const contrast = (one: string, other: string) => {
  const [dark, light] = [one, other]
    .map((colour) => lightOf(hexOf(colour)))
    .map(([red, green, blue]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05)
    .sort((a, b) => a - b);
  return light! / dark!;
};
/** As `color-mix(in srgb, …)` does it, which a pad that is not chosen has: 30% of its colour on the page. */
const paleOf = (tile: string) => {
  const [colour, under] = [hexOf(tile), hexOf('--page')].map((hex) =>
    [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)),
  );
  const mixed = colour!.map((value, i) => Math.round(0.3 * value + 0.7 * under![i]!));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
};

const PADS = [...Object.values(TILES), SECTION_TILE, REMIXER_TILE, ...Object.values(STYLE_TILES)];

describe('words', () => {
  /** Words, what is behind them, and the least that the palette promises in its comments. */
  const PAIRS: readonly [string, string, number][] = [
    ['--ink', '--page', 18],
    ['--ink', '--sheet', 17],
    ['--quiet', '--page', 7],
    ['--quiet', '--sheet', 7],
    ['--cable', '--page', 8],
    ['--cable', '--sheet', 7],
    ['--on-cable', '--cable', 8],
    ['--on-blank', '--blank', 6.5],
    ['--quiet', '--cable-dim', 4.5],
    // A button that is held, and what the listener set going.
    ['--page', '--ink', 18],
  ];
  it.each(PAIRS)('%s can be read on %s', (words, under, least) => {
    expect(contrast(words, under)).toBeGreaterThan(least);
  });

  it('can be read on every pad, chosen or not', () => {
    for (const { label, colour } of PADS) {
      expect(contrast('--on-tile', colour), label).toBeGreaterThan(4.5);
      // Grey on a mood that is not chosen, white on a part of the board that is on its way.
      for (const words of ['--quiet', '--on-tile'])
        expect(contrast(words, paleOf(colour)), `${label}, not chosen`).toBeGreaterThan(4.5);
    }
  });
});

describe('pads', () => {
  // The owner chose the slate greys of their picture over colours that are told apart at a glance: "Slate like the
  // picture", 2026-12-26. So a genre is known by its name, and its colour only has to be its own.
  it('give each genre a colour of its own, if only by a shade', () => {
    const pairs = STYLES.flatMap((one, i) =>
      STYLES.slice(i + 1).map((other): [StyleId, StyleId] => [one, other]),
    );
    for (const [one, other] of pairs)
      expect(
        apart(STYLE_TILES[one].colour, STYLE_TILES[other].colour),
        `${one} and ${other}`,
      ).toBeGreaterThan(0.03);
  });

  it('stand out from the page and from the drawer', () => {
    for (const { label, colour } of PADS)
      for (const under of ['--page', '--sheet'])
        expect(apart(colour, under), `${label} on ${under}`).toBeGreaterThan(0.04);
  });

  it('are hollow where nothing is behind them, darker than any pad in full colour and with an edge that shows', () => {
    for (const { label, colour } of PADS)
      expect(
        seen(lightOf(hexOf(colour)))[0] - seen(lightOf(hexOf('--blank')))[0],
        label,
      ).toBeGreaterThan(0.04);
    for (const under of ['--page', '--sheet', '--blank'])
      expect(apart('--rule', under), under).toBeGreaterThan(0.1);
  });
});

describe('the strands of a score', () => {
  /** The voice wears the colour of the cables. */
  const STRANDS = [
    '--cable',
    '--strand-tune',
    '--strand-chords',
    '--strand-bass',
    '--strand-drums',
  ];

  it.each(STRANDS)('%s shows on the page as a thin line does', (strand) => {
    expect(contrast(strand, '--page')).toBeGreaterThan(3);
  });

  it('can be told apart, each from every other', () => {
    for (const [i, one] of STRANDS.entries())
      for (const other of STRANDS.slice(i + 1))
        expect(apart(one, other), `${one} and ${other}`).toBeGreaterThan(0.1);
  });

  it('are louder than the lines of the staff behind them', () => {
    for (const strand of STRANDS) expect(apart(strand, '--rule')).toBeGreaterThan(0.15);
  });
});

describe('what cannot read the palette', () => {
  const page_ = hexOf('--page');

  it('has the colour of the page before any style has arrived', () => {
    expect(/name="theme-color" content="(#\w+)"/.exec(page)?.[1]).toBe(page_);
    expect(/html \{\s*background: (#\w+);/.exec(page)?.[1]).toBe(page_);
    expect(page).toContain('<meta name="color-scheme" content="dark" />');
  });

  it('opens from the home screen in the colour of the page', () => {
    const { background_color, theme_color } = JSON.parse(manifest);
    expect([background_color, theme_color]).toEqual([page_, page_]);
  });

  it('has an icon in the colours of the page and its cables', () => {
    const fills = [...icon.matchAll(/fill="(#\w+)"/g)].map(([, fill]) => fill);
    expect(fills).toEqual([page_, hexOf('--cable')]);
  });
});

it('reads its own colours as the browser does', () => {
  expect(hexOf('var(--rim)')).toBe(hexOf('--page'));
  expect(() => hexOf('--nothing')).toThrow();
});

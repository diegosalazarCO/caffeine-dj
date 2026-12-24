import { expect, it } from 'vitest';
import { STYLES, type StyleId } from '../../core/jam/loops.ts';
import { STYLE_TILES } from './styles.ts';

type Colour = readonly [number, number, number];
/** Both as in page.css. */
const INK = '#0e2530';
const PAGE = '#e9e8e0';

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
  const [a, b] = [seen(lightOf(one)), seen(lightOf(other))];
  return Math.hypot(...a.map((value, i) => value - b[i]!));
};
const contrast = (one: string, other: string) => {
  const [dark, light] = [one, other]
    .map(lightOf)
    .map(([red, green, blue]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05)
    .sort((a, b) => a - b);
  return light! / dark!;
};

it('gives each genre a colour that is told apart from all others', () => {
  const pairs = STYLES.flatMap((one, i) =>
    STYLES.slice(i + 1).map((other): [StyleId, StyleId] => [one, other]),
  );
  for (const [one, other] of pairs)
    expect(
      apart(STYLE_TILES[one].colour, STYLE_TILES[other].colour),
      `${one} and ${other}`,
    ).toBeGreaterThan(0.1);
});

it('has words on each colour that can be read', () => {
  for (const { label, colour, dark } of Object.values(STYLE_TILES))
    expect(contrast(colour, dark ? PAGE : INK), label).toBeGreaterThan(4.5);
});

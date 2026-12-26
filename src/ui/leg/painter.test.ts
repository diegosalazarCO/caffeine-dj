import { describe, expect, it } from 'vitest';
import { coloursOf, createPainter, numbersIn, onScreen, type Colours } from './painter.ts';
import { STYLE, type Scene } from './scene.ts';
import { FRAGMENT, INKS, VERTEX } from './shaders.ts';

type Colour = Colours['ink'];

/** A canvas whose WebGL2 does nothing and remembers what it was told. */
function fakeCanvas() {
  const told: { readonly name: string; readonly args: readonly unknown[] }[] = [];
  const answers: Record<string, (...args: never[]) => unknown> = {
    isContextLost: () => false,
    getExtension: () => null,
    getParameter: () => 'a graphics chip',
    getProgramParameter: () => true,
    getUniformLocation: (_program: unknown, name: string) => name,
  };
  const canvas = { width: 0, height: 0, addEventListener() {}, removeEventListener() {} };
  const gl = new Proxy(
    {},
    {
      get(_, name: string) {
        if (name === 'canvas') return canvas;
        // A constant.
        if (name === name.toUpperCase()) return name;
        return (
          answers[name] ??
          ((...args: unknown[]) => {
            told.push({ name, args });
            return {};
          })
        );
      },
    },
  );
  return {
    canvas: { ...canvas, getContext: () => gl } as unknown as HTMLCanvasElement,
    told,
    uniform: (name: string) =>
      told.findLast(({ name: call, args }) => call.startsWith('uniform') && args[0] === name)
        ?.args[1],
  };
}

/** One cable of four points, in the second ink of a film. */
const SCENE: Scene = {
  box: { x: 0, y: 0, width: 300, height: 200 },
  points: Float32Array.from([10, 10, 2, 0, 50, 10, 2, 40, 90, 10, 2, 80, 130, 10, 2, 120]),
  styles: Float32Array.from([0, 2, 0, 0, 0, 0, 0, 2]),
  pieces: Uint16Array.from([0, 0]),
};
const INK: Colour = [247, 147, 26];
const PAGE: Colour = [15, 17, 21];
const TUNE: Colour = [244, 234, 215];
const BASS: Colour = [201, 85, 62];
const shares = (...colours: Colour[]) => colours.flatMap((colour) => colour.map((n) => n / 255));

describe('the inks of a painter', () => {
  it("hands the graphics chip the ink of the figure first, then those of a film, and the figure's for the rest", () => {
    const { canvas, uniform } = fakeCanvas();
    const painter = createPainter(canvas, { patient: true })!;
    painter.show(SCENE, { ink: INK, page: PAGE, inks: [TUNE, BASS] }, 1);
    expect(painter.paint()).toBe(true);
    expect(INKS).toBe(8);
    expect(uniform('inks')).toEqual(shares(INK, TUNE, BASS, INK, INK, INK, INK, INK));
    expect(uniform('page')).toEqual(shares(PAGE));
  });

  it('has one ink in the player, which names no others', () => {
    const { canvas, uniform } = fakeCanvas();
    const painter = createPainter(canvas, { patient: true })!;
    painter.show(SCENE, { ink: INK, page: PAGE }, 2);
    expect(uniform('inks')).toEqual(shares(...new Array<Colour>(INKS).fill(INK)));
  });

  it('gives the chip the styles as they are, with the number of the ink in the last place of each', () => {
    const { canvas, told } = fakeCanvas();
    const painter = createPainter(canvas, { patient: true })!;
    painter.show(SCENE, { ink: INK, page: PAGE, inks: [TUNE, BASS] }, 1);
    painter.paint();
    const filled = told.filter(({ name }) => name === 'texSubImage2D').flatMap(({ args }) => args);
    expect(filled).toContain(SCENE.styles);
    expect(filled).toContain(SCENE.points);
    expect(SCENE.styles[STYLE - 1]).toBe(2);
  });

  it('paints each strip in the ink that its style names', () => {
    // Nothing here can run a shader, so this reads what it says: a browser test has to look at a pixel.
    const plain = (source: string) => source.replace(/\s+/g, ' ');
    expect(plain(VERTEX)).toContain(`uniform vec3 inks[${INKS}];`);
    expect(plain(VERTEX)).toContain('vec4 rest = numbers(styles, 2u * style + 1u);');
    expect(plain(VERTEX)).toContain(`ink = inks[clamp(int(rest.w + 0.5), 0, ${INKS} - 1)];`);
    expect(plain(VERTEX)).toContain('flat out vec3 ink;');
    expect(plain(FRAGMENT)).toContain('flat in vec3 ink;');
    expect(plain(FRAGMENT)).not.toMatch(/uniform vec3 inks?\b/);
  });
});

describe('what a painter reads from the page', () => {
  it('takes the numbers out of a colour as the browser writes it', () => {
    expect(numbersIn('rgb(0, 159, 212)')).toEqual([0, 159, 212]);
    expect(numbersIn('rgb(247 147 26)')).toEqual([247, 147, 26]);
    expect(numbersIn('')).toEqual([0, 0, 0]);
    expect(coloursOf).toBeTypeOf('function');
  });

  it('puts a canvas on whole pixels of the screen', () => {
    expect(onScreen(10.4, 1)).toBe('10px');
    expect(onScreen(10.4, 2)).toBe('10.5px');
    expect(onScreen(10.2, 3)).toBe(`${31 / 3}px`);
  });
});

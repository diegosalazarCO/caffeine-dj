// Paints a scene in one call to the graphics chip: back to front, each cable and plug with a narrow
// gap in the colour of the page around it, as in an engraving.
import { PARTS, PIECE, POINT, STYLE, type Scene } from './scene.ts';
import { COLUMNS, CORNERS, FRAGMENT, INKS, VERTEX } from './shaders.ts';

/** Red, green and blue, from 0 to 255. */
type Colour = readonly [number, number, number];
export interface Colours {
  readonly ink: Colour;
  readonly page: Colour;
  /**
   * More inks, for a drawing with more than one colour, as the score of a video has for its instruments. A style names
   * the first of them with a 1 as its last number, and the figure's own ink with 0, which is what the player has.
   */
  readonly inks?: readonly Colour[];
}

/**
 * The two colours as the styles of the page give them to the canvas of a figure: its `color` is the ink, and its
 * `outline-color` the page that shows around each cable. So no colour is written down where a figure is painted.
 */
export function coloursOf(canvas: Element): Colours {
  const { color, outlineColor } = getComputedStyle(canvas);
  return { ink: numbersIn(color), page: numbersIn(outlineColor) };
}

/** Of `rgb(0, 159, 212)`. */
export function numbersIn(colour: string): Colour {
  const [red = 0, green = 0, blue = 0] = (colour.match(/[\d.]+/g) ?? []).map(Number);
  return [red, green, blue];
}

/**
 * A length for the style of a canvas, in CSS pixels. `density` is in pixels of the screen for each of them. The canvas
 * begins and ends on whole pixels of the screen, or the browser would blur it to make it fit.
 */
export const onScreen = (pixels: number, density: number): string =>
  `${Math.round(pixels * density) / density}px`;

export interface Painter {
  /** Takes a figure, or the same with a new size or colour. `density` is in pixels per point. */
  show(scene: Scene, colours: Colours, density: number): void;
  /** Paints its points and styles as they are now. False while it has nothing to paint with: no shaders yet, or no context. */
  paint(): boolean;
  /** Gives everything back. This canvas can never be painted on again. */
  stop(): void;
}

/**
 * The gap of a cable is painted ahead of its ink, by so many times half the width of both. So no
 * piece cuts the one before it in a tight bend, but where a cable crosses itself a gap shows.
 */
const AHEAD = 4;
/** Numbers for a strip: its first point, twice its style (1 more for ink), and its cable's ends. */
const STRIP = 4;
/** The units of the graphics chip that hold the two tables. */
const [POINTS, STYLES] = [0, 1];

interface Shown {
  readonly scene: Scene;
  readonly colours: Colours;
  readonly density: number;
}

/** What the graphics chip keeps of a scene. */
interface Tables {
  readonly points: WebGLTexture;
  readonly styles: WebGLTexture;
  readonly order: WebGLBuffer;
  /** How many strips there are to paint. */
  readonly count: number;
}

/** Programs that draw with the processor because there is no graphics chip, by their names. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i;

/** What a page may ask of its painter. */
export interface PainterWishes {
  /**
   * For a page on which nobody waits for a button, as the one that makes the pictures of a video: it is painted without a
   * graphics chip too, and the page waits for the shaders, so that the first picture is there when this returns.
   */
  readonly patient?: boolean;
}

/** Null without WebGL2 on a graphics chip. Then the page has to do without the leg. */
export function createPainter(
  canvas: HTMLCanvasElement,
  { patient = false }: PainterWishes = {},
): Painter | null {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: !patient,
  });
  if (!gl || (!patient && isSoftware(gl))) return null;
  let program: WebGLProgram | null = null;
  let isReady = false;
  let aside: { readonly COMPLETION_STATUS_KHR: number } | null = null;
  let nextLook = 0;
  let shown: Shown | null = null;
  let tables: Tables | null = null;

  const setUp = () => {
    if (tables) deleteTables(gl, tables);
    tables = null;
    if (!shown || !program || !isReady) return;
    tables = createTables(gl, shown.scene);
    setUniforms(gl, program, shown);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  const paint = () => {
    if (!shown || !tables || gl.isContextLost()) return false;
    fillTable(gl, POINTS, shown.scene.points);
    fillTable(gl, STYLES, shown.scene.styles);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, CORNERS, tables.count);
    return true;
  };

  // The first time a phone may need half a second for the program, just when the set starts. So the page goes on, and
  // the leg is there once it is ready. A leg that stands still gets no new frame, so it is painted here.
  const build = () => {
    // With it the browser says when the program is ready. Without it, asking makes the page wait until it is.
    // A context that was lost comes back without it, so it is asked for each time. A patient page does wait.
    aside = patient ? null : gl.getExtension('KHR_parallel_shader_compile');
    program = startProgram(gl);
    look();
  };
  const look = () => {
    if (!program) return;
    if (aside && gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR) === false) {
      nextLook = requestAnimationFrame(look);
      return;
    }
    isReady = gl.getProgramParameter(program, gl.LINK_STATUS) === true;
    setUp();
    paint();
  };
  const forget = () => {
    cancelAnimationFrame(nextLook);
    [program, isReady] = [null, false];
  };

  // A phone may take the context away while the app is in the background, and gives it back empty.
  const lose = (event: Event) => {
    // Without this it would never come back.
    event.preventDefault();
    forget();
    tables = null;
  };
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', build);
  build();

  return {
    show(scene, colours, density) {
      shown = { scene, colours, density };
      canvas.width = Math.round(scene.box.width * density);
      canvas.height = Math.round(scene.box.height * density);
      setUp();
    },
    paint,
    stop() {
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', build);
      shown = null;
      setUp();
      gl.deleteProgram(program);
      forget();
      // A browser allows only a few contexts at a time, and is slow to take one back by itself.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/**
 * Without a chip each picture takes about 60 ms, and the buttons wait with it, for a second and more. Browsers should
 * refuse then (`failIfMajorPerformanceCaveat`), but not all of them do.
 */
function isSoftware(gl: WebGL2RenderingContext): boolean {
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  return SOFTWARE.test(
    String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
  );
}

/** Begins to translate the shaders. Null if the graphics chip is gone. */
function startProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    // From here on it lives as long as the program.
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return program;
}

function setUniforms(gl: WebGL2RenderingContext, program: WebGLProgram, shown: Shown): void {
  const { colours, density } = shown;
  const at = (name: string) => gl.getUniformLocation(program, name);
  const asShares = (colour: Colour) => colour.map((part) => part / 255);
  gl.useProgram(program);
  gl.uniform1i(at('points'), POINTS);
  gl.uniform1i(at('styles'), STYLES);
  gl.uniform2f(at('room'), gl.canvas.width / density, gl.canvas.height / density);
  gl.uniform1f(at('density'), density);
  // A place without an ink of its own has the figure's.
  const inks = Array.from({ length: INKS }, (_, i) => [colours.ink, ...(colours.inks ?? [])][i]);
  gl.uniform3fv(
    at('inks'),
    inks.flatMap((ink) => asShares(ink ?? colours.ink)),
  );
  gl.uniform3fv(at('page'), asShares(colours.page));
}

function createTables(gl: WebGL2RenderingContext, scene: Scene): Tables {
  const strips = stripsOf(scene);
  const order = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, order);
  gl.bufferData(gl.ARRAY_BUFFER, strips, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribIPointer(0, STRIP, gl.UNSIGNED_SHORT, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  return {
    points: createTable(gl, POINTS, scene.points.length),
    styles: createTable(gl, STYLES, scene.styles.length),
    order,
    count: strips.length / STRIP,
  };
}

function deleteTables(gl: WebGL2RenderingContext, { points, styles, order }: Tables): void {
  gl.deleteTexture(points);
  gl.deleteTexture(styles);
  gl.deleteBuffer(order);
}

/** A texture in which the shader can look up numbers. */
function createTable(gl: WebGL2RenderingContext, unit: number, length: number): WebGLTexture {
  const table = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, table);
  const rows = Math.max(1, Math.ceil(length / 4 / COLUMNS));
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, COLUMNS, rows);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return table;
}

/** Sends the full rows of a table, and then what is left. */
function fillTable(gl: WebGL2RenderingContext, unit: number, numbers: Float32Array): void {
  const places = numbers.length / 4;
  const rows = Math.floor(places / COLUMNS);
  const rest = places % COLUMNS;
  const { TEXTURE_2D: target, RGBA: format, FLOAT: type } = gl;
  gl.activeTexture(gl.TEXTURE0 + unit);
  if (rows) gl.texSubImage2D(target, 0, 0, 0, COLUMNS, rows, format, type, numbers);
  if (rest)
    gl.texSubImage2D(target, 0, 0, rows, rest, 1, format, type, numbers, rows * COLUMNS * 4);
}

/** One strip for the ink of each piece and one for the page around it, in the order of painting. */
function stripsOf({ points, styles, pieces }: Scene): Uint16Array {
  const count = pieces.length / PIECE;
  const firstOf = (i: number) => pieces[i * PIECE]!;
  const styleOf = (i: number) => pieces[i * PIECE + 1]!;
  const alongAt = (i: number) => points[firstOf(i) * POINT + 3]!;
  /** The next piece of the same cable has the next key. */
  const keyOf = (i: number) => styleOf(i) * 65536 + firstOf(i);
  const ends = endsOf(Array.from({ length: count }, (_, i) => keyOf(i)));
  const strips: number[] = [];
  const add = (i: number, ink: 0 | 1) => {
    const [start, end] = ends.get(keyOf(i))!;
    strips.push(firstOf(i), 2 * styleOf(i) + ink, start % 65536, end % 65536);
  };
  for (let from = 0, to = 0; from < count; from = to) {
    to = from + 1;
    const [kind, rest, gap] = styles.subarray(styleOf(from) * STYLE);
    if (kind! >= PARTS.jack) {
      add(from, 1);
      continue;
    }
    while (to < count && keyOf(to) === keyOf(to - 1) + 1) to++;
    for (let i = from, next = from; i < to; i++) {
      const until = alongAt(i) + AHEAD * (rest! + gap!);
      // At least the gap of the next piece, or it would wipe out single pixels where the two meet.
      while (next < to && (next <= i + 1 || alongAt(next) < until)) add(next++, 0);
      add(i, 1);
    }
  }
  return new Uint16Array(strips);
}

/** For each key the first and the last of all that follow each other without a hole. */
function endsOf(keys: readonly number[]): Map<number, readonly [number, number]> {
  const known = new Set(keys);
  const ends = new Map<number, readonly [number, number]>();
  for (const start of known) {
    if (known.has(start - 1)) continue;
    let end = start;
    while (known.has(end + 1)) end++;
    for (let key = start; key <= end; key++) ends.set(key, [start, end]);
  }
  return ends;
}

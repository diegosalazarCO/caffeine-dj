// The little that both painters of this film need from the graphics chip.

/** Fills the whole canvas. `place` is where a pixel lies in the drawing, in its units. */
export const VERTEX = `#version 300 es
uniform vec4 stage; out vec2 place;
void main() {
  vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  place = stage.xy + vec2(at.x, 1.0 - at.y) * stage.zw;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

export interface Stage {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
/** How numbers lie in a texture: inside of the chip, as they come, of which type, and how the chip reads between them. */
export type Kind = readonly [inside: number, format: number, type: number, filter: number];

/** A canvas over a part of the drawing with one program that colours each of its pixels. */
export class Sheet2d {
  readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private units = 0;

  constructor(canvas: HTMLCanvasElement, stage: Stage, density: number, fragment: string) {
    canvas.width = Math.round(stage.width * density);
    canvas.height = Math.round(stage.height * density);
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has no WebGL2, so nothing can paint the picture.');
    this.gl = gl;
    this.program = programOf(gl, fragment);
    gl.useProgram(this.program);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.uniform4f(this.at('stage'), stage.x, stage.y, stage.width, stage.height);
    gl.uniform1f(this.at('pixel'), 1 / density);
  }

  at(name: string): WebGLUniformLocation | null {
    return this.gl.getUniformLocation(this.program, name);
  }

  /** A table that the program reads by its name. Answers with its number, to write into it again. */
  table(
    name: string,
    [inside, format, type, filter]: Kind,
    wide: number,
    high: number,
    data: ArrayBufferView,
  ): number {
    const { gl } = this;
    const unit = this.units++;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, wide, high, 0, format, type, data);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, side, filter);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.at(name), unit);
    return unit;
  }

  /** Sets numbers of the program by their names. */
  set(numbers: Readonly<Record<string, number>>): void {
    for (const [name, value] of Object.entries(numbers)) this.gl.uniform1f(this.at(name), value);
  }

  paint(): void {
    const { gl } = this;
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const fault = gl.getError();
    if (fault) throw new Error(`The graphics chip refused the picture: ${fault}`);
  }
}

export const asShare = (part: number) => part / 255;

function programOf(gl: WebGL2RenderingContext, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(shader) ?? 'A shader does not work here');
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'The shaders do not fit');
  return program;
}

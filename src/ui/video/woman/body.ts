// Paints the woman of cables and lets the song run through her. Her drawing is a map of ink. Other maps say for each
// place which cable it belongs to, how far along the way from the opening it lies, and which way that cable can swing
// (`trace/maps.py`, beside the drawing). Each cable carries the wave of one instrument, which runs down from her head: the
// cable swings with it like a string where it has room, and the wave shines inside of it. Then her body moves as one.
import { asShare, Sheet2d, type Stage } from './gl.ts';
import type { Pose } from './pose.ts';
import { LAYERS, SONG, type Song } from './song.ts';

export interface Maps {
  readonly width: number;
  readonly height: number;
  /** Pixels of a map for a unit of the drawing. */
  readonly up: number;
  readonly ink: Uint8Array;
  readonly way: Float32Array;
  readonly owner: Uint8Array;
  readonly soft: Uint8Array;
  readonly sway: Int8Array;
}
type Colour = readonly number[];
export interface Shades {
  /** Of a line at rest, of the heart of a loud wave, and of the dark in her mouth. */
  readonly rest: Colour;
  readonly hot: Colour;
  readonly dark: Colour;
  /** For each layer. */
  readonly layers: readonly Colour[];
}

/** She leans about her hips, and her head turns about her neck. In units of the drawing. */
export const HIPS = { x: 860, y: 2050 };
export const NECK = { x: 985, y: 1040 };
/** A wave runs so many units of the drawing in a second. She is about 1900 long, so it reaches her hand after 4. */
const SPEED = 430;

const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
in vec2 place; out vec4 color;
uniform sampler2D ink, way, soft, sway;
uniform usampler2D owner;
uniform vec2 size;    // of the drawing, in units
uniform float up, now, late, pixel;
uniform float lean, nod, lag, kick, breath, mouth, brow, ease, sunk;
uniform vec3 shades[${LAYERS.length}];
uniform vec3 rest, hot, dark;
${SONG}
ivec2 cell(vec2 q) { return clamp(ivec2(q * up), ivec2(0), ivec2(size * up) - 1); }
/** What the cable of a layer hears so far along the way. Her lips have no way: they sing at once. */
vec4 heardAt(int layer, float along) {
  vec4 it = heard(layer, along < 0.0 ? 0.0 : -(late + along / ${SPEED}.0));
  it.x *= exp(-max(along, 0.0) / 4200.0);
  return it;
}
/** Undoes a turn about a point, in degrees. */
vec2 back(vec2 p, vec2 about, float degrees) {
  float a = radians(degrees), c = cos(a), s = sin(a);
  p -= about;
  return about + vec2(c * p.x + s * p.y, c * p.y - s * p.x);
}
/** Where in the drawing the place lies that her bones have brought here. */
vec2 bones(vec2 p) {
  vec2 q = back(p, vec2(${HIPS.x}, ${HIPS.y}), lean);
  q = back(q, vec2(${NECK.x}, ${NECK.y}), nod * (1.0 - smoothstep(745.0, 1120.0, q.y)));
  // Her shoulders rise with a breath, less so her belly, and sink when the note gives way.
  float torso = smoothstep(860.0, 1140.0, q.y);
  q.y += torso * (breath * mix(16.0, 4.0, smoothstep(1300.0, 1900.0, q.y)) - sunk * 24.0);
  // Her chest widens with the air, and the kick pushes from inside of it.
  vec2 r = q - vec2(735.0, 1430.0);
  q -= r / 300.0 * exp(-dot(r, r) / 190000.0) * (kick * 13.0 + breath * 16.0);
  // Her hair hangs, and comes after her head.
  float hair = smoothstep(1130.0, 1215.0, q.x) * smoothstep(420.0, 900.0, q.y) * (1.0 - smoothstep(880.0, 960.0, q.y));
  q.x -= hair * lag * 11.0;
  // Her brow lifts.
  vec2 e = (q - vec2(775.0, 442.0)) / vec2(80.0, 26.0);
  q.y += brow * 8.0 * exp(-dot(e, e));
  return q;
}
/** Opens her mouth: the lower lip and her jaw go down, and the upper lip a little up. True where it is open. */
bool speak(inout vec2 q) {
  if (mouth < 0.01 || q.x < 600.0 || q.x > 930.0 || q.y < 600.0 || q.y > 930.0) return false;
  float s = clamp((q.x - 647.0) / 95.0, 0.0, 1.0);
  float seam = 685.0 + 33.0 * pow(1.0 - s, 2.6), wide = sin(3.14159 * pow(s, 0.8)) * mouth;
  float under = q.y - seam, falls = 8.5 * wide, lifts = 2.5 * wide;
  if (under > -lifts && under < falls) return true;
  if (under < 0.0) { q.y += lifts * (1.0 - smoothstep(lifts, 48.0, -under)); return false; }
  float jaw = 6.0 * mouth * smoothstep(610.0, 650.0, q.x) * (1.0 - smoothstep(740.0, 900.0, q.x));
  q.y -= mix(falls, jaw, smoothstep(0.0, 60.0, under)) * (1.0 - smoothstep(800.0, 925.0, q.y));
  return false;
}
/** How far a cable has swung from where it was drawn. */
vec2 swung(vec2 q) {
  vec2 uv = q / size;
  uint code = texelFetch(owner, cell(q), 0).g;
  float below = smoothstep(780.0, 1120.0, q.y);
  vec2 d = below * (0.4 + ease) * vec2(
    2.2 * sin(q.y * 0.0093 + now * 0.61) + 1.4 * sin(q.x * 0.013 - now * 0.47),
    1.9 * sin(q.x * 0.0087 - now * 0.53) + 1.1 * sin(q.y * 0.012 + now * 0.71));
  if (code != 255u) {
    int layer = int(code & 15u);
    float along = texelFetch(way, cell(q), 0).r;
    vec2 across = texture(sway, uv).rg;
    vec4 it = heardAt(layer, along);
    d += across * swing(it, 0.0) * it.x * mix(4.0, 10.0, below);
    float drift = sin(along * 0.0115 + now * 0.83 + float(layer) * 1.7) + 0.5 * sin(along * 0.021 - now * 1.27);
    d += across * drift * mix(0.8, 6.0, below) * (0.35 + ease + 1.2 * sunk);
  }
  return d * texture(soft, uv).b;
}
/** The drawing ends at her arm on the left and at her waist, where its last places go on. Around the rest of her is nothing. */
bool outside(vec2 q) { return q.y < 0.0 || q.x > size.x; }

void main() {
  vec2 p = bones(place);
  if (outside(p)) { color = vec4(0.0); return; }
  if (speak(p)) { color = vec4(dark, 1.0); return; }
  vec2 q = p - swung(p);
  q = p - swung(q);
  q = p - swung(q);
  if (outside(q)) { color = vec4(0.0); return; }
  vec2 uv = q / size;
  vec4 at = texture(soft, uv);
  uvec2 codes = texelFetch(owner, cell(q), 0).rg;
  vec3 light = vec3(0.0), shade = rest;
  float fill = 0.0, glow = 0.0;
  if (codes.g != 255u) {
    int layer = int(codes.g & 15u);
    float along = texelFetch(way, cell(q), 0).r;
    vec4 it = heardAt(layer, along);
    vec2 lane = texelFetch(sway, cell(q), 0).ba * 20.0;
    float loud = it.x, off = lane.x, half_ = lane.y;
    shade = shades[layer];
    glow = loud * at.g;
    if (along < 0.0) {
      // Full in the middle and darker at the rim, as lips are.
      fill = smoothstep(0.05, 0.6, loud) * 0.62;
      glow = max(glow, loud);
    } else if (codes.r != 255u) {
      bool woven = at.a > 0.75;
      // The cable is lit from inside, and in it runs the wave itself, as on an oscilloscope.
      fill = pow(loud, 0.8) * (woven ? 0.75 : 0.42 * smoothstep(0.05, 0.5, at.r));
      if (!woven) {
        float far = abs(off - swing(it, 0.0) * 0.62 * half_);
        float thick = mix(0.5, 1.25, loud);
        float trace = (1.0 - smoothstep(thick - 0.6 * pixel, thick + 0.9 * pixel + 0.35, far)) * smoothstep(0.03, 0.22, loud);
        light += glowing(shade, hot, loud) * trace;
        fill *= 1.0 - trace;
        glow = max(glow, trace * loud);
      }
    }
    // Around it lies its light.
    float away = max(0.0, abs(off) - half_);
    light += shade * loud * 0.26 * exp(-away * away / 60.0) * at.g;
  }
  float edge = 0.46 - 0.12 * glow, soften = clamp(0.62 * pixel, 0.06, 0.45);
  float cover = smoothstep(edge - soften, edge + soften, texture(ink, uv).r);
  vec3 tone = mix(rest, shade, min(1.0, 1.5 * glow));
  tone = mix(tone, glowing(shade, hot, 0.6), 0.5 * glow * glow);
  color = vec4(tone * cover + (shade * fill + light) * (1.0 - cover), min(1.0, cover + fill));
}`;

export class Body {
  private readonly sheet: Sheet2d;
  private readonly hear: (timeS: number) => void;

  /** `lateS` is how long a wave needs from the moment that it sounds to where her cables begin. */
  constructor(
    canvas: HTMLCanvasElement,
    maps: Maps,
    song: Song,
    shades: Shades,
    stage: Stage,
    density: number,
    lateS: number,
  ) {
    const sheet = new Sheet2d(canvas, stage, density, FRAGMENT);
    const { gl } = sheet;
    const { width, height, up } = maps;
    const { RED, RGBA, RG_INTEGER, UNSIGNED_BYTE, BYTE, FLOAT, LINEAR, NEAREST } = gl;
    const add = (
      name: string,
      kind: readonly [number, number, number, number],
      data: ArrayBufferView,
    ) => sheet.table(name, kind, width, height, data);
    add('ink', [gl.R8, RED, UNSIGNED_BYTE, LINEAR], maps.ink);
    add('way', [gl.R32F, RED, FLOAT, NEAREST], maps.way);
    add('owner', [gl.RG8UI, RG_INTEGER, UNSIGNED_BYTE, NEAREST], maps.owner);
    add('soft', [gl.RGBA8, RGBA, UNSIGNED_BYTE, LINEAR], maps.soft);
    add('sway', [gl.RGBA8_SNORM, RGBA, BYTE, LINEAR], maps.sway);
    this.hear = song.addTo(sheet);
    gl.uniform2f(sheet.at('size'), width / up, height / up);
    sheet.set({ up, late: lateS });
    for (const name of ['rest', 'hot', 'dark'] as const)
      gl.uniform3fv(sheet.at(name), shades[name].map(asShare));
    gl.uniform3fv(sheet.at('shades'), shades.layers.flat().map(asShare));
    this.sheet = sheet;
  }

  paint(timeS: number, pose: Pose): void {
    this.hear(timeS);
    this.sheet.set({ now: timeS, ...pose });
    this.sheet.paint();
  }
}

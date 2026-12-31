// The score of this film: a lane for each instrument, in the order of their frequencies, and in each lane its wave. A wave is
// a few threads that swing apart while the instrument sounds and lie together as one while it rests. Where they swing
// follows the tune. They come out of the future, light up at the lip of the opening where they sound, and go on through
// the dark of her head, each to its own port.
import { asShare, Sheet2d, type Stage } from './gl.ts';
import type { Shades } from './body.ts';
import { LAYERS, LOW_TO_HIGH, SONG, type Song } from './song.ts';
import type { View } from './views.ts';

/** How wide a lane is against the others: what leads has more room. */
const ROOM: Readonly<Partial<Record<(typeof LAYERS)[number], number>>> = {
  ...{ voice: 2.1, guitars: 1.5, pulse: 1.4, bass: 1.4, kick: 1.3, keys: 1.1 },
};
const THREADS = 4;

const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
in vec2 place; out vec4 color;
uniform float pixel, perS, joinS;
uniform vec2 lip, future, over;           // the corner of the strip at the lip, the way to come, and the way across
uniform vec3 lanes[${LAYERS.length}];     // its middle, half its width, and the number of its layer
uniform vec2 ports[${LAYERS.length}];     // across, and how deep in the opening
uniform vec3 shades[${LAYERS.length}];
uniform vec3 hot;
${SONG}
void main() {
  vec2 from = place - lip;
  float ahead = dot(from, future), across = dot(from, over);
  vec3 light = vec3(0.0); float cover = 0.0;
  for (int i = 0; i < ${LAYERS.length}; i++) {
    float middle = lanes[i].x, half_ = lanes[i].y, timeS = ahead / perS, share = 0.0, slant = 0.0;
    if (ahead < 0.0) {
      share = -ahead / ports[i].y;
      if (share > 1.0) continue;
      float eased = share * share * (3.0 - 2.0 * share);
      slant = 6.0 * share * (1.0 - share) * (ports[i].x - middle) / ports[i].y;
      middle = mix(middle, ports[i].x, eased);
      // It narrows into its port.
      half_ *= mix(1.0, 0.42, eased);
      timeS = -joinS * share;
    }
    if (abs(across - middle) > 1.4 * half_ + 9.0) continue;
    int layer = int(lanes[i].z);
    float step_ = ahead < 0.0 ? joinS / ports[i].y : 1.0 / perS;
    vec4 it = heard(layer, timeS), next = heard(layer, timeS + step_);
    float played = smoothstep(4.0, -2.0, ahead), loud = it.x;
    float reach = half_ * 0.86 * mix(0.8, 1.1, played), base = middle + it.w * half_ * 0.34;
    float rise = (next.w - it.w) * half_ * 0.34;
    vec3 shade = shades[layer], lit = mix(shade * 0.8, glowing(shade, hot, loud), played);
    for (int k = 0; k < ${THREADS}; k++) {
      float turn = float(k) * 0.13, less = 1.0 - 0.2 * float(k);
      float here = swing(it, turn) * loud * reach * less;
      float slope = rise + swing(next, turn) * next.x * reach * less - here - slant * sign(-ahead);
      float far = abs(across - base - here) / sqrt(1.0 + slope * slope);
      // Never finer than a picture can show, also where she is small in it.
      float thick = max(k == 0 ? mix(0.55, 1.35, loud) : 0.55, pixel * (k == 0 ? mix(0.9, 2.0, loud) : 0.8));
      float line = 1.0 - smoothstep(thick - 0.5 * pixel, thick + 0.8 * pixel + 0.15, far);
      line *= k == 0 ? mix(0.32, 1.0, smoothstep(0.0, 0.25, loud)) : 0.62 * smoothstep(0.02, 0.3, loud);
      light = mix(light, lit, line); cover = max(cover, line);
      if (k == 0) light += shade * exp(-far * far / 26.0) * loud * mix(0.10, 0.34, played);
    }
    // It flares up at the lip, in the moment that it sounds.
    vec2 spot = vec2(ahead, across - base);
    float now_ = heard(layer, 0.0).x;
    light += glowing(shade, hot, 0.7) * now_ * now_ * 0.8 * exp(-dot(spot, spot) / (20.0 + 90.0 * now_));
  }
  color = vec4(light, cover);
}`;

export class Waves {
  private readonly sheet: Sheet2d;
  private readonly hear: (timeS: number) => void;

  constructor(
    canvas: HTMLCanvasElement,
    song: Song,
    shades: Shades,
    { stage, score, ports }: View,
    density: number,
  ) {
    const sheet = new Sheet2d(canvas, stage satisfies Stage, density, FRAGMENT);
    const { gl } = sheet;
    this.hear = song.addTo(sheet);
    const { lip, future, over, width, perS, joinS } = score;
    sheet.set({ perS, joinS });
    for (const [name, { x, y }] of Object.entries({ lip, future, over }))
      gl.uniform2f(sheet.at(name), x, y);
    gl.uniform3fv(sheet.at('lanes'), lanesOf(width).flat());
    gl.uniform2fv(
      sheet.at('ports'),
      ports.flatMap(({ across, deep }) => [across, deep]),
    );
    gl.uniform3fv(sheet.at('shades'), shades.layers.flat().map(asShare));
    gl.uniform3fv(sheet.at('hot'), shades.hot.map(asShare));
    this.sheet = sheet;
  }

  paint(timeS: number): void {
    this.hear(timeS);
    this.sheet.paint();
  }
}

/** The middle of each lane, half its width, and the number of its layer, from the lowest to the highest. */
export function lanesOf(width: number): readonly (readonly [number, number, number])[] {
  const rooms = LOW_TO_HIGH.map((layer) => ROOM[layer] ?? 0.8);
  const each = width / rooms.reduce((sum, room) => sum + room, 0);
  let at = 0;
  return LOW_TO_HIGH.map((layer, i) => {
    const wide = rooms[i]! * each;
    at += wide;
    return [at - wide / 2, wide / 2, LAYERS.indexOf(layer)] as const;
  });
}

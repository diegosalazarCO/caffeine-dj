// How cables and plugs become pixels. The graphics chip bends a strip along each piece of a cable,
// then works out for every pixel how much of it is ink, and how much is the page around the ink.
import { PLUGS } from './plug-shapes.ts';
import { CABLES, SKIN } from './scene.ts';
import { WIRES } from './wire-shapes.ts';

/** Straight cuts for one piece of a cable. */
const CUTS = 4;
/** Corners of a strip: two at each cut, and two more beyond each end for a round tip. */
export const CORNERS = (CUTS + 3) * 2;
/** The numbers of a scene are kept in tables with this many columns, four numbers in each place. */
export const COLUMNS = 512;
/** A style names its ink by a number below this. The first is the figure's own. */
export const INKS = 8;

export const VERTEX = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
// Its first point; twice its style, and one more for its ink; first and last piece of its cable.
layout(location = 0) in uvec4 piece;
uniform sampler2D points, styles;
uniform vec2 room;     // in CSS pixels
uniform float density; // real pixels in one of those
uniform vec3 inks[${INKS}];
// Of a cable: along it at rest, across it, half its width now, and pixels here for one at rest.
// Of a plug: along it, across it, half its height, and how long it looks. Of skin: nothing.
out vec4 place;
out vec2 past;      // pixels before the start of the cable, and beyond its end
flat out vec4 look; // kind, half its width at rest, page beside it, turns that it has made
flat out vec4 more; // turns for each pixel, begin and end of the break, 1 for ink and 0 for page
flat out vec3 ink;

vec4 numbers(sampler2D table, uint i) {
  return texelFetch(table, ivec2(i % ${COLUMNS}u, i / ${COLUMNS}u), 0);
}
/** How far along its cable a piece begins. */
float startOf(uint i) {
  float near = numbers(points, i).w + numbers(points, i + 2u).w;
  return (near + 4.0 * numbers(points, i + 1u).w) / 6.0;
}
void main() {
  uint style = piece.y >> 1u;
  look = numbers(styles, 2u * style);
  vec4 rest = numbers(styles, 2u * style + 1u);
  more = vec4(rest.xyz, float(piece.y & 1u));
  ink = inks[clamp(int(rest.w + 0.5), 0, ${INKS} - 1)];
  int cut = (gl_VertexID >> 1) - 1;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  bool isPlug = look.x > 9.5, isInk = more.w > 0.5;
  // Room for a soft edge, and for the page beside it, which a cable has in strips of its own.
  float margin = 0.7 / density + (isPlug || !isInk ? look.z : 0.0);
  past = vec2(0.0);
  vec2 spot;
  if (look.x > ${SKIN}.0 - 0.5) {
    // From one row of the skin to the next.
    vec4 row = numbers(points, piece.x + (cut < 1 ? 0u : 1u));
    spot = side < 0.0 ? row.xy : row.zw;
    place = vec4(0.0);
  } else if (isPlug) {
    // One box is large enough for every plug, from 1.4 heights behind its point to 3.5 before it.
    vec4 at = numbers(points, piece.x), size = numbers(points, piece.x + 1u);
    float high = 2.0 * size.x;
    float along = cut < 1 ? -1.4 * high * size.y - margin : 3.5 * high * size.y + margin;
    float across = side * (0.6 * high + margin);
    spot = at.xy + (size.x > 0.0 ? at.zw * along + vec2(-at.w, at.z) * across : vec2(0.0));
    place = vec4(along, across, size.xy);
  } else {
    vec4 a = numbers(points, piece.x), b = numbers(points, piece.x + 1u);
    vec4 c = numbers(points, piece.x + 2u), d = numbers(points, piece.x + 3u);
    vec4 whole = d - a;
    float t = clamp(float(cut) / ${CUTS}.0, 0.0, 1.0);
    // The very same sum as at the start of the next piece, so that no crack shows between them.
    if (t == 1.0) { a = b; b = c; c = d; t = 0.0; }
    float s = 1.0 - t;
    vec4 at = (a * s * s * s + b * (3.0 * t * t * t - 6.0 * t * t + 4.0) +
      c * (3.0 * s * s * s - 6.0 * s * s + 4.0) + d * t * t * t) / 6.0;
    vec4 speed = 0.5 * ((b - a) * s * s + (c - b) * (1.0 + 2.0 * s * t) + (d - c) * t * t);
    // Where three points are one the line stands still. Then the whole piece says where it goes.
    if (length(speed.xy) < 1e-4) speed = whole + vec4(1e-6, 0.0, 0.0, 0.0);
    vec2 way = normalize(speed.xy);
    float stretch = max(0.05, length(speed.xy) / max(speed.w, 1e-3));
    float wide = at.z > 0.0 ? at.z + margin : 0.0;
    past = vec2(startOf(piece.z) - at.w, at.w - startOf(piece.w + 1u)) * stretch;
    float tip = 0.0;
    if (cut < 0 && piece.x == piece.z) { tip = -wide; past.x += wide; }
    if (cut > ${CUTS} && piece.x == piece.w) { tip = wide; past.y += wide; }
    spot = at.xy + way * tip + vec2(-way.y, way.x) * side * wide;
    place = vec4(at.w + tip / stretch, side * wide, max(at.z, 0.0), stretch);
  }
  gl_Position = vec4(spot.x / room.x * 2.0 - 1.0, 1.0 - spot.y / room.y * 2.0, 0.0, 1.0);
}`;

/** What the others share. Distances are in CSS pixels, and less than 0 inside a shape. */
const EDGES = `
/** How much of this pixel lies in a band, so far from its middle line and half so wide. */
float band(float far, float halfWide) {
  far = abs(far) * density; halfWide *= density;
  return clamp(min(far + 0.5, halfWide) - max(far - 0.5, -halfWide), 0.0, 1.0);
}
float inside(float away) { return clamp(0.5 - away * density, 0.0, 1.0); }
/** A box around the middle with round corners. */
float box(vec2 p, vec2 halfSize, float corner) {
  corner = min(corner, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - halfSize + corner;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
}`;

export const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
in vec4 place; in vec2 past; flat in vec4 look; flat in vec4 more; flat in vec3 ink;
uniform float density; uniform vec3 page;
out vec4 color;
${EDGES}
${PLUGS}
${WIRES}
/** How much of this pixel is ink, and how much of it hides what is behind. */
vec2 plugHere(int kind) {
  height = 2.0 * place.z * vec2(place.w, 1.0);
  vec2 away = plug(kind, place.xy);
  return vec2(inside(away.x), inside(away.y - look.z * pageBeside(kind, place.x / height.x)));
}
vec2 cableHere(int kind) {
  float across = place.y, rest = max(look.y, 0.01);
  float beyond = max(past.x, past.y), broken = more.z - more.y;
  float open = opened(-past.x, POINTED * rest) * opened(-past.y, CLOSES * rest);
  bool first = 2.0 * place.x < more.y + more.z;
  if (broken > 0.0) {
    // Pixels into the break, from its nearer end. While it is short the cable hardly closes.
    float into = (first ? place.x - more.y : more.z - place.x) * place.w;
    open *= mix(1.0, opened(-into, CLOSES * rest), smoothstep(0.0, 2.0 * rest, broken));
    beyond = max(beyond, into);
  }
  float wide = mix(min(place.z, rest), place.z, open);
  bool woven = kind == ${CABLES.rope} || kind == ${CABLES.braid};
  // A sleeve is cut off, a rope ends with its strands, and the others are round.
  float tip = beyond - (kind == ${CABLES.rope} ? strandOf(wide, rest) : 0.0);
  float edge = woven ? box(vec2(max(tip + wide, 0.0), across), vec2(wide), 0.5 * wide)
                     : length(vec2(max(beyond, 0.0), across)) - wide;
  if (more.w < 0.5) return vec2(0.0, inside(edge - look.z) * min(1.0, 4.0 * wide * density));
  float blue = band(edge + wide, wide);
  if (kind == ${CABLES.strong}) blue *= strong(across, wide, rest);
  if (kind == ${CABLES.braid}) blue = braid(across, edge, wide, rest);
  if (kind == ${CABLES.rope}) {
    vec2 ends = vec2(past.x, -past.y);
    if (broken > 0.0 && first) ends.y = min(ends.y, (more.y - place.x) * place.w);
    if (broken > 0.0 && !first) ends.x = max(ends.x, (more.z - place.x) * place.w);
    blue = rope(across, wide, rest, ends);
  }
  return vec2(blue, blue);
}
void main() {
  int kind = int(look.x + 0.5);
  if (kind == ${SKIN}) {
    color = vec4(page, 1.0);
    return;
  }
  vec2 here = kind > 9 ? plugHere(kind) : cableHere(kind);
  float cover = max(here.x, here.y);
  color = vec4(ink * here.x + page * (cover - here.x), cover);
}`;
